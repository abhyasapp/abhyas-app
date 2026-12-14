// js/features/packs.js — offline subject packs.
//
// "Open a chapter once" is fine for a week of study and wrong for the week
// before an exam: you want the whole of Soil Mechanics on the phone before you
// leave the house. A pack is one subject (level + chapter) and every question
// set under it. This screen states how big a pack is before you start, downloads
// only what is missing, and on a later visit re-checks what is already saved and
// replaces only the sets whose content actually changed — a delta, not a
// re-download.
//
// Until 3.00 a check could cost one small request: content/manifest.json listed
// every set with the md5 and byte size of the file the CDN serves. The private
// content origin now refuses that file (403 "Direct access disabled"), so that
// nobody can download the whole index and its checksums in one request. The app
// does not ask for it: CONTENT_MANIFEST (js/core/config.js) is off, and a check
// reads the saved sets themselves instead. Every caller already handles "no
// manifest", so turning the flag on again needs no other change.
//
// MUST load AFTER: core/storage.js (QDB), features/cache.js (CACHE), and
// features/quiz-engine.js (QUIZ._fetch / _fetchFromCDN). ChapterData, S, ASK at
// call time.

const PACK_T = (s, v) => (typeof I18N !== 'undefined'
  ? I18N.t(s, v)
  : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m)));

const PACKS = {
  SLOT: 'packs-slot',
  _sizes: new Map(),       /* cacheKey -> stored JSON length, measured once */
  _running: false,
  HASH_KEY: 'abhyas_pack_hash',   /* cacheKey -> md5 of the set as downloaded */
  META_TTL: 5 * 60 * 1000,        /* how long a failed manifest read is remembered */
  _mf: undefined,                 /* fileId -> { md5, size }, or null once tried */
  _mfAt: 0, _mfP: null,
  _hashes: null, _hashesDirty: false,

  id(lv, ch){ return String(lv) + ':' + String(ch); },

  name(lv, ch){
    try { return ChapterData.chapterName(lv, ch) || ('Chapter ' + ch); }
    catch (e) { return 'Chapter ' + ch; }
  },
  levelLabel(lv){
    try { return ChapterData.levelLabel(lv) || String(lv); }
    catch (e) { return String(lv); }
  },
  _refs(){
    try { return (typeof ChapterData !== 'undefined' && ChapterData.allFileRefs) ? ChapterData.allFileRefs() : []; }
    catch (e) { return []; }
  },

  /* One pack per subject, in syllabus order (the level order the chapter data
     already defines), then by name so the list never moves under the finger. */
  list(refs){
    const by = new Map();
    (Array.isArray(refs) ? refs : []).forEach(r => {
      if (!r || !r.key) return;
      const id = PACKS.id(r.lv, r.ch);
      let p = by.get(id);
      if (!p) {
        p = { id, lv: String(r.lv), ch: String(r.ch), name: PACKS.name(r.lv, r.ch), level: PACKS.levelLabel(r.lv), refs: [] };
        by.set(id, p);
      }
      p.refs.push(r);
    });
    let levels = [];
    try { levels = (typeof ChapterData !== 'undefined' && ChapterData.levels) ? ChapterData.levels() : []; }
    catch (e) { levels = []; }
    const rank = lv => { const i = levels.indexOf(lv); return i < 0 ? 99 : i; };
    return [...by.values()].sort((a, b) => rank(a.lv) - rank(b.lv) || a.name.localeCompare(b.name));
  },

  /* Sizes are the stored JSON length: good enough to choose a pack on, and never
     a promise about network bytes (compression and caching change those). */
  fmt(bytes){
    if (bytes == null || !isFinite(bytes)) return '';
    if (bytes < 1024) return Math.round(bytes) + ' B';
    const kb = bytes / 1024;
    if (kb < 1000) return (kb < 10 ? kb.toFixed(1) : String(Math.round(kb))) + ' KB';
    const mb = kb / 1024;
    return (mb < 10 ? mb.toFixed(1) : String(Math.round(mb))) + ' MB';
  },
  _bytes(v){ try { return JSON.stringify(v == null ? null : v).length; } catch (e) { return 0; } },

  /* ── the content manifest ────────────────────────────────────────────
     Off by default: the content origin answers 403 for /manifest.json, so a
     request would only be refused and logged. With no manifest a saved set is
     checked by reading it (conditional request), which is what the app did
     before 2.98. The code below stays for a host that serves the file again. */
  _bases(){
    const out = [];
    const raw = (typeof QUIZ !== 'undefined' && QUIZ._rawBase) ? QUIZ._rawBase() : '';
    const cdn = (typeof QUIZ !== 'undefined' && QUIZ.CDN_BASE) || '';
    if (raw) out.push(raw);
    if (cdn && out.indexOf(cdn) === -1) out.push(cdn);
    return out;
  },
  async _fetchManifest(){
    if (!(window.ABHYAS_CONFIG && window.ABHYAS_CONFIG.CONTENT_MANIFEST)) return null;
    if (typeof fetch !== 'function') return null;
    for (const base of this._bases()) {
      let ctl = null;
      try { ctl = ('AbortController' in window) ? new AbortController() : null; } catch (e) { ctl = null; }
      const timer = setTimeout(() => { try { if (ctl) ctl.abort(); } catch (e) { /* already settled */ } }, 8000);
      try {
        const opts = ctl ? { signal: ctl.signal, cache: 'no-cache' } : { cache: 'no-cache' };
        const r = await fetch(base + '/manifest.json', opts);
        if (!r.ok) continue;
        const j = await r.json();
        if (j && j.files && typeof j.files === 'object') return j.files;
      } catch (e) { /* next mirror */ }
      finally { clearTimeout(timer); }
    }
    return null;
  },
  /* Memoised: the Offline screen, a sync and a stats pass all want the same
     manifest, and a failed read is retried after META_TTL rather than on
     every paint. Null means "no manifest right now"; the old per-set check
     still applies then. */
  async manifest(){
    if (this._mf && this._mf !== true) return this._mf;
    if (this._mf === null && this._mfAt && Date.now() - this._mfAt < this.META_TTL) return null;
    if (this._mfP) return this._mfP;
    if (typeof S !== 'undefined' && (!S.online || S.forcedOffline)) return null;
    this._mfAt = Date.now();
    this._mfP = this._fetchManifest().catch(() => null).then(files => {
      this._mf = (files && Object.keys(files).length) ? files : null;
      this._mfP = null;
      return this._mf;
    });
    return this._mfP;
  },

  /* The hash of the version a set was downloaded from, kept beside the set
     itself. It is what lets the next check trust the manifest without
     fetching the set: a corrected set has a new md5 in the manifest. */
  _hashMap(){
    if (!this._hashes) {
      try {
        const v = (typeof _load === 'function') ? _load(this.HASH_KEY, null) : null;
        this._hashes = (v && typeof v === 'object') ? v : {};
      } catch (e) {
        this._hashes = {};
      }
    }
    return this._hashes;
  },
  _remember(key, md5){
    const m = this._hashMap();
    if (md5) { if (m[key] !== md5) { m[key] = md5; this._hashesDirty = true; } }
    else if (key in m) { delete m[key]; this._hashesDirty = true; }
  },
  _forget(keys){
    const m = this._hashMap();
    (keys || []).forEach(k => { if (k in m) { delete m[k]; this._hashesDirty = true; } });
    this._flushHashes();
  },
  _flushHashes(){
    if (!this._hashesDirty) return;
    this._hashesDirty = false;
    try { if (typeof _save === 'function') _save(this.HASH_KEY, this._hashes); } catch (e) { /* cosmetic */ }
  },

  _q: '',
  _lv: '',
  _st: '',

  setQuery(q) {
    this._q = String(q || '').trim();
    this._renderListOnly();
  },
  setLevel(lv) {
    this._lv = String(lv || '');
    this._renderListOnly();
  },
  setStatus(st) {
    this._st = String(st || '');
    this._renderListOnly();
  },
  clearFilters() {
    this._q = ''; this._lv = ''; this._st = '';
    const qEl = document.getElementById('packs-search'); if (qEl) qEl.value = '';
    const lvEl = document.getElementById('packs-lv-filter'); if (lvEl) lvEl.value = '';
    const stEl = document.getElementById('packs-st-filter'); if (stEl) stEl.value = '';
    this._renderListOnly();
  },
  filterRows(rows, q, lv, st) {
    const query = String(q || '').trim().toLowerCase();
    return (Array.isArray(rows) ? rows : []).filter(r => {
      if (lv && r.lv !== lv) return false;
      if (st === 'saved' && !r.cached) return false;
      if (st === 'missing' && r.missing === 0) return false;
      if (query) {
        const hay = (r.name + ' ' + r.level + ' ' + r.ch + ' ' + r.id).toLowerCase();
        if (hay.indexOf(query) === -1) return false;
      }
      return true;
    });
  },

  /* Measure only what is on the device in bounded parallel chunks (~10x faster on large caches). */
  async measure(keys){
    const out = new Map();
    const list = Array.isArray(keys) ? keys : [];
    const miss = [];
    for (const k of list) {
      const hit = this._sizes.get(k);
      if (hit != null) out.set(k, hit);
      else miss.push(k);
    }
    const STEP = 12;
    for (let i = 0; i < miss.length; i += STEP) {
      const chunk = miss.slice(i, i + STEP);
      const vals = await Promise.all(chunk.map(k => {
        try { return QDB.get(k).catch(() => null); } catch (e) { return Promise.resolve(null); }
      }));
      chunk.forEach((k, idx) => {
        const v = vals[idx];
        if (v == null) return;
        const n = this._bytes(v);
        this._sizes.set(k, n);
        out.set(k, n);
      });
    }
    return out;
  },

  async stats(){
    const packs = this.list(this._refs());
    let have = new Set();
    try { have = new Set(await QDB.keys()); } catch (e) { have = new Set(); }
    const wanted = [];
    packs.forEach(p => p.refs.forEach(r => { if (have.has(r.key)) wanted.push(r.key); }));
    const sizes = await this.measure(wanted);
    const mf = await this.manifest();
    let measured = 0, measuredBytes = 0;
    sizes.forEach(n => { measured++; measuredBytes += n; });
    const avg = measured ? measuredBytes / measured : 0;
    /* The manifest states the real size of a set that has not been downloaded
       yet, so a projected size is no longer an average when it can be exact. */
    const rows = packs.map(p => {
      let cached = 0, bytes = 0, dl = 0, dlKnown = 0;
      p.refs.forEach(r => {
        if (sizes.has(r.key)) { cached++; bytes += sizes.get(r.key); return; }
        const e = mf && mf[r.fid];
        if (e && e.size > 0) { dl += e.size; dlKnown++; }
      });
      const missing = p.refs.length - cached;
      const est = missing === 0 ? bytes
        : (dlKnown === missing ? bytes + dl
        : (avg > 0 ? Math.round(bytes + missing * avg) : null));
      return {
        id: p.id, ch: p.ch, name: p.name, lv: p.lv, level: p.level, total: p.refs.length,
        cached, missing, bytes,
        dl: (missing && dlKnown === missing) ? dl : null,
        est
      };
    });
    const totalBytes = rows.reduce((n, r) => n + r.bytes, 0);
    const totalSets = rows.reduce((n, r) => n + r.total, 0);
    const cachedSets = rows.reduce((n, r) => n + r.cached, 0);
    const missingSets = totalSets - cachedSets;
    const dlKnownSets = rows.reduce((n, r) => n + (r.dl != null ? (r.total - r.cached) : 0), 0);
    const dlTotal = rows.reduce((n, r) => n + (r.dl || 0), 0);
    const dlAll = (missingSets && dlKnownSets === missingSets) ? dlTotal : null;
    const estAll = !missingSets ? totalBytes
      : (dlAll != null ? totalBytes + dlAll
      : (avg > 0 ? Math.round(totalBytes + missingSets * avg) : null));
    return { rows, measured, avg, totalBytes, totalSets, cachedSets, missingSets, dlAll, estAll };
  },

  _lastStats: null,

  _renderListOnly(){
    const listBox = document.getElementById('packs-list-body');
    const s = this._lastStats;
    if (!listBox || !s) return;

    const filtered = this.filterRows(s.rows, this._q, this._lv, this._st);
    if (!filtered.length) {
      listBox.innerHTML =
        '<div class="empty">' +
          '<div class="empty-i"><i class="ph ph-funnel-x"></i></div>' +
          '<p>' + esc(PACK_T('No chapters match these filters.')) + '</p>' +
          '<button class="btn btn-sm btn-quiet u-mt-2" type="button" data-on-click="PACKS.clearFilters()">' + esc(PACK_T('Show all chapters')) + '</button>' +
        '</div>';
      return;
    }

    let lastLevel = '';
    const levelStats = new Map();
    s.rows.forEach(r => {
      const cur = levelStats.get(r.lv) || { level: r.level, missing: 0, total: 0, cached: 0 };
      cur.missing += r.missing; cur.total += r.total; cur.cached += r.cached;
      levelStats.set(r.lv, cur);
    });

    listBox.innerHTML = filtered.map(r => {
      let head = '';
      if (r.level !== lastLevel) {
        lastLevel = r.level;
        const ls = levelStats.get(r.lv);
        const lvJs = escAttrJs(r.lv);
        const lvBtn = ls && ls.missing > 0
          ? '<button class="btn btn-sm btn-quiet" type="button" data-on-click="PACKS.syncLevel(\'' + lvJs + '\')"><i class="ph ph-download-simple"></i> ' + esc(PACK_T('Sync level ({n})', { n: ls.missing })) + '</button>'
          : '';
        head = '<div class="packs-lv-hd"><b>' + esc(r.level) + '</b>' + lvBtn + '</div>';
      }
      const state = r.missing === 0
        ? '<span class="ctag tg">' + esc(PACK_T('Saved')) + '</span>'
        : r.cached
        ? '<span class="ctag ta">' + esc(PACK_T('{n} of {m} saved', { n: r.cached, m: r.total })) + '</span>'
        : '<span class="ctag">' + esc(PACK_T('Not saved')) + '</span>';
      const pct = r.total ? Math.round((r.cached / r.total) * 100) : 0;
      const size = r.cached
        ? esc(PACK_T('{size} on device', { size: this.fmt(r.bytes) })) +
          (r.est != null && r.est > r.bytes ? ' · ' + esc(PACK_T('{size} when complete', { size: '≈ ' + this.fmt(r.est) })) : '')
        : r.dl != null
        ? esc(PACK_T('{size} to download', { size: '≈ ' + this.fmt(r.dl) }))
        : esc(PACK_T('size shown after download'));
      const idJs = escAttrJs(r.id);
      const action = r.missing
        ? '<button class="btn btn-sm btn-solid" type="button" data-on-click="PACKS.sync(\'' + idJs + '\')"><i class="ph ph-download-simple"></i> ' +
            esc(PACK_T('Download {n}', { n: r.missing })) + '</button>'
        : '<button class="btn btn-sm btn-quiet" type="button" data-on-click="PACKS.sync(\'' + idJs + '\')"><i class="ph ph-arrows-clockwise"></i> ' +
            esc(PACK_T('Check for updates')) + '</button>';
      const remove = r.cached
        ? '<button class="btn btn-sm btn-r" type="button" data-on-click="PACKS.remove(\'' + idJs + '\')"><i class="ph ph-trash"></i> ' + esc(PACK_T('Remove')) + '</button>'
        : '';
      return head +
        '<div class="packs-row">' +
          '<div class="packs-row-top">' +
            '<div class="packs-row-info"><div class="packs-row-name">' + esc(r.name) + '</div>' +
              '<div class="t-foot">' + esc(PACK_T('{n} sets', { n: r.total })) + ' · ' + size + '</div></div>' +
            state +
          '</div>' +
          '<div class="pack-pb" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100" aria-label="' + esc(r.name) + '"><div class="pack-pf" style="width:' + pct + '%"></div></div>' +
          '<div class="bg u-mt-2">' + action + remove + '</div>' +
          '<div class="t-foot" id="pack-status-' + esc(r.id) + '" aria-live="polite"></div>' +
        '</div>';
    }).join('');
  },

  async render(){
    const box = document.getElementById(this.SLOT);
    if (!box) return;
    let s;
    try { s = await this.stats(); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/packs.js', e); return; }
    if (!s.rows.length) { box.innerHTML = ''; return; }
    this._lastStats = s;

    const tagText = s.cachedSets === s.totalSets
      ? PACK_T('All saved')
      : s.cachedSets
      ? PACK_T('{n} of {m} sets saved', { n: s.cachedSets, m: s.totalSets })
      : PACK_T('Nothing saved yet');
    const tagCls = s.cachedSets === s.totalSets ? 'ctag tg' : s.cachedSets ? 'ctag ta' : 'ctag tr';

    const sizeLine = s.measured
      ? esc(PACK_T('{size} on this device', { size: this.fmt(s.totalBytes) })) +
        (s.estAll > s.totalBytes ? ' · ' + esc(PACK_T('{size} for everything', { size: '≈ ' + this.fmt(s.estAll) })) : '')
      : s.dlAll != null
      ? esc(PACK_T('{size} to download everything', { size: '≈ ' + this.fmt(s.dlAll) }))
      : esc(PACK_T('Sizes appear after the first download'));

    const lvOptions = [];
    const seenLv = new Set();
    s.rows.forEach(r => {
      if (seenLv.has(r.lv)) return;
      seenLv.add(r.lv);
      lvOptions.push({ lv: r.lv, label: r.level });
    });

    const hasShell = !!document.getElementById('packs-list-body');
    if (!hasShell) {
      box.innerHTML =
        '<div class="card">' +
          '<div class="card-hd"><h3><i class="ph ph-package"></i> ' + esc(PACK_T('Subject packs')) + '</h3><span id="packs-summary-tag" class="' + tagCls + '">' + esc(tagText) + '</span></div>' +
          '<p class="t-foot packs-lead">' +
            esc(PACK_T('Download specific chapters you need right now, or check a saved chapter for updates (only changed sets are fetched).')) +
          '</p>' +
          '<div class="t-foot u-mb-2" id="packs-size-line">' + sizeLine + '</div>' +
          '<div class="toolbar packs-toolbar">' +
            '<input type="search" id="packs-search" placeholder="' + esc(PACK_T('Search chapter…')) + '" aria-label="' + esc(PACK_T('Search chapter')) + '" value="' + esc(this._q) + '" data-on-input="PACKS.setQuery(this.value)">' +
            '<select id="packs-lv-filter" aria-label="' + esc(PACK_T('Filter by level')) + '" data-on-change="PACKS.setLevel(this.value)">' +
              '<option value="">' + esc(PACK_T('All levels')) + '</option>' +
              lvOptions.map(o => '<option value="' + esc(o.lv) + '"' + (this._lv === o.lv ? ' selected' : '') + '>' + esc(o.label) + '</option>').join('') +
            '</select>' +
            '<select id="packs-st-filter" aria-label="' + esc(PACK_T('Filter by download status')) + '" data-on-change="PACKS.setStatus(this.value)">' +
              '<option value=""' + (this._st === '' ? ' selected' : '') + '>' + esc(PACK_T('All chapters')) + '</option>' +
              '<option value="saved"' + (this._st === 'saved' ? ' selected' : '') + '>' + esc(PACK_T('Saved on device')) + '</option>' +
              '<option value="missing"' + (this._st === 'missing' ? ' selected' : '') + '>' + esc(PACK_T('Needs download')) + '</option>' +
            '</select>' +
          '</div>' +
          '<div id="packs-list-body"></div>' +
        '</div>';
    } else {
      const tEl = document.getElementById('packs-summary-tag');
      if (tEl) { tEl.className = tagCls; tEl.textContent = tagText; }
      const sEl = document.getElementById('packs-size-line');
      if (sEl) sEl.innerHTML = sizeLine;
    }

    this._renderListOnly();
  },

  async syncLevel(lv){
    if (typeof ACCESS_GATE !== 'undefined' && !ACCESS_GATE.canDownloadOffline()) {
      ACCESS_GATE.promptUpgrade('Bulk offline level packs unlock after payment verification.');
      return null;
    }
    if (this._running) { toast(PACK_T('A download is already running')); return null; }
    if (typeof CACHE !== 'undefined' && typeof CACHE.dl === 'function') {
      await CACHE.dl([lv]);
      await this.render();
      return true;
    }
    return null;
  },

  _note(id, text){
    const el = document.getElementById('pack-status-' + id);
    if (el) el.textContent = text || '';
  },

  /* Delta sync. Missing sets are downloaded; sets already on the device are
     re-checked against the CDN and rewritten only when their content differs.
     A failed re-check keeps the copy already saved. */
  async sync(id){
    if (typeof ACCESS_GATE !== 'undefined' && !ACCESS_GATE.canDownloadOffline()) {
      ACCESS_GATE.promptUpgrade('Offline chapter packs unlock after payment verification.');
      return null;
    }
    if (this._running) { toast(PACK_T('A download is already running')); return null; }
    const pack = this.list(this._refs()).find(p => p.id === id);
    if (!pack) return null;
    if (typeof S !== 'undefined' && (!S.online || S.forcedOffline)) {
      toast(PACK_T('Connect to the internet to download a pack.'));
      return null;
    }

    this._running = true;
    const total = pack.refs.length;
    const scope = pack.id;
    const mf = await this.manifest();
    const hashes = this._hashMap();
    let done = 0, added = 0, updated = 0, unchanged = 0, failed = 0;
    const pb = document.getElementById('cpb');
    const pf = document.getElementById('cpf');
    const txt = document.getElementById('cptxt');
    /* css/app.css keeps .cpb at display:none; only an inline value reveals it. */
    if (pb) pb.style.display = 'block';

    const paint = (msg) => {
      if (txt) txt.textContent = msg;
      if (pf) pf.style.width = Math.round((done / total) * 100) + '%';
    };
    paint(PACK_T('Checking {name}…', { name: pack.name }));
    this._note(scope, PACK_T('Checking {n} sets…', { n: total }));

    const queue = pack.refs.slice();
    const worker = async () => {
      for (;;) {
        const ref = queue.shift();
        if (!ref) return;
        try {
          const prev = await QDB.get(ref.key);
          const entry = mf ? mf[ref.fid] : null;
          if (prev == null) {
            await QUIZ._fetch(ref.fid, ref.key);
            added++;
            this._remember(ref.key, entry && entry.md5);
          } else if (entry && hashes[ref.key] === entry.md5) {
            /* The manifest's hash matches the copy saved from that same version:
               nothing to read, nothing to write, no request at all. */
            unchanged++;
          } else {
            let fresh = null;
            try { fresh = await QUIZ._fetchFromCDN(ref.fid, 12000, { fresh: true }); }
            catch (e) { fresh = null; }
            if (fresh == null || (typeof fresh === 'object' && !Array.isArray(fresh) && fresh.success === false)) {
              unchanged++;                        /* keep the saved copy */
            } else if (JSON.stringify(prev) === JSON.stringify(fresh)) {
              unchanged++;
              this._remember(ref.key, entry && entry.md5);
            } else if (await QDB.set(ref.key, fresh)) {
              updated++;
              this._sizes.delete(ref.key);
              this._remember(ref.key, entry && entry.md5);
            } else {
              failed++;
            }
          }
        } catch (e) {
          failed++;
        }
        done++;
        paint(PACK_T('{name} · {done} of {total}', { name: pack.name, done, total }));
        this._note(scope, PACK_T('{done} of {total} checked', { done, total }));
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, total) }, worker));

    this._running = false;
    this._flushHashes();
    if (pb) pb.style.display = 'none';
    if (pf) pf.style.width = '0%';

    const bits = [];
    if (added) bits.push(PACK_T(added === 1 ? '{n} new set' : '{n} new sets', { n: added }));
    if (updated) bits.push(PACK_T(updated === 1 ? '{n} updated' : '{n} updated', { n: updated }));
    if (!added && !updated) bits.push(PACK_T('already up to date'));
    if (failed) bits.push(PACK_T('{n} could not be saved', { n: failed }));
    const msg = PACK_T('{name}: {summary}.', { name: pack.name, summary: bits.join(', ') });
    this._note(scope, msg);
    toast(PACK_T('📦 {msg}', { msg }), failed ? 7000 : 4000);
    await this.render();
    try { if (typeof CACHE !== 'undefined' && CACHE._paintSummary) CACHE._paintSummary(); } catch (e) { /* optional */ }
    return { added, updated, unchanged, failed, total };
  },

  async remove(id){
    const pack = this.list(this._refs()).find(p => p.id === id);
    if (!pack) return;
    let have;
    try {
      const keys = new Set(await QDB.keys());
      have = pack.refs.filter(r => keys.has(r.key)).map(r => r.key);
    } catch (e) { have = []; }
    if (!have.length) { toast(PACK_T('Nothing from this pack is saved on this device')); return; }
    if (typeof ASK !== 'undefined' && ASK.confirm) {
      const ok = await ASK.confirm({
        title: PACK_T('Remove {name}?', { name: pack.name }),
        body: PACK_T('This frees space by removing {n} saved sets from this device. Your progress stays. You can download the pack again any time.', { n: have.length }),
        ok: PACK_T('Remove'),
        danger: true
      });
      if (!ok) return;
    }
    for (const k of have) {
      try { await QDB.del(k); } catch (e) { window.warnCaught && window.warnCaught('js/features/packs.js', e); }
      this._sizes.delete(k);
    }
    this._forget(have);
    toast(PACK_T('🗑 Removed {n} sets from {name}', { n: have.length, name: pack.name }));
    await this.render();
    try { if (typeof CACHE !== 'undefined' && CACHE._paintSummary) CACHE._paintSummary(); } catch (e) { /* optional */ }
  }
};

window.PACKS = PACKS;
