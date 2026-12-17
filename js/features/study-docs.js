// js/features/study-docs.js — model-answer PDFs and the recovery panel.
// The corrections poller lives in report/userreport.js as
// USER_REPORT.checkCorrections — this file does NOT define a CORRECTIONS object.

window.STUDYDOCS = {
  LIST_KEY: 'abhyas_studydocs', SEEN_KEY: 'abhyas_studydocs_seen', CACHE_KEY: 'abhyas_studydocs_cache',
  MAX_CACHE_BYTES: 25 * 1024 * 1024, STALE_MS: 10 * 60 * 1000,
  docs: [], loaded: false, loading: false, cat: 'all', q: '', chapter: '', group: '', quick: 'all', newIds: new Set(), _expanded: new Set(), _at: 0,
  _cacheIdx: null, _cacheById: null, _stateUser: null,
  STATE_PREFIX: 'abhyas_sd_state_',

  _user(){ try { return (typeof S !== 'undefined' && S.user) ? S.user : null; } catch(e){ return null; } },
  _online(){ try { return !!(S.online && !S.forcedOffline); } catch(e){ return navigator.onLine; } },
  _read(key, dflt){ try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? dflt : v; } catch(e){ return dflt; } },
  _write(key, v){ try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { window.warnCaught && window.warnCaught('js/features/study-docs.js', e); } },

  /* The PDF list remembers its search, group, quick filter and open chapters
     per user on this device, so coming back does not reset the list. */
  _stateKey(){ const u = this._user(); return this.STATE_PREFIX + String((u && u.username) || 'guest'); },
  _loadState(){
    const key = this._stateKey();
    if (this._stateUser === key) return;
    this._stateUser = key;
    const st = this._read(key, null) || {};
    this.q = typeof st.q === 'string' ? st.q : '';
    this.group = typeof st.group === 'string' ? st.group : '';
    this.quick = ['all', 'recent', 'downloaded'].indexOf(st.quick) !== -1 ? st.quick : 'all';
    this._expanded = new Set(Array.isArray(st.expanded) ? st.expanded.map(String) : []);
  },
  _saveState(){
    if (!this._stateUser) this._stateUser = this._stateKey();
    this._write(this._stateUser, {
      q: this.q || '', group: this.group || '', quick: this.quick || 'all',
      expanded: Array.from(this._expanded || [])
    });
  },
  _syncStateInput(){
    const el = $('sd-q');
    if (el && el.value !== (this.q || '')) el.value = this.q || '';
  },

  _urlFor(action, params){
    try {
      if (typeof abhyasEndpointFor === 'function' && typeof ABHYAS_CONFIG !== 'undefined') {
        return abhyasEndpointFor(action, params) === 'gas'
          ? (ABHYAS_CONFIG.GAS_URL || '')
          : (ABHYAS_CONFIG.SUPABASE_URL || '');
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/study-docs.js', e); }
    return (typeof ABHYAS_CONFIG !== 'undefined' && ABHYAS_CONFIG.GAS_URL) || '';
  },

  async _post(body){
    const u = this._user();
    if (!u || !u.token) throw new Error('Please sign in again.');
    const url = this._urlFor(body && body.action, body);
    if (!url) throw new Error('The backend address is not set up.');
    const request = { method:'POST', headers:{ 'Content-Type':'text/plain' },
      body: JSON.stringify(Object.assign({ username:u.username, token:u.token }, body)) };
    const isGetFile = String(body && body.action || '').toLowerCase() === 'getfile';
    const targetUrl = (typeof abhyasProxyUrl === 'function') ? abhyasProxyUrl(url) : url;
    const r = isGetFile && typeof netFetch === 'function'
      ? await netFetch(url, request, 45000)
      : await fetch(targetUrl, request);
    if (!r.ok) throw new Error('The server replied with an error (' + r.status + ').');
    const contentType = String(r.headers && r.headers.get('content-type') || '').toLowerCase();
    if (isGetFile && /application\/(?:pdf|octet-stream)/.test(contentType)) return await r.blob();
    const res = await r.json();
    if (res && res.rateLimited) {
      if (typeof GETFILE_GATE !== 'undefined') GETFILE_GATE.backoff((Number(res.retryAfterSec) || 10) * 1000);
      const e = new Error('The file server is busy. Wait a moment, then try opening the PDF again.');
      e.rateLimited = true; throw e;
    }
    if (!res || !res.success) { const e = new Error((res && res.error) || 'Request failed.'); e.needsPayment = !!(res && res.needsPayment); throw e; }
    return res;
  },
  _base64FromBytes(value){
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
    if (bytes.length < 8 || bytes[0] !== 0x25 || bytes[1] !== 0x50 || bytes[2] !== 0x44 || bytes[3] !== 0x46 || bytes[4] !== 0x2d) {
      throw new Error('The file server response is not a PDF. Check that this document has a valid PDF file attached.');
    }
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
    }
    return btoa(binary);
  },

  async _normalizePdfResponse(response, doc){
    let filename = (doc && (doc.fileName || doc.file_name)) || 'study.pdf';
    let payload = response;
    for (let depth = 0; depth < 8; depth++) {
      if (payload instanceof Blob) {
        return { base64: this._base64FromBytes(new Uint8Array(await payload.arrayBuffer())), filename };
      }
      if (payload instanceof ArrayBuffer || ArrayBuffer.isView(payload) || Array.isArray(payload)) {
        return { base64: this._base64FromBytes(payload), filename };
      }
      if (payload && typeof payload === 'object') {
        if (payload.success === false) throw new Error(payload.error || 'Could not fetch this PDF.');
        filename = payload.filename || payload.fileName || payload.file_name || filename;
        const url = payload.signedUrl || payload.downloadUrl || payload.url;
        if (url) {
          const r = await fetch(url, { credentials:'omit' });
          if (!r.ok) throw new Error('The PDF download link replied with HTTP ' + r.status + '.');
          const blob = await r.blob();
          return { base64: this._base64FromBytes(new Uint8Array(await blob.arrayBuffer())), filename };
        }
        const nested = ['base64', 'bytes', 'content', 'result', 'data', 'fileData', 'pdfData', 'file', 'pdf'].find(k => payload[k] != null);
        if (nested) { payload = payload[nested]; continue; }
      }
      if (typeof payload === 'string') {
        let value = payload.trim();
        const dataUrl = value.match(/^data:application\/pdf(?:;[^,]*)?;base64,([\s\S]*)$/i);
        if (dataUrl) value = dataUrl[1].replace(/\s+/g, '');
        if (value.slice(0, 5) === '%PDF-') {
          const bytes = Uint8Array.from(value, ch => ch.charCodeAt(0));
          return { base64: this._base64FromBytes(bytes), filename };
        }
        if (value.slice(0, 6) === 'JVBERi') {
          const normalized = value.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
          const bytes = Uint8Array.from(atob(normalized), ch => ch.charCodeAt(0));
          return { base64: this._base64FromBytes(bytes), filename };
        }
        if (/^["[{]/.test(value)) {
          try { payload = JSON.parse(value); continue; } catch (e) { window.warnCaught && window.warnCaught('js/features/study-docs.js', e); }
        }
      }
      break;
    }
    throw new Error('The getFile response did not contain a readable PDF. Check that the study document has a PDF file attached.');
  },

  async _fetchStudyPdf(doc){
    /* The student backend hands out a study PDF by record id: getStudyDocPdf
       answers with a short-lived signed URL (or inline base64). listStudyDocs
       does not expose the storage path, so a record id is the only reference
       the student screen always has — asking getFile for a path first would
       fail on every document. When the server does send a path, the generic
       getFile action is a working fallback. */
    const fileId = doc && (doc.pdfPath || doc.pdf_path || doc.fileId || doc.file_id || doc.path);
    const id = doc && doc.id;
    let lastErr = null;

    if (id) {
      try {
        const response = await this._post({ action:'getStudyDocPdf', id });
        return await this._normalizePdfResponse(response, doc);
      } catch(e){
        if (e && (e.needsPayment || e.sessionInvalid)) throw e;
        lastErr = e;
      }
    }

    if (fileId) {
      if (typeof GETFILE_GATE !== 'undefined') await GETFILE_GATE.take('fg');
      try {
        const response = await this._post({ action:'getFile', fileId });
        return await this._normalizePdfResponse(response, doc);
      } catch(e){
        if (e && (e.needsPayment || e.sessionInvalid)) throw e;
        lastErr = e;
      }
    }

    throw lastErr || new Error('This study document has no file reference. Ask your teacher to re-upload it.');
  },

  async _fetchList(){
    const res = await this._post({ action:'listStudyDocs' });
    this.docs = res.docs || [];
    this._write(this.LIST_KEY, this.docs);
    this.loaded = true; this._at = Date.now();
    this._purgeStale();
    return this.docs;
  },

  /* The badge and the list count whole documents only: per-question PDFs
     live in the Questions & answers screen (js/features/qna.js) and reading
     this badge would otherwise never clear. */
  _noteDocs(){
    return (this.docs || []).filter(d =>
      !(typeof studyDocsIsQna === 'function' && studyDocsIsQna(d)) &&
      !(typeof isAnyObjDoc === 'function' ? isAnyObjDoc(d) : (typeof isObjNoteDoc === 'function' && isObjNoteDoc(d)))
    );
  },

  _updateBadge(){
    const seen = this._read(this.SEEN_KEY, null);
    const n = seen === null ? 0 : studyDocsNewIds(this._noteDocs(), seen).length;
    const b = $('sdc');
    if (b) { b.hidden = n === 0; b.textContent = n > 99 ? '99+' : String(n); }
    const hint = document.querySelector('#nav-library') || document.querySelector('#nav-studydocs');
    if (hint && n) hint.setAttribute('title', n + ' new PDF' + (n === 1 ? '' : 's'));
    return n;
  },

  async refreshBadge(){
    if (!this._user() || !this._online() || (Date.now() - this._at) < this.STALE_MS) return;
    try { await this._fetchList(); this._updateBadge(); } catch(e){ /* the badge is a nicety */ }
  },

  async load(force){
    const box = $('studydocs-body');
    if (!box) return;
    if (this.loading) return;
    
    const fresh = this.loaded && (Date.now() - this._at) < this.STALE_MS;
    let offlineNote = '';
    
    if (!(fresh && !force)) {
      this.loading = true;
      if (!this.loaded) {
        box.innerHTML = `<div class="card">
          <div class="skel w80"></div><div class="skel w60"></div><div class="skel w100"></div>
        </div>`;
      }
      
      try {
        if (!this._online()) throw Object.assign(new Error('offline'), { offline: true });
        await this._fetchList();
      } catch(e){
        if (e.needsPayment) {
          box.innerHTML = '<div class="card"><div class="banner banner-warning"><i class="ph ph-lock"></i><span>' + esc(e.message) + '</span></div></div>';
          this.loading = false; return;
        }
        const saved = this._read(this.LIST_KEY, null);
        if (saved && saved.length) { 
          this.docs = saved; this.loaded = true; 
          offlineNote = e.offline ? 'You are offline. Showing the list from your last visit.' : (e.message || 'Could not refresh.') + ' Showing the list from your last visit.'; 
        } else {
          box.innerHTML = '<div class="card"><div class="banner banner-' + (e.offline ? 'warning' : 'danger') + '"><i class="ph ph-' + (e.offline ? 'wifi-slash' : 'warning-circle') + '"></i><span>' +
            esc(e.offline ? 'You are offline. Connect once to download the list; PDFs you open are kept for offline reading.' : (e.message || 'Could not load.')) +
            ' <button type="button" class="btn btn-sm btn-quiet" data-on-click="STUDYDOCS.load(true)">Try again</button></span></div></div>';
          this.loading = false; return;
        }
      }
      this.loading = false;
    }
    
    const seen = this._read(this.SEEN_KEY, null);
    this.newIds = new Set(seen === null ? [] : studyDocsNewIds(this._noteDocs(), seen));
    this.render(offlineNote);
    this._write(this.SEEN_KEY, this.docs.map(d => d.id));
    this._updateBadge();
  },

  async ensureLoaded(){
    if (this.loaded && (Date.now() - this._at) < this.STALE_MS) return this.docs;
    if (!this._user() || !this._online()) { const saved = this._read(this.LIST_KEY, null); if (saved && !this.loaded) { this.docs = saved; this.loaded = true; } return this.docs; }
    try { await this._fetchList(); } catch (e) { window.warnCaught && window.warnCaught('js/features/study-docs.js', e); }
    return this.docs;
  },

  showChapter(chapterId){
    const docs = studyDocsForChapter(this.docs, chapterId);
    if (docs.length === 1) { this.open(docs[0].id); return; }
    this.chapter = chapterId || ''; this.cat = 'all'; this.q = '';
    const q = $('sd-q'); if (q) q.value = '';
    UI.go('studydocs');
  },
  clearChapter(){ this.chapter = ''; this.render(); },

  setCat(c){ this.cat = c || 'all'; this.render(); },
  setQuery(v){ this._loadState(); this.q = String(v || ''); this._saveState(); clearTimeout(this._qt); this._qt = setTimeout(() => this.render(), 120); },
  setGroup(g){ this._loadState(); this.group = String(g || ''); this._saveState(); this.render(); },
  setQuick(q){ this._loadState(); this.quick = ['recent', 'downloaded'].indexOf(q) !== -1 ? q : 'all'; this._saveState(); this.render(); },
  toggleChapter(id){ this._loadState(); id = String(id || ''); if (this._expanded.has(id)) this._expanded.delete(id); else this._expanded.add(id); this._saveState(); this.render(); },

  _chapterMeta(d){
    const id = String((d && d.chapterId) || '');
    let list;
    try { list = window.SUBJECTIVE_CHAPTERS || []; } catch (e) { list = []; }
    const ch = list.find(c => c.id === id);
    if (ch) return { chapterId: ch.id, name: ch.name, icon: ch.icon || '', group: String(ch.group || '') };
    return { chapterId: id || '_none', name: id ? (subjChapterName(id) || id) : 'General', icon: '', group: '' };
  },

  _cardHtml(d){
    const off = this._isCached(d);
    const offSize = off ? this._cachedSize(d) : 0;
    const readAt = (this._readPosition(d) || {}).page || 0;
    return '<div class="card sd-card">' +
      '<div class="sd-ic"><i class="ph ph-file-pdf"></i></div>' +
      '<div class="sd-main">' +
        '<div class="sd-title">' + esc(d.title) + '</div>' +
        (d.description ? '<div class="sd-desc">' + esc(d.description) + '</div>' : '') +
        '<div class="sd-meta"><span class="sd-tag">' + esc(STUDYDOC_LABELS[d.category] || 'Other') + '</span>' +
          (d.chapterId && subjChapterName(d.chapterId) ? '<span class="sd-tag">' + esc(subjChapterName(d.chapterId)) + '</span>' : '') +
          (this.newIds.has(d.id) ? '<span class="sd-new">New</span>' : '') +
          '<span>' + esc(formatBytes(d.sizeBytes)) + '</span>' +
          (off ? '<span class="sd-off"><i class="ph ph-check-circle"></i> Works offline' + (offSize ? ' · ' + esc(formatBytes(offSize)) : '') + '</span>' : '') + '</div>' +
        '<div class="sd-acts"><button type="button" class="btn btn-solid btn-sm" data-on-click="STUDYDOCS.open(\'' + escAttrJs(d.id) + '\')" title="' + (readAt > 1 ? 'Continue reading at page ' + readAt : 'Open this PDF') + '"><i class="ph ph-book-open"></i> ' + (readAt > 1 ? 'Continue p. ' + readAt : 'Read') + '</button>' +
          (off ? '<button type="button" class="btn btn-quiet btn-sm" data-on-click="STUDYDOCS.removeOffline(\'' + escAttrJs(d.id) + '\')"><i class="ph ph-trash"></i> Free up space</button>' : '') +
        '</div>' +
      '</div></div>';
  },

  /* The list asks whether every row is cached. Parsing the same JSON index
     once per row was the expensive part; keep the parsed list and a fid map
     until a cache write changes them. */
  _cacheIndex(){
    if (this._cacheIdx) return this._cacheIdx;
    const idx = this._read(this.CACHE_KEY, []);
    this._cacheIdx = Array.isArray(idx) ? idx : [];
    this._cacheById = new Map(this._cacheIdx.filter(x => x && x.id).map(x => [x.id, x]));
    return this._cacheIdx;
  },
  _invalidateCache(){ this._cacheIdx = null; this._cacheById = null; },
  _isCached(d){
    this._cacheIndex();
    const e = this._cacheById.get(d.id);
    return !!(e && e.updatedAt === d.updatedAt);
  },
  _cachedSize(d){
    this._cacheIndex();
    const e = this._cacheById.get(d.id);
    return (e && Number(e.size)) ? Number(e.size) : 0;
  },
  cacheStats(){
    const idx = this._cacheIndex();
    let count = 0, bytes = 0;
    idx.forEach(x => { if (x && x.id) { count++; bytes += Number(x.size) || 0; } });
    return { count, bytes };
  },
  _activityAt(d){
    const pos = this._readPosition(d);
    let at = pos && Number(pos.at) ? Number(pos.at) : 0;
    const u = Date.parse((d && (d.updatedAt || d.createdAt)) || '');
    if (Number.isFinite(u) && u > at) at = u;
    return at;
  },
  _readPosition(d){
    try {
      return (typeof PDFVIEW !== 'undefined' && typeof PDFVIEW.position === 'function')
        ? PDFVIEW.position('studydoc:' + d.id) : null;
    } catch (e) { return null; }
  },

  /* The most recently opened PDF that the student actually moved into. Home
     uses this instead of making them find the same note again. */
  recentReading(kind){
    const docs = (Array.isArray(this.docs) && this.docs.length)
      ? this.docs : this._read(this.LIST_KEY, []);
    let best = null;
    (Array.isArray(docs) ? docs : []).forEach(d => {
      if (!d || !d.id) return;
      const isQna = (typeof studyDocsIsQna === 'function' && studyDocsIsQna(d));
      const isObj = (typeof isObjNoteDoc === 'function' && isObjNoteDoc(d));
      const docKind = isQna ? 'qna' : (isObj ? 'objnote' : 'note');
      if (kind && kind !== docKind) return;
      const pos = this._readPosition(d);
      if (!pos || pos.page < 2) return;
      if (!best || (pos.at || 0) > (best.at || 0)) {
        best = {
          id: d.id,
          title: d.title || 'Untitled PDF',
          page: pos.page,
          total: pos.total || 0,
          at: pos.at || 0,
          kind: docKind
        };
      }
    });
    return best;
  },

  _mcqPacks(){
    if (typeof objQnaDocs !== 'function') return [];
    return objQnaDocs(this.docs)
      .filter(p => !p.doc || p.doc.status !== 'hidden')
      .sort((a, b) => (a.order - b.order) || a.chapterName.localeCompare(b.chapterName) || a.title.localeCompare(b.title));
  },

  render(note){
    const box = $('studydocs-body');
    if (!box) return;
    this._loadState();
    this._syncStateInput();
    
    const allPacks = this._mcqPacks();
    if (this.cat !== 'all' && this.cat !== 'objq') this.cat = 'all';
    if (this.cat === 'objq' && !allPacks.length) this.cat = 'all';
    
    const chapBar = this.chapter
      ? '<div class="banner" style="margin-bottom:var(--sp-2)"><i class="ph ph-funnel"></i><span>Showing PDFs for <b>' + esc(subjChapterName(this.chapter) || 'this chapter') + '</b>. <button type="button" class="btn btn-sm btn-quiet" data-on-click="STUDYDOCS.clearChapter()">Show all</button></span></div>' : '';
    const banner = chapBar + (note ? '<div class="banner banner-warning" style="margin-bottom:var(--sp-2)"><i class="ph ph-wifi-slash"></i><span>' + esc(note) + '</span></div>' : '');
    
    let list = this.cat === 'objq' ? [] : studyDocsFilter(this.docs, { cat: this.cat, q: this.q });
    if (this.chapter) list = list.filter(d => d.chapterId === this.chapter);
    const pool = list.slice();
    const recent = pool.slice().sort((a, b) => this._activityAt(b) - this._activityAt(a));
    if (this.quick === 'downloaded') list = list.filter(d => this._isCached(d));
    else if (this.quick === 'recent') list = recent.slice(0, 12);
    if (this.group === '__other') {
      if (!list.some(d => !this._chapterMeta(d).group)) this.group = '';
    } else if (this.group && !list.some(d => this._chapterMeta(d).group === this.group)) {
      this.group = '';
    }
    this._saveState();

    const qChips = $('sd-quick-chips');
    if (qChips) {
      const qFiltered = this.cat === 'objq' ? [] : pool;
      const qCount = (k) => k === 'recent' ? Math.min(12, qFiltered.length) : k === 'downloaded' ? qFiltered.filter(d => this._isCached(d)).length : qFiltered.length;
      const qOpt = (k, label) => '<button type="button" class="sd-chip' + (this.quick === k ? ' on' : '') + '" data-on-click="STUDYDOCS.setQuick(\'' + k + '\')" aria-pressed="' + (this.quick === k) + '">' + label + '<small>' + qCount(k) + '</small></button>';
      qChips.innerHTML = qFiltered.length ?
        qOpt('all', 'All') + qOpt('recent', 'Recent') + qOpt('downloaded', 'Downloaded') : '';
    }

    const groupCounts = {};
    list.forEach(d => { const g = this._chapterMeta(d).group || ''; groupCounts[g] = (groupCounts[g] || 0) + 1; });
    const groupKeys = ['A', 'B', 'C', 'D', ''].filter(g => groupCounts[g]);
    const gChips = $('sd-group-chips');
    if (gChips) {
      gChips.innerHTML = (this.cat === 'objq' || groupKeys.length < 2) ? '' :
        '<button type="button" class="sd-chip' + (this.group === '' ? ' on' : '') + '" data-on-click="STUDYDOCS.setGroup(\'\')">All<small>' + list.length + '</small></button>' +
        groupKeys.map(g => {
          const key = g || '__other';
          return '<button type="button" class="sd-chip' + (this.group === key ? ' on' : '') + '" data-on-click="STUDYDOCS.setGroup(\'' + esc(key) + '\')">' +
            (g ? 'Group ' + esc(g) : esc(qnaGroupName(''))) + '<small>' + groupCounts[g] + '</small></button>';
        }).join('');
    }

    const words = String(this.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    let packs = (this.cat === 'all' || this.cat === 'objq') && !this.chapter ? allPacks : [];
    if (words.length && packs.length) {
      packs = packs.filter(p => words.every(w => (p._hay || '').indexOf(w) !== -1));
    }

    if (!this._noteDocs().length && !allPacks.length) {
      const T = (s) => (typeof I18N !== 'undefined' ? I18N.t(s) : s);
      box.innerHTML = banner + '<div class="card"><div class="empty"><div class="empty-i"><i class="ph ph-file-pdf"></i></div>' +
        '<p>' + esc(T('No PDFs yet')) + '</p>' +
        '<p>' + esc(T('Model answers, chapter notes, and solved packs will appear here as they are published.')) + '</p>' +
        '<div class="empty-actions"><button type="button" class="btn btn-sm btn-solid" data-on-click="UI.go(\'subj-list\')"><i class="ph ph-pen-nib" aria-hidden="true"></i> ' + esc(T('Browse written bank')) + '</button></div>' +
      '</div></div>';
      return;
    }
    
    if (!list.length && !packs.length) {
      const quickEmpty = this.quick === 'downloaded'
        ? ['No downloaded PDFs yet', 'Open a PDF once while online and it is saved here for offline reading.', 'Show all PDFs', 'STUDYDOCS.setQuick(\'all\')']
        : this.quick === 'recent'
          ? ['No recent PDFs yet', 'PDFs you open appear here first.', 'Show all PDFs', 'STUDYDOCS.setQuick(\'all\')']
          : ['Nothing matches', 'Try a different word, or choose All.', 'Clear search', 'STUDYDOCS.setQClear()'];
      box.innerHTML = banner + '<div class="card"><div class="empty"><div class="empty-i"><i class="ph ph-magnifying-glass"></i></div><p>' + esc(quickEmpty[0]) + '</p><p>' + esc(quickEmpty[1]) + '</p>' +
        '<div class="empty-actions"><button type="button" class="btn btn-sm btn-quiet" data-on-click="' + quickEmpty[3] + '">' + esc(quickEmpty[2]) + '</button></div></div></div>';
      return;
    }
    
    requestAnimationFrame(() => {
      const packsHtml = (packs.length && typeof OBJ_QNA !== 'undefined' && typeof OBJ_QNA._renderPacksHtml === 'function')
        ? OBJ_QNA._renderPacksHtml(packs)
        : '';
      const chapters = (() => { try { return window.SUBJECTIVE_CHAPTERS || []; } catch (e) { return []; } })();
      const chOrder = chapters.map(c => c.id);
      const byGroup = {};
      list.forEach(d => {
        const meta = this._chapterMeta(d);
        const g = meta.group || '';
        if (this.group === '__other') { if (g) return; }
        else if (this.group && g !== this.group) return;
        (byGroup[g] = byGroup[g] || []).push({ d, meta });
      });
      const grpOrder = ['A', 'B', 'C', 'D', ''];
      const listHtml = list.length
        ? '<div class="qna-tree">' + grpOrder.filter(g => byGroup[g] && byGroup[g].length).map(g => {
            const grpName = (typeof qnaGroupName === 'function') ? qnaGroupName(g) : (g ? 'Group ' + g : 'Other');
            const byCh = new Map();
            byGroup[g].forEach(x => {
              const id = x.meta.chapterId;
              if (!byCh.has(id)) byCh.set(id, []);
              byCh.get(id).push(x);
            });
            const ids = [...byCh.keys()].sort((a, b) => {
              const ia = chOrder.indexOf(a), ib = chOrder.indexOf(b);
              return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || String(a).localeCompare(String(b));
            });
            const chHtml = ids.map(id => {
              const items = byCh.get(id);
              const meta = items[0].meta;
              const open = !!this.q || !!this.group || this._expanded.has(id);
              return '<div class="subj-group qna-group' + (open ? ' open' : '') + '">' +
                '<div class="subj-group-hd" data-on-click="STUDYDOCS.toggleChapter(\'' + escAttrJs(id) + '\')">' +
                  '<div><div>' + (meta.icon ? esc(meta.icon) + ' ' : '') + esc(meta.name) +
                    (meta.group ? ' <span style="color:var(--t3);font-weight:400">· Group ' + esc(meta.group) + '</span>' : '') + '</div>' +
                    '<div class="meta">' + items.length + ' PDF' + (items.length === 1 ? '' : 's') + '</div></div>' +
                  '<i class="ph ph-caret-right chev"></i>' +
                '</div>' +
                '<div class="subj-group-body"><div class="sd-list">' + items.map(x => this._cardHtml(x.d)).join('') + '</div></div>' +
              '</div>';
            }).join('');
            return '<section class="qna-sec-group"><h3 class="qna-sec-h">' + esc(grpName) + '</h3>' + chHtml + '</section>';
          }).join('') + '</div>'
        : '';
      box.innerHTML = banner +
        ((typeof READING_RESUME !== 'undefined' && READING_RESUME.chip) ? READING_RESUME.chip('note') : '') +
        packsHtml +
        listHtml;
      try {
        if (typeof renderMath === 'function') renderMath(box);
      } catch (e) { /* KaTeX optional */ }
    });
  },

  setQClear(){ this.q = ''; this.chapter = ''; this.quick = 'all'; this._syncStateInput(); this._saveState(); this.render(); },

  async _cacheSet(d, res){
    try {
      if (typeof QDB === 'undefined' || !res.base64) return;
      if (res.base64.length * 0.75 > this.MAX_CACHE_BYTES) return;
      if (!(await QDB.set('studydoc:' + d.id, { base64: res.base64, filename: res.filename || d.fileName || 'study.pdf' }))) return;
      let idx = this._cacheIndex().filter(x => x.id !== d.id);
      idx.push({ id: d.id, at: Date.now(), updatedAt: d.updatedAt, size: Math.round(res.base64.length * 0.75) });
      idx.sort((a, b) => b.at - a.at);
      this._write(this.CACHE_KEY, idx);
      this._invalidateCache();
      this.render();
    } catch (e) { window.warnCaught && window.warnCaught('js/features/study-docs.js', e); }
  },

  _purgeStale(){ /* intentionally does not delete anything */ },

  async removeOffline(id){
    this._purgeCache(id);
    this.render();
    toast('Removed from this device');
  },

  open(id, opts){
    const d = (this.docs || []).find(x => x.id === id) ||
      this._read(this.LIST_KEY, []).find(x => x.id === id);
    if (!d) { toast('That PDF is no longer available.'); return; }
    if (typeof ACCESS_GATE !== 'undefined' && typeof ACCESS_GATE.canOpenStudyDoc === 'function') {
      if (!ACCESS_GATE.canOpenStudyDoc(id)) {
        ACCESS_GATE.promptUpgrade('Free trial allows up to ' + ACCESS_GATE.FREE_STUDY_PDFS + ' study PDFs / solved Q&As. Upgrade for unlimited access.');
        return;
      }
      ACCESS_GATE.recordStudyOpen(id);
    }
    const nav = opts && opts.nav ? opts.nav : null;
    if (!window.PDFVIEW) { toast('The PDF reader did not load. Reload the page and try again.', 5000); return; }

    /* If the saved offline copy is broken, opening once more from the network
       must succeed — but never loop: at most one self-heal per shell-open. */
    const self = this;
    let healed = false;

    PDFVIEW.open({
      title: d.title,
      resumeKey: 'studydoc:' + d.id,
      offlineSaved: this._isCached(d),
      nav: nav,
      load: async () => {
        if (this._isCached(d)) {
          const hit = await QDB.get('studydoc:' + d.id);
          if (hit && hit.base64 && String(hit.base64).slice(0, 6) === 'JVBERi') {
            return { base64: hit.base64, filename: hit.filename || d.fileName, _fromCache: true };
          }
          /* A damaged cache entry (missing or not-a-PDF): drop it quietly and
             continue to the network path below, instead of failing forever. */
          this._purgeCache(d.id);
        }
        if (!this._online()) throw new Error('You are offline and this PDF was not saved on this device yet. Open it once while online.');
        /* A prefetch may already be downloading this exact PDF: wait for its
           result rather than asking the network for a second copy. */
        const pending = this._warming && this._warming[d.id];
        const res = (pending && await pending) || await this._fetchStudyPdf(d);
        if (res.base64) {
          /* The API can answer success with an error page's bytes. Refuse
             anything that is not a PDF, so a broken file never reaches the
             offline cache. */
          if (String(res.base64).slice(0, 6) !== 'JVBERi') {
            throw new Error('The server did not send a PDF for this document. Try again — if it keeps failing, ask your teacher to re-upload it.');
          }
          this._cacheSet(d, res); return { base64: res.base64, filename: res.filename || d.fileName, cachedNow: true };
        }
        if (!res.url) throw new Error('The server did not return a PDF URL.');
        const blob = await fetch(res.url).then(rr => {
          if (!rr.ok) throw new Error('The signed URL replied with HTTP ' + rr.status + '.');
          return rr.blob();
        });
        const base64 = await new Promise((ok, bad) => {
          const fr = new FileReader();
          fr.onload = () => ok(String(fr.result).split(',')[1]);
          fr.onerror = () => bad(new Error('Could not read the PDF.'));
          fr.readAsDataURL(blob);
        });
        /* Same guard for the signed-URL path: never cache a non-PDF. */
        if (String(base64).slice(0, 6) !== 'JVBERi') {
          throw new Error('That link did not return a PDF — it may have expired. Try again.');
        }
        this._cacheSet(d, { base64, filename: res.filename || d.fileName });
        return { base64, filename: res.filename || d.fileName, cachedNow: true };
      },
      onError: (err, info) => {
        if (info && info.fromCache && !healed) {
          healed = true;
          self._purgeCache(d.id);
          toast('The saved copy was damaged — re-downloading…', 4000);
          setTimeout(() => self.open(id, opts), 60);
        }
      }
    });
  },

  /* The one download in flight for a document. A prefetch and an open that
     land at the same time share this promise instead of fetching the same
     PDF twice; a failure resolves to null so each caller can decide. */
  _warm(id, doc){
    this._warming = this._warming || {};
    if (!this._warming[id]) {
      this._warming[id] = this._fetchStudyPdf(doc)
        .catch(e => { window.warnCaught && window.warnCaught('js/features/study-docs.js', e); return null; })
        .finally(() => { delete this._warming[id]; });
    }
    return this._warming[id];
  },

  /* Warm a PDF that is likely to be opened next — the reader's own "next
     question". Best effort: never throws, never shows a spinner, and skips a
     document that is already on the device or a device that is offline. */
  async prefetch(id){
    if (!id || typeof QDB === 'undefined') return false;
    const d = (this.docs || []).find(x => x.id === id) || this._read(this.LIST_KEY, []).find(x => x.id === id);
    if (!d) return false;
    if (this._isCached(d)) return true;
    if (!this._online()) return false;
    /* One warm download at a time: stepping quickly through questions must not
       stack several PDFs on a slow connection. A second request for the PDF
       already downloading still joins it. */
    const inFlight = this._warming && this._warming[id];
    if (this._warmBusy && !inFlight) return false;
    this._warmBusy = true;
    try {
      const res = await this._warm(id, d);
      if (!res || !res.base64 || String(res.base64).slice(0, 6) !== 'JVBERi') return false;
      if (!this._isCached(d)) this._cacheSet(d, res);
      return true;
    } finally {
      this._warmBusy = false;
    }
  },

  _purgeCache(id){
    try { QDB.del('studydoc:' + id); } catch (e) { window.warnCaught && window.warnCaught('js/features/study-docs.js', e); }
    this._write(this.CACHE_KEY, this._cacheIndex().filter(x => x.id !== id));
    this._invalidateCache();
  },
};

window.READING_RESUME = {
  recent(kind){
    try {
      return (typeof STUDYDOCS !== 'undefined' && typeof STUDYDOCS.recentReading === 'function')
        ? STUDYDOCS.recentReading(kind) : null;
    } catch (e) { return null; }
  },

  html(r){
    if (!r) return '';
    const mins = Math.max(1, Math.round((Date.now() - (r.at || 0)) / 60000));
    const when = mins < 60 ? mins + ' min ago' : Math.round(mins / 60) + ' h ago';
    const kind = r.kind === 'qna' ? 'Question & answer' : 'Notes';
    return '<button class="resume-chip" type="button" data-on-click="READING_RESUME.open()">' +
      '<i class="ph ph-book-open"></i>' +
      '<span class="grow">Continue reading <b>' + esc(r.title) + '</b>' +
        '<span class="t-cap" style="display:block;opacity:.7">' + esc(kind) +
          ' \u00b7 page ' + r.page + (r.total ? ' of ' + r.total : '') + ' \u00b7 ' + when +
        '</span>' +
      '</span>' +
      '<i class="ph ph-arrow-right arrow"></i>' +
    '</button>';
  },

  chip(kind){ return this.html(this.recent(kind)); },

  open(){
    const r = this.recent();
    if (!r) { toast('Nothing to continue reading yet.'); return; }
    if (typeof STUDYDOCS === 'undefined' || typeof STUDYDOCS.open !== 'function') return;
    STUDYDOCS.open(r.id);
  }
};

window.RECOVER = {
  REASONS: {
    'before-sync': 'Before combining with another device', 'before-restore': 'Before adding your cloud backup',
    'before-merge': 'Before a merge', 'before-import': 'Before loading a backup file',
    'before-recover': 'Before adding back a copy', 'before-account-switch': 'Before signing in as someone else', 'test': 'Test'
  },
  _msg(t, bad){ const m = $('recover-msg'); if (m) { m.textContent = t || ''; m.style.color = bad ? 'var(--danger)' : ''; } },
  _when(ms){ return fmtDateTime(ms, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); },
  _line(c){ return [c.wr + ' missed', c.bk + ' saved', c.fl + ' flagged', c.sessions + ' sessions'].join(' \u00b7 '); },

  render(){
    const box = $('recover-local');
    if (!box) return;
    const snaps = (typeof PSYNC !== 'undefined') ? PSYNC.listSnapshots() : [];
    
    requestAnimationFrame(() => {
      box.innerHTML = snaps.length ? snaps.map((s, i) =>
        '<div class="rec-row"><div class="rec-main"><div class="rec-t">' + esc(this._when(s.at)) + '</div>' +
        '<div class="rec-s">' + esc(this.REASONS[s.reason] || 'Before a sync') + '<br>' + esc(this._line(s.counts || {wr:0,bk:0,fl:0,sessions:0})) + '</div></div>' +
        '<button type="button" class="btn btn-a btn-sm" data-on-click="RECOVER.addLocal(' + i + ')">Add back</button></div>').join('')
        : '<div class="t-foot">Nothing yet. A copy is saved here automatically before any sync changes your data.</div>';
    });
  },

  async addLocal(i){
    this._msg('Adding\u2026');
    const out = await PSYNC.recoverSnapshot(i);
    this._done(out);
  },

  async loadCloud(){
    const box = $('recover-cloud');
    if (!S.online) { this._msg('Connect to the internet to see earlier cloud copies.', true); return; }
    box.innerHTML = '<div class="t-foot">Checking\u2026</div>';
    try {
      const entries = await PSYNC.listCloudHistory();
      requestAnimationFrame(() => {
        box.innerHTML = entries.length ? entries.map(e =>
          '<div class="rec-row"><div class="rec-main"><div class="rec-t">' + esc(this._when(new Date(e.savedAt).getTime())) + '</div>' +
          '<div class="rec-s">Earlier cloud copy \u00b7 ' + esc(formatBytes(e.chars)) + '</div></div>' +
          '<button type="button" class="btn btn-a btn-sm" data-on-click="RECOVER.addCloud(' + Number(e.slot) + ')">Add back</button></div>').join('')
          : '<div class="t-foot">No earlier cloud copies yet. The server starts keeping them from your next backup.</div>';
      });
    } catch (e) {
      box.innerHTML = '<button type="button" class="btn btn-quiet btn-sm" data-on-click="RECOVER.loadCloud()"><i class="ph ph-cloud-arrow-down"></i> Check earlier cloud copies</button>';
      this._msg(e.message || 'Could not load earlier cloud copies.', true);
    }
  },

  async addCloud(slot){
    this._msg('Adding\u2026');
    this._done(await PSYNC.recoverCloud(slot));
  },

  _done(out){
    if (!out || !out.ok) { this._msg((out && out.error) || 'That copy could not be added.', true); return; }
    const a = out.added, n = a.wr + a.bk + a.fl + a.sessions + a.notes;
    this._msg(n > 0 ? 'Added ' + [a.wr && a.wr + ' missed', a.bk && a.bk + ' saved', a.fl && a.fl + ' flagged', a.sessions && a.sessions + ' sessions', a.notes && a.notes + ' notes'].filter(Boolean).join(', ') + '. Nothing was removed.' : 'That copy had nothing new. Nothing was removed.');
    this.render();
  }
};