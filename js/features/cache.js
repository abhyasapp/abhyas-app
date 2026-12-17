// js/features/cache.js — offline downloads, per-level picker, autosync.

/* One place for this screen's messages, so they follow the app's language.
   I18N falls back to the English key, so an untranslated string still reads. */
const CACHE_T = (s, v) => (typeof I18N !== 'undefined'
  ? I18N.t(s, v)
  : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m)));

const CACHE = {
  _listQuery: '',
  _listLimit: 40,

  async render(){
    if (typeof ChapterData === 'undefined' || !ChapterData.allFileRefs) return;
    const refs = ChapterData.allFileRefs();
    const keys = await QDB.keys();
    const cachedKeys = new Set(keys);
    const _as = document.getElementById('autosync-toggle');
    if(_as) _as.checked = !!_load('abhyas_autosync', false);
    const _oo = document.getElementById('online-only-toggle');
    if(_oo) _oo.checked = _load('abhyas_online_only', false);

    this._paintSummary(refs, cachedKeys);

    const activeTab = (typeof OFFLINE_TABS !== 'undefined' && OFFLINE_TABS.current) ? OFFLINE_TABS.current() : '';
    if (!activeTab || activeTab === 'chapters') {
      try { if (typeof PACKS !== 'undefined' && PACKS.render) PACKS.render(); }
      catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
    }
    if (!activeTab || activeTab === 'levels') {
      this.renderLevelGrid(refs, cachedKeys);
    }
    if (!activeTab || activeTab === 'saved') {
      this.renderSavedList(keys);
    }
  },

  _paintSummary(refs, cachedKeys){
    const tag = document.getElementById('cache-tag');
    const txt = document.getElementById('cache-txt');
    if(!tag || !txt) return;
    let cachedCount = 0;
    refs.forEach(r => { if (cachedKeys.has(r.key)) cachedCount++; });
    tag.textContent = cachedCount === refs.length && refs.length ? 'Fully cached'
                    : cachedCount > 0 ? 'Partially cached'
                    : 'Not cached';
    tag.className = 'ctag ' + (cachedCount === refs.length && refs.length ? 'tg' : cachedCount > 0 ? 'ta' : 'tr');
    txt.textContent = `${cachedCount} of ${refs.length} question ${refs.length === 1 ? 'set' : 'sets'} cached on this device for offline use.`;
  },

  async renderLevelGrid(refsIn, keysIn){
    const grid = document.getElementById('cache-grid');
    if(!grid || typeof ChapterData === 'undefined' || !ChapterData.allFileRefs) return;
    const refs = refsIn || ChapterData.allFileRefs();
    const cachedKeys = keysIn || new Set(await QDB.keys());
    const levels = ChapterData.levels();
    const picked = new Set(CACHE._picked(levels));
    requestAnimationFrame(() => {
      grid.innerHTML = levels.map(lv => {
        const lvRefs = refs.filter(r => r.lv === lv);
        const lvCached = lvRefs.filter(r => cachedKeys.has(r.key)).length;
        return `<label class="ci">
          <div class="flex center between g2">
            <div class="ci-n">${esc(ChapterData.levelLabel(lv))}</div>
            <input type="checkbox" class="dl-group" value="${esc(lv)}" ${picked.has(lv) ? 'checked' : ''} aria-label="Select ${esc(ChapterData.levelLabel(lv))} for download" data-on-change="CACHE.pick()">
          </div>
          <div class="ci-s"><div class="cd ${lvCached === lvRefs.length && lvRefs.length ? 'y' : 'n'}"></div>${lvCached}/${lvRefs.length} cached</div></label>`;
      }).join('');
      CACHE._syncPickBtn(refs, cachedKeys);
    });
  },

  setListQuery(q){
    this._listQuery = String(q || '').trim().toLowerCase();
    this._listLimit = 40;
    this.renderSavedList();
  },

  showMoreSaved(){
    this._listLimit += 40;
    this.renderSavedList();
  },

  clearListQuery(){
    this._listQuery = '';
    this._listLimit = 40;
    const el = document.getElementById('cache-list-q');
    if(el) el.value = '';
    this.renderSavedList();
  },

  async renderSavedList(allKeys){
    const el = document.getElementById('cache-list');
    if(!el) return;
    const keys = allKeys || await QDB.keys();
    if(!keys.length){
      el.innerHTML = `<div class="empty"><div class="empty-i"><i class="ph ph-cloud-slash"></i></div><p>Nothing cached yet</p><p class="t-cap u-mt-2">Open any chapter while online to cache it automatically, or download sets above.</p>` +
        `<div class="empty-actions">` +
          `<button type="button" class="btn btn-sm btn-solid" data-on-click="UI.go('online')"><i class="ph ph-books" aria-hidden="true"></i> ${esc(CACHE_T('Browse chapters'))}</button>` +
          `<button type="button" class="btn btn-sm btn-quiet" data-on-click="CACHE.dl()"><i class="ph ph-download-simple" aria-hidden="true"></i> ${esc(CACHE_T('Download everything'))}</button>` +
        `</div></div>`;
      return;
    }
    const q = this._listQuery;
    const byKey = new Map();
    try {
      if (typeof ChapterData !== 'undefined' && ChapterData.allFileRefs) {
        ChapterData.allFileRefs().forEach(r => { if (r && r.key) byKey.set(r.key, r); });
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }

    const labeled = keys.map(k => {
      const sk = String(k);
      let label = sk;
      const ref = byKey.get(sk);
      if (ref) {
        const lvN = ChapterData.levelLabel ? ChapterData.levelLabel(ref.lv) : ref.lv;
        const chN = ChapterData.chapterName ? ChapterData.chapterName(ref.lv, ref.ch) : ref.ch;
        label = `${lvN} · ${chN} · ${ref.subtopic || ref.book || ''}`;
      } else if (/^studydoc:/i.test(sk)) {
        label = `Study PDF · ${sk.replace(/^studydoc:/i, '')}`;
      } else if (/^subj_/i.test(sk)) {
        label = `Written Bank · ${sk.replace(/^subj_/i, '')}`;
      } else {
        const parts = sk.split('_');
        if (parts.length >= 4) label = `${parts[0]} · ${parts[1]} · ${parts[2]} · ${parts.slice(3).join(' ')}`;
      }
      return { key: k, label };
    }).filter(row => !q || row.label.toLowerCase().includes(q) || String(row.key).toLowerCase().includes(q));

    if (!labeled.length) {
      el.innerHTML = `<div class="empty"><div class="empty-i"><i class="ph ph-magnifying-glass"></i></div><p>No saved sets match that filter</p>` +
        `<div class="empty-actions"><button type="button" class="btn btn-sm btn-quiet" data-on-click="CACHE.clearListQuery()">${esc(CACHE_T('Clear filter'))}</button></div></div>`;
      return;
    }

    const slice = labeled.slice(0, this._listLimit);
    const more = labeled.length - slice.length;
    requestAnimationFrame(() => {
      el.innerHTML = slice.map(row =>
        `<div class="cache-saved-row">
          <div class="cache-saved-lbl"><i class="ph ph-package"></i> ${esc(row.label)}</div>
          <button type="button" class="ib cache-rm-btn" data-key="${escAttrJs(row.key)}" title="Remove from cache" aria-label="Remove from cache"><i class="ph ph-trash"></i></button>
        </div>`
      ).join('') + (more > 0
        ? `<div class="u-mt-2 u-center"><button type="button" class="btn btn-quiet btn-sm" data-on-click="CACHE.showMoreSaved()">Show more (${more} remaining)</button></div>`
        : '');
      el.querySelectorAll('.cache-rm-btn').forEach(btn => {
        btn.onclick = () => CACHE.remove(btn.dataset.key);
      });
    });
  },

  async remove(key){
    await QDB.del(key);
    try { if (typeof PACKS !== 'undefined' && PACKS._sizes) { PACKS._sizes.delete(key); PACKS._forget([key]); } }
    catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
    CACHE.render();
    toast(CACHE_T('🗑 Removed from offline cache'));
  },
  async clearAll(){
    if(!(await ASK.confirm({title:'Remove all downloads?', body:'You will need to be online to study again until you download the chapters again.', ok:'Remove all', danger:true}))) return;
    await QDB.clear();
    try { if (typeof PACKS !== 'undefined' && PACKS._sizes) { PACKS._sizes.clear(); PACKS._hashes = null; PACKS._hashesDirty = false; try { localStorage.removeItem(PACKS.HASH_KEY); } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); } } }
    catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
    CACHE.render();
    toast(CACHE_T('🗑 Offline cache cleared'));
  },
  async clr(){ return CACHE.clearAll(); },

  _picked(levels){
    const all = levels || ChapterData.levels();
    const saved = _load('abhyas_dl_groups', null);
    return Array.isArray(saved) ? saved.filter(lv => all.includes(lv)) : [];
  },
  pick(){
    const ticked = [...document.querySelectorAll('#cache-grid .dl-group:checked')].map(i => i.value);
    _save('abhyas_dl_groups', ticked);
    CACHE.render();
  },
  async _syncPickBtn(refs, cachedKeys){
    const btn = document.getElementById('dl-selected-btn');
    if(!btn) return;
    refs = refs || ChapterData.allFileRefs();
    cachedKeys = cachedKeys || new Set(await QDB.keys());
    const picked = new Set(CACHE._picked());
    const chosen = refs.filter(r => picked.has(r.lv));
    const missing = chosen.filter(r => !cachedKeys.has(r.key)).length;
    btn.disabled = !picked.size;
    btn.innerHTML = '<i class="ph ph-download-simple"></i> ' + (!picked.size ? 'Pick a group to download'
      : missing ? `Download selected (${missing} new)` : 'Selected groups already saved');
  },
  async dlSelected(){
    const picked = CACHE._picked();
    if(!picked.length){ toast(CACHE_T('Tick Level 5, Level 7 or GK first')); return; }
    return CACHE.dl(picked);
  },

  CONCURRENCY: 4,
  BATCH_SIZE: 6,
  BATCH_WORKERS: 3,
  _noBatch: false,
  _poolSize(){
    const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    if(c && (c.saveData || /^(slow-2g|2g)$/i.test(c.effectiveType||''))) return 2;
    return CACHE._noBatch ? CACHE.CONCURRENCY : CACHE.BATCH_WORKERS;
  },

  async dl(groups){
    if (typeof ACCESS_GATE !== 'undefined' && !ACCESS_GATE.canDownloadOffline()) {
      ACCESS_GATE.promptUpgrade('Bulk offline chapter downloads require paid verified access.');
      return;
    }
    if (CACHE._running) { toast(CACHE_T('A download is already running')); return; }
    
    const only = Array.isArray(groups) && groups.length ? new Set(groups) : null;
    const refs = ChapterData.allFileRefs().filter(r => !only || only.has(r.lv));
    if(!refs.length){ toast(CACHE_T('No content configured to cache')); return; }
    if(!S.online){ toast(CACHE_T('❌ You need to be online to download the cache')); return; }
    
    if (navigator.vibrate) navigator.vibrate(10);

    const pb = document.getElementById('cpb');
    const pf = document.getElementById('cpf');
    const txt = document.getElementById('cptxt');
    /* css/app.css keeps .cpb at display:none; only an inline value reveals it. */
    if(pb) pb.style.display = 'block';
    let done = 0, failed = 0, fetched = 0, fatal = '', rlStreak = 0;
    const startedAt = Date.now();
    
    const etaText = () => {
      if(fetched < 3) return '';
      const perFile = (Date.now() - startedAt) / fetched;
      const leftSec = Math.round((refs.length - done) * perFile / 1000);
      if(leftSec < 45) return ' · under a minute left';
      return ` · about ${Math.ceil(leftSec/60)} min left`;
    };
    
    CACHE._running = true; CACHE._paused = false; CACHE._stop = false;
    CACHE._ctl(true);
    
    let _lastPaint = 0;
    const paint = (force) => {
      const now = Date.now();
      if (!force && now - _lastPaint < 100) return;
      _lastPaint = now;
      
      if(txt) txt.textContent = `Downloading ${Math.min(done+1, refs.length)} of ${refs.length}${etaText()}`;
      if(pf) pf.style.width = `${(done/refs.length)*100}%`;
    };
    
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const isFatal = m => /session expired|access has ended/i.test(m || '');
    const isValid = v => !!v && !(typeof v === 'object' && !Array.isArray(v) && v.success === false);
    const queue = refs.slice();

    const single = async ref => {
      try{
        await QUIZ._fetch(ref.fid, ref.key);
        fetched++;
      }catch(err){
        if(isFatal(err && err.message)){ fatal = err.message; failed++; CACHE._stop = true; done++; paint(true); return; }
        if(txt) txt.textContent = `Retrying ${ref.subtopic || ref.name}…`;
        try{
          await sleep(2000);
          await QUIZ._fetch(ref.fid, ref.key);
          fetched++;
        }catch(err2){
          failed++;
          if(isFatal(err2 && err2.message)){ fatal = err2.message; CACHE._stop = true; }
        }
      }
      done++;
      paint();
    };
    
    const singles = async list => { for(const ref of list){ if(CACHE._stop) return; await single(ref); } };

    const nextBatch = async size => {
      const batch = [];
      while(batch.length < size && queue.length){
        const ref = queue.shift();
        if(isValid(await QDB.get(ref.key))){ done++; paint(); continue; }
        batch.push(ref);
      }
      return batch;
    };

    const worker = async () => {
      for(;;){
        while((CACHE._paused || !S.online || S.forcedOffline) && !CACHE._stop){
          if(txt && !CACHE._paused) txt.textContent = `Waiting for your connection… ${done} of ${refs.length} saved so far`;
          await sleep(500);
        }
        if(CACHE._stop) return;
        const batch = await nextBatch(CACHE._noBatch ? 1 : CACHE.BATCH_SIZE);
        if(!batch.length){ if(queue.length) continue; return; }
        paint();
        if(batch.length === 1){ await single(batch[0]); continue; }

        let res;
        try{
          res = await QUIZ._fetchBatch(batch);
        }catch(err){
          if(isFatal(err && err.message)){
            fatal = err.message; CACHE._stop = true;
            failed += batch.length; done += batch.length; paint(true);
            return;
          }
          await singles(batch);
          continue;
        }
        if(res.unsupported){ CACHE._noBatch = true; await singles(batch); continue; }
        if(res.rateLimited){
          if(++rlStreak > 6){ failed += batch.length; done += batch.length; paint(); continue; }
          queue.unshift(...batch);
          if(txt) txt.textContent = `Server is busy — waiting ${res.waitSec}s…`;
          await sleep(res.waitSec * 1000);
          continue;
        }
        rlStreak = 0;
        if(res.noBatch) CACHE._noBatch = true;
        const savedNow = res.saved || [], deferredNow = res.deferred || [], failedNow = res.failed || [];
        done += savedNow.length; fetched += savedNow.length;
        if(deferredNow.length) queue.unshift(...deferredNow);
        paint();
        for(const f of failedNow){
          if(CACHE._stop) break;
          if(f.storageFull){ failed++; done++; paint(); continue; }
          await single(f.ref);
        }
      }
    };
    
    paint(true);
    await Promise.all(Array.from({length: Math.min(CACHE._poolSize(), refs.length)}, worker));
    const stopped = CACHE._stop && done < refs.length;
    CACHE._running = false; CACHE._paused = false; CACHE._ctl(false);
    const ok = done - failed;
    
    if(fatal){
      if(txt) txt.textContent = `${fatal} ${ok} of ${refs.length} saved.`;
      toast(`Download stopped — ${fatal}`, 6000);
      CACHE.render();
      return;
    }
    if(stopped){
      if(txt) txt.textContent = `Stopped. ${ok} of ${refs.length} saved. Tap download again to continue where you left off.`;
      toast(`Download stopped — ${ok} of ${refs.length} saved`);
      CACHE.render();
      return;
    }
    if(txt) txt.textContent = failed>0
      ? `Downloaded ${ok} of ${refs.length}. ${failed} did not come through — try again on a steadier connection.`
      : `All ${done} sets${only ? ' in the selected groups' : ''} are on this device.`;
    toast(failed>0 ? `${ok} of ${refs.length} downloaded — ${failed} failed` : (only ? 'Selected groups are downloaded for offline study' : 'Everything is downloaded for offline study'));
    CACHE.render();
  },

  /* Settings → "Download all question sets": every set the chapter data knows about. */
  async downloadAll(){
    if (CACHE._running) { toast(CACHE_T('A download is already running')); return; }
    if (typeof S !== 'undefined' && (!S.online || S.forcedOffline)) { toast(CACHE_T('Connect to the internet to download sets.')); return; }
    return CACHE.dl();
  },

  async removeSelected(){
    const picked = new Set(CACHE._picked());
    if(!picked.size){ toast(CACHE_T('Tick a group first')); return; }
    const keys = new Set(ChapterData.allFileRefs().filter(r=>picked.has(r.lv)).map(r=>r.key));
    const have = (await QDB.keys()).filter(k=>keys.has(k));
    if(!have.length){ toast(CACHE_T('Nothing from those groups is saved on this device')); return; }
    const names = [...picked].map(lv=>ChapterData.levelLabel(lv)).join(', ');
    if(!(await ASK.confirm({title:`Remove ${names} downloads?`, body:`This frees space by removing ${have.length} saved question sets from this device. Your progress stays. You can download them again any time.`, ok:'Remove', danger:true}))) return;
    for(const k of have) await QDB.del(k);
    CACHE.render();
    toast(`🗑 Removed ${have.length} sets`);
  },

  async prefetchNext(fileId){
    try{
      if(!S.online || S.forcedOffline || CACHE._running) return;
      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      if(conn && (conn.saveData || conn.type==='cellular' || /^(slow-2g|2g)$/i.test(conn.effectiveType||''))) return;
      const refs = ChapterData.allFileRefs();
      const i = refs.findIndex(r=>r.fid===fileId);
      if(i<0) return;
      const cur = refs[i];
      const next = refs.slice(i+1).find(r=>r.lv===cur.lv && r.ch===cur.ch);
      if(!next) return;
      if((await QDB.keys()).includes(next.key)) return;
      await QUIZ._fetch(next.fid, next.key, 1, 'bg');
    }catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
  },

  _running:false, _paused:false, _stop:false,
  _ctl(show){
    const box = document.getElementById('dl-ctl');
    if(box) box.style.display = show ? '' : 'none';
    const pb = document.getElementById('dl-pause-btn');
    if(pb) pb.innerHTML = '<i class="ph ph-pause"></i> Pause';
  },
  togglePause(){
    if(!CACHE._running) return;
    CACHE._paused = !CACHE._paused;
    const pb = document.getElementById('dl-pause-btn');
    if(pb) pb.innerHTML = CACHE._paused ? '<i class="ph ph-play"></i> Resume' : '<i class="ph ph-pause"></i> Pause';
    const txt = document.getElementById('cptxt');
    if(txt && CACHE._paused) txt.textContent += ' · paused (your connection is free)';
  },
  stopDl(){ if(CACHE._running){ CACHE._stop = true; CACHE._paused = false; } },

  async purgeStale(){
    let purged = 0;
    const keys = await QDB.keys();
    for(const k of keys){
      const v = await QDB.get(k);
      if(v && typeof v === 'object' && !Array.isArray(v) && v.success === false){
        await QDB.del(k);
        purged++;
      }
    }
    if(purged > 0){ toast(`🧹 Removed ${purged} stale error cache entry${purged>1?'s':''}`); CACHE.render(); }
    else toast(CACHE_T('✅ No stale cache entries found'));
  },

  async autoSync(){
    if(!_load('abhyas_autosync', false)) return;
    if(!S.online || S.forcedOffline) return;
    const cachedKeys = new Set(await QDB.keys());
    const missing = ChapterData.allFileRefs().filter(r=>!cachedKeys.has(r.key));
    if(!missing.length) return;

    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const isCellular = conn && (conn.type === 'cellular' || /^(slow-2g|2g|3g)$/i.test(conn.effectiveType || ''));
    const saver = conn && conn.saveData;
    
    if (isCellular || saver) {
      const lastOffer = _load('abhyas_autosync_offered_at', 0);
      if (Date.now() - lastOffer > 24*60*60*1000) {
        _save('abhyas_autosync_offered_at', Date.now());
        toast(`${missing.length} question sets aren't on this device yet. Open Downloads on Wi-Fi to save them for offline study.`, 7000);
      }
      return;
    }

    const BATCH = 40;
    const batch = missing.slice(0, BATCH);
    CACHE._badge(`Saving for offline · 0/${batch.length}`);
    let done = 0;
    for(const ref of batch){
      try{ await QUIZ._fetch(ref.fid, ref.key, 1, 'bg'); }catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
      done++;
      CACHE._badge(`Saving for offline · ${done}/${batch.length}`);
    }
    CACHE._badge(null);
    if(UI.cur==='offline') CACHE.render();
  },

  /* ═══ Download refresh after a chapters-data change ═════════════════
     js/data/chapters-loader.js refetches chapters-data.js every few
     minutes while the app is open and fires `abhyas:chapters-updated`
     when its source actually changed. This reconciles the downloaded
     sets (QDB) with that change IMMEDIATELY instead of waiting for
     autosync (off by default) or the 24 h revalidate-on-open stamp:
       • files deleted from the chapter data are purged from the cache,
       • files added to picked groups (or everywhere when autosync is
         on) are downloaded, and
       • every already-downloaded set is rechecked against the CDN and only
         the sets whose bytes changed are rewritten (with refresh=1,
         bypassing the serviceworker's CDN mirror), so changed question
         content reaches the offline copies right away.
     The listener is wired at the bottom of this file. */
  PENDING_KEY: 'abhyas_chapters_refresh_pending',
  _refreshLastAt: 0, _refreshing: false, _onlineHookBound: false,

  _weakConnection() {
    const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return !!(c && (c.saveData || c.type === 'cellular' || /^(slow-2g|2g|3g)$/i.test(c.effectiveType || '')));
  },

  _postponeRefresh(weak) {
    try { _save(this.PENDING_KEY, Date.now()); } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
    try {
      toast(weak
        ? '📖 Chapters changed — your downloaded sets will refresh on Wi-Fi or a better connection'
        : '📖 Chapters changed — reconnect to refresh your downloaded sets', 8000);
    } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
    if (!this._onlineHookBound) {
      this._onlineHookBound = true;
      window.addEventListener('online', () => {
        setTimeout(() => { try { CACHE.refreshFromUpdate('online-retry'); } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); } }, 3000);
      });
    }
  },

  /* What a downloaded file's key looks like. QDB also holds the written-answer bank
     ('subj_<file>') and downloaded study documents ('studydoc:<id>'); they are not
     chapters, so no chapter-list comparison may ever delete them. */
  _isChapterKey(k) { return typeof k === 'string' && !/^(subj_|studydoc:)/.test(k); },

  /* Downloads whose key is not in the chapter list. A broken or partial chapter list
     (or keys that simply differ) would make EVERY download look like this, so a large
     share is not trusted: `suspicious` tells the caller to delete nothing. */
  orphanKeys(have, byKey) {
    const chapterKeys = [...have].filter(k => this._isChapterKey(k));
    const orphans = chapterKeys.filter(k => !byKey.has(k));
    const limit = Math.max(5, Math.floor(chapterKeys.length * 0.25));
    return { orphans, suspicious: orphans.length > limit };
  },

  /* opts.force = the student tapped Refresh. That is a request, not a background job: it
     skips the 10-minute wait AND the weak-connection wait (cellular / 3G / data saver is
     exactly when someone taps it), stays quiet (the caller reports) and returns what
     happened: { skipped, added, updated, orphans, orphansKept, failed, total }. */
  async refreshFromUpdate(reason, opts) {
    const force = !!(opts && opts.force);
    const none = why => ({ skipped: why, added: 0, updated: 0, orphans: 0, orphansKept: 0, failed: 0, total: 0 });
    if (typeof ChapterData === 'undefined' || !ChapterData.allFileRefs) return none('no-chapters');
    if (typeof QUIZ === 'undefined' || !QUIZ._fetchFromCDN) return none('no-quiz');
    if (typeof S === 'undefined') return none('no-state');
    if (this._refreshing || this._running) return none(this._running ? 'download-running' : 'already-refreshing');
    /* A change event is throttled (it fires in the background); a tap on Refresh is not. */
    if (!force && Date.now() - this._refreshLastAt < 10 * 60 * 1000) return none('recent');
    if (!S.online || S.forcedOffline) { if (!force) this._postponeRefresh(false); return none('offline'); }
    if (!force && this._weakConnection()) { this._postponeRefresh(true); return none('weak-connection'); }

    this._refreshLastAt = Date.now();
    this._refreshing = true;
    let summary;
    try {
      const refs = ChapterData.allFileRefs();
      if (!refs.length) return none('empty-chapter-list');
      const byKey = new Map(refs.map(r => [r.key, r]));
      const have = new Set(await QDB.keys());
      const picked = new Set(this._picked());
      const autosyncOn = !!_load('abhyas_autosync', false);

      /* The content origin refuses /manifest.json, so PACKS.manifest() answers
         null (CONTENT_MANIFEST is off) and every saved set is re-read. The code
         below still uses hashes when a host serves the manifest again. */
      const MF = (typeof PACKS !== 'undefined' && PACKS && PACKS.manifest) ? PACKS : null;
      let mf = null;
      try { mf = MF ? await MF.manifest() : null; } catch (e) { mf = null; }

      /* 1. Files deleted from the chapter data — drop their downloads. Only chapter
            files, and never when the list looks damaged (see orphanKeys). */
      let orphans = 0, orphansKept = 0;
      const od = this.orphanKeys(have, byKey);
      if (od.suspicious) orphansKept = od.orphans.length;
      else {
        for (const k of od.orphans) { await QDB.del(k); orphans++; }
        if (MF && od.orphans.length) MF._forget(od.orphans);
      }

      /* 2. Reset the 24 h per-file revalidation stamps so the next time
            a changed chapter is OPENED online it rechecks immediately */
      try { localStorage.removeItem('abhyas_qts'); } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }

      /* 3. New files since the change + 4. recheck the saved ones the manifest says
            are behind. A saved set whose recorded hash still matches the published
            one is not read at all, so refreshing 80 unchanged sets costs one small
            list instead of 80 question files; the rest are read as before. */
      const toAdd = refs.filter(r => !have.has(r.key) && (autosyncOn || picked.has(r.lv)));
      const toUpdate = refs.filter(r => have.has(r.key));
      const entryOf = r => (mf && mf[r.fid]) || null;
      const hashes = MF ? MF._hashMap() : null;
      const stale = mf
        ? toUpdate.filter(r => { const e = entryOf(r); return !(e && hashes && hashes[r.key] === e.md5); })
        : toUpdate;
      const targets = toAdd.concat(stale);
      let added = 0, updated = 0, failed = 0, done = 0;
      /* Every set considered, read or trusted from the manifest: the report still
         says how many saved sets were looked at, not just how many were fetched. */
      const total0 = toAdd.length + toUpdate.length;
      if (targets.length) {
        const total = targets.length;
        this._badge('Refreshing downloads · 0/' + total);
        const sameData = (a, b) => {
          try { return JSON.stringify(a) === JSON.stringify(b); } catch (e) { return false; }
        };
        let _i = 0;
        const worker = async () => {
          for (;;) {
            const i = _i++;
            if (i >= total) return;
            const ref = targets[i];
            done++;
            if (done % 10 === 0 || done === total) this._badge('Refreshing downloads · ' + done + '/' + total);
            try {
              const data = await QUIZ._fetchFromCDN(ref.fid, 12000, { fresh: true });
              if (!data || (typeof data === 'object' && !Array.isArray(data) && data.success === false)) {
                throw new Error('CDN miss');
              }
              const entry = entryOf(ref);
              const remember = () => { if (MF && entry) MF._remember(ref.key, entry.md5); };
              const prev = await QDB.get(ref.key);
              if (prev != null) {
                if (!sameData(prev, data)) {
                  if (await QDB.set(ref.key, data)) { updated++; remember(); } else failed++;
                } else remember();
              } else if (await QDB.set(ref.key, data)) { added++; remember(); } else failed++;
            } catch (cdnErr) {
              /* Offline downloads keep their copy unless nothing was saved yet. */
              if (!(await QDB.get(ref.key))) {
                try {
                  await QUIZ._fetch(ref.fid, ref.key, 1, 'bg');
                  added++;
                  const entry = entryOf(ref);
                  if (MF && entry) MF._remember(ref.key, entry.md5);
                } catch (e) { failed++; }
              } else failed++;
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(3, targets.length) }, worker));
        if (MF) MF._flushHashes();
        this._badge(null);
      }
      if (typeof UI !== 'undefined' && UI.cur === 'offline') this.render();

      summary = { skipped: '', added, updated, orphans, orphansKept, failed, total: total0 };
      if (force) return summary;                       // the Refresh button reports for itself
      const bits = [];
      if (added) bits.push(CACHE_T(added === 1 ? '1 new question set added to your downloads' : '{n} new question sets added to your downloads', { n: added }));
      if (updated) bits.push(CACHE_T(updated === 1 ? '1 set was updated for offline use' : '{n} sets were updated for offline use', { n: updated }));
      if (orphans) bits.push(CACHE_T(orphans === 1 ? '1 removed download cleaned up' : '{n} removed downloads cleaned up', { n: orphans }));
      try { if (bits.length) toast(CACHE_T('🔄 {msg}', { msg: bits.join(' · ') }), 7000); } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
      try {
        if (!bits.length && reason === 'pending') {
          toast(CACHE_T('✅ Your downloaded sets already match the latest chapter data'), 6000);
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
    } finally {
      this._refreshing = false;
      try { localStorage.removeItem(this.PENDING_KEY); } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
    }
    return summary;
  },

  _badge(msg){
    /* While the Refresh button is working, its own list shows the progress. */
    if (window.REFRESH && window.REFRESH.running) { window.REFRESH._onBadge(msg); return; }
    let el = document.getElementById('cache-autobadge');
    if(msg===null){ if(el) el.style.display = 'none'; return; }
    if(!el){
      el = document.createElement('div');
      el.id = 'cache-autobadge';
      el.style.cssText = 'position:fixed;bottom:calc(var(--bn-h,0px) + 1rem + var(--safe-b,0px));left:1rem;background:var(--c2);border:1px solid var(--bd);border-radius:999px;padding:.4rem .8rem;font-size:.7rem;color:var(--t2);z-index:9998;box-shadow:var(--sh3);display:flex;align-items:center;gap:.4rem';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.display = 'flex';
  }
};

window.CACHE = CACHE;

/* Wire the chapters-loader change event → immediate download refresh.
   (The loader fires `abhyas:chapters-updated` only when chapters-data.js
   actually changed, so this runs at most once per real content change.) */
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('abhyas:chapters-updated', function (e) {
    try {
      const p = CACHE.refreshFromUpdate((e && e.detail && e.detail.reason) || 'background');
      if (p && typeof p.catch === 'function') {
        p.catch(function (err) { console.warn('[CACHE] download refresh failed:', err); });
      }
      return p;
    } catch (err) { console.warn('[CACHE] download refresh failed:', err); }
  });
  /* If a refresh was postponed (offline / bad connection), retry shortly
     after the next boot even though the loader won't fire the event again
     for an unchanged source. */
  try {
    if (_load(CACHE.PENDING_KEY, 0)) {
      setTimeout(function () { try { CACHE.refreshFromUpdate('pending'); } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); } }, 12000);
    }
  } catch (e) { window.warnCaught && window.warnCaught('js/features/cache.js', e); }
}