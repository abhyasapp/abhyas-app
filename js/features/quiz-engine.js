// js/features/quiz-engine.js — the MCQ engine. Classic script, top-level const.

/* The session's own messages, in the student's language. I18N falls back to the
   English key, so an untranslated one still reads correctly rather than as a key. */
const QUIZ_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

const QUIZ = {
  CDN_BASE: (window.ABHYAS_CONFIG && window.ABHYAS_CONFIG.CONTENT_CDN_BASE) || '',

  async _fetch(fileId, cacheKey, attempt=1, kind='fg'){
    function _validCache(v){
      if(!v) return false;
      if(v && typeof v === 'object' && !Array.isArray(v) && v.success === false) return false;
      return true;
    }
    if(!S.online){
      const cached = await QDB.get(cacheKey);
      if(_validCache(cached)) return cached;
      if(cached && !_validCache(cached)) throw new Error('Cached data is invalid (a previous network error was stored). Go online to refresh it.');
      throw new Error('You are offline and this set is not cached yet. Go to the Offline Cache tab to download it while online.');
    }
    const onlineOnly = _load('abhyas_online_only', false);
    if(attempt === 1 && kind !== 'bg' && kind !== 'fresh' && !onlineOnly){
      const hit = await QDB.get(cacheKey);
      if(_validCache(hit)) return await QUIZ._currentOrSaved(fileId, cacheKey, hit);
    }
    try{
      if(kind !== 'fresh') try{
        /* 12s was long enough to feel like a freeze when jsDelivr is blocked.
           A healthy CDN answers far inside this; if it doesn't, Apps Script
           is tried sooner instead of leaving the loader up. */
        const cdnData = await QUIZ._fetchFromCDN(fileId, attempt === 1 ? 7000 : 6000);
        if(_validCache(cdnData)) await QDB.set(cacheKey, cdnData);
        return cdnData;
      }catch(cdnErr){ /* 404 / timeout / offline / non-JSON — try Apps Script */ }

      const timeoutMs = attempt === 1 ? 25000 : 15000;
      if(typeof GETFILE_GATE !== 'undefined') await GETFILE_GATE.take(kind === 'fresh' ? 'bg' : kind);
      const auth = { username: (S.user && S.user.username) || '', token: (S.user && S.user.token) || '' };
      const r = await netFetch(`${APPS}?${qs({action:'getFile', fileId, ...auth})}`, {redirect:'follow'}, timeoutMs);
      const text = await r.text();
      if(text.trim().startsWith('<')){
        throw new Error('Server returned an HTML page instead of JSON — the Apps Script may be down or requires re-authorisation.');
      }
      let data;
      try{ data = JSON.parse(text); }
      catch(pe){ throw new Error('Could not parse server response. The file may be corrupted or the server returned an unexpected format.', { cause: pe }); }
      if(data && data.rateLimited && attempt < 4){
        const waitSec = Math.min(20, Math.max(3, Number(data.retryAfterSec) || 6));
        if(typeof GETFILE_GATE !== 'undefined') GETFILE_GATE.backoff(waitSec * 1000 + 500);
        toast(QUIZ_T('Server is busy — retrying in {s}s…', { s: waitSec }), 3000);
        await new Promise(res => setTimeout(res, waitSec * 1000));
        return QUIZ._fetch(fileId, cacheKey, attempt + 1, kind);
      }
      if(data && data.sessionInvalid){
        throw new Error('Your session expired. Sign out and sign in again to keep studying.');
      }
      if(data && data.needsPayment){
        throw new Error('Your access has ended. Complete the payment to open new chapters — anything already downloaded still works offline.');
      }
      if(data && typeof data === 'object' && !Array.isArray(data) && data.success === true){
        if(data.result !== undefined) data = data.result;
        else if(data.data !== undefined) data = data.data;
        else if(data.questions !== undefined) data = data.questions;
      }
      if(data && typeof data === 'object' && !Array.isArray(data) && data.success === false){
        throw new Error(data.error || 'Server returned an error for this file.');
      }
      if(_validCache(data)){
        const ok = await QDB.set(cacheKey, data);
        if(!ok && !QUIZ._cacheWarned){
          QUIZ._cacheWarned = true;
          toast(QUIZ_T('Device storage is full — quizzes still work, but new sets won\'t be saved for offline use. Clear some cached sets in Downloads to free space.'), 6000);
        }
      }
      return data;
    } catch(err){
      const cached = kind === 'fresh' ? null : await QDB.get(cacheKey);
      if(_validCache(cached)){ toast(QUIZ_T('Loaded from cache (network error)')); return cached; }
      if(attempt < 2 && (err.message.includes('timed out') || err.message.includes('Failed to fetch') || err.message.includes('NetworkError'))){
        toast(QUIZ_T('Slow connection — retrying…'));
        await new Promise(res => setTimeout(res, 1500));
        return QUIZ._fetch(fileId, cacheKey, attempt + 1, kind);
      }
      throw err;
    }
  },

  /* opts.fresh → bypass the service worker's CDN mirror (refresh=1, see
     sw.js cdnCacheFirst) so a revalidation actually reaches jsDelivr.
     Without it the SW would answer a recheck with the copy it cached
     earlier, unchanged files would look identical, and changed question
     content could never reach the offline downloads. */
  /* Raw GitHub serves the repo's current file within minutes; jsDelivr caches a
     branch URL at its edge for hours. A jsDelivr base therefore asks raw GitHub
     first. Derived from CDN_BASE, so a pin (tag or commit) applies to both.
     A private origin (content.mku.name.np) is fresh itself, and the content repo
     is private, so a raw GitHub request could only 404: it gets no twin base. */
  _rawBase(){
    const m = /^https:\/\/cdn\.jsdelivr\.net\/gh\/([^/@]+\/[^/@]+)@(.+)$/.exec(this.CDN_BASE || '');
    return m ? 'https://raw.githubusercontent.com/' + m[1] + '/' + m[2] : '';
  },
  async _fetchFromCDN(fileId, timeoutMs, opts){
    if(!this.CDN_BASE) throw new Error('CDN 404 (no mirror configured)');
    if(!S.online || S.forcedOffline) throw new Error('OFFLINE');
    /* When online the CURRENT file is always what is asked for: a conditional
       request (If-None-Match, so an unchanged file costs a 304), raw GitHub first,
       the CDN as the fallback. Only { fresh:false } (nothing uses it today) opts out. */
    const fresh = !(opts && opts.fresh === false);
    const urls = [];
    if(fresh && this._rawBase()) urls.push({ url: `${this._rawBase()}/content/${fileId}.json`, conditional: true });
    /* refresh=1 keeps an old service worker from answering the recheck from its
       CDN mirror. The private origin is never cached by the worker and needs no
       cache-buster: a plain GET lets its own Cache-Control save the data. */
    const jsdelivr = /^https:\/\/cdn\.jsdelivr\.net\//.test(this.CDN_BASE || '');
    urls.push({ url: `${this.CDN_BASE}/content/${fileId}.json` + (fresh && jsdelivr ? '?refresh=1&_=' + Date.now() : ''), conditional: false });
    /* Sources are raced, not queued: if the first one is slow or blocked on this
       network, the next starts after ~1.5 s (at once if the first failed), and the
       first good answer wins. A dead host therefore costs 1.5 s, not its timeout. */
    const attempts = urls.map(u => async (signal) => {
      const r = await fetch(u.url, { signal, cache: u.conditional ? 'no-cache' : 'default' });
      if(!r.ok) throw new Error('CDN ' + r.status);
      const data = await r.json();
      if(typeof CONTENT_CRYPTO !== 'undefined' && CONTENT_CRYPTO.isEnvelope(data)) return await CONTENT_CRYPTO.open(data, fileId);
      if(data && data.enc === 1) throw new Error('Encrypted file but no decryptor loaded');
      return data;
    });
    try{
      return await raceStaggered(attempts, 1500, timeoutMs || 12000);
    }catch(e){
      /* Report the most useful reason: a real HTTP status beats a generic timeout. */
      throw e || new Error('CDN 404');
    }
  },

  async _fetchBatch(refs){
    if(!S.online || S.forcedOffline) throw new Error('You are offline.');

    if(refs.length >= 1 && QUIZ.CDN_BASE){
      const cdnResults = await Promise.all(refs.map(async ref => {
        try{
          const data = await QUIZ._fetchFromCDN(ref.fid, 12000);
          const ok = await QDB.set(ref.key, data);
          return { ref, ok, cdn: true, error: ok ? '' : 'Device storage is full.' };
        }catch(e){
          return { ref, ok: false, cdn: false, error: e.message };
        }
      }));
      const allOk = cdnResults.every(r => r.ok);
      if(allOk){
        return { saved: refs.slice(), failed: [], deferred: [] };
      }
      const savedOnCdn = cdnResults.filter(r => r.ok).map(r => r.ref);
      const notOnCdn   = cdnResults.filter(r => !r.ok && !r.cdn).map(r => r.ref);
      const cdnFailed  = cdnResults.filter(r => !r.ok && r.cdn).map(r => ({ ref: r.ref, error: r.error }));
      if(notOnCdn.length === 0){
        return { saved: savedOnCdn, failed: cdnFailed, deferred: [] };
      }
      refs = notOnCdn;
      if(refs.length === 0){
        return { saved: savedOnCdn, failed: cdnFailed, deferred: [] };
      }
      var _cdnPrefix = { saved: savedOnCdn, failed: cdnFailed, deferred: [] };
    }

    if(typeof GETFILE_GATE !== 'undefined') await GETFILE_GATE.take('fg');
    const auth = { username: (S.user && S.user.username) || '', token: (S.user && S.user.token) || '' };
    const r = await netFetch(`${APPS}?${qs({action:'getFiles', fileIds: refs.map(x => x.fid).join(','), ...auth})}`, {redirect:'follow'}, 60000);
    const text = await r.text();
    if(text.trim().startsWith('<')){
      throw new Error('Server returned an HTML page instead of JSON — the Apps Script may be down or requires re-authorisation.');
    }
    let data;
    try{ data = JSON.parse(text); }
    catch(pe){ throw new Error('Could not parse server response. The server returned an unexpected format.', { cause: pe }); }
    if(!data || typeof data !== 'object') throw new Error('Server returned an unexpected answer.');
    if(data.rateLimited){
      const waitSec = Math.min(20, Math.max(3, Number(data.retryAfterSec) || 6));
      if(typeof GETFILE_GATE !== 'undefined') GETFILE_GATE.backoff(waitSec * 1000 + 500);
      return { rateLimited:true, waitSec };
    }
    if(data.sessionInvalid) throw new Error('Your session expired. Sign out and sign in again to keep studying.');
    if(data.needsPayment) throw new Error('Your access has ended. Complete the payment to open new chapters — anything already downloaded still works offline.');
    if(data.success === false && /^unknown action/i.test(String(data.error || ''))){
      const out = _cdnPrefix || { saved:[], failed:[], deferred:[] };
      out.noBatch = true;
      for(const ref of refs){
        try{
          const cdnData = await QUIZ._fetchFromCDN(ref.fid, 12000).catch(() => QUIZ._fetch(ref.fid, ref.key));
          const ok = await QDB.set(ref.key, cdnData);
          if(ok) out.saved.push(ref); else out.failed.push({ ref, error:'Device storage is full.', storageFull:true });
        }catch(e){ out.failed.push({ ref, error: e.message }); }
      }
      return out;
    }
    if(data.success !== true || !data.files || typeof data.files !== 'object'){
      throw new Error(data.error || 'Server returned an error for these files.');
    }
    const out = _cdnPrefix || { saved:[], failed:[], deferred:[] };
    if(!out.deferred) out.deferred = [];
    const later = new Set(Array.isArray(data.deferred) ? data.deferred : []);
    for(const ref of refs){
      if(later.has(ref.fid)){ out.deferred.push(ref); continue; }
      const e = data.files[ref.fid];
      if(!e){ out.failed.push({ ref, error:'The server did not return this file.' }); continue; }
      if(e.success !== true){ out.failed.push({ ref, error: e.error || 'Server returned an error for this file.' }); continue; }
      let v = e.result;
      if(v === undefined || v === null || (typeof v === 'object' && !Array.isArray(v) && v.success === false)){
        out.failed.push({ ref, error:'The file is empty or not valid.' }); continue;
      }
      const ok = await QDB.set(ref.key, v);
      if(!ok && !QUIZ._cacheWarned){
        QUIZ._cacheWarned = true;
        toast(QUIZ_T('Device storage is full — quizzes still work, but new sets won\'t be saved for offline use.'), 6000);
      }
      if(ok) out.saved.push(ref);
      else out.failed.push({ ref, error:'Device storage is full.', storageFull:true });
    }
    return out;
  },
  _reval: {},
  _inflight: {},
  /* The policy, in one place:
       ONLINE   -> always ask the content repo for the current file. The saved copy
                   is used only if that request is slow or fails.
       OFFLINE  -> the saved copy (this method is never reached offline).
     "Slow" means SAVED_AFTER_MS: the student is not kept waiting on a bad
     connection, and the request keeps going in the background and refreshes the
     saved copy for next time. */
  SAVED_AFTER_MS: 3500,
  _stamp(cacheKey){
    try{ const m = _load('abhyas_qts', {}); m[cacheKey] = Date.now(); _save('abhyas_qts', m); }catch(e){ window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
  },
  async _currentOrSaved(fileId, cacheKey, saved){
    let p = QUIZ._inflight[cacheKey];            // one request per file at a time (double taps, prefetch)
    if(!p){
      p = QUIZ._fetchFromCDN(fileId, 12000).then(async data => {
        if(!data || (typeof data === 'object' && !Array.isArray(data) && data.success === false)) throw new Error('empty');
        await QDB.set(cacheKey, data);
        QUIZ._stamp(cacheKey);
        return data;
      });
      QUIZ._inflight[cacheKey] = p;
      const clear = () => { delete QUIZ._inflight[cacheKey]; };
      p.then(clear, clear);
    }
    let cdn404 = false;
    const settled = p.catch(e => { cdn404 = /CDN 404/.test(String((e && e.message) || '')); return null; });
    const slow = new Promise(res => setTimeout(() => res(null), QUIZ.SAVED_AFTER_MS));
    const data = await Promise.race([settled, slow]);
    if(data) return data;
    /* A file that is not on the CDN at all lives on Apps Script: refresh it from there. */
    settled.then(() => { if(cdn404) QUIZ._revalidateQuiet(fileId, cacheKey).catch(() => {}); });
    return saved;
  },
  async _revalidateQuiet(fileId, cacheKey){
    if(!S.online || S.forcedOffline) return false;
    try{
      const data = await QUIZ._fetchFromCDN(fileId, 12000, { fresh: true });
      return await QDB.set(cacheKey, data);
    }catch(e){
      if(String(e.message || '').indexOf('CDN 404') === -1) return false;
    }
    if(typeof GETFILE_GATE !== 'undefined') await GETFILE_GATE.take('bg');
    const auth = { username: (S.user && S.user.username) || '', token: (S.user && S.user.token) || '' };
    const r = await netFetch(`${APPS}?${qs({action:'getFile', fileId, ...auth})}`, {redirect:'follow'}, 25000);
    const text = await r.text();
    if(text.trim().startsWith('<')) return false;
    let data;
    try{ data = JSON.parse(text); }catch(e){ return false; }
    if(!data || data.rateLimited || data.sessionInvalid || data.needsPayment) return false;
    if(typeof data === 'object' && !Array.isArray(data) && data.success === true){
      if(data.result !== undefined) data = data.result;
      else if(data.data !== undefined) data = data.data;
      else if(data.questions !== undefined) data = data.questions;
    }
    if(!data || (typeof data === 'object' && !Array.isArray(data) && data.success === false)) return false;
    return await QDB.set(cacheKey, data);
  },
  _cacheWarned: false,

  _qSignature(arr){
    if(!Array.isArray(arr)) return '';
    return arr.length + ':' + arr.map(q => [q.q || '', q.correct, Array.isArray(q.options) ? q.options.join('|') : '', q.explanation || ''].join('~')).join('¦');
  },
  _hideLiveBanner(){
    QUIZ._pendingLiveUpdate = null;
    const b = document.getElementById('quiz-live-update-banner');
    if(b) b.hidden = true;
  },
  _showLiveBanner(){
    const wrap = document.getElementById('quiz-wrap');
    if(!wrap || !S.quiz || !S.quiz.active) return;
    let b = document.getElementById('quiz-live-update-banner');
    if(!b){
      b = document.createElement('div');
      b.id = 'quiz-live-update-banner';
      b.className = 'banner banner-accent quiz-live-banner';
      b.innerHTML = '<i class="ph ph-arrows-clockwise" aria-hidden="true"></i>' +
        '<span class="u-flex-1">' + esc(QUIZ_T('Updated questions arrived in the background.')) + '</span>' +
        '<button type="button" class="btn btn-sm btn-solid" data-on-click="QUIZ.applyLiveUpdate()">' + esc(QUIZ_T('Refresh set')) + '</button>' +
        '<button type="button" class="ib" data-on-click="QUIZ._hideLiveBanner()" aria-label="Dismiss"><i class="ph ph-x"></i></button>';
      wrap.insertBefore(b, wrap.firstChild);
    }
    b.hidden = false;
  },
  applyLiveUpdate(){
    const u = QUIZ._pendingLiveUpdate;
    QUIZ._hideLiveBanner();
    if(!u || !Array.isArray(u.qs) || !u.qs.length) return;
    QUIZ.startWith(u.qs, u.mode, u.chapterName, u.scope);
  },
  async _revalOnLaunch(fileId, cacheKey, prevQs, mode, chapterName, scope){
    if(!S.online || S.forcedOffline) return;
    try{
      let freshRaw = null;
      try{
        freshRaw = await QUIZ._fetchFromCDN(fileId, 12000);
        if(freshRaw && !(typeof freshRaw === 'object' && !Array.isArray(freshRaw) && freshRaw.success === false)){
          await QDB.set(cacheKey, freshRaw);
          QUIZ._stamp(cacheKey);
        }
      }catch(cdnErr){
        if(String((cdnErr && cdnErr.message) || '').indexOf('CDN 404') !== -1){
          const ok = await QUIZ._revalidateQuiet(fileId, cacheKey);
          if(ok){ freshRaw = await QDB.get(cacheKey); QUIZ._stamp(cacheKey); }
        }
      }
      if(!freshRaw) return;
      const freshQs = normQ(freshRaw, fileId);
      if(!freshQs.length) return;
      if(QUIZ._qSignature(freshQs) !== QUIZ._qSignature(prevQs) &&
         S.quiz && S.quiz.active && QUIZ._activeLoad && QUIZ._activeLoad.cacheKey === cacheKey){
        QUIZ._pendingLiveUpdate = { fileId, cacheKey, mode, chapterName, scope, qs: freshQs };
        QUIZ._showLiveBanner();
      }
    }catch(e){ window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
  },

  async load(fileId, cacheKey, mode, chapterName, scope=null){
    const validCache = v => !!v && !(typeof v === 'object' && !Array.isArray(v) && v.success === false);

    /* Cache-first launch: if the student is online (and has not opted into
       strict online-only blocking) or offline, open any valid cached copy on
       the next frame and revalidate silently behind it. Weekly sets stay strict. */
    const online = S.online && !S.forcedOffline;
    const onlineOnly = _load('abhyas_online_only', false);
    const isWeekly = !!(scope && scope.weeklyId);
    const cached = await QDB.get(cacheKey);
    if(validCache(cached) && (!online || (!onlineOnly && !isWeekly))){
      const cachedQs = normQ(cached, fileId);
      if(cachedQs.length){
        QUIZ._activeLoad = { fileId, cacheKey, mode, chapterName, scope };
        QUIZ.startWith(cachedQs, mode, chapterName, scope);
        setTimeout(()=>{ try{ CACHE.prefetchNext(fileId); }catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); } }, 2000);
        if(online) QUIZ._revalOnLaunch(fileId, cacheKey, cachedQs, mode, chapterName, scope);
        return;
      }
      if(!online){
        toast(QUIZ_T('No valid questions found in this file. Check the file format.'));
        return;
      }
    }

    if(!online){
      QUIZ._showError('You are offline and this set is not cached yet. Go to the Offline Cache tab while online to download it.', null);
      return;
    }
    try{
      QUIZ._activeLoad = { fileId, cacheKey, mode, chapterName, scope };
      const raw = await QUIZ._fetch(fileId, cacheKey);
      const qsArr = normQ(raw, fileId);
      if(!qsArr.length){ toast(QUIZ_T('No valid questions found in this file. Check the file format.')); return; }
      QUIZ.startWith(qsArr, mode, chapterName, scope);
      setTimeout(()=>{ try{ CACHE.prefetchNext(fileId); }catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); } }, 2000);
    } catch(err){
      const msg = err.message==='OFFLINE'
        ? 'You are offline and this set has not been downloaded yet. Open Downloads while you have a connection to save it.'
        : err.message;
      QUIZ._showError(msg, ()=>QUIZ.load(fileId, cacheKey, mode, chapterName, scope));
    }
  },

  _showError(msg, retryFn){
    let el = document.getElementById('quiz-error-card');
    if(!el){
      el = document.createElement('div');
      el.id = 'quiz-error-card';
      el.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.72);display:flex;align-items:center;justify-content:center;z-index:9999;padding:1.5rem';
      document.body.appendChild(el);
    }
    el._retry = retryFn || null;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'quiz-err-title');
    el.innerHTML = `<div style="background:var(--c2);border:1px solid var(--bad-bd);border-radius:var(--r3);padding:1.4rem 1.5rem;max-width:380px;width:100%;box-shadow:var(--sh3)">
      <div style="font-size:1.4rem;margin-bottom:.5rem"><i class="ph ph-x-circle"></i></div>
      <div id="quiz-err-title" style="font-family:var(--fd);font-size:.92rem;font-weight:700;color:var(--ros);margin-bottom:.6rem">Failed to Load</div>
      <div style="font-size:.78rem;color:var(--t2);line-height:1.6;margin-bottom:1rem">${esc(msg)}</div>
      <div style="display:flex;gap:.5rem">
        <button type="button" id="quiz-err-retry" style="flex:1;padding:.58rem;background:linear-gradient(135deg,var(--amb2),var(--amb));border:none;border-radius:var(--r1);color:var(--on-accent);font-weight:700;font-size:.82rem;cursor:pointer;font-family:var(--ff)"><i class="ph ph-arrow-clockwise"></i> Retry</button>
        <button type="button" id="quiz-err-close" style="padding:.58rem .9rem;background:var(--b0);border:1px solid var(--b1);border-radius:var(--r1);color:var(--t2);font-size:.82rem;cursor:pointer;font-family:var(--ff)"><i class="ph ph-x"></i> Close</button>
      </div>
    </div>`;
    el.style.display = 'flex';
    document.getElementById('quiz-err-retry').onclick = ()=>{ el.remove(); if(el._retry) el._retry(); };
    document.getElementById('quiz-err-close').onclick = ()=> el.remove();
  },

  _showLoader(msg){
    let el = document.getElementById('quiz-loader');
    if(!el){
      el = document.createElement('div');
      el.id = 'quiz-loader';
      el.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.65);display:flex;flex-direction:column;align-items:center;justify-content:center;z-index:9999;gap:1rem;backdrop-filter:blur(4px)';
      el.innerHTML = '<div style="width:44px;height:44px;border:4px solid rgba(255,255,255,.2);border-top-color:var(--neon);border-radius:50%;animation:spin 0.8s linear infinite"></div><div id="quiz-loader-msg" style="color:#fff;font-size:.9rem;font-weight:600;text-align:center;padding:0 1.5rem"></div>';
      document.body.appendChild(el);
      if(!document.getElementById('quiz-loader-style')){
        const st = document.createElement('style');
        st.id = 'quiz-loader-style';
        st.textContent = '@keyframes spin{to{transform:rotate(360deg)}}';
        document.head.appendChild(st);
      }
    }
    document.getElementById('quiz-loader-msg').textContent = msg || 'Loading…';
    el.style.display = 'flex';
  },
  _hideLoader(){
    const el = document.getElementById('quiz-loader');
    if(el) el.remove();
  },

  startWith(qsArr, mode, chapterName, scope=null){
    if(!qsArr || !qsArr.length){ toast(QUIZ_T('No questions to study')); return; }
    QUIZ._stopTimer();
    if(mode !== 'exam' && !(scope && scope.weeklyId) && S.cov){
      const seenQ = q => {
        const uid = String((q && q.uid) || '');
        const i = uid.lastIndexOf('_');
        if(i < 1) return false;
        const c = S.cov[uid.slice(0, i)];
        if(!c || !c.p) return false;
        const ch = c.p[parseInt(uid.slice(i + 1), 10)];
        return !!ch && ch !== '0';
      };
      const fresh = qsArr.filter(q => !seenQ(q));
      const old = qsArr.filter(seenQ);
      if(fresh.length && old.length) qsArr = fresh.concat(old);
    }
    if(qsArr.length > 20){
      QUIZ._showLimitPicker(qsArr, mode, chapterName, scope);
      return;
    }
    QUIZ._doStart(qsArr, mode, chapterName, true, scope);
  },

  _showLimitPicker(qsArr, mode, chapterName, scope=null){
    if(document.getElementById('quiz-limit-modal')) return;
    const total = qsArr.length;
    const presets = [10,20,30,50].filter(n=>n<total);
    const modal = document.createElement('div');
    modal.id = 'quiz-limit-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;z-index:10000;padding:1.5rem;backdrop-filter:blur(4px)';
    const isWeekly = !!(scope && scope.weeklyId);
    modal.innerHTML = `
      <div style="background:var(--c2);border:1px solid var(--bd);border-radius:var(--r3);padding:1.5rem;max-width:340px;width:100%;box-shadow:var(--sh3)" role="dialog" aria-modal="true" aria-labelledby="qlm-title">
        <div style="font-size:1.2rem;margin-bottom:.35rem">${mode==='exam'?'<i class="ph ph-note-pencil"></i>':'<i class="ph ph-lightning"></i>'}</div>
        <div id="qlm-title" style="font-family:var(--fd);font-size:.92rem;font-weight:700;color:var(--t1);margin-bottom:.2rem">${esc(chapterName||'Quiz')}</div>
        <div style="font-size:.74rem;color:var(--t3);margin-bottom:1rem">${pluralize(total,'question')} available (unseen ones come first). How many do you want to do?</div>
        <div style="display:flex;flex-wrap:wrap;gap:.4rem;margin-bottom:.75rem">
          ${presets.map(n=>`<button type="button" data-qn="${n}" class="qlm-preset" style="padding:.35rem .7rem;background:var(--b0);border:1px solid var(--b1);border-radius:var(--r1);color:var(--t2);font-size:.76rem;cursor:pointer;font-family:var(--ff)">${n}</button>`).join('')}
          <button type="button" data-qn="${total}" class="qlm-preset" style="padding:.35rem .7rem;background:var(--b0);border:1px solid var(--b1);border-radius:var(--r1);color:var(--t2);font-size:.76rem;cursor:pointer;font-family:var(--ff)">All ${total}</button>
        </div>
        <input id="qlm-inp" type="number" min="1" max="${total}" value="${isWeekly ? total : Math.min(20,total)}"
          style="width:100%;background:var(--c1);border:1.5px solid var(--b1);border-radius:var(--r2);padding:.5rem .75rem;color:var(--t1);font-size:.9rem;font-family:var(--ff);outline:none;box-sizing:border-box;margin-bottom:.6rem" ${isWeekly ? 'readonly' : ''}>
        <label style="display:flex;align-items:center;gap:.5rem;margin-bottom:.75rem;cursor:pointer;font-size:.8rem;color:var(--t2);${isWeekly?'opacity:.55':''}">
          <input id="qlm-shuffle" type="checkbox" ${isWeekly?'disabled':''} style="width:16px;height:16px;accent-color:var(--amb);cursor:pointer">
          <i class="ph ph-shuffle"></i> Shuffle question order
        </label>
        ${mode === 'exam' && !isWeekly ? `
        <label style="display:flex;align-items:center;gap:.5rem;margin-bottom:.75rem;cursor:pointer;font-size:.8rem;color:var(--t2)">
          <input id="qlm-neg" type="checkbox" ${(scope && (scope.loksewaMock || scope.simulateNegative) || (function(){ try{ return localStorage.getItem('abhyas_sim_neg') === '1'; }catch(e){ return false; } })()) ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--amb);cursor:pointer">
          <i class="ph ph-percent"></i> Simulate Loksewa −0.2 negative marking
        </label>` : ''}
        <div style="display:flex;gap:.4rem">
          <button type="button" id="qlm-start" style="flex:1;padding:.62rem;background:linear-gradient(135deg,var(--amb2),var(--amb));border:none;border-radius:var(--r2);color:var(--on-accent);font-weight:700;font-size:.85rem;cursor:pointer;font-family:var(--ff)">Start →</button>
          <button type="button" id="qlm-cancel" style="padding:.62rem .9rem;background:var(--b0);border:1px solid var(--b1);border-radius:var(--r2);color:var(--t2);font-size:.83rem;cursor:pointer;font-family:var(--ff)"><i class="ph ph-x"></i></button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    /* Dismiss + focus handling: backdrop click, Escape, and Tab-trap. */
    const close = ()=>{ modal.remove(); DIALOG.release(modal); };
    modal.addEventListener('click', e=>{ if(e.target===modal) close(); });
    document.querySelectorAll('#quiz-limit-modal .qlm-preset').forEach(btn=>{
      btn.onclick = ()=>{ document.getElementById('qlm-inp').value = btn.dataset.qn; };
    });
    document.getElementById('qlm-cancel').onclick = close;
    DIALOG.open(modal, { focus: '#qlm-inp', onEscape: close });
    document.getElementById('qlm-start').onclick = ()=>{
      const n = Math.min(total, Math.max(1, parseInt(document.getElementById('qlm-inp').value)||total));
      const doShuffle = document.getElementById('qlm-shuffle').checked;
      const negEl = document.getElementById('qlm-neg');
      let nextScope = scope;
      if (negEl) {
        try { localStorage.setItem('abhyas_sim_neg', negEl.checked ? '1' : '0'); } catch (e) { /* storage optional */ }
        nextScope = Object.assign({}, scope || {}, { simulateNegative: !!negEl.checked });
      }
      close();
      const picked = doShuffle ? shuf(qsArr).slice(0,n) : qsArr.slice(0,n);
      QUIZ._doStart(picked, mode, chapterName, false, nextScope);
    };
  },

  _doStart(qsArr, mode, chapterName, doShuffle=true, scope=null){
    QUIZ._palFilter = 'all';
    if(typeof ROUGHPAD !== 'undefined') ROUGHPAD.reset();
    if(typeof QUIZ._hideLiveBanner === 'function') QUIZ._hideLiveBanner();
    const isWeekly = !!(scope && scope.weeklyId);
    const reviewMode = !!(scope && scope.weeklyReviewMode);

    if (!reviewMode && typeof ACCESS_GATE !== 'undefined' && ACCESS_GATE.isTrial()) {
      const rem = ACCESS_GATE.remainingMcq();
      if (rem <= 0) {
        ACCESS_GATE.promptUpgrade('You reached your daily trial limit of ' + ACCESS_GATE.DAILY_MCQ_LIMIT + ' MCQs. Upgrade for unlimited practice.');
        return;
      }
      if (qsArr.length > rem) {
        qsArr = qsArr.slice(0, rem);
        toast(QUIZ_T('Trial limit: {n} MCQs remaining today.', { n: rem }), 3500);
      }
    }

    const sections = (mode === 'exam' && !reviewMode && scope && Array.isArray(scope.sections) && scope.sections.length)
      ? scope.sections.map(s => Object.assign({}, s, { completed: false, spentSec: 0 }))
      : null;
    const effectiveShuffle = (isWeekly || sections || (scope && scope.preserveOrder)) ? false : doShuffle;

    const presetAnswers = reviewMode && scope.weeklyAttempt
      ? (scope.weeklyAttempt.answers || []).slice()
      : null;

    const modeLabel = reviewMode
      ? '👁️ Review'
      : (mode==='exam' ? '📝 Exam' : '⚡ Flashcard');
    toast(qsArr.length !== 1
      ? QUIZ_T('{mode} — {n} questions · {ch}', { mode: modeLabel, n: qsArr.length, ch: chapterName || 'Study' })
      : QUIZ_T('{mode} — 1 question · {ch}', { mode: modeLabel, ch: chapterName || 'Study' }), 2500);

    if (mode === 'exam' && !reviewMode && typeof POMODORO !== 'undefined') POMODORO.pauseIfExam();

    const isFreePages = !!(scope && scope.pageMode === 'free');
    const examSeconds = (mode === 'exam' && !reviewMode)
      ? (sections && !isFreePages
          ? Math.max(60, Math.round((sections[0].mins || 10) * 60))
          : ((scope && Number(scope.timeLimitSec) > 0) ? Math.round(Number(scope.timeLimitSec)) : qsArr.length * 90))
      : 0;
    if (sections && sections[0]) sections[0].startedAt = Date.now();
    S.quiz = {
      qs: effectiveShuffle ? shuf(qsArr) : [...qsArr],
      ans: (presetAnswers && presetAnswers.length === qsArr.length)
        ? presetAnswers.slice()
        : new Array(qsArr.length).fill(null),
      mode: reviewMode ? 'flashcard' : mode,
      idx:0, timer:null, elapsed:0,
      left: examSeconds,
      examEndAt: mode==='exam' ? Date.now() + examSeconds*1000 : 0,
      examTotal: mode==='exam' ? examSeconds : 0, warned: [],
      sections, sectionIdx: 0,
      active:true, ch: chapterName||'Study', scope, skipped:new Set(), shown:new Set(),
      startedAt: Date.now(), conf: {},
      run: 0, bestRun: 0, bestRunBefore: (S.prog && Number(S.prog.bestRun)) || 0,
      reviewOnly: reviewMode
    };
    document.getElementById('quiz-wrap').style.display='';
    document.querySelectorAll('.view').forEach(e=>e.classList.remove('on'));
    window.scrollTo(0,0);
    try{
      if(mode==='exam' && !reviewMode){
        document.getElementById('fc-wrap').style.display='none';
        document.getElementById('ex-wrap').style.display='';
        document.getElementById('res-wrap').style.display='none';
        QUIZ._renderExam();
      } else {
        document.getElementById('ex-wrap').style.display='none';
        document.getElementById('fc-wrap').style.display='';
        document.getElementById('res-wrap').style.display='none';
        QUIZ._renderFlashcard();
      }
    } catch(err){
      console.error('[QUIZ._doStart] render failed:', err);
      S.quiz.active = false;
      document.getElementById('quiz-wrap').style.display = 'none';
      toast(QUIZ_T('Could not display this quiz — one of the questions may be malformed. Try a different set.'), 5000);
      return;
    }
    if(!reviewMode) QUIZ._startTimer();
    if(mode==='exam' && !reviewMode) QUIZ._snapshotExam(true);
  },

  daily(){
    const refs = ChapterData.allFileRefs();
    if(!refs.length){ toast(QUIZ_T('No content configured yet')); return; }
    toast(QUIZ_T('Building today\'s challenge…'));
    (async()=>{
      const picks = shuf(refs).slice(0, Math.min(10, refs.length));
      const all = [];
      let failed = 0;
      let _di = 0;
      const _dworker = async () => {
        while(_di < picks.length){
          const ref = picks[_di++];
          try{
            const raw = await QUIZ._fetch(ref.fid, ref.key);
            normQ(raw, ref.fid).forEach(q => { q.lv = ref.lv; all.push(q); });
          }catch(e){
            failed++;
            console.warn('[daily] Failed to load', ref.key, e.message);
          }
        }
      };
      await Promise.all(Array.from({length: Math.min(4, picks.length)}, _dworker));
      if(!all.length){ toast(QUIZ_T('Could not load daily challenge — try caching data first')); return; }
      if(failed>0) toast(QUIZ_T('{f} files failed — challenge uses {n} questions', { f: failed, n: all.length }));
      let qsArr = shuf(all).slice(0,30);
      if (typeof partitionDailyPaperQuestions === 'function') {
        qsArr = partitionDailyPaperQuestions(qsArr).questions;
      }
      QUIZ.startWith(qsArr, 'flashcard', '🌟 Daily Challenge');
    })();
  },

  async adaptive(){
    const TARGET = 25;
    const seen = new Set();
    const pool = [];
    const keyOf = q => (typeof QKEY !== 'undefined' && QKEY.of) ? QKEY.of(q) : (q && (q.uid || q.qid));
    const addQ = (q) => {
      if (!q || (!q.uid && !q.qid)) return;
      const k = keyOf(q);
      if (!k || seen.has(k)) return;
      seen.add(k);
      pool.push(q);
    };
    const missScore = q => {
      const mc = (typeof WRONGBY !== 'undefined' && WRONGBY.missCount) ? (WRONGBY.missCount(q) || 0) : 0;
      const overMs = Math.max(0, Date.now() - (Number(q._nextDue) || 0));
      const reasonBoost = q && q._misconception ? 3 : 0;
      return mc * 4 + reasonBoost + Math.min(5, overMs / 86400000);
    };

    const dueSorted = (REV.dueWrong ? REV.dueWrong() : []).slice().sort((a, b) => missScore(b) - missScore(a));
    dueSorted.forEach(addQ);

    if (pool.length < TARGET && Array.isArray(S.wr)) {
      const leeches = S.wr.filter(q => q && !q._withdrawn).slice().sort((a, b) => missScore(b) - missScore(a));
      leeches.forEach(addQ);
    }
    (S.bk || []).filter(q => q && (q.tag === 'Confusing' || q.tag === 'Need Check')).forEach(addQ);

    if (pool.length >= TARGET) {
      QUIZ.startWith(pool.slice(0, TARGET), 'flashcard', '🎯 Adaptive Practice');
      return;
    }

    const refs = ChapterData.allFileRefs();
    if (!refs.length) {
      if (pool.length) { QUIZ.startWith(pool.slice(0, TARGET), 'flashcard', '🎯 Adaptive Practice'); return; }
      toast(QUIZ_T('No content configured yet')); return;
    }
    toast(QUIZ_T('Building your adaptive practice set…'));
    const need = TARGET - pool.length;
    const _refPriority = ref => {
      const chName = ChapterData.chapterName(ref.lv, ref.ch);
      const rec = S.chapStats[`${chName} — ${ref.book}`];
      const acc = (rec && rec.attempted >= 3) ? (rec.correct / rec.attempted) : 0.65;
      const mInfo = (typeof loksewaTopicMatch === 'function') ? loksewaTopicMatch(chName) : null;
      const weight = mInfo ? mInfo.marks : (ref.lv === 'gk' || ref.lv === 'iq' ? 4 : 3);
      return (1 - acc) * weight;
    };
    const ranked = refs.slice().sort((a, b) => _refPriority(b) - _refPriority(a));
    const hasWeak = ranked.some(r => {
      const rec = S.chapStats[`${ChapterData.chapterName(r.lv, r.ch)} — ${r.book}`];
      return rec && rec.attempted >= 3 && (rec.correct / rec.attempted) < 0.65;
    });
    if (hasWeak) toast(QUIZ_T('Focusing on your weak high-mark chapters.'), 3000);
    const picks = ranked.slice(0, Math.min(8, ranked.length));
    let failed = 0;
    const stopAt = pool.length + need * 2;
    for (const ref of picks) {
      if (pool.length >= stopAt) break;
      try {
        const raw = await QUIZ._fetch(ref.fid, ref.key);
        normQ(raw, ref.fid).forEach(addQ);
      } catch (e) {
        failed++;
        console.warn('[adaptive] Failed to load', ref.key, e.message);
      }
    }
    if (!pool.length) { toast(QUIZ_T('Could not build a practice set — try caching data first')); return; }
    if (failed > 0) toast(QUIZ_T('{f} files failed — practice set uses what loaded', { f: failed }));
    QUIZ.startWith(pool.slice(0, TARGET), 'flashcard', '🎯 Adaptive Practice');
  },

  _startTimer(){
    QUIZ._stopTimer();
    S.quiz.timer = setInterval(()=>{
      if(!S.quiz.active)return;
      if(S.quiz.mode==='exam'){
        S.quiz.left = Math.max(0, Math.round((S.quiz.examEndAt - Date.now())/1000));
        const tEl=document.getElementById('ex-tmr'); if(tEl) tEl.textContent=fmt(S.quiz.left);
        if(S.quiz.left<=0){
          const isFreePages = !!(S.quiz.scope && S.quiz.scope.pageMode === 'free');
          if(!isFreePages && Array.isArray(S.quiz.sections) && S.quiz.sectionIdx < S.quiz.sections.length - 1){
            QUIZ.nextSection(true);
            return;
          }
          if(!isFreePages && Array.isArray(S.quiz.sections) && S.quiz.sections[S.quiz.sectionIdx]){
            const curSec = S.quiz.sections[S.quiz.sectionIdx];
            curSec.spentSec = Math.round((curSec.mins || 10) * 60);
            curSec.completed = true;
          }
          toast(QUIZ_T('Time\'s up!')); QUIZ.submitExam(); return;
        }
        QUIZ._timerWarn(S.quiz.left);
        if(S.quiz.left % 15 === 0) QUIZ._snapshotExam();
      } else {
        S.quiz.elapsed++;
        const tEl=document.getElementById('fc-tmr'); if(tEl) tEl.textContent=fmt(S.quiz.elapsed);
      }
      if(typeof QUIZ._paintUrgency === 'function') QUIZ._paintUrgency();
    },1000);
  },
  _stopTimer(){ if(S.quiz.timer){ clearInterval(S.quiz.timer); S.quiz.timer=null; } },

  _timerWarn(left){
    const total = S.quiz.examTotal || 0;
    const r = examWarning(left, total, S.quiz.warned || []);
    S.quiz.warned = r.warned;
    const tEl = document.getElementById('ex-tmr');
    if(tEl) tEl.style.color = left <= 300 ? 'var(--danger)' : '';
    if(!r.fire) return;
    const msg = r.fire >= 60 && r.fire % 60 === 0 ? (r.fire/60) + (r.fire === 60 ? ' minute' : ' minutes') + ' left' : r.fire + ' seconds left';
    toast(msg);
    QUIZ._announce(msg);
  },
  _announce(msg){
    let el = document.getElementById('sr-live');
    if(!el){ el = document.createElement('div'); el.id = 'sr-live'; el.className = 'sr-only'; el.setAttribute('role','status'); el.setAttribute('aria-live','assertive'); document.body.appendChild(el); }
    el.textContent = ''; setTimeout(()=>{ el.textContent = msg; }, 50);
  },
  _examFocus: (() => { try { return localStorage.getItem('abhyas_exam_focus') === '1'; } catch (e) { return false; } })(),
  _sectionEligibleIndices(){
    const total = (S.quiz && Array.isArray(S.quiz.qs)) ? S.quiz.qs.length : 0;
    if (!total) return [];
    const secs = Array.isArray(S.quiz.sections) ? S.quiz.sections : null;
    if (secs && secs.length) {
      const cur = secs[S.quiz.sectionIdx || 0];
      if (cur) {
        const out = [];
        const end = Math.min(total, cur.start + cur.count);
        for (let i = Math.max(0, cur.start); i < end; i++) out.push(i);
        return out;
      }
    }
    return S.quiz.qs.map((_, i) => i);
  },
  _syncExamFocusUi(){
    const wrap = document.getElementById('ex-wrap');
    const on = !!(QUIZ._examFocus && S.quiz && S.quiz.mode === 'exam');
    if (wrap) wrap.classList.toggle('is-exam-focus', on);
    const btn = document.getElementById('ex-focus-btn');
    if (btn) {
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.innerHTML = '<i class="ph ' + (on ? 'ph-rows' : 'ph-frame-corners') + '"></i> ' + esc(QUIZ_T(on ? 'Full paper' : 'Focus view'));
    }
    const nav = document.getElementById('ex-focus-nav');
    if (!nav) return;
    const vis = QUIZ._sectionEligibleIndices();
    nav.hidden = !on || !vis.length;
    if (!on || !vis.length) return;
    const cur = QUIZ._exCurrent();
    const pos = Math.max(0, vis.indexOf(cur));
    const prevBtn = document.getElementById('ex-focus-prev');
    const nextBtn = document.getElementById('ex-focus-next');
    const posEl = document.getElementById('ex-focus-pos');
    const unansBtn = document.getElementById('ex-focus-unans');
    if (prevBtn) prevBtn.disabled = pos <= 0;
    if (nextBtn) nextBtn.disabled = pos >= vis.length - 1;
    if (posEl) posEl.textContent = 'Q' + (vis[pos] + 1) + ' (' + (pos + 1) + ' / ' + vis.length + ')';
    if (unansBtn) {
      const hasBlank = vis.some(i => S.quiz.ans[i] === null || S.quiz.ans[i] === undefined);
      unansBtn.disabled = !hasBlank;
    }
  },
  toggleExamFocus(){
    if (!S.quiz || S.quiz.mode !== 'exam') return;
    const cur = QUIZ._exCurrent();
    QUIZ._examFocus = !QUIZ._examFocus;
    try { localStorage.setItem('abhyas_exam_focus', QUIZ._examFocus ? '1' : '0'); } catch (e) { /* ignore */ }
    if (S.quiz) S.quiz.idx = cur;
    QUIZ._applySectionVisibility();
    const targetCard = document.getElementById('eqc-' + (S.quiz ? S.quiz.idx : cur));
    if (targetCard && !targetCard.hidden && targetCard.scrollIntoView) {
      try { targetCard.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { /* ignore */ }
    }
    toast(QUIZ_T(QUIZ._examFocus ? 'Focus view: showing one question at a time' : 'Full paper view: showing all questions'));
  },
  _exCurrent(){
    if (QUIZ._examFocus && S.quiz && Array.isArray(S.quiz.qs) && S.quiz.qs.length) {
      const vis = QUIZ._sectionEligibleIndices();
      const idx = Number(S.quiz.idx);
      if (Number.isFinite(idx) && vis.indexOf(idx) !== -1) return idx;
      if (vis.length) return vis[0];
    }
    const cards = Array.from(document.querySelectorAll('#ex-qs .eqc')).filter(c => !c.hidden);
    let anyLayout = false;
    for(let i=0;i<cards.length;i++){
      const r = cards[i].getBoundingClientRect();
      if(r.height > 0 || r.bottom !== 0) anyLayout = true;
      if(r.bottom > 110){
        const idNum = parseInt(String(cards[i].id || '').replace('eqc-', ''), 10);
        return Number.isFinite(idNum) ? idNum : i;
      }
    }
    if(!anyLayout && S.quiz && Array.isArray(S.quiz.qs) && S.quiz.qs.length){
      return Math.max(0, Math.min(S.quiz.qs.length - 1, Number(S.quiz.idx) || 0));
    }
    const last = cards[cards.length - 1];
    if(last){ const idNum = parseInt(String(last.id || '').replace('eqc-', ''), 10); return Number.isFinite(idNum) ? idNum : 0; }
    return 0;
  },
  _exGo(qi){
    if(S.quiz) S.quiz.idx = qi;
    if (QUIZ._examFocus) QUIZ._applySectionVisibility();
    const c = document.getElementById('eqc-'+qi);
    if(c && !c.hidden){
      if (c.scrollIntoView) c.scrollIntoView({block:'start', behavior:'smooth'});
      const o = c.querySelector('.eo'); if(o) o.focus({preventScroll:true});
    }
    if(typeof ROUGHPAD !== 'undefined' && ROUGHPAD.isOpen()) ROUGHPAD.syncQuestion(qi);
  },
  _exStep(delta){
    const vis = QUIZ._examFocus
      ? QUIZ._sectionEligibleIndices()
      : Array.from(document.querySelectorAll('#ex-qs .eqc:not([hidden])'))
          .map(el => parseInt(String(el.id || '').replace('eqc-', ''), 10))
          .filter(Number.isFinite);
    if(!vis.length) return;
    const cur = QUIZ._exCurrent();
    let idx = vis.indexOf(cur);
    if(idx === -1) idx = 0;
    const nextIdx = Math.max(0, Math.min(vis.length - 1, idx + (delta > 0 ? 1 : -1)));
    QUIZ._exGo(vis[nextIdx]);
  },

  toggleMark(qi){
    if(S.quiz) S.quiz.idx = qi;
    if(!S.quiz.marked) S.quiz.marked = new Set();
    if(S.quiz.marked.has(qi)) S.quiz.marked.delete(qi); else S.quiz.marked.add(qi);
    const b = document.querySelector(`#eqc-${qi} .ib.mark-btn`);
    if(b) b.classList.toggle('fl-on', S.quiz.marked.has(qi));
    if(document.getElementById('pal-grid')) QUIZ.showPalette(true);
  },
  _palFilter: 'all',
  _palCounts(){
    const ans = S.quiz.ans || [];
    const marked = S.quiz.marked || new Set();
    return {
      all: S.quiz.qs.length,
      answered: ans.filter(a => a !== null && a !== undefined).length,
      unanswered: ans.filter(a => a === null || a === undefined).length,
      marked: marked.size
    };
  },
  palFilter(mode){
    const allowed = ['all', 'unanswered', 'marked', 'answered'];
    QUIZ._palFilter = allowed.indexOf(mode) !== -1 ? mode : 'all';
    if(document.getElementById('pal-grid')) QUIZ.showPalette(true);
    else QUIZ.showPalette();
  },
  showPalette(refresh){
    if(!S.quiz || !S.quiz.qs) return;
    const marked = S.quiz.marked || new Set();
    const filter = QUIZ._palFilter || 'all';
    const counts = QUIZ._palCounts();
    const secs = Array.isArray(S.quiz.sections) ? S.quiz.sections : null;
    const isFree = !!(S.quiz.scope && S.quiz.scope.pageMode === 'free');
    const activeSec = (secs && !isFree) ? secs[S.quiz.sectionIdx || 0] : null;
    const matchesFilter = (x) => filter === 'all' ||
      (filter === 'unanswered' && !x.done) ||
      (filter === 'answered' && x.done) ||
      (filter === 'marked' && x.marked);
    const renderTile = (x) => {
      const m = x.marked, done = x.done;
      const bg = m ? 'var(--warning-soft)' : done ? 'var(--accent-soft)' : 'var(--bg-sunken)';
      const bd = m ? 'var(--warning)' : done ? 'var(--accent)' : 'var(--sep-strong)';
      const col = m ? 'var(--warning)' : done ? 'var(--accent)' : 'var(--ink-2)';
      const state = m ? 'marked for review' : done ? 'answered' : 'not answered';
      return `<button type="button" data-qi="${x.i}" data-on-click="QUIZ.goTo(${x.i})" aria-label="Question ${x.i+1}, ${state}" style="min-width:0;height:40px;border-radius:8px;border:1.5px solid ${bd};background:${bg};color:${col};font-weight:700;font-family:var(--mono);font-size:.8rem">${x.i+1}</button>`;
    };
    const entries = S.quiz.qs.map((q, i) => {
      const inSec = !activeSec || (i >= activeSec.start && i < activeSec.start + activeSec.count);
      const done = S.quiz.ans[i] !== null && S.quiz.ans[i] !== undefined;
      return { q, i, done, marked: marked.has(i), inSec };
    }).filter(x => x.inSec);
    const visible = entries.filter(matchesFilter);
    const gridHtml = (isFree && secs && secs.length)
      ? '<div id="pal-grid">' + secs.map((sec, si) => {
          const secEntries = entries.filter(x => x.i >= sec.start && x.i < sec.start + sec.count && matchesFilter(x));
          if (!secEntries.length) return '';
          const secAns = entries.filter(x => x.i >= sec.start && x.i < sec.start + sec.count && x.done).length;
          return `<div style="margin-bottom:var(--sp-3)">` +
            `<div class="t-cap mb2" style="display:flex;justify-content:space-between;align-items:center">` +
              `<b>${esc(sec.title)}</b>` +
              `<span class="mono">${secAns}/${sec.count}</span>` +
            `</div>` +
            `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:6px">${secEntries.map(renderTile).join('')}</div>` +
          `</div>`;
        }).join('') + '</div>'
      : `<div id="pal-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(44px,1fr));gap:6px">${visible.map(renderTile).join('')}</div>`;
    const tab = (key, label) =>
      `<button type="button" data-pal-filter="${key}" data-on-click="QUIZ.palFilter('${key}')" aria-pressed="${filter === key}" class="${filter === key ? 'active' : ''}">${label} <span class="n">${counts[key]}</span></button>`;
    const empty = visible.length ? '' : '<p class="empty" style="padding:var(--sp-3)">' +
      (filter === 'marked' ? 'No marked questions yet — flag a question on the paper to review it here.' :
       filter === 'unanswered' ? 'Everything is answered. Submit when you are ready.' :
       filter === 'answered' ? 'No answers yet. Tap an option on the paper to begin.' : 'No questions to show.') + '</p>';
    const secHead = activeSec
      ? `<p class="t-cap mb2"><b>${esc(activeSec.title)}</b> (Section ${(S.quiz.sectionIdx || 0) + 1} of ${secs.length})</p>`
      : '';
    const html = secHead +
      `<div class="chg-tabs" role="group" aria-label="Filter the question grid" style="margin-bottom:var(--sp-3)">` +
        tab('all', 'All') + tab('unanswered', 'Unanswered') + tab('marked', 'Marked') + tab('answered', 'Answered') +
      `</div>` +
      `<p class="t-foot mb3">${counts.answered} answered · ${counts.unanswered} blank · ${counts.marked} marked for review` +
        (filter === 'all' ? '' : ` · showing ${visible.length}`) + `</p>` +
      (visible.length ? gridHtml : empty);
    if(refresh){ const b = document.getElementById('mbody'); if(b) b.innerHTML = html; return; }
    openMod('Question grid', html);
  },
  goTo(i){
    closeMod();
    if(S.quiz) S.quiz.idx = i;
    const secs = Array.isArray(S.quiz.sections) ? S.quiz.sections : null;
    if (secs && S.quiz.scope && S.quiz.scope.pageMode === 'free') {
      const owner = secs.findIndex(s => i >= s.start && i < s.start + s.count);
      if (owner !== -1 && owner !== (S.quiz.sectionIdx || 0)) {
        QUIZ.switchPage(owner);
        if(S.quiz) S.quiz.idx = i;
      }
    }
    if (QUIZ._examFocus) QUIZ._applySectionVisibility();
    const el = document.getElementById('eqc-' + i);
    if(el && el.scrollIntoView) el.scrollIntoView({behavior:'smooth', block:'center'});
    if(typeof ROUGHPAD !== 'undefined' && ROUGHPAD.isOpen()) ROUGHPAD.syncQuestion(i);
  },

  _lastSnapAt: 0,
  _SNAPSHOT_SIZE_CEILING: 2 * 1024 * 1024,
  _snapshotExam(force){
    if(!S.quiz || !S.quiz.active || S.quiz.mode!=='exam' || !S.user) return;
    const now = Date.now();
    if(!force && (now - QUIZ._lastSnapAt) < 3000) return;
    QUIZ._lastSnapAt = now;
    const header = {
      username: S.user.username,
      ch: S.quiz.ch,
      ans: S.quiz.ans,
      left: S.quiz.left,
      /* Which question was on screen — resuming at question 1 loses the
         student's place even though every answer is kept. */
      idx: Math.max(0, Number(S.quiz.idx) || 0),
      scope: S.quiz.scope || null,
      sections: S.quiz.sections || null,
      sectionIdx: Number(S.quiz.sectionIdx) || 0,
      startedAt: S.quiz.startedAt || now,
      savedAt: now
    };
    const fullSnap = { ...header, qs: S.quiz.qs };
    let fullJson = null;
    try{ fullJson = JSON.stringify(fullSnap); }catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
    if(fullJson && fullJson.length < QUIZ._SNAPSHOT_SIZE_CEILING){
      _save(LS.EXAM_SNAP, fullSnap);
      return;
    }
    const liteQs = S.quiz.qs.map(q => { const { img, imgCaption, ...rest } = q; return rest; });
    _save(LS.EXAM_SNAP, { ...header, qs: liteQs });
  },
  _clearExamSnapshot(){
    localStorage.removeItem(LS.EXAM_SNAP);
    try { if (typeof NEXTUP !== 'undefined') NEXTUP.render(); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
    try { if (typeof RESUME_UI !== 'undefined') RESUME_UI.render(); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
  },

  /* Read-only summary of a saved exam, for Home's "Next up" card. Returns
     null when there is nothing worth resuming. */
  examSnapshot(){
    const snap = _load(LS.EXAM_SNAP, null);
    if(!snap || !S.user || snap.username !== S.user.username) return null;
    if(!Array.isArray(snap.qs) || !snap.qs.length) return null;
    const left = Math.max(0, (Number(snap.left) || 0) - Math.floor((Date.now() - (Number(snap.savedAt) || 0)) / 1000));
    if(left <= 0) return null;
    return {
      ch: snap.ch || 'Exam',
      answered: (snap.ans || []).filter(a => a !== null && a !== undefined).length,
      total: snap.qs.length,
      left,
      idx: Math.max(0, Math.min(Number(snap.idx) || 0, snap.qs.length - 1))
    };
  },

  checkResumableExam(){
    const snap = _load(LS.EXAM_SNAP, null);
    if(!snap || !S.user || snap.username !== S.user.username || !snap.qs || !snap.qs.length){
      if(snap) QUIZ._clearExamSnapshot();
      return;
    }
    if(snap.scope && snap.scope.weeklyId){
      const done = (typeof WEEKLY !== 'undefined' && WEEKLY.attempts && WEEKLY.attempts[snap.scope.weeklyId]);
      if(done){ QUIZ._clearExamSnapshot(); return; }
    }
    const elapsedSinceSave = Math.floor((Date.now() - snap.savedAt) / 1000);
    const adjustedLeft = snap.left - elapsedSinceSave;

    if(adjustedLeft <= 0){
      QUIZ._resumeSnapshot(snap, 0);
      toast(QUIZ_T('Your exam timer ran out while you were away — showing your results.'));
      QUIZ.submitExam();
      return;
    }

    const answered = snap.ans.filter(a=>a!==null).length;
    const modal = document.createElement('div');
    modal.id = 'exam-resume-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;z-index:10000;padding:1.5rem;backdrop-filter:blur(4px)';
    modal.innerHTML = `
      <div style="background:var(--c2);border:1px solid var(--bd);border-radius:var(--r3);padding:1.5rem;max-width:340px;width:100%;box-shadow:var(--sh3)" role="dialog" aria-modal="true">
        <div style="font-size:1.2rem;margin-bottom:.35rem"><i class="ph ph-note-pencil"></i></div>
        <div style="font-family:var(--fd);font-size:.92rem;font-weight:700;color:var(--t1);margin-bottom:.2rem">Unfinished exam found</div>
        <div style="font-size:.78rem;color:var(--t3);margin-bottom:1rem">${esc(snap.ch)} — ${answered}/${snap.qs.length} answered, ${fmt(adjustedLeft)} left on the clock. This was probably interrupted by a reload or a closed tab.</div>
        <div style="display:flex;gap:.4rem">
          <button type="button" id="exam-resume-btn" style="flex:1;padding:.62rem;background:linear-gradient(135deg,var(--amb2),var(--amb));border:none;border-radius:var(--r2);color:var(--on-accent);font-weight:700;font-size:.85rem;cursor:pointer;font-family:var(--ff)">▶️ Resume</button>
          <button type="button" id="exam-discard-btn" style="padding:.62rem .9rem;background:var(--b0);border:1px solid var(--b1);border-radius:var(--r2);color:var(--t2);font-size:.83rem;cursor:pointer;font-family:var(--ff)">Discard</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    const closeResume = ()=>{ modal.remove(); DIALOG.release(modal); };
    DIALOG.open(modal, { focus: '#exam-resume-btn', onEscape: closeResume });
    document.getElementById('exam-resume-btn').onclick = ()=>{
      closeResume();
      QUIZ._resumeSnapshot(snap, adjustedLeft);
    };
    document.getElementById('exam-discard-btn').onclick = async ()=>{
      const ok = await ASK.confirm({
        title: 'Discard this exam?',
        body:  'You\u2019ll lose ' + answered + '/' + snap.qs.length + ' answered question' + (answered !== 1 ? 's' : '') + '. This cannot be undone.',
        ok:    'Discard',
        danger: true
      });
      if(!ok) return;
      closeResume();
      QUIZ._clearExamSnapshot();
    };
  },
  _resumeSnapshot(snap, adjustedLeft){
    const sections = Array.isArray(snap.sections) ? snap.sections : null;
    const isFreePages = !!(snap.scope && snap.scope.pageMode === 'free');
    const sectionIdx = Math.max(0, Math.min(Number(snap.sectionIdx) || 0, sections ? sections.length - 1 : 0));
    const curSec = sections ? sections[sectionIdx] : null;
    const originalTotal = (curSec && !isFreePages)
      ? Math.round((curSec.mins || 10) * 60)
      : ((snap.scope && Number(snap.scope.timeLimitSec) > 0) ? Math.round(Number(snap.scope.timeLimitSec)) : (snap.qs.length * 90));
    const spentBeforeSnap = Math.max(0, originalTotal - (snap.left||0));
    const startedAt = snap.startedAt || (snap.savedAt - spentBeforeSnap*1000) || Date.now();
    if (curSec && !isFreePages) curSec.startedAt = Date.now() - Math.max(0, originalTotal - adjustedLeft) * 1000;
    S.quiz = {
      qs: snap.qs, ans: snap.ans, mode:'exam',
      idx: Math.max(0, Math.min(Number(snap.idx) || 0, snap.qs.length - 1)), timer:null, elapsed:0,
      left: adjustedLeft,
      examEndAt: Date.now() + adjustedLeft*1000,
      examTotal: originalTotal, warned: [],
      sections, sectionIdx,
      active:true, ch: snap.ch, skipped:new Set(), shown:new Set(),
      scope: snap.scope || null, startedAt,
      reviewOnly: false
    };
    if (typeof POMODORO !== 'undefined') POMODORO.pauseIfExam();
    document.getElementById('quiz-wrap').style.display='';
    document.querySelectorAll('.view').forEach(e=>e.classList.remove('on'));
    document.getElementById('fc-wrap').style.display='none';
    document.getElementById('ex-wrap').style.display='';
    document.getElementById('res-wrap').style.display='none';
    QUIZ._renderExam();
    QUIZ._startTimer();
    toast(QUIZ_T('Exam resumed'));
  },
    quit(){
    QUIZ._exitGuard(()=>{ UI._goRaw('home'); });
  },

  _exitGuard(afterQuit){
    if(document.getElementById('quiz-exit-modal')) return;
    const modal = document.createElement('div');
    modal.id = 'quiz-exit-modal';
    modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;z-index:10000;padding:1.5rem;backdrop-filter:blur(4px)';
    const isExam = S.quiz.mode === 'exam';
    const isReview = !!S.quiz.reviewOnly;
    const answered = S.quiz.ans.filter(a=>a!==null && a!==undefined).length;
    const total = S.quiz.qs.length;
    const isWeekly = !!(S.quiz.scope && S.quiz.scope.weeklyId);
    const isDaily10 = !!(S.quiz.scope && S.quiz.scope.daily10);
    const canResume = !isExam && !isReview && !isWeekly && !isDaily10 && answered > 0;
    const heading = isReview
      ? 'Exit review?'
      : (isWeekly && isExam ? 'Leave this weekly exam?' : canResume ? 'Leave and resume later?' : 'Leave this quiz?');
    const body = isReview
      ? `You're viewing your recorded results for ${esc(S.quiz.ch)}.`
      : isWeekly && isExam
        ? `You only get ONE attempt at this weekly set. Leaving now abandons your one shot — the exam window keeps running and you won't be able to start over. ${answered} of ${total} answered so far.`
        : (isExam ? answered+' of '+total+' answered'
          : canResume
            ? `You're on question ${S.quiz.idx+1} of ${total}. Your ${answered} answered question${answered === 1 ? '' : 's'} will be saved on this device — continue from Home whenever you're ready.`
            : `You're on question ${S.quiz.idx+1} of ${total}. Nothing is saved if you leave now.`);
    modal.innerHTML = `
      <div style="background:var(--c2);border:1px solid var(--bd);border-radius:var(--r3);padding:1.5rem;max-width:340px;width:100%;box-shadow:var(--sh3)" role="dialog" aria-modal="true">
        <div style="font-size:1.3rem;margin-bottom:.4rem"><i class="ph ph-warning"></i></div>
        <div style="font-family:var(--fd);font-size:.95rem;font-weight:700;color:var(--t1);margin-bottom:.3rem">${heading}</div>
        <div style="font-size:.76rem;color:var(--t3);margin-bottom:1.1rem">${body}</div>
        <div style="display:flex;flex-direction:column;gap:.45rem">
          ${isExam && !isReview ? '<button type="button" id="qem-finish" style="padding:.62rem;background:var(--ok-bg);border:1px solid var(--ok-bd);border-radius:var(--r2);color:var(--grn);font-weight:700;font-size:.83rem;cursor:pointer;font-family:var(--ff);text-align:left"><i class="ph ph-check-circle"></i> Submit & See Results — grade what I have answered so far</button>' : ''}
          ${canResume ? '<button type="button" id="qem-leave" style="padding:.62rem;background:var(--accent-soft);border:1px solid var(--accent-line);border-radius:var(--r2);color:var(--accent);font-weight:700;font-size:.83rem;cursor:pointer;font-family:var(--ff);text-align:left"><i class="ph ph-arrow-clockwise"></i> Leave & resume later</button>' : ''}
          <button type="button" id="qem-quit" style="padding:.62rem;background:var(--bad-bg);border:1px solid var(--bad-bd);border-radius:var(--r2);color:var(--ros);font-weight:700;font-size:.83rem;cursor:pointer;font-family:var(--ff);text-align:left"><i class="ph ph-door"></i> ${isReview ? 'Exit review' : canResume ? 'Discard this session' : 'Quit — discard this session'}</button>
          <button type="button" id="qem-cancel" style="padding:.62rem;background:var(--b0);border:1px solid var(--b1);border-radius:var(--r2);color:var(--t2);font-weight:600;font-size:.83rem;cursor:pointer;font-family:var(--ff);text-align:left">↩ Cancel — keep studying</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    const close = ()=>{ modal.remove(); DIALOG.release(modal); };
    /* Focus the safe choice (Cancel); Escape and Tab-trap keep it a real dialog. */
    DIALOG.open(modal, { focus: '#qem-cancel', onEscape: close });
    if(isExam && !isReview){
      document.getElementById('qem-finish').onclick = ()=>{ close(); QUIZ.submitExam(); };
    }
    if(canResume){
      document.getElementById('qem-leave').onclick = ()=>{
        try { if(typeof PRACTICE_RESUME !== 'undefined') PRACTICE_RESUME.snapshot(true); }
        catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
        close();
        QUIZ._stopTimer();
        S.quiz.active = false;
        document.getElementById('quiz-wrap').style.display = 'none';
        try { if(typeof RESUME_UI !== 'undefined') RESUME_UI.render(); }
        catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
        if(afterQuit) afterQuit();
      };
    }
    document.getElementById('qem-quit').onclick = ()=>{
      close();
      QUIZ._stopTimer();
      if(isExam && !isReview) QUIZ._clearExamSnapshot();
      if(typeof ROUGHPAD !== 'undefined') ROUGHPAD.reset();
      if(canResume){ try { if(typeof PRACTICE_RESUME !== 'undefined') PRACTICE_RESUME.clear(); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); } }
      S.quiz.active = false;
      document.getElementById('quiz-wrap').style.display = 'none';
      try { if(typeof RESUME_UI !== 'undefined') RESUME_UI.render(); }
      catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
      if(afterQuit) afterQuit();
    };
    document.getElementById('qem-cancel').onclick = close;
    modal.addEventListener('click', e=>{ if(e.target===modal) close(); });
  },

  _renderFlashcard(){
    const q = S.quiz.qs[S.quiz.idx];
    if(!q)return;
    if (navigator.vibrate) navigator.vibrate(5);
    try{
      document.getElementById('fc-chip').textContent = '⚡ ' + S.quiz.ch;
      document.getElementById('fc-ctr').textContent = `${S.quiz.idx+1}/${S.quiz.qs.length}`;
      document.getElementById('fc-pf').style.width = `${((S.quiz.idx)/S.quiz.qs.length)*100}%`;
      document.getElementById('fc-qn').textContent = 'Q'+(S.quiz.idx+1);
      (function(){
        const qnEl = document.getElementById('fc-qn');
        if (!qnEl || !qnEl.parentNode) return;
        let metaEl = document.getElementById('fc-meta');
        if (!metaEl) { metaEl = document.createElement('div'); metaEl.id = 'fc-meta'; qnEl.parentNode.insertAdjacentElement('afterend', metaEl); }
        metaEl.innerHTML = qMetaHtml(q);
      })();
      document.getElementById('fc-q').textContent = q.q;
      const fcImgWrap = document.getElementById('fc-img-wrap');
      const fcImg = document.getElementById('fc-img');
      if(q.img && fcImgWrap && fcImg){
        fcImgWrap.style.display = 'none';
        fcImg.alt = q.imgCaption || 'Question figure';
        fcImg.loading = 'eager';
        /* A learner on a slow or blocked network can re-fetch the figure
           without leaving the question. The cache-buster makes the retry a
           real request even after a failed or cached attempt. */
        let retry = document.getElementById('fc-img-retry');
        if(!retry){
          retry = document.createElement('button');
          retry.id = 'fc-img-retry';
          retry.type = 'button';
          retry.className = 'btn btn-quiet btn-sm';
          retry.style.cssText = 'margin:.35rem 0;display:none';
          retry.innerHTML = '<i class="ph ph-arrows-clockwise"></i> Load figure';
          if(fcImgWrap.parentNode) fcImgWrap.parentNode.insertBefore(retry, fcImgWrap.nextSibling);
        }
        retry.style.display = 'none';
        const stopTimer = () => { if(fcImg._retryTimer){ clearTimeout(fcImg._retryTimer); fcImg._retryTimer = null; } };
        const showRetry = () => {
          if(fcImgWrap) fcImgWrap.style.display = 'none';
          if(retry) retry.style.display = 'inline-flex';
          stopTimer();
        };
        retry.onclick = () => {
          if(retry) retry.style.display = 'none';
          if(fcImgWrap) fcImgWrap.style.display = 'none';
          fcImg.src = q.img + (q.img.indexOf('?') === -1 ? '?' : '&') + '_retry=' + Date.now();
        };
        fcImg.onload = () => { if(fcImgWrap) fcImgWrap.style.display = ''; if(retry) retry.style.display = 'none'; stopTimer(); };
        fcImg.onerror = showRetry;
        stopTimer();
        fcImg.src = q.img;
        if(fcImg.complete){
          if(fcImg.naturalWidth > 0){ fcImgWrap.style.display = ''; if(retry) retry.style.display = 'none'; }
          else showRetry();
        }
        if(!fcImg.complete || fcImg.naturalWidth === 0){
          fcImg._retryTimer = setTimeout(() => { if(!fcImg.complete || fcImg.naturalWidth === 0) showRetry(); }, 8000);
        }
      }
      else if(fcImgWrap){
        fcImgWrap.style.display = 'none';
        const staleRetry = document.getElementById('fc-img-retry');
        if(staleRetry) staleRetry.style.display = 'none';
      }

      const isStarred = REV.has('bk', q);
      const reviewControls = S.quiz.reviewOnly ? '' : `
        <button type="button" class="ib ${isStarred?'bk-on':''}" data-on-click="QUIZ._star()" title="Save this question" aria-label="Save this question" aria-pressed="${isStarred?'true':'false'}"><i class="ph ph-star"></i></button>
      `;
      const isWeeklyReview = !!(S.quiz.scope && S.quiz.scope.weeklyId && (S.quiz.reviewOnly || S.quiz.scope.weeklyReviewMode) && !S.quiz.scope.weeklyPracticeMissed);
      const wkMissedCount = isWeeklyReview
        ? S.quiz.qs.reduce((n, qq, idx) => {
            const aa = S.quiz.ans[idx];
            return n + (aa === null || aa === undefined || !isOk(aa, qq.correct) ? 1 : 0);
          }, 0)
        : 0;
      const weeklyMissedBtn = (isWeeklyReview && wkMissedCount > 0)
        ? `<button type="button" class="btn btn-sm btn-quiet" id="fc-wk-missed" data-on-click="QUIZ.practiceWeeklyMissed()"><i class="ph ph-target"></i> ${esc(QUIZ_T('Drill {n} missed', { n: wkMissedCount }))}</button>`
        : '';
      document.getElementById('fc-acts').innerHTML = `
        ${weeklyMissedBtn}
        ${reviewControls}
        <button type="button" class="ib" data-on-click="USER_REPORT.current()" title="Report an issue with this question" aria-label="Report an issue with this question"><i class="ph ph-warning-circle"></i></button>
        <button type="button" class="ib" data-on-click="OBJ_QNA.fromCurrent()" title="Open Objective Worked Q&amp;As for this question" aria-label="Open Objective Worked Q&amp;As for this question"><i class="ph ph-text-columns"></i></button>
        ${qSearchHtml(q)}
        ${S.quiz.reviewOnly ? '' : `<select class="sel-c" aria-label="Tag this question" style="font-size:.68rem;padding:.2rem .35rem;width:auto" data-on-change="QUIZ._tagCurrent(this.value)">
          <option value="">🏷 Tag…</option>
          ${BK_TAGS.map(t=>`<option value="${t}" ${REV.getTag(q)===t?'selected':''}>${t}</option>`).join('')}
        </select>`}
      `;

      const ansIdx = S.quiz.ans[S.quiz.idx];
      const answered = ansIdx !== null;
      const optsEl = document.getElementById('fc-opts');

      /* Momentum is visible but never blocks the next question. It fills only
         after two correct answers, so it reads as earned rather than noisy. */
      const runEl = document.getElementById('fc-run');
      if(runEl){
        const run = Number(S.quiz.run) || 0;
        const showRun = run >= 2 && !S.quiz.reviewOnly;
        runEl.hidden = !showRun;
        runEl.textContent = showRun ? '🔥 ' + run + ' in a row' : '';
      }
      QUIZ._paintFeedback();

      requestAnimationFrame(() => {
        optsEl.innerHTML = q.options.map((opt,i)=>{
          let cls='eo';
          let isSelected = false;
          if(answered){
            const isCorrect = isOk(i, q.correct);
            isSelected = i===ansIdx;
            if(isCorrect) cls += ' shc';
            else if(isSelected) cls += ' bad2';
          }
          const blocked = answered || S.quiz.reviewOnly;
          // Changed to <button type="button"> for better accessibility
          return `<button type="button" class="${cls}" aria-pressed="${isSelected}" aria-label="${String.fromCharCode(65+i)} ${esc(opt)} (option ${String.fromCharCode(65+i)})${isSelected?', selected':''}" data-on-click="${blocked?'':'QUIZ.fcAnswer('+i+')'}" data-on-keydown="!${blocked}&&ACT.enterOrSpace(event)&&QUIZ.fcAnswer(${i})" style="width:100%;text-align:left;font-family:inherit;background:inherit;border:inherit;color:inherit;padding:inherit;margin:inherit;display:flex;align-items:center;${blocked?'cursor:default;pointer-events:none':''}">
            <div class="ok">${String.fromCharCode(65+i)}</div> <div>${esc(opt)}</div>
          </button>`;
        }).join('');
      });

      const expl = document.getElementById('fc-expl');
      const fSlot = document.getElementById('fc-expl-formula');
      if(answered && q.explanation){ expl.textContent = q.explanation; expl.classList.add('show'); }
      else { expl.classList.remove('show'); expl.textContent=''; }
      if(fSlot){
        const chInfo = QUIZ._chapterInfo(q);
        const fMatch = (answered && typeof FORMULAS !== 'undefined' && FORMULAS.matchForQuestion)
          ? FORMULAS.matchForQuestion(q, chInfo && chInfo.label)
          : null;
        if(fMatch){
          fSlot.hidden = false;
          fSlot.innerHTML =
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openForCategory(\'' + escAttrJs(fMatch.cat) + '\')">' +
              '<i class="ph ph-function"></i> ' + esc(QUIZ_T('Open formula: {cat}', { cat: fMatch.cat })) +
            '</button>';
        } else {
          fSlot.hidden = true;
          fSlot.innerHTML = '';
        }
      }

      document.getElementById('fc-hint').textContent = S.quiz.reviewOnly
        ? 'Review mode — answers locked'
        : (answered ? 'Use Next →' : 'Tap an option to answer');
      document.getElementById('fc-prev').disabled = S.quiz.idx===0;
      document.getElementById('fc-next').textContent = S.quiz.reviewOnly
        ? (S.quiz.idx===S.quiz.qs.length-1 ? 'Exit Review' : 'Next →')
        : (S.quiz.idx===S.quiz.qs.length-1 ? 'Finish ✔' : 'Next →');

      QUIZ._updateFcCounts();
      const otherBlanks = S.quiz.ans.filter((a, i) => i !== S.quiz.idx && (a === null || a === undefined)).length;
      const unansweredBtn = document.getElementById('fc-unanswered');
      if(unansweredBtn){
        unansweredBtn.hidden = !!S.quiz.reviewOnly || otherBlanks === 0;
        const unansweredN = document.getElementById('fc-unanswered-n');
        if(unansweredN) unansweredN.textContent = String(otherBlanks);
        /* The button reads "<n> left", so its accessible name must carry that
           visible text too; it is set here because the count is dynamic. */
        unansweredBtn.setAttribute('aria-label', otherBlanks + ' left — jump to the next unanswered question');
      }

      try {
        const existing = document.getElementById('fc-hard');
        if (existing) existing.remove();
        if (typeof HARDQ !== 'undefined' && q && q.uid) {
          const hard = HARDQ.forUid(q.uid);
          if (hard >= 40) {
            const badge = document.createElement('span');
            badge.id = 'fc-hard';
            badge.className = 'ctag tr';
            badge.style.cssText = 'margin-left:.4rem';
            badge.innerHTML = '<i class="ph ph-warning"></i> ' + hard + '% of students miss this';
            const qn = document.getElementById('fc-qn');
            if (qn && qn.parentElement) qn.parentElement.appendChild(badge);
          }
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }

      renderMath(document.getElementById('fc-wrap'));
      if (typeof ROUGHPAD !== 'undefined' && ROUGHPAD.isOpen()) ROUGHPAD.syncQuestion(S.quiz.idx);

      try {
        if (typeof QNOTE !== 'undefined'){
          if (answered) QNOTE.render('fc-note', q);
          else { const b = document.getElementById('fc-note'); if (b) b.innerHTML = ''; }
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }

      try {
        if (typeof QHIST !== 'undefined') QHIST.render('fc-hist', q);
      } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }

      try {
        const wrap = document.getElementById('fc-similar');
        if (wrap){
          const wrong = S.quiz.ans[S.quiz.idx] !== null &&
                        S.quiz.ans[S.quiz.idx] !== undefined &&
                        !isOk(S.quiz.ans[S.quiz.idx], q.correct);
          if (wrong && !S.quiz.reviewOnly && S.quiz.scope && S.quiz.scope.fid){
            wrap.innerHTML =
              '<button type="button" class="qnote-add" style="border-color:var(--accent-line);color:var(--accent)" ' +
              'data-on-click="WRONGBY.practiceSimilar(\'' + escAttrJs(q.uid) + '\',\'' + escAttrJs(QKEY.of(q)) + '\')">' +
              '<i class="ph ph-target"></i> Practice 5 more like this' +
              '</button>';
          } else {
            wrap.innerHTML = '';
          }
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
    } catch(err){
      console.error('[QUIZ._renderFlashcard] question at idx', S.quiz.idx, 'failed to render:', err, q);
      toast(QUIZ_T('Skipped a malformed question'), 2000);
      if(S.quiz.idx < S.quiz.qs.length-1){ S.quiz.idx++; QUIZ._renderFlashcard(); }
      else QUIZ.fcFinish();
    }
  },
  _updateFcCounts(){
    let ok=0,bad=0,skip=0;
    S.quiz.ans.forEach((a,i)=>{
      if(a===null){ if(S.quiz.shown?.has(i)) skip++; return; }
      if(isOk(a, S.quiz.qs[i].correct)) ok++; else bad++;
    });
    document.getElementById('fc-ok').textContent=ok;
    document.getElementById('fc-bad').textContent=bad;
    document.getElementById('fc-skip').textContent=skip;
  },

  /* Results review used to be one long, wrong-first list. These filters keep
     the same cards but make a specific repair pass one tap away. */
  _reviewFilter: 'all',
  _reviewChapter: '',
  _reviewQuery: '',
  _reviewChapterNames: null,
  _chapterInfo(q){
    const fallback = { key: '__set__', label: (S.quiz && S.quiz.ch) || 'This set', lv: '', ch: '' };
    try{
      const fid = (typeof fidFromUid === 'function') ? fidFromUid(String((q && q.uid) || '')) : '';
      const ref = (fid && typeof chapterRef === 'function') ? chapterRef(fid) : null;
      const lv = (ref && ref.lv != null && ref.lv !== '') ? ref.lv : (q && q.lv != null ? q.lv : '');
      const ch = (ref && ref.ch != null && ref.ch !== '') ? ref.ch : (q && q.ch != null ? q.ch : '');
      if(lv === '' && ch === '') return fallback;
      let label = (ch !== '' ? String(ch) : '') || String(lv) || 'Other';
      if(typeof ChapterData !== 'undefined' && ChapterData.chapterName && lv !== '' && ch !== ''){
        label = ChapterData.chapterName(lv, ch) || label;
      }
      return { key: String(lv) + ':' + String(ch), label, lv, ch };
    }catch(e){ return fallback; }
  },
  _renderReviewChapters(){
    const row = document.getElementById('res-chapter-row');
    const sel = document.getElementById('res-chapter-filter');
    if(!row || !sel || !S.quiz || !Array.isArray(S.quiz.qs)) return;
    const chapters = new Map();
    S.quiz.qs.forEach(q => {
      const info = QUIZ._chapterInfo(q);
      const entry = chapters.get(info.key) || { key: info.key, label: info.label, n: 0 };
      entry.n++;
      chapters.set(info.key, entry);
    });
    QUIZ._reviewChapterNames = chapters;
    if(chapters.size <= 1){
      QUIZ._reviewChapter = '';
      row.hidden = true;
      sel.innerHTML = '';
      return;
    }
    if(QUIZ._reviewChapter && !chapters.has(QUIZ._reviewChapter)) QUIZ._reviewChapter = '';
    sel.innerHTML =
      '<option value="">All chapters (' + S.quiz.qs.length + ')</option>' +
      Array.from(chapters.values()).map(c =>
        '<option value="' + esc(c.key) + '">' + esc(c.label) + ' (' + c.n + ')</option>'
      ).join('');
    sel.value = QUIZ._reviewChapter;
    row.hidden = false;
  },
  _renderReviewFilters(){
    const box = document.getElementById('res-filters');
    if(!box || !S.quiz || !Array.isArray(S.quiz.qs)) return;
    const counts = { all: 0, wrong: 0, skipped: 0, confident: 0, marked: 0 };
    const conf = S.quiz.conf || {};
    const marked = S.quiz.marked instanceof Set ? S.quiz.marked : new Set();
    S.quiz.qs.forEach((q, i) => {
      const a = S.quiz.ans[i];
      counts.all++;
      if(marked.has(i)) counts.marked++;
      if(a === null || a === undefined) counts.skipped++;
      else if(!isOk(a, q.correct)){
        counts.wrong++;
        if(conf[i] === 'sure') counts.confident++;
      }
    });
    const items = [
      ['all', 'All', counts.all],
      ['wrong', 'Wrong', counts.wrong],
      ['skipped', 'Skipped', counts.skipped]
    ];
    if(counts.marked) items.push(['marked', 'Marked', counts.marked]);
    if(counts.confident) items.push(['confident', 'Confident misses', counts.confident]);
    const current = QUIZ._reviewFilter || 'all';
    box.innerHTML = items.map(([key, label, n]) =>
      `<button type="button" data-review-filter="${key}" data-on-click="QUIZ.filterReview('${key}')" aria-pressed="${current === key}" class="${current === key ? 'active' : ''}">${label} <span class="n">${n}</span></button>`
    ).join('');
    box.hidden = false;
  },
  _renderResultMap(){
    const box = document.getElementById('res-palette');
    if(!box || !S.quiz || !Array.isArray(S.quiz.qs)) return;
    const marked = S.quiz.marked instanceof Set ? S.quiz.marked : new Set();
    let right = 0, wrong = 0, skipped = 0, flags = 0;
    const tiles = S.quiz.qs.map((q, i) => {
      const a = S.quiz.ans[i];
      const st = (a === null || a === undefined) ? 'skipped' : (isOk(a, q.correct) ? 'correct' : 'wrong');
      if(st === 'correct') right++; else if(st === 'wrong') wrong++; else skipped++;
      const m = marked.has(i);
      if(m) flags++;
      return '<button type="button" class="res-map-tile is-' + st + (m ? ' is-flagged' : '') + '" data-map-qi="' + i + '" data-map-state="' + st + '" data-on-click="QUIZ.reviewJump(' + i + ')" aria-label="Question ' + (i + 1) + ', ' + st + (m ? ', marked for review' : '') + '" title="Question ' + (i + 1) + ': ' + st + (m ? ' · marked' : '') + '">' + (i + 1) + (m ? '<i class="ph ph-flag res-map-flag" aria-hidden="true"></i>' : '') + '</button>';
    }).join('');
    box.hidden = false;
    box.innerHTML =
      '<div class="res-map-hd"><span class="t-cap"><b>' + esc(QUIZ_T('Question map')) + '</b> · ' + esc(QUIZ_T('tap a number to open it')) + '</span>' +
        '<span class="res-map-legend">' +
          '<span><i class="is-correct"></i>' + right + ' ' + esc(QUIZ_T('right')) + '</span>' +
          '<span><i class="is-wrong"></i>' + wrong + ' ' + esc(QUIZ_T('wrong')) + '</span>' +
          '<span><i class="is-skipped"></i>' + skipped + ' ' + esc(QUIZ_T('skipped')) + '</span>' +
          (flags ? '<span><i class="is-flagged"></i>' + flags + ' ' + esc(QUIZ_T('marked')) + '</span>' : '') +
        '</span></div>' +
      '<div class="res-map-grid">' + tiles + '</div>';
  },
  reviewJump(i){
    if(!S.quiz || !Array.isArray(S.quiz.qs) || !S.quiz.qs[i]) return;
    QUIZ._reviewChapter = '';
    const chSel = document.getElementById('res-chapter-filter');
    if(chSel) chSel.value = '';
    QUIZ._reviewQuery = '';
    const qInp = document.getElementById('res-review-search');
    if(qInp) qInp.value = '';
    QUIZ.filterReview('all');
    const card = document.querySelector('#res-review .qcard[data-qi="' + i + '"]');
    if(card && typeof card.scrollIntoView === 'function'){
      requestAnimationFrame(() => card.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  },
  filterReviewChapter(val){
    QUIZ._reviewChapter = String(val || '');
    const sel = document.getElementById('res-chapter-filter');
    if(sel && sel.value !== QUIZ._reviewChapter) sel.value = QUIZ._reviewChapter;
    QUIZ.filterReview(QUIZ._reviewFilter || 'all');
  },
  filterReviewSearch(val){
    QUIZ._reviewQuery = String(val || '').trim().toLowerCase();
    QUIZ.filterReview(QUIZ._reviewFilter || 'all');
  },
  focusResultTopic(key){
    const k = String(key || '');
    if(QUIZ._reviewChapterNames && QUIZ._reviewChapterNames.size > 1 && QUIZ._reviewChapterNames.has(k)){
      QUIZ.filterReviewChapter(k);
    } else {
      QUIZ.filterReview('wrong');
    }
    const target = document.getElementById('res-search-row') || document.getElementById('res-review');
    if(target && typeof target.scrollIntoView === 'function'){
      requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  },
  drillResultTopic(key){
    if(!S.quiz || !Array.isArray(S.quiz.qs)) return;
    if(S.quiz.scope && S.quiz.scope.weeklyId){ toast(QUIZ_T('Weekly sets are one attempt only')); return; }
    const want = String(key || '');
    const allInTopic = [];
    const missedInTopic = [];
    let topicLabel = (S.quiz && S.quiz.ch) || 'Topic';
    let lv = '', ch = '';
    S.quiz.qs.forEach((q, i) => {
      const info = QUIZ._chapterInfo(q);
      if(want && info.key !== want) return;
      topicLabel = info.label || topicLabel;
      lv = info.lv || lv;
      ch = info.ch || ch;
      allInTopic.push(q);
      const a = S.quiz.ans[i];
      if(a === null || a === undefined || !isOk(a, q.correct)) missedInTopic.push(q);
    });
    const pool = missedInTopic.length ? missedInTopic : allInTopic;
    if(!pool.length){ toast(QUIZ_T('No weak topic needs drilling in this result.')); return; }
    const scope = { lv, ch, sessionKind: 'drill' };
    QUIZ.startWith(pool, 'flashcard', topicLabel + ' (Drill)', scope);
  },
  _topicBuckets(){
    const qs = (S.quiz && Array.isArray(S.quiz.qs)) ? S.quiz.qs : [];
    const ans = (S.quiz && Array.isArray(S.quiz.ans)) ? S.quiz.ans : [];
    const map = new Map();
    qs.forEach((q, i) => {
      const info = QUIZ._chapterInfo(q);
      let b = map.get(info.key);
      if(!b){
        b = { key: info.key, label: info.label, lv: info.lv, ch: info.ch, total: 0, correct: 0, wrong: 0, skipped: 0, missedCount: 0 };
        map.set(info.key, b);
      }
      b.total++;
      const a = ans[i];
      if(a === null || a === undefined){ b.skipped++; b.missedCount++; }
      else if(isOk(a, q.correct)) b.correct++;
      else { b.wrong++; b.missedCount++; }
    });
    return Array.from(map.values()).map(b => {
      const accuracy = b.total ? Math.round((b.correct / b.total) * 100) : 0;
      const net = +(b.correct - b.wrong * 0.2).toFixed(1);
      return Object.assign(b, { accuracy, net });
    }).sort((a, b) => (a.accuracy - b.accuracy) || (b.missedCount - a.missedCount));
  },
  _renderTopicAnalytics(){
    const prev = document.getElementById('res-topic-analytics');
    if(prev) prev.remove();
    const qs = (S.quiz && Array.isArray(S.quiz.qs)) ? S.quiz.qs : [];
    if(qs.length < 3) return;
    const buckets = QUIZ._topicBuckets();
    if(!buckets.length) return;
    const isWeekly = !!(S.quiz.scope && S.quiz.scope.weeklyId);
    const weakest = !isWeekly ? (buckets.find(b => b.missedCount > 0 && b.accuracy < 75) || buckets.find(b => b.missedCount > 0) || null) : null;
    const multiTopic = buckets.length > 1;
    const rowsHtml = buckets.map(b => {
      const tier = b.accuracy >= 75 ? 'ok' : b.accuracy >= 45 ? 'mid' : 'low';
      const tierLbl = b.accuracy >= 75 ? '✓ Solid' : b.accuracy >= 45 ? '~ Fair' : '! Focus';
      const actBtns =
        (multiTopic
          ? '<button type="button" class="btn btn-xs btn-quiet" data-on-click="QUIZ.focusResultTopic(\'' + escAttrJs(b.key) + '\')"><i class="ph ph-funnel"></i> Filter</button>'
          : '') +
        (!isWeekly && b.missedCount > 0
          ? '<button type="button" class="btn btn-xs btn-quiet" data-on-click="QUIZ.drillResultTopic(\'' + escAttrJs(b.key) + '\')"><i class="ph ph-target"></i> Drill ' + b.missedCount + '</button>'
          : '');
      return '<div class="res-topic-row">' +
        '<div class="res-topic-top">' +
          '<span class="res-topic-name">' + esc(b.label) + '</span>' +
          '<span class="res-topic-meta">' +
            '<span class="res-topic-tier is-' + tier + '">' + esc(tierLbl) + '</span>' +
            '<span class="res-topic-pct num">' + b.accuracy + '%</span>' +
          '</span>' +
        '</div>' +
        '<div class="res-topic-bar" aria-hidden="true"><i class="is-' + tier + '" style="width:' + Math.max(2, b.accuracy) + '%"></i></div>' +
        '<div class="res-topic-foot">' +
          '<span class="t-cap num">' + b.correct + ' right · ' + b.wrong + ' wrong · ' + b.skipped + ' blank · Net ' + b.net.toFixed(1) + '</span>' +
          (actBtns ? '<span class="res-topic-acts">' + actBtns + '</span>' : '') +
        '</div>' +
      '</div>';
    }).join('');
    const card = document.createElement('section');
    card.id = 'res-topic-analytics';
    card.className = 'card-alt res-topic-card';
    card.innerHTML =
      '<div class="res-topic-hd">' +
        '<h3 class="t-t3"><i class="ph ph-chart-bar-horizontal"></i> ' + esc(QUIZ_T('Topic analytics')) + '</h3>' +
        (weakest
          ? '<button type="button" class="btn btn-sm btn-solid" data-on-click="QUIZ.drillResultTopic(\'' + escAttrJs(weakest.key) + '\')"><i class="ph ph-target"></i> ' + esc(QUIZ_T('Drill weak topic')) + '</button>'
          : '') +
      '</div>' +
      '<div class="res-topic-list">' + rowsHtml + '</div>';
    const reviewHeading = document.querySelector('#res-wrap > .card > h3.t-t3');
    if(reviewHeading && reviewHeading.parentNode) reviewHeading.parentNode.insertBefore(card, reviewHeading);
  },
  filterReview(mode){
    if(!S.quiz || !Array.isArray(S.quiz.qs)) return;
    const filter = mode || 'all';
    const chapter = QUIZ._reviewChapter || '';
    const query = QUIZ._reviewQuery || '';
    const box = document.getElementById('res-review');
    if(!box) return;
    QUIZ._reviewFilter = filter;
    let visible = 0;
    Array.from(box.children).forEach(card => {
      const i = Number(card.dataset && card.dataset.qi);
      if(!Number.isFinite(i) || !S.quiz.qs[i]) return;
      const q = S.quiz.qs[i];
      const a = S.quiz.ans[i];
      const state = (a === null || a === undefined) ? 'skipped' : (isOk(a, q.correct) ? 'correct' : 'wrong');
      const conf = S.quiz.conf && S.quiz.conf[i];
      const marked = S.quiz.marked instanceof Set && S.quiz.marked.has(i);
      const inChapter = !chapter || card.dataset.chapter === chapter;
      let matchQuery = true;
      if(query){
        const hay = [q.q, ...(q.options || []), q.explanation, q.pqn, q.qid].filter(Boolean).join(' ').toLowerCase();
        matchQuery = hay.indexOf(query) !== -1;
      }
      const show = inChapter && matchQuery && (filter === 'all' || filter === state || (filter === 'marked' && marked) || (filter === 'confident' && state === 'wrong' && conf === 'sure'));
      card.hidden = !show;
      if(show) visible++;
    });
    document.querySelectorAll('#res-filters [data-review-filter]').forEach(btn => {
      const on = btn.getAttribute('data-review-filter') === filter;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if((filter === 'marked' || chapter) && visible && !query){
      const first = box.querySelector('.qcard:not([hidden])');
      if(first && typeof first.scrollIntoView === 'function'){
        requestAnimationFrame(() => first.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      }
    }
    const note = document.getElementById('res-chapter-note');
    if(note){
      const chapterName = chapter && QUIZ._reviewChapterNames && QUIZ._reviewChapterNames.get(chapter);
      note.textContent = chapterName
        ? visible + ' of ' + S.quiz.qs.length + ' in ' + chapterName.label
        : visible + ' of ' + S.quiz.qs.length + ' shown';
    }
    const empty = document.getElementById('res-filter-empty');
    if(empty){
      empty.hidden = visible > 0;
      const wanted = filter === 'confident' ? 'confident misses'
        : filter === 'marked' ? 'marked questions'
        : filter === 'wrong' ? 'wrong answers'
        : filter === 'skipped' ? 'skipped questions'
        : 'questions';
      const chapterName = chapter && QUIZ._reviewChapterNames && QUIZ._reviewChapterNames.get(chapter);
      empty.textContent = query
        ? 'No matching ' + wanted + ' for “' + QUIZ._reviewQuery + '”.'
        : chapterName
          ? 'No ' + wanted + ' in ' + chapterName.label + '.'
          : filter === 'confident'
            ? 'No confident misses in this set — your “sure” answers held up.'
            : filter === 'marked'
              ? 'No questions were marked for review in this set.'
              : filter === 'wrong'
                ? 'No wrong answers in this set.'
                : filter === 'skipped'
                  ? 'You answered every question.'
                  : 'No questions to show.';
    }
  },
  /* A compact, evidence-based read on whether the learner's confidence
     matched reality. It is computed from this session only; no extra storage
     is written per question. */
  _calibration(){
    const qs = (S.quiz && Array.isArray(S.quiz.qs)) ? S.quiz.qs : [];
    const ans = (S.quiz && Array.isArray(S.quiz.ans)) ? S.quiz.ans : [];
    const conf = (S.quiz && S.quiz.conf && typeof S.quiz.conf === 'object') ? S.quiz.conf : {};
    const out = {
      tagged: 0, sure: 0, sureCorrect: 0,
      unsure: 0, unsureCorrect: 0,
      guessed: 0, guessedCorrect: 0,
      confidentMisses: [], luckyGuesses: []
    };
    qs.forEach((q, i) => {
      const a = ans[i];
      if (a === null || a === undefined) return;
      const level = conf[i];
      if (level !== 'sure' && level !== 'unsure' && level !== 'guess') return;
      const ok = isOk(a, q.correct);
      out.tagged++;
      if (level === 'sure') {
        out.sure++;
        if (ok) out.sureCorrect++; else out.confidentMisses.push(q);
      } else if (level === 'unsure') {
        out.unsure++;
        if (ok) out.unsureCorrect++;
      } else {
        out.guessed++;
        if (ok) { out.guessedCorrect++; out.luckyGuesses.push(q); }
      }
    });
    out.surePct = out.sure ? Math.round((out.sureCorrect / out.sure) * 100) : null;
    return out;
  },

  /* Feedback adapts to the confidence the learner reported. Wrong-but-sure is
     the highest-value error because it is already encoded; right-but-guessed is
     fragile knowledge that needs another retrieval attempt. */
  _paintFeedback(){
    if(!S.quiz) return;
    const el = document.getElementById('fc-feedback');
    if(!el) return;
    const q = S.quiz.qs[S.quiz.idx];
    const ansIdx = S.quiz.ans[S.quiz.idx];
    const answered = ansIdx !== null && ansIdx !== undefined;
    if(!q || !answered || S.quiz.reviewOnly){
      el.hidden = true; el.textContent = ''; el.className = 'fc-feedback'; return;
    }
    const correct = isOk(ansIdx, q.correct);
    const run = Number(S.quiz.run) || 0;
    const conf = S.quiz.conf && S.quiz.conf[S.quiz.idx];
    let text;
    if(correct){
      text = run >= 2 ? 'Correct — ' + run + ' in a row. Keep the rhythm.' : 'Correct. Nicely done.';
      if(conf === 'guess') text += ' You guessed this one, so review it soon.';
      else if(conf === 'unsure') text += ' You were unsure — worth another pass.';
    } else if(conf === 'sure'){
      text = 'You were sure, but missed it. That is a misconception worth fixing — read why below.';
    } else if(conf === 'unsure'){
      text = 'Not quite. You were unsure — read why below, then try it again soon.';
    } else if(conf === 'guess'){
      text = 'Not quite — and this was a guess. Slow down and read the explanation.';
    } else {
      text = 'Not quite. The correct option is highlighted — read why below.';
    }
    el.hidden = false;
    el.className = 'fc-feedback ' + (correct ? 'ok' : 'bad');
    el.textContent = text;
  },

  fcAnswer(i){
    if(S.quiz.reviewOnly) return;
    if(S.quiz.ans[S.quiz.idx]!==null)return;
    if (navigator.vibrate) navigator.vibrate(10);
    S.quiz.ans[S.quiz.idx]=i;
    const q=S.quiz.qs[S.quiz.idx];
    const correct=isOk(i,q.correct);
    if(correct){
      S.quiz.run = (Number(S.quiz.run) || 0) + 1;
      S.quiz.bestRun = Math.max(Number(S.quiz.bestRun) || 0, S.quiz.run);
      PROG.noteRun(S.quiz.run);
      PROG.track(true); REV.trackAnswer(q, true);
    } else {
      S.quiz.run = 0;
      PROG.track(false); REV.trackAnswer(q, false);
    }
    if (typeof ACCESS_GATE !== 'undefined' && ACCESS_GATE.isTrial()) ACCESS_GATE.recordMcq(1);
    QUIZ._renderFlashcard();
  },
  fcNav(dir){
    if(!S.quiz.reviewOnly){
      if(!S.quiz.shown) S.quiz.shown=new Set();
      S.quiz.shown.add(S.quiz.idx);
    }
    const next = S.quiz.idx+dir;
    if(next<0)return;
    if(next>=S.quiz.qs.length){ QUIZ.fcFinish(); return; }
    S.quiz.idx=next;
    
    const qcard = document.querySelector('.qcard');
    if (qcard) qcard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    
    QUIZ._renderFlashcard();
  },
  fcNextUnanswered(){
    if(!S.quiz || !Array.isArray(S.quiz.qs)) return;
    const n = S.quiz.qs.length, start = S.quiz.idx;
    if(!S.quiz.shown) S.quiz.shown = new Set();
    for(let step = 1; step <= n; step++){
      const i = (start + step) % n;
      if(i === start) continue;
      const a = S.quiz.ans[i];
      if(a !== null && a !== undefined) continue;
      S.quiz.shown.add(start);
      S.quiz.idx = i;
      const qcard = document.querySelector('.qcard');
      if(qcard) qcard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      QUIZ._renderFlashcard();
      try { if(typeof PRACTICE_RESUME !== 'undefined') PRACTICE_RESUME.snapshot(true); }
      catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
      return;
    }
    if(typeof toast === 'function') toast(QUIZ_T('No other unanswered questions — finish this one or move on.'));
  },
  _star(){
    if(S.quiz.reviewOnly) return;
    const q=S.quiz.qs[S.quiz.idx];
    const added = REV.toggle('bk', q);
    QUIZ._renderFlashcard();
    if(added && typeof toastUndo === 'function'){
      toastUndo('⭐ Saved', function(){ REV.toggle('bk', q); QUIZ._renderFlashcard(); });
    }
  },
  
  _tagCurrent(tag){
    if(S.quiz.reviewOnly) return;
    const q=S.quiz.qs[S.quiz.idx];
    if(!q) return;
    REV.setTag(q, tag, q);
    QUIZ._renderFlashcard();
  },
  fcFinish(){
    QUIZ._stopTimer();
    if(typeof POMODORO !== 'undefined') POMODORO.pauseIfExam();
    S.quiz.active=false;
    if(S.quiz.reviewOnly){
      document.getElementById('quiz-wrap').style.display = 'none';
      UI._goRaw('home');
      return;
    }
    STREAK.markToday();
    QUIZ._showResults();
  },

  _renderSectionStrip(){
    const slot = document.getElementById('ex-sec-slot');
    const foot = document.getElementById('ex-page-footer');
    const secs = Array.isArray(S.quiz.sections) ? S.quiz.sections : null;
    if(!secs || !secs.length){
      if(slot) slot.innerHTML = '';
      if(foot) foot.innerHTML = '';
      return;
    }
    const idx = S.quiz.sectionIdx || 0;
    const cur = secs[idx];
    const hasNext = idx < secs.length - 1;
    const isFree = !!(S.quiz.scope && S.quiz.scope.pageMode === 'free');
    const pageIcon = key => key === 'gk' ? 'ph-globe-hemisphere-east' : key === 'iq' ? 'ph-brain' : 'ph-buildings';
    if(slot){
      if(isFree){
        slot.innerHTML =
          '<div class="ex-sec-strip ex-page-strip">' +
            '<div class="ex-page-tabs" role="tablist" aria-label="Paper pages">' +
              secs.map((s, si) => {
                let done = 0;
                for(let i = s.start; i < s.start + s.count; i++){
                  if(S.quiz.ans[i] !== null && S.quiz.ans[i] !== undefined) done++;
                }
                const on = si === idx;
                return '<button type="button" role="tab" aria-selected="' + on + '" class="ex-page-tab' + (on ? ' is-active' : '') + (done === s.count ? ' is-done' : '') + '" data-on-click="QUIZ.switchPage(' + si + ')">' +
                  '<i class="ph ' + pageIcon(s.key) + '" aria-hidden="true"></i>' +
                  '<span>' + esc(s.title) + '</span>' +
                  '<span class="ex-page-cnt mono">' + done + '/' + s.count + '</span>' +
                '</button>';
              }).join('') +
            '</div>' +
          '</div>';
      } else {
        slot.innerHTML =
          '<div class="ex-sec-strip">' +
            '<div class="ex-sec-steps">' +
              secs.map((s, si) => {
                const st = si < idx ? 'is-done' : si === idx ? 'is-active' : 'is-locked';
                const icon = si < idx ? 'ph-check-circle' : si === idx ? 'ph-timer' : 'ph-lock-simple';
                return '<div class="ex-sec-step ' + st + '">' +
                  '<i class="ph ' + icon + '" aria-hidden="true"></i>' +
                  '<span>' + esc(s.title) + ' (' + s.count + 'Q)</span>' +
                '</div>';
              }).join('') +
            '</div>' +
            (hasNext
              ? '<button type="button" class="btn btn-sm btn-solid" data-on-click="QUIZ.nextSection(false)">' + esc(QUIZ_T('Finish section')) + ' <i class="ph ph-arrow-right"></i></button>'
              : '') +
          '</div>';
      }
    }
    if(foot){
      if(isFree){
        foot.innerHTML =
          '<div class="ex-page-pager">' +
            '<button type="button" class="btn btn-quiet" data-on-click="QUIZ.switchPage(' + (idx - 1) + ')"' + (idx <= 0 ? ' disabled' : '') + '>' +
              '<i class="ph ph-arrow-left"></i> Previous page' +
            '</button>' +
            '<span class="ex-page-pos mono">Page ' + (idx + 1) + ' of ' + secs.length + ' · ' + esc(cur ? cur.title : '') + '</span>' +
            (hasNext
              ? '<button type="button" class="btn btn-solid" data-on-click="QUIZ.switchPage(' + (idx + 1) + ')">Next page <i class="ph ph-arrow-right"></i></button>'
              : '<button type="button" class="btn btn-solid" data-on-click="QUIZ.submitExam()"><i class="ph ph-check-circle"></i> Submit paper</button>') +
          '</div>';
      } else {
        foot.innerHTML = '';
      }
    }
    const chip = document.getElementById('ex-chip');
    if(chip && cur) chip.textContent = cur.title + ' — ' + S.quiz.ch;
  },

  switchPage(idx){
    const secs = Array.isArray(S.quiz.sections) ? S.quiz.sections : null;
    if(!secs || !secs.length) return;
    const next = Math.max(0, Math.min(Number(idx) || 0, secs.length - 1));
    if(S.quiz.sectionIdx === next) return;
    S.quiz.sectionIdx = next;
    S.quiz.idx = secs[next].start;
    QUIZ._renderSectionStrip();
    QUIZ._applySectionVisibility();
    QUIZ._updateSkippedNav();
    QUIZ._snapshotExam();
    const wrap = document.getElementById('ex-wrap');
    if(wrap && typeof wrap.scrollIntoView === 'function') wrap.scrollIntoView({ behavior:'smooth', block:'start' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
    QUIZ._announce(secs[next].title);
  },

  _applySectionVisibility(){
    const vis = QUIZ._sectionEligibleIndices();
    const visSet = new Set(vis);
    let focusIdx = -1;
    if (QUIZ._examFocus && vis.length) {
      const raw = Number(S.quiz && S.quiz.idx);
      focusIdx = (Number.isFinite(raw) && visSet.has(raw)) ? raw : vis[0];
      if (S.quiz) S.quiz.idx = focusIdx;
    }
    document.querySelectorAll('#ex-qs .eqc').forEach(card => {
      const qi = parseInt(String(card.id || '').replace('eqc-', ''), 10);
      card.hidden = focusIdx !== -1 ? (qi !== focusIdx) : (visSet.size ? !visSet.has(qi) : false);
    });
    QUIZ._syncExamFocusUi();
  },

  async nextSection(auto){
    const secs = Array.isArray(S.quiz.sections) ? S.quiz.sections : null;
    if(!secs) return;
    const idx = S.quiz.sectionIdx || 0;
    if(idx >= secs.length - 1) return;
    const cur = secs[idx];

    if(!auto){
      let unanswered = 0;
      for(let i = cur.start; i < cur.start + cur.count; i++){
        if(S.quiz.ans[i] === null || S.quiz.ans[i] === undefined) unanswered++;
      }
      const ok = await ASK.confirm({
        title: QUIZ_T('Lock this section and move on?'),
        body: unanswered
          ? QUIZ_T('{n} questions in {name} are still unanswered. Locked sections cannot be reopened.', { n: unanswered, name: cur.title })
          : QUIZ_T('Move to the next section now? Locked sections cannot be reopened.'),
        ok: QUIZ_T('Next section')
      });
      if(!ok) return;
    }

    const totalSec = Math.round((cur.mins || 10) * 60);
    cur.spentSec = auto ? totalSec : Math.max(1, totalSec - (Number(S.quiz.left) || 0));
    cur.completed = true;

    S.quiz.sectionIdx = idx + 1;
    const nextSec = secs[S.quiz.sectionIdx];
    nextSec.startedAt = Date.now();
    const nextSecTime = Math.max(60, Math.round((nextSec.mins || 10) * 60));
    S.quiz.left = nextSecTime;
    S.quiz.examTotal = nextSecTime;
    S.quiz.examEndAt = Date.now() + nextSecTime * 1000;
    S.quiz.warned = [];

    QUIZ._renderSectionStrip();
    QUIZ._applySectionVisibility();
    QUIZ._updateSkippedNav();
    QUIZ._snapshotExam(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    toast(QUIZ_T(auto ? 'Time up for {prev} — started {next}.' : 'Started {next}.', { prev: cur.title, next: nextSec.title }));
    QUIZ._announce(nextSec.title);
  },

  _syncNegBtn(){
    const btn = document.getElementById('ex-neg-btn');
    if(!btn || !S.quiz) return;
    const sc = S.quiz.scope || {};
    const forced = !!(sc.weeklyId || sc.loksewaMock || sc.hourlySprint);
    btn.hidden = forced || S.quiz.mode !== 'exam';
    const on = !!sc.simulateNegative;
    btn.classList.toggle('is-on', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.innerHTML = '<i class="ph ph-percent"></i> ' + (on ? '−0.2 ON' : '−0.2 Sim');
    const note = document.getElementById('ex-neg-note');
    if(note){
      const active = forced || on;
      note.hidden = !active || S.quiz.mode !== 'exam';
      note.textContent = forced ? '−0.2 marking applies' : '−0.2 sim ON';
      note.title = 'Each wrong answer costs 0.2 marks. Blank answers cost 0.';
    }
  },
  toggleNegSim(){
    if(!S.quiz || S.quiz.mode !== 'exam') return;
    S.quiz.scope = Object.assign({}, S.quiz.scope || {}, { simulateNegative: !(S.quiz.scope && S.quiz.scope.simulateNegative) });
    const on = !!S.quiz.scope.simulateNegative;
    try { localStorage.setItem('abhyas_sim_neg', on ? '1' : '0'); } catch (e) { /* storage optional */ }
    QUIZ._syncNegBtn();
    QUIZ.toggleToolsMenu(false);
    toast(QUIZ_T(on ? 'Loksewa −0.2 negative marking enabled for this exam.' : 'Negative marking simulation turned off.'));
  },
  toggleToolsMenu(force){
    const pop = document.getElementById('ex-tools-pop');
    const btn = document.getElementById('ex-tools-btn');
    if(!pop || !btn) return;
    const open = (typeof force === 'boolean') ? force : pop.hidden;
    pop.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    btn.classList.toggle('is-on', open);
  },
  openExamRef(){
    QUIZ.toggleToolsMenu(false);
    if(S.quiz && S.quiz.scope && S.quiz.scope.weeklyId){
      toast(QUIZ_T('Reference formulas are locked during weekly exams.'));
      return;
    }
    if(typeof FORMULAS !== 'undefined') FORMULAS.open();
  },
  _renderExam(){
    document.getElementById('ex-chip').textContent = '📝 ' + S.quiz.ch;
    document.getElementById('ex-tmr').textContent = fmt(S.quiz.left);
    QUIZ._syncNegBtn();
    QUIZ._renderSectionStrip();
    const el = document.getElementById('ex-qs');

    requestAnimationFrame(() => {
      el.innerHTML = S.quiz.qs.map((q,qi)=>{
        const savedAns = S.quiz.ans[qi];
        return `
        <div class="eqc${savedAns!==null?' answered':''}" id="eqc-${qi}">
                     <div class="qm"><span class="qn mono">Q${qi+1}</span><span style="display:inline-flex;gap:.3rem;align-items:center"><button type="button" class="ib mark-btn${S.quiz.marked && S.quiz.marked.has(qi) ? ' fl-on' : ''}" data-on-click="QUIZ.toggleMark(${qi})" title="Mark for review" aria-label="Mark question ${qi+1} for review"><i class="ph ph-flag"></i></button>${qReportHtml(q, `USER_REPORT.exam(${qi})`, `Report an issue with question ${qi+1}`)}${qSearchHtml(q)}</span></div>
          ${qMetaHtml(q)}
           <div class="qt" style="font-size:.85rem">${esc(q.q)}</div>
          ${qImgHtml(q)}
          ${q.options.map((opt,oi)=>{
            const sel = savedAns===oi;
            return `<button type="button" class="eo${sel?' sel':''}" aria-pressed="${sel}" aria-label="Option ${String.fromCharCode(65+oi)}: ${esc(opt)}" data-on-click="QUIZ.exAnswer(${qi},${oi})" data-on-keydown="ACT.enterOrSpace(event)&&QUIZ.exAnswer(${qi},${oi})" id="eo-${qi}-${oi}" style="width:100%;text-align:left;font-family:inherit;background:inherit;border:inherit;color:inherit;padding:inherit;margin:inherit;display:flex;align-items:center;">
              <div class="ok">${String.fromCharCode(65+oi)}</div><div>${esc(opt)}</div>
            </button>`;
          }).join('')}
          <button type="button" class="ex-clear" id="ex-clear-${qi}" data-on-click="QUIZ.clearAnswer(${qi})" aria-label="Clear response for question ${qi+1}"${savedAns===null||savedAns===undefined?' hidden':''}><i class="ph ph-eraser"></i> Clear response</button>
        </div>
      `}).join('');
      QUIZ._applySectionVisibility();
      renderMath(el);
      wireQImgRetries(el);
      const answeredCount = S.quiz.ans.filter(a=>a!==null).length;
      document.getElementById('ex-ctr').textContent = `${answeredCount}/${S.quiz.qs.length}`;
      document.getElementById('ex-ans').textContent = answeredCount;
      document.getElementById('ex-pf').style.width = `${(answeredCount/S.quiz.qs.length)*100}%`;
      QUIZ._updateSkippedNav();
    });
  },
  exAnswer(qi, oi){
    if(!S.quiz.active)return;
    S.quiz.idx = qi;
    if (navigator.vibrate) navigator.vibrate(5);
    const next = (S.quiz.ans[qi] === oi) ? null : oi;
    S.quiz.ans[qi] = next;
    const card = document.getElementById(`eqc-${qi}`);
    if(!card) return;
    card.querySelectorAll('.eo').forEach((e,i)=>{
      const sel = next !== null && i===next;
      e.classList.toggle('sel', sel);
      e.setAttribute('aria-pressed', String(sel));
    });
    card.classList.toggle('answered', next !== null);
    const clr = document.getElementById(`ex-clear-${qi}`);
    if(clr) clr.hidden = (next === null);
    QUIZ._refreshExamCounts();
    QUIZ._snapshotExam();
    QUIZ._updateSkippedNav();
    if(document.getElementById('pal-grid')) QUIZ.showPalette(true);
    if(typeof ROUGHPAD !== 'undefined' && ROUGHPAD.isOpen()) ROUGHPAD.syncQuestion(qi);
  },
  clearAnswer(qi){
    if(!S.quiz || !S.quiz.active || S.quiz.mode !== 'exam') return;
    if(S.quiz.ans[qi] === null || S.quiz.ans[qi] === undefined) return;
    const cur = S.quiz.ans[qi];
    QUIZ.exAnswer(qi, cur);
  },
  _refreshExamCounts(){
    const answered = S.quiz.ans.filter(a=>a!==null && a!==undefined).length;
    const ctr = document.getElementById('ex-ctr'); if(ctr) ctr.textContent = `${answered}/${S.quiz.qs.length}`;
    const an = document.getElementById('ex-ans'); if(an) an.textContent = answered;
    const pf = document.getElementById('ex-pf'); if(pf) pf.style.width = `${(answered/S.quiz.qs.length)*100}%`;
    if(S.quiz.scope && S.quiz.scope.pageMode === 'free' && Array.isArray(S.quiz.sections)) QUIZ._renderSectionStrip();
  },
  _updateSkippedNav(){
    const btn = document.getElementById('ex-skip-nav');
    if(!btn) return;
    const skippedCount = S.quiz.ans.filter(a=>a===null).length;
    btn.style.display = skippedCount ? '' : 'none';
    const countEl = document.getElementById('ex-skip-count');
    if(countEl) countEl.textContent = skippedCount;
  },
  jumpToUnanswered(){
    if(!S.quiz || !S.quiz.qs) return;
    const idxs = QUIZ._sectionEligibleIndices();
    if (!idxs.length) return;
    const curIdx = QUIZ._exCurrent();
    let startPos = Math.max(0, idxs.indexOf(curIdx) + 1);
    if (!QUIZ._examFocus) {
      const cards = Array.from(document.querySelectorAll('#ex-qs .eqc')).filter(c => !c.hidden);
      const viewTop = window.scrollY + 80;
      startPos = 0;
      for(let i=0;i<cards.length;i++){ if(cards[i].offsetTop > viewTop){ startPos = i; break; } }
    }
    for(let step=0; step<idxs.length; step++){
      const idx = idxs[(startPos + step) % idxs.length];
      if(S.quiz.ans[idx] === null || S.quiz.ans[idx] === undefined){
        QUIZ._exGo(idx);
        return;
      }
    }
    if(S.quiz.scope && S.quiz.scope.pageMode === 'free'){
      const firstBlank = S.quiz.ans.findIndex(a => a === null || a === undefined);
      if(firstBlank !== -1){ QUIZ.goTo(firstBlank); return; }
    }
    toast(QUIZ_T('Nothing left unanswered'));
  },
  async submitExam(){
    if (!S.quiz.active) return;
    if (S.quiz._submitting) return;
    S.quiz._submitting = true;
    try {
      const unanswered = S.quiz.ans.filter(a => a === null).length;
      const isWeekly = !!(S.quiz.scope && S.quiz.scope.weeklyId);

      if (isWeekly) {
        const ok = await ASK.confirm({
          title: 'Submit your weekly set?',
          body: 'You only get ONE attempt at this weekly set. After you submit you can only review your answers. ' +
                (unanswered > 0 ? unanswered + ' question' + (unanswered === 1 ? '' : 's') + ' still unanswered.' : 'Every question is answered.'),
          ok: 'Submit paper',
          danger: true
        });
        if (!ok) return;
      } else if (unanswered > 0 && S.quiz.left > 0) {
        const ok = await ASK.confirm({
          title: 'Submit with blanks?',
          body: unanswered + ' question' + (unanswered === 1 ? '' : 's') + ' left unanswered. Submit anyway?',
          ok: 'Submit'
        });
        if (!ok) return;
      }

      const isFreePages = !!(S.quiz.scope && S.quiz.scope.pageMode === 'free');
      if(!isFreePages && Array.isArray(S.quiz.sections) && S.quiz.sections[S.quiz.sectionIdx || 0]){
        const curSec = S.quiz.sections[S.quiz.sectionIdx || 0];
        if (!curSec.completed) {
          const totalSec = Math.round((curSec.mins || 10) * 60);
          curSec.spentSec = Math.max(1, totalSec - (Number(S.quiz.left) || 0));
          curSec.completed = true;
        }
      }
      QUIZ._stopTimer();
      QUIZ._clearExamSnapshot();
      S.quiz.active = false;
      STREAK.markToday();
      S.quiz.qs.forEach((q, qi) => {
        document.querySelectorAll(`#eqc-${qi} .eo`).forEach((e, oi2) => {
          e.style.pointerEvents = 'none';
          const correct = isOk(oi2, q.correct);
          if (correct) e.classList.add('shc');
          else if (oi2 === S.quiz.ans[qi]) e.classList.add('bad2');
        });
        if (S.quiz.ans[qi] === null) return;
        const correctPick = isOk(S.quiz.ans[qi], q.correct);
        PROG.track(correctPick);
        REV.trackAnswer(q, correctPick, { conf: (S.quiz.conf && S.quiz.conf[qi]) || '' });
      });
      if (!S.quiz.reviewOnly && typeof ACCESS_GATE !== 'undefined' && ACCESS_GATE.isTrial()) {
        const answeredN = (S.quiz.ans || []).filter(a => a !== null && a !== undefined).length;
        if (answeredN) ACCESS_GATE.recordMcq(answeredN);
      }
      QUIZ._showResults();
    } finally {
      S.quiz._submitting = false;
    }
  },

  retryWrong(){
    if(S.quiz.scope && S.quiz.scope.weeklyId){ toast(QUIZ_T('Weekly sets are one attempt only')); return; }
    const wrongIdx = S.quiz.qs.map((q,i)=>({q,i})).filter(({q,i}) => {
      const a = S.quiz.ans[i];
      return a !== null && a !== undefined && !isOk(a, q.correct);
    });
    if(!wrongIdx.length){
      const anySkipped = S.quiz.qs.some((q, i) => S.quiz.ans[i] === null || S.quiz.ans[i] === undefined);
      toast(QUIZ_T(anySkipped ? 'No wrong answers — practise the skipped questions below.' : 'Nothing to retry — all correct!'));
      if(!anySkipped) UI.go('home');
      return;
    }
    QUIZ.startWith(wrongIdx.map(x=>x.q), 'flashcard', S.quiz.ch + ' (Wrong only)');
  },

  retrySkipped(){
    if(!S.quiz || !Array.isArray(S.quiz.qs)) return;
    if(S.quiz.scope && S.quiz.scope.weeklyId){ toast(QUIZ_T('Weekly sets are one attempt only')); return; }
    const skipped = S.quiz.qs.filter((q, i) => S.quiz.ans[i] === null || S.quiz.ans[i] === undefined);
    if(!skipped.length){ toast(QUIZ_T('You answered every question in this set.')); return; }
    QUIZ.startWith(skipped, 'flashcard', S.quiz.ch + ' (Skipped)');
  },

  practiceMissed(){
    if(!S.quiz || !Array.isArray(S.quiz.qs) || !S.quiz.qs.length) return;
    const scope = S.quiz.scope || {};
    if(scope.weeklyId) return QUIZ.practiceWeeklyMissed();
    const ans = Array.isArray(S.quiz.ans) ? S.quiz.ans : [];
    const missedQs = S.quiz.qs.filter((q, i) => {
      const a = ans[i];
      return a === null || a === undefined || !isOk(a, q.correct);
    });
    if(!missedQs.length){ toast(QUIZ_T('Nothing missed — clean score!')); return; }
    QUIZ.startWith(missedQs, 'flashcard', (S.quiz.ch || 'Quiz') + ' (Missed)');
  },

  practiceWeeklyMissed(){
    const scope = S.quiz && S.quiz.scope;
    if(!scope || !scope.weeklyId){ toast(QUIZ_T('This is not a weekly result.')); return; }
    const saved = (typeof WEEKLY !== 'undefined' && WEEKLY._missedPaper) ? WEEKLY._missedPaper({ id: scope.weeklyId }) : null;
    if (saved && typeof WEEKLY.practiceMissedById === 'function') {
      WEEKLY.practiceMissedById(scope.weeklyId);
      return;
    }
    if (Array.isArray(S.quiz.qs) && S.quiz.qs.length) {
      const ans = Array.isArray(S.quiz.ans) ? S.quiz.ans : [];
      const missedQs = S.quiz.qs.filter((q, i) => ans[i] === null || ans[i] === undefined || !isOk(ans[i], q.correct));
      if (!missedQs.length) { toast(QUIZ_T('Nothing missed in this attempt — a clean paper.')); return; }
      const title = (scope.weeklyTitle || S.quiz.ch || 'Weekly test') + ' — Practice missed';
      QUIZ._doStart(missedQs, 'flashcard', title, false, {
        weeklyTitle: scope.weeklyTitle || S.quiz.ch || '',
        weeklyPracticeMissed: true
      });
      return;
    }
    if(typeof WEEKLY === 'undefined' || !WEEKLY.practiceMissedById){ toast(QUIZ_T('Weekly practice is unavailable.')); return; }
    WEEKLY.practiceMissedById(scope.weeklyId);
  },

  retryMarked(){
    if(!S.quiz || !Array.isArray(S.quiz.qs)) return;
    if(S.quiz.scope && S.quiz.scope.weeklyId){ toast(QUIZ_T('Weekly sets are one attempt only')); return; }
    const marked = (S.quiz.marked instanceof Set) ? S.quiz.marked : new Set();
    const qs = Array.from(marked).sort((a, b) => a - b).map(i => S.quiz.qs[i]).filter(Boolean);
    if(!qs.length){ toast(QUIZ_T('No questions were marked for review in this set.')); return; }
    QUIZ.startWith(qs, 'flashcard', S.quiz.ch + ' (Marked)');
  },

  practiceAgain(){
    if(!S.quiz || !Array.isArray(S.quiz.qs) || !S.quiz.qs.length) return;
    if(S.quiz.reviewOnly){ toast(QUIZ_T('This is a recorded review.')); return; }
    if(S.quiz.scope && S.quiz.scope.weeklyId){ toast(QUIZ_T('Weekly sets are one attempt only')); return; }
    const qs = S.quiz.qs.slice();
    const scope = S.quiz.scope ? Object.assign({}, S.quiz.scope) : null;
    if(scope){ delete scope.weeklyRetake; delete scope.weeklyAttempt; }
    QUIZ._doStart(qs, 'flashcard', S.quiz.ch || 'Practice', true, scope);
  },

  reviewConfidentMisses(){ QUIZ._reviewCalibration('confidentMisses', 'Confident misses'); },
  reviewGuesses(){ QUIZ._reviewCalibration('luckyGuesses', 'Lucky guesses'); },
  _reviewCalibration(key, label){
    if(!S.quiz || !Array.isArray(S.quiz.qs)) return;
    if(S.quiz.reviewOnly){ toast(QUIZ_T('This is a recorded review.')); return; }
    if(S.quiz.scope && S.quiz.scope.weeklyId){ toast(QUIZ_T('Weekly sets are one attempt only')); return; }
    const cal = QUIZ._calibration();
    const list = Array.isArray(cal[key]) ? cal[key].slice() : [];
    if(!list.length){ toast(QUIZ_T('Nothing to review from this session.')); return; }
    QUIZ.startWith(list, 'flashcard', (S.quiz.ch || 'Practice') + ' (' + label + ')');
  },

  /* Which group each question belongs to, for the marks-by-group table and for
     the session record. A question that carries its own lv/ch (the day's paper
     does, because its file is not in the chapter tree) uses them first; older
     sets are looked up from the uid. */
  _groupItems(){
    return (S.quiz && Array.isArray(S.quiz.qs) ? S.quiz.qs : []).map((q, i) => {
      let lv = (q && q.lv) || null, ch = (q && q.ch) || null;
      if (!lv) {
        try {
          const fid = (typeof fidFromUid === 'function') ? fidFromUid(String(q.uid || '')) : '';
          const ref = (typeof chapterRef === 'function') ? chapterRef(fid) : null;
          if (ref) { lv = ref.lv; ch = ref.ch; }
        } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
      }
      const a = S.quiz.ans[i];
      return { lv, ch, state: (a === null || a === undefined) ? 'skipped' : (isOk(a, q.correct) ? 'correct' : 'wrong') };
    });
  },

  _showResults(){
    document.getElementById('fc-wrap').style.display='none';
    document.getElementById('ex-wrap').style.display='none';
    document.getElementById('res-wrap').style.display='';
    /* Say, in words, whether this result is safely uploaded or only on the device. */
    try { if (typeof PSYNC !== 'undefined') PSYNC.renderResultBadge(); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
    const isWeekly = !!(S.quiz.scope && S.quiz.scope.weeklyId);
    const isLoksewa = isLoksewaFormat(S.quiz.scope);
    const againBtn = document.getElementById('res-again');
    if(againBtn) againBtn.hidden = isWeekly || !!S.quiz.reviewOnly;
    /* Counting and negative marking live in scorePaper (js/core/loksewa.js),
       which is unit-tested without a DOM. Blank answers are skipped, not wrong. */
    const sc = scorePaper(S.quiz.ans, S.quiz.qs, S.quiz.scope);
    const total = sc.total, correct = sc.correct, wrong = sc.wrong, skipped = sc.skipped;
    const pct = sc.pct;
    const cal = QUIZ._calibration();
    const oldCal = document.getElementById('res-calibration');
    if(oldCal) oldCal.remove();

    /* Compare with what came before this session, not with itself. The recap
       below turns a finished set into a small moment of progress. */
    const priorSessions = (Array.isArray(S.prog && S.prog.sessions) ? S.prog.sessions : [])
      .filter(s => s && Number(s.total) > 0);
    const previousSession = priorSessions[0] || null;
    const priorChapterBest = priorSessions
      .filter(s => s.chapter === S.quiz.ch && s.mode === S.quiz.mode)
      .reduce((best, s) => best === null ? (Number(s.pct) || 0) : Math.max(best, Number(s.pct) || 0), null);
    const longestRun = (() => {
      let best = 0, run = 0;
      (S.quiz.qs || []).forEach((q, i) => {
        const a = S.quiz.ans[i];
        if (a === null || a === undefined) return;
        if (isOk(a, q.correct)) { run++; if (run > best) best = run; }
        else run = 0;
      });
      return best;
    })();
    const priorRunBest = Number(S.quiz.bestRunBefore) || 0;
    const newRunBest = longestRun > priorRunBest;
    const newChapterBest = priorChapterBest !== null && pct > priorChapterBest;
    const practiceRetake = !!(S.quiz.scope && S.quiz.scope.weeklyRetake);
    if (longestRun > 0) PROG.noteRun(longestRun);

    document.getElementById('res-ring').style.setProperty('--p', pct+'%');
    document.getElementById('res-pct').textContent = pct+'%';
    document.getElementById('res-chap').textContent = S.quiz.ch;
    const grade = pct>=90?'🏆 Outstanding!':pct>=75?'🎯 Great job!':pct>=50?'👍 Keep practicing':'📚 Needs more review';
    document.getElementById('res-grade').textContent = grade;
    let negEl = document.getElementById('res-neg');
    if(!negEl){
      negEl = document.createElement('div');
      negEl.id = 'res-neg';
      negEl.className = 't-foot';
      negEl.style.marginTop = '.3rem';
      document.getElementById('res-grade').after(negEl);
    }
    if (isLoksewa){
      const lk = sc.loksewa || loksewaScore(correct, wrong, total);
      const score = lk.score;
      const pctLok = lk.pct;
      const verdict = lk.passed
        ? '<span style="color:var(--success);font-weight:700">above the usual 40% cut-off</span>'
        : '<span style="color:var(--danger);font-weight:700">below the usual 40% cut-off</span>';
      /* An exam-day rehearsal shows what negative marking actually cost, not just
         the scheme: "+1 / -0.2" says nothing about 17 wrong answers. */
      const deduction = (Number(wrong) || 0) * LOKSEWA_NEGATIVE;
      const showCost = !!(S.quiz.scope && (S.quiz.scope.examDay || S.quiz.scope.simulateNegative || S.quiz.scope.loksewaMock || S.quiz.scope.weeklyId || S.quiz.mode === 'exam'));
      const examBit = showCost
        ? '<br><span class="t-cap" id="res-deduction">' +
            esc(QUIZ_T('Negative marking cost you {n} marks.', { n: deduction.toFixed(1) })) + ' ' +
            esc(QUIZ_T('({w} wrong, {s} blank)', { w: wrong, s: skipped })) +
          '</span>'
        : '';
      negEl.innerHTML =
        'Loksewa score: <b class="mono">' + score.toFixed(1) + ' / ' + total + '</b> (<span class="mono">' + pctLok + '%</span>) \u2014 ' + verdict +
        '<br><span class="t-cap">+1 correct \u00b7 \u22120.2 wrong \u00b7 0 skipped</span>' +
        examBit;
      negEl.style.fontSize = 'var(--fs-foot)';
      negEl.style.lineHeight = '1.55';
      negEl.style.textAlign = 'center';
    } else if (S.quiz.mode === 'exam' && total > 0) {
      const sim = loksewaScore(correct, wrong, total);
      const ded = (Number(wrong) || 0) * LOKSEWA_NEGATIVE;
      negEl.innerHTML = '<span class="t-cap">' +
        esc(QUIZ_T('Loksewa −0.2 simulation: {s} / {t} ({p}%)', { s: sim.score.toFixed(1), t: total, p: Math.max(0, sim.pct) })) +
        '</span>' +
        (ded > 0 ? '<br><span class="t-cap" id="res-deduction">' +
          esc(QUIZ_T('Negative marking cost you {n} marks.', { n: ded.toFixed(1) })) + ' ' +
          esc(QUIZ_T('({w} wrong, {s} blank)', { w: wrong, s: skipped })) + '</span>' : '');
      negEl.style.textAlign = 'center';
      negEl.style.fontSize = 'var(--fs-foot)';
      negEl.style.lineHeight = '1.55';
    } else {
      negEl.textContent = '';
    }

    const elapsedSec = S.quiz.startedAt
      ? Math.min(3*60*60, Math.round((Date.now() - S.quiz.startedAt) / 1000))
      : 0;
    const recapBits = [];
    if(elapsedSec > 0) recapBits.push({ icon: 'ph-clock', text: fmt(elapsedSec) });
    if(elapsedSec > 0 && total > 0) recapBits.push({ icon: 'ph-gauge', text: '~' + Math.round(elapsedSec / total) + 's per question' });
    if(longestRun >= 2) recapBits.push({
      icon: 'ph-fire',
      text: newRunBest ? 'New best run: ' + longestRun : 'Best run: ' + longestRun,
      cls: newRunBest ? 'best' : ''
    });
    if(previousSession){
      const delta = pct - (Number(previousSession.pct) || 0);
      if(Math.abs(delta) >= 1) recapBits.push({
        icon: delta > 0 ? 'ph-trend-up' : 'ph-trend-down',
        text: (delta > 0 ? '+' : '−') + Math.abs(delta) + '% vs last session',
        cls: delta > 0 ? 'up' : 'down'
      });
    }
    if(newChapterBest) recapBits.push({ icon: 'ph-medal', text: 'New best for this chapter', cls: 'best' });
    else if(priorChapterBest !== null) recapBits.push({ icon: 'ph-medal', text: 'Chapter best: ' + priorChapterBest + '%' });
    if(cal.sure >= 2) recapBits.push({
      icon: 'ph-target',
      text: 'Sure answers: ' + cal.sureCorrect + '/' + cal.sure + ' right',
      cls: cal.sureCorrect === cal.sure ? 'up' : 'down'
    });
    if(isWeekly && typeof WEEKLY !== 'undefined' && typeof WEEKLY.peerPercentile === 'function'){
      const wSet = (WEEKLY.sets || []).find(x => x && x.id === S.quiz.scope.weeklyId) || null;
      const peer = WEEKLY.peerPercentile(wSet, { total, correct, skipped, pct });
      if(peer){
        recapBits.push({
          icon: 'ph-chart-line-up',
          text: (peer.estimated ? '~' : '') + peer.percentile + 'th percentile' + (peer.rank && peer.total ? ' · #' + peer.rank + '/' + peer.total : ''),
          cls: peer.percentile >= 70 ? 'up' : peer.percentile < 40 ? 'down' : ''
        });
      }
    }

    let recapEl = document.getElementById('res-recap');
    if(!recapEl){
      recapEl = document.createElement('div');
      recapEl.id = 'res-recap';
      recapEl.className = 'res-recap';
    }
    if(recapBits.length){
      recapEl.innerHTML = recapBits.map(b =>
        '<span class="res-recap-i' + (b.cls ? ' ' + b.cls : '') + '"><i class="ph ' + b.icon + '"></i> ' + esc(b.text) + '</span>'
      ).join('');
      recapEl.hidden = false;
      const anchor = (negEl && negEl.parentNode) ? negEl : document.getElementById('res-grade');
      if(anchor && anchor.parentNode) anchor.after(recapEl);
    } else {
      recapEl.hidden = true;
      recapEl.remove();
    }
    if(newChapterBest && !practiceRetake){
      toast(QUIZ_T('New best on {ch} — {pct}%', { ch: S.quiz.ch, pct }), 3200);
    }

    document.getElementById('res-stats').innerHTML = `
      <div class="sc"><div class="sv tcy">${total}</div><div class="stat-lbl">Total</div></div>
      <div class="sc"><div class="sv tc2">${correct}</div><div class="stat-lbl">Correct</div></div>
      <div class="sc"><div class="sv tb2">${wrong}</div><div class="stat-lbl">Wrong</div></div>
      <div class="sc"><div class="sv ta2">${skipped}</div><div class="stat-lbl">Skipped</div></div>
    `;

    /* Calibration is the bridge between “I know it” and actually knowing it.
       Only show it when the learner gave enough confidence signals, so the
       panel never nags someone who skipped that step. */
    const confidentMisses = cal.confidentMisses.length;
    const luckyGuesses = cal.guessedCorrect;
    if(!isWeekly && (confidentMisses || luckyGuesses >= 2)){
      const lines = [];
      if(confidentMisses) lines.push('<b>' + confidentMisses + ' confident miss' + (confidentMisses === 1 ? '' : 'es') + '</b> — you felt sure and got ' + (confidentMisses === 1 ? 'it' : 'them') + ' wrong. This is the highest-value thing to fix.');
      if(luckyGuesses) lines.push('<b>' + luckyGuesses + ' lucky guess' + (luckyGuesses === 1 ? '' : 'es') + '</b> — correct, but not yet secure.');
      const action = confidentMisses ? 'QUIZ.reviewConfidentMisses()' : 'QUIZ.reviewGuesses()';
      const actionText = confidentMisses
        ? 'Review ' + confidentMisses + ' confident miss' + (confidentMisses === 1 ? '' : 'es')
        : 'Review ' + luckyGuesses + ' lucky guesses';
      const calBox = document.createElement('div');
      calBox.id = 'res-calibration';
      calBox.innerHTML =
        '<div class="banner banner-warning" style="align-items:flex-start;margin:0 0 var(--sp-4)">' +
          '<i class="ph ph-target"></i>' +
          '<div style="flex:1"><div style="font-weight:700">Confidence check</div>' +
            '<div class="t-foot" style="line-height:1.55;margin-top:.2rem">' + lines.join('<br>') + '</div>' +
            '<button type="button" class="btn btn-sm btn-quiet" style="margin-top:var(--sp-2)" data-on-click="' + action + '">' +
              '<i class="ph ph-warning-circle"></i> ' + actionText +
            '</button>' +
          '</div>' +
        '</div>';
      const statsEl = document.getElementById('res-stats');
      if(statsEl && statsEl.parentNode) statsEl.parentNode.insertBefore(calBox, statsEl.nextSibling);
    }

    try {
      const oldSec = document.getElementById('res-sections');
      if (oldSec) oldSec.remove();
      if (Array.isArray(S.quiz.sections) && S.quiz.sections.length) {
        const isFreePages = !!(S.quiz.scope && S.quiz.scope.pageMode === 'free');
        const sRows = S.quiz.sections.map(sec => {
          let scCor = 0, scWr = 0, scSk = 0;
          for (let i = sec.start; i < sec.start + sec.count; i++) {
            const q = S.quiz.qs[i], a = S.quiz.ans[i];
            if (!q) continue;
            if (a === null || a === undefined) scSk++;
            else if (isOk(a, q.correct)) scCor++;
            else scWr++;
          }
          const acc = sec.count ? Math.round((scCor / sec.count) * 100) : 0;
          const net = (scCor - scWr * 0.2).toFixed(1) + ' / ' + sec.count;
          const timeUsed = sec.spentSec ? fmt(sec.spentSec) : '00:00';
          return '<tr>' +
            '<td>' + esc(sec.title) + '</td>' +
            '<td class="num" style="text-align:center">' + sec.count + '</td>' +
            '<td class="num" style="text-align:center;color:var(--success)">' + scCor + '</td>' +
            '<td class="num" style="text-align:center;color:var(--danger)">' + scWr + '</td>' +
            '<td class="num" style="text-align:center">' + scSk + '</td>' +
            '<td class="num" style="text-align:center">' + (isFreePages ? esc(net) : timeUsed) + '</td>' +
            '<td class="num" style="text-align:right;font-weight:700">' + acc + '%</td>' +
          '</tr>';
        }).join('');
        const secEl = document.createElement('div');
        secEl.id = 'res-sections';
        secEl.innerHTML =
          '<h3 class="t-t3" style="margin:var(--sp-4) 0 var(--sp-2)"><i class="ph ph-exam"></i> ' + esc(QUIZ_T(isFreePages ? 'Page breakdown' : 'Section performance')) + '</h3>' +
          '<div class="table-wrap" style="margin-bottom:var(--sp-3)"><table>' +
            '<thead><tr><th>' + (isFreePages ? 'Page' : 'Section') + '</th><th style="text-align:center">Q</th><th style="text-align:center">Right</th><th style="text-align:center">Wrong</th><th style="text-align:center">Blank</th><th style="text-align:center">' + (isFreePages ? 'Net mark' : 'Time') + '</th><th style="text-align:right">Accuracy</th></tr></thead>' +
            '<tbody>' + sRows + '</tbody>' +
          '</table></div>';
        const stats = document.getElementById('res-stats');
        if (stats && stats.parentNode) stats.parentNode.insertBefore(secEl, stats.nextSibling);
      }

      const oldBlock = document.querySelector('#view-results .chapter-breakdown, .chapter-breakdown');
      if (oldBlock) oldBlock.remove();
      if (isLoksewa) {
        const groups = {};
        (S.quiz.qs || []).forEach((q, i) => {
          let label = 'Other';
          try {
            if (typeof fidFromUid === 'function' && typeof ChapterData !== 'undefined') {
              const fid = fidFromUid(String(q.uid || ''));
              const ref = chapterRef(fid);
              if (ref) label = ChapterData.chapterName(ref.lv, ref.ch) || 'Other';
            }
          } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
          const g = groups[label] || (groups[label] = { label, correct: 0, wrong: 0, skipped: 0, total: 0 });
          const a = S.quiz.ans[i];
          g.total++;
          if (a === null || a === undefined) g.skipped++;
          else if (isOk(a, q.correct)) g.correct++;
          else g.wrong++;
        });

        const rows = Object.values(groups).map(g => {
          const score = g.correct - g.wrong * 0.2;
          const pct = g.total ? Math.round((score / g.total) * 100) : 0;
          return Object.assign({}, g, { score, pct });
        }).sort((a, b) => a.pct - b.pct);

        const rowsHtml = rows.map(r => {
          const cls = r.pct >= 60 ? 'color:var(--success)'
                    : r.pct >= 40 ? 'color:var(--accent)'
                    : 'color:var(--danger)';
          return '<tr>' +
            '<td>' + esc(r.label) + '</td>' +
            '<td class="num" style="text-align:center">' + r.total + '</td>' +
            '<td class="num" style="text-align:center;color:var(--success)">' + r.correct + '</td>' +
            '<td class="num" style="text-align:center;color:var(--danger)">' + r.wrong + '</td>' +
            '<td class="num" style="text-align:center">' + r.skipped + '</td>' +
            '<td class="num" style="text-align:right;font-weight:700;' + cls + '">' +
              r.score.toFixed(1) + ' <span class="t-cap">(' + r.pct + '%)</span>' +
            '</td>' +
          '</tr>';
        }).join('');

        const weak = rows.filter(r => r.pct < 40 && r.total >= 2);

        const scheme = (window.LKS && LKS.scheme()) || defaultLoksewaScheme();
        const items = QUIZ._groupItems();
        const gRows = loksewaGroupRows(scheme, items, !!(S.quiz.scope && S.quiz.scope.loksewaMock));
        const showGroups = gRows.some(r => r.key !== 'other');
        const groupRows = gRows.map(g => {
          const cls = g.pct >= 60 ? 'color:var(--success)' : g.pct >= 40 ? 'color:var(--accent)' : 'color:var(--danger)';
          return '<tr>' +
            '<td>' + esc(g.name) + '</td>' +
            '<td class="num" style="text-align:center">' + g.total + '</td>' +
            '<td class="num" style="text-align:center;color:var(--success)">' + g.correct + '</td>' +
            '<td class="num" style="text-align:center;color:var(--danger)">' + g.wrong + '</td>' +
            '<td class="num" style="text-align:center">' + g.skipped + '</td>' +
            '<td class="num" style="text-align:right;font-weight:700;' + cls + '">' +
              g.score.toFixed(1) + ' <span class="t-cap">/ ' + g.outOf + '</span>' +
            '</td>' +
          '</tr>';
        }).join('');

        const block = document.createElement('div');
        block.className = 'chapter-breakdown';
        block.innerHTML = (!showGroups ? '' :
          '<h3 class="t-t3" style="margin:var(--sp-4) 0 var(--sp-2)">' +
            '<i class="ph ph-medal"></i> Marks by group' +
          '</h3>' +
          '<div class="table-wrap" style="margin-bottom:var(--sp-3)">' +
            '<table>' +
              '<thead><tr>' +
                '<th>Group</th>' +
                '<th style="text-align:center">Q</th>' +
                '<th style="text-align:center">Right</th>' +
                '<th style="text-align:center">Wrong</th>' +
                '<th style="text-align:center">Skipped</th>' +
                '<th style="text-align:right">Score</th>' +
              '</tr></thead>' +
              '<tbody>' + groupRows + '</tbody>' +
            '</table>' +
          '</div>') +
          '<h3 class="t-t3" style="margin:var(--sp-4) 0 var(--sp-2)">' +
            '<i class="ph ph-chart-bar"></i> Marks by chapter' +
          '</h3>' +
          '<div class="table-wrap" style="margin-bottom:var(--sp-3)">' +
            '<table>' +
              '<thead><tr>' +
                '<th>Chapter</th>' +
                '<th style="text-align:center">Q</th>' +
                '<th style="text-align:center">Right</th>' +
                '<th style="text-align:center">Wrong</th>' +
                '<th style="text-align:center">Skipped</th>' +
                '<th style="text-align:right">Score</th>' +
              '</tr></thead>' +
              '<tbody>' + rowsHtml + '</tbody>' +
            '</table>' +
          '</div>' +
          (weak.length
            ? '<div class="banner banner-danger" style="align-items:flex-start">' +
                '<i class="ph ph-warning-circle"></i>' +
                '<div><div style="font-weight:700">Needs work</div>' +
                '<div style="margin-top:.2rem;line-height:1.55">' +
                  weak.map(r => esc(r.label) + ' <b>(' + r.pct + '%)</b>').join(' \u00b7 ') +
                '</div>' +
                '<div class="t-cap" style="margin-top:.35rem">Under 40% \u2014 revise these before the next paper.</div>' +
                '</div></div>'
            : '<div class="banner banner-accent" style="align-items:flex-start">' +
                '<i class="ph ph-check-circle"></i>' +
                '<span>No chapter under 40%. Solid, consistent paper.</span></div>');

        const stats = document.getElementById('res-stats');
        if (stats && stats.parentNode) stats.parentNode.insertBefore(block, stats.nextSibling);
      }
    } catch(e){ console.warn('[chapter breakdown] failed:', e); }

    try {
      const changed = S.quiz.changed || {};
      const idxs = Object.keys(changed);
      const existing = document.getElementById('res-changed');
      if (existing) existing.remove();
      if (idxs.length) {
        let toWrong = 0, toRight = 0;
        idxs.forEach(i => {
          const c = changed[i];
          if (c.wasRight && !c.nowRight) toWrong++;
          else if (!c.wasRight && c.nowRight) toRight++;
        });
        const p = document.createElement('p');
        p.id = 'res-changed';
        p.className = 't-foot';
        p.style.cssText = 'text-align:center;margin-top:.4rem';
        p.innerHTML =
          '<i class="ph ph-arrows-clockwise"></i> ' +
          idxs.length + ' answer' + (idxs.length === 1 ? '' : 's') + ' changed' +
          (toWrong ? ' \u00b7 <b style="color:var(--danger)">' + toWrong + ' right \u2192 wrong</b>' : '') +
          (toRight ? ' \u00b7 <b style="color:var(--success)">' + toRight + ' wrong \u2192 right</b>' : '');
        const stats = document.getElementById('res-stats');
        if (stats) stats.parentNode.insertBefore(p, stats.nextSibling);
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }

    requestAnimationFrame(() => {
      const chapterInfo = S.quiz.qs.map(q => QUIZ._chapterInfo(q));
      const showChapter = new Set(chapterInfo.map(c => c.key)).size > 1;
      QUIZ._reviewChapter = '';
      QUIZ._reviewQuery = '';
      const qInp = document.getElementById('res-review-search');
      if(qInp) qInp.value = '';
      const qRow = document.getElementById('res-search-row');
      if(qRow) qRow.hidden = !(S.quiz.qs.length > 1);
      QUIZ._renderTopicAnalytics();
      document.getElementById('res-review').innerHTML = S.quiz.qs.map((q,i)=>{
        const a = S.quiz.ans[i];
        const correctPick = isOk(a,q.correct);
        const skipped = a === null || a === undefined;
        const status = correctPick ? 'Correct' : skipped ? 'Skipped' : 'Wrong';
        const conf = (S.quiz.conf && S.quiz.conf[i]) || '';
        const isMarked = S.quiz.marked instanceof Set && S.quiz.marked.has(i);
        const chapter = chapterInfo[i] || QUIZ._chapterInfo(q);
        return `<div class="qcard" data-qi="${i}" data-state="${skipped ? 'skipped' : correctPick ? 'correct' : 'wrong'}" data-conf="${conf}" data-marked="${isMarked ? '1' : '0'}" data-chapter="${esc(chapter.key)}" data-chapter-label="${esc(chapter.label)}" style="border-left-color:${correctPick?'var(--ok)':'var(--bad)'}">
                     <div class="qm"><span class="qn mono">Q${i+1}</span><span class="ctag ${correctPick?'tg':'tr'}">${status}</span>${qReportHtml(q, `USER_REPORT.result(${i})`, `Report an issue with question ${i+1}`)}<button type="button" class="ib" data-on-click="FORMULAS.openForResult(${i})" title="Open formulas, chapter PDFs &amp; note" aria-label="Open reference drawer for question ${i+1}"><i class="ph ph-book-open-text"></i></button><button type="button" class="ib" data-on-click="OBJ_QNA.fromResult(${i})" title="Open Objective Worked Q&amp;A for this question" aria-label="Open Objective Worked Q&amp;A for question ${i+1}"><i class="ph ph-text-columns"></i></button>${qSearchHtml(q)}</div>
          ${qMetaHtml(q)}
           ${showChapter ? '<div class="t-cap" style="color:var(--ink-3);margin:0 0 var(--sp-1)"><i class="ph ph-book-open"></i> ' + esc(chapter.label) + '</div>' : ''}
          <div class="qt" style="font-size:.82rem">${esc(q.q)}</div>
          ${qImgHtml(q)}
          ${q.options.map((opt,oi)=>{
            let cls='eo';
            if(isOk(oi,q.correct)) cls+=' shc';
            else if(oi===a) cls+=' bad2';
            return `<div class="${cls}" style="cursor:default;pointer-events:none"><div class="ok">${String.fromCharCode(65+oi)}</div><div>${esc(opt)}</div></div>`;
          }).join('')}
          ${q.explanation?`<div class="expl show">${esc(q.explanation)}</div>`:''}
          ${(() => {
            const fMatch = (typeof FORMULAS !== 'undefined' && FORMULAS.matchForQuestion)
              ? FORMULAS.matchForQuestion(q, chapter.label)
              : null;
            return fMatch
              ? `<div class="expl-formula"><button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openForCategory('${escAttrJs(fMatch.cat)}', { q: S.quiz.qs[${i}], resIdx: ${i} })"><i class="ph ph-function"></i> ${esc(QUIZ_T('Open formula: {cat}', { cat: fMatch.cat }))}</button></div>`
              : '';
          })()}
          <div class="qnote-slot" style="margin-top:.3rem" id="res-note-${i}"></div>
        </div>`;
      }).join('');
      /* Every results card gets the same editable note box as practice mode
         (add / edit / delete, cloud-synced per question) — the natural moment
         to write one is right after seeing why an answer was wrong. */
      if (typeof QNOTE !== 'undefined') {
        S.quiz.qs.forEach((q, i) => { try { QNOTE.render('res-note-' + i, q); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); } });
      }
      renderMath(document.getElementById('res-review'));
      wireQImgRetries(document.getElementById('res-review'));
      QUIZ._renderReviewChapters();
      QUIZ._renderReviewFilters();
      QUIZ._renderResultMap();
      QUIZ.filterReview('all');
      const skippedCount = S.quiz.ans.filter(a => a === null || a === undefined).length;
      const skippedBtn = document.getElementById('res-skipped');
      if(skippedBtn){
        skippedBtn.hidden = skippedCount === 0 || !!(S.quiz.scope && S.quiz.scope.weeklyId);
        const skippedN = document.getElementById('res-skipped-n');
        if(skippedN) skippedN.textContent = String(skippedCount);
      }
      const missedBtn = document.getElementById('res-missed');
      if(missedBtn){
        const missedCount = wrong + skipped;
        const showForExam = S.quiz.mode === 'exam' || (wrong > 0 && skipped > 0);
        missedBtn.hidden = missedCount === 0 || (!isWeekly && !showForExam);
        const missedN = document.getElementById('res-missed-n');
        if(missedN) missedN.textContent = String(missedCount);
      }
      const markedCount = (S.quiz.marked instanceof Set) ? S.quiz.marked.size : 0;
      const markedBtn = document.getElementById('res-marked');
      if(markedBtn){
        markedBtn.hidden = markedCount === 0 || !!(S.quiz.scope && S.quiz.scope.weeklyId);
        const markedN = document.getElementById('res-marked-n');
        if(markedN) markedN.textContent = String(markedCount);
      }
    });

    if(pct>=70){
      /* Load the celebration only when a result earns it. Keeping this 24 KB
         vendor script out of the boot path removes a ~400 ms parse/eval task
         on a throttled phone; the first qualifying result loads it async. */
      const party = () => {
        if(!window.confetti) return;
        confetti({particleCount:90,spread:75,origin:{y:0.6}});
        setTimeout(()=>document.querySelectorAll('body > canvas').forEach(c=>c.setAttribute('aria-hidden','true')),0);
      };
      if(window.confetti) party();
      else {
        const s = document.createElement('script');
        s.src = 'tools/vendor/confetti/confetti.browser.js';
        s.async = true;
        s.onload = party;
        document.head.appendChild(s);
      }
    }
    /* Record the stable qid beside the positional uid: uid changes whenever a
       set is re-exported, so history keyed on it alone cannot follow a question.
       Rows written before qid existed simply have no qid and are matched by
       uid, which the indexes still accept. */
    const qres = S.quiz.qs
      .map((q,i)=> {
        if (S.quiz.ans[i] === null || S.quiz.ans[i] === undefined) return null;
        const row = { uid: q.uid, ok: isOk(S.quiz.ans[i], q.correct) };
        if (q.qid !== undefined && q.qid !== null && q.qid !== '') row.qid = q.qid;
        if (q.nid !== undefined && q.nid !== null && q.nid !== '') row.nid = q.nid;
        if (q.pqn) row.pqn = q.pqn;
        return row;
      })
      .filter(Boolean);
    if(typeof QSTATS !== 'undefined') QSTATS.recordSession(qres);
    const scope = S.quiz.scope || {};
    /* Persisted so the sprint page (and anything else that reads history)
       never has to guess from the chapter label. Callers that know what
       they started — review, drill, session — set scope.sessionKind. */
    const sessionKind = (scope.sessionKind === 'review' || scope.sessionKind === 'drill' || scope.sessionKind === 'new')
      ? scope.sessionKind
      : (scope.phase === 'drill' ? 'drill' : 'new');
    const durationSec = S.quiz.startedAt
      ? Math.min(3*60*60, Math.round((Date.now()-S.quiz.startedAt)/1000))
      : 0;
    const sessionObj = {
      chapter:S.quiz.ch,
      chapterKey: scope.ch ? (ChapterData.chapterName(scope.lv, scope.ch) || '') : '',
      mode:S.quiz.mode,
      total, correct, wrong, skipped, pct, at:Date.now(),
      durationSec,
      sessionKind,
      lv:scope.lv||'', ch:scope.ch||'', book:scope.book||'', sub:scope.sub||'', fid:scope.fid||'',
      weeklyId: scope.weeklyId || '',
      weeklyTitle: scope.weeklyTitle || '',
      sprintKind: scope.sprint || '',
      qres,
      calibration: cal.tagged ? {
        tagged: cal.tagged, sure: cal.sure, sureCorrect: cal.sureCorrect,
        unsure: cal.unsure, unsureCorrect: cal.unsureCorrect,
        guessed: cal.guessed, guessedCorrect: cal.guessedCorrect,
        confidentMisses: confidentMisses
      } : null
    };
    /* Marks by subject, saved with the session: the Progress screen reads them
       to show the daily mark and the subject that needs work. */
    if (scope.loksewaMock) {
      try {
        const scheme = (window.LKS && LKS.scheme()) || defaultLoksewaScheme();
        sessionObj.groups = loksewaGroupRows(scheme, QUIZ._groupItems(), true).map(r => ({
          key: r.key, name: r.name, outOf: r.outOf, total: r.total,
          correct: r.correct, wrong: r.wrong, skipped: r.skipped, score: r.score
        }));
      } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-engine.js', e); }
      if (scope.dailyPaper) {
        sessionObj.dailyPaper = true;
        sessionObj.paperId = scope.paperId || '';
        sessionObj.paperDate = scope.paperDate || '';
      }
    }
    if(typeof COV !== 'undefined') COV.record(qres);
    PROG.recordSession(sessionObj);
    CHAPSTATS.record(sessionObj);

    const isRetake = !!(scope.weeklyRetake);
    if(isWeekly){
      WEEKLY._recordAttempt(S.quiz, { total, correct, wrong, skipped, pct });

      const retryBtn = document.querySelector('#res-wrap .btn-p');
      if(retryBtn){
        retryBtn.disabled = false;
        retryBtn.style.opacity = '';
        retryBtn.style.pointerEvents = '';
        retryBtn.innerHTML = isRetake
          ? '<i class="ph ph-repeat"></i> Retake again'
          : '<i class="ph ph-repeat"></i> Practice again (score won\'t change)';
        retryBtn.onclick = function(){
          UI.go('home');
          setTimeout(function(){ WEEKLY._startRetake(scope.weeklyId); }, 150);
        };
      }

      if(isRetake){
        const grade = document.getElementById('res-grade');
        if(grade && !grade.parentNode.querySelector('.retake-notice')){
          const note = document.createElement('div');
          note.className = 'retake-notice t-foot';
          note.style.cssText = 'text-align:center;margin-top:.5rem;color:var(--warning)';
          note.innerHTML = '<i class="ph ph-info"></i> This was a practice retake. Your <b>official score</b> for this set has not changed.';
          grade.parentNode.insertBefore(note, grade.nextSibling);
        }
      }
    }
  },
  shortcuts(){
    if(QUIZ.toggleToolsMenu) QUIZ.toggleToolsMenu(false);
    const isExam = S.quiz && S.quiz.mode === 'exam';
    const row = (keys, label) =>
      '<div class="ks-row"><span class="ks-keys">' + keys.map(k => '<kbd>' + esc(k) + '</kbd>').join(' ') + '</span><span>' + esc(QUIZ_T(label)) + '</span></div>';
    const body = isExam
      ? '<div class="ks-list">' +
          row(['A', '–', 'E'], 'Choose option (or 1–5) on visible question') +
          row(['↓', '↑', '/', 'J', 'K'], 'Step to next / previous question') +
          row(['C'], 'Clear selected response') +
          row(['F', '/', 'M'], 'Mark question for review') +
          row(['N'], 'Jump to next unanswered question') +
          row(['V'], 'Toggle single-question Focus view') +
          row(['G'], 'Open question grid') +
          row(['S'], 'Toggle quick rough pad') +
          row(['R'], 'Open reference & formula drawer') +
          row(['?'], 'Open shortcut help') +
          row(['Esc'], 'Exit exam') +
        '</div>'
      : '<div class="ks-list">' +
          row(['A', '–', 'E'], 'Choose option (or 1–5)') +
          row(['Enter'], 'Advance to next question') +
          row(['←', '→', '/', 'J', 'K'], 'Previous / next question') +
          row(['N'], 'Jump to next unanswered question') +
          row(['B'], 'Save / bookmark question') +
          row(['F'], 'Flag / add to review') +
          row(['S'], 'Toggle quick rough pad') +
          row(['R'], 'Open Engineering formula drawer') +
          row(['P'], 'Toggle Pomodoro focus timer') +
          row(['?'], 'Open shortcut help') +
          row(['Esc'], 'Quit session') +
        '</div>';
    openMod(QUIZ_T('Quiz keyboard shortcuts'), body);
  }
};

document.addEventListener('click', e => {
  const pop = document.getElementById('ex-tools-pop');
  if(!pop || pop.hidden) return;
  const wrap = document.getElementById('ex-tools-wrap');
  if(wrap && !wrap.contains(e.target)) QUIZ.toggleToolsMenu(false);
});

document.addEventListener('keydown', e=>{
  if(!S.quiz.active) return;
  if(document.getElementById('quiz-wrap').style.display==='none') return;
  if(_anyModalOpen()) return;
  const tag = (e.target && e.target.tagName) || '';
  if(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if(e.ctrlKey || e.metaKey || e.altKey) return;
  const roughOpen = typeof ROUGHPAD !== 'undefined' && ROUGHPAD.isOpen();
  const refOpen = !!document.getElementById('fd-bg')?.classList.contains('show');
  if(e.key==='Escape'){
    if(roughOpen || refOpen) return; // handled by DIALOG onEscape
    if(S.quiz.active) QUIZ.quit();
    return;
  }
  const k = e.key.toLowerCase();
  if(k === 's' && typeof ROUGHPAD !== 'undefined' && !S.quiz.reviewOnly){
    e.preventDefault();
    ROUGHPAD.toggle();
    return;
  }
  if(roughOpen || refOpen) return;
  if(e.key === '?'){ e.preventDefault(); QUIZ.shortcuts(); return; }
  if(S.quiz.reviewOnly) return;
  if(S.quiz.mode==='exam'){
    const cur = QUIZ._exCurrent();
    if(['1','2','3','4','5'].includes(k)){
      const i = Number(k)-1;
      if(S.quiz.qs[cur]?.options[i]!==undefined){ e.preventDefault(); QUIZ.exAnswer(cur, i); }
      return;
    }
    const letterIdx = 'abcde'.indexOf(k);
    if(letterIdx > -1){
      if(S.quiz.qs[cur]?.options[letterIdx]!==undefined){ e.preventDefault(); QUIZ.exAnswer(cur, letterIdx); }
      return;
    }
    if(e.key === 'ArrowDown' || k === 'j'){ e.preventDefault(); QUIZ._exStep(1); return; }
    if(e.key === 'ArrowUp' || k === 'k'){ e.preventDefault(); QUIZ._exStep(-1); return; }
    if(k==='c'){ QUIZ.clearAnswer(cur); return; }
    if(k==='m' || k==='f'){ e.preventDefault(); QUIZ.toggleMark(cur); return; }
    if(k==='g'){ e.preventDefault(); QUIZ.showPalette(); return; }
    if(k==='n'){ e.preventDefault(); QUIZ.jumpToUnanswered(); return; }
    if(k==='v'){ e.preventDefault(); QUIZ.toggleExamFocus(); return; }
    if(k==='p'){ e.preventDefault(); QUIZ._exStep(-1); return; }
    if(k==='r'){
      e.preventDefault();
      if(S.quiz.scope && S.quiz.scope.weeklyId){ toast(QUIZ_T('Reference formulas are locked during weekly exams.')); return; }
      if(typeof FORMULAS !== 'undefined') FORMULAS.open();
    }
    return;
  }
  if(S.quiz.mode!=='exam'){
    if(e.key==='ArrowRight' || k==='j') { if(k==='j') e.preventDefault(); QUIZ.fcNav(1); return; }
    if(e.key==='ArrowLeft' || k==='k') { if(k==='k') e.preventDefault(); QUIZ.fcNav(-1); return; }
    if(e.key==='Enter'){
      const answered = S.quiz.ans[S.quiz.idx] !== null && S.quiz.ans[S.quiz.idx] !== undefined;
      const onOption = !!(e.target && e.target.closest && e.target.closest('#fc-opts'));
      if(!answered && onOption) return; // let the focused option handle its own Enter
      if(answered){ e.preventDefault(); QUIZ.fcNav(1); }
      return;
    }
    if(k === 'n'){ e.preventDefault(); QUIZ.fcNextUnanswered(); return; }
    if(k === 'b'){ e.preventDefault(); QUIZ._star(); return; }
    if(k === 'f'){ e.preventDefault(); const q = S.quiz.qs[S.quiz.idx]; if(q && typeof REV !== 'undefined'){ REV.toggle('fl', q); QUIZ._renderFlashcard(); } return; }
    if(k === 'r'){ e.preventDefault(); if(typeof FORMULAS !== 'undefined') FORMULAS.open(); return; }
    if(k === 'p'){ e.preventDefault(); if(typeof POMODORO !== 'undefined') POMODORO.togglePopover(); return; }
    if(['1','2','3','4','5'].includes(e.key)){
      const i=Number(e.key)-1;
      if(S.quiz.qs[S.quiz.idx]?.options[i]!==undefined) QUIZ.fcAnswer(i);
    }
    const letterIdx = 'abcdeABCDE'.indexOf(e.key);
    if(letterIdx > -1){
      const i = letterIdx % 5;
      if(S.quiz.qs[S.quiz.idx]?.options[i]!==undefined) QUIZ.fcAnswer(i);
    }
  }
});

/* Horizontal touch swipe navigation on mobile flashcard cards. */
(function initQuizSwipe(){
  let startX = 0, startY = 0, tracking = false;
  document.addEventListener('touchstart', e => {
    if(!S.quiz || !S.quiz.active || S.quiz.mode === 'exam') return;
    if(!e.touches || e.touches.length !== 1) return;
    const card = e.target && e.target.closest ? e.target.closest('#fc-wrap .qcard') : null;
    if(!card || (e.target.closest && e.target.closest('button, input, textarea, select, a'))) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    tracking = true;
  }, { passive: true });
  document.addEventListener('touchend', e => {
    if(!tracking || !S.quiz || !S.quiz.active || S.quiz.mode === 'exam') { tracking = false; return; }
    tracking = false;
    const t = e.changedTouches && e.changedTouches[0];
    if(!t) return;
    const dx = t.clientX - startX;
    const dy = t.clientY - startY;
    if(Math.abs(dx) >= 56 && Math.abs(dx) > Math.abs(dy) * 1.4){
      QUIZ.fcNav(dx < 0 ? 1 : -1);
    }
  }, { passive: true });
})();

window.QUIZ = QUIZ;