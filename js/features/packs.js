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

  /* Measure only what is on the device, so a pack's size never invents data for
     sets that were never downloaded. Results are cached for the session. */
  async measure(keys){
    const out = new Map();
    for (const k of keys) {
      const hit = this._sizes.get(k);
      if (hit != null) { out.set(k, hit); continue; }
      let v;
      try { v = await QDB.get(k); } catch (e) { v = null; }
      if (v == null) continue;
      const n = this._bytes(v);
      this._sizes.set(k, n);
      out.set(k, n);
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
    let measured = 0, measuredBytes = 0;
    sizes.forEach(n => { measured++; measuredBytes += n; });
    const avg = measured ? measuredBytes / measured : 0;
    const rows = packs.map(p => {
      let cached = 0, bytes = 0;
      p.refs.forEach(r => { if (sizes.has(r.key)) { cached++; bytes += sizes.get(r.key); } });
      const missing = p.refs.length - cached;
      return {
        id: p.id, name: p.name, lv: p.lv, level: p.level, total: p.refs.length,
        cached, missing, bytes,
        est: missing ? (avg > 0 ? Math.round(bytes + missing * avg) : null) : bytes
      };
    });
    const totalBytes = rows.reduce((n, r) => n + r.bytes, 0);
    const totalSets = rows.reduce((n, r) => n + r.total, 0);
    const cachedSets = rows.reduce((n, r) => n + r.cached, 0);
    const estAll = measured ? Math.round(totalBytes + (totalSets - cachedSets) * avg) : null;
    return { rows, measured, avg, totalBytes, totalSets, cachedSets, estAll };
  },

  async render(){
    const box = document.getElementById(this.SLOT);
    if (!box) return;
    let s;
    try { s = await this.stats(); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/packs.js', e); return; }
    if (!s.rows.length) { box.innerHTML = ''; return; }

    const tag = s.cachedSets === s.totalSets
      ? '<span class="ctag tg">' + esc(PACK_T('All saved')) + '</span>'
      : s.cachedSets
      ? '<span class="ctag ta">' + esc(PACK_T('{n} of {m} sets saved', { n: s.cachedSets, m: s.totalSets })) + '</span>'
      : '<span class="ctag tr">' + esc(PACK_T('Nothing saved yet')) + '</span>';

    const sizeLine = s.measured
      ? esc(PACK_T('{size} on this device', { size: this.fmt(s.totalBytes) })) +
        (s.estAll > s.totalBytes ? ' · ' + esc(PACK_T('{size} for everything', { size: '≈ ' + this.fmt(s.estAll) })) : '')
      : esc(PACK_T('Sizes appear after the first download'));

    let lastLevel = '';
    const rows = s.rows.map(r => {
      const head = r.level !== lastLevel ? (lastLevel = r.level, '<div class="t-foot" style="margin:.7rem 0 .2rem"><b>' + esc(r.level) + '</b></div>') : '';
      const state = r.missing === 0
        ? '<span class="ctag tg">' + esc(PACK_T('Saved')) + '</span>'
        : r.cached
        ? '<span class="ctag ta">' + esc(PACK_T('{n} of {m} saved', { n: r.cached, m: r.total })) + '</span>'
        : '<span class="ctag">' + esc(PACK_T('Not saved')) + '</span>';
      const size = r.cached
        ? esc(PACK_T('{size} on device', { size: this.fmt(r.bytes) })) +
          (r.est != null && r.est > r.bytes ? ' · ' + esc(PACK_T('{size} when complete', { size: '≈ ' + this.fmt(r.est) })) : '')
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
        '<div class="packs-row" style="padding:.5rem 0;border-top:1px solid var(--bd)">' +
          '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:.5rem">' +
            '<div style="min-width:0"><div style="font-weight:600;font-size:.82rem">' + esc(r.name) + '</div>' +
              '<div class="t-foot" style="font-size:.68rem">' + esc(PACK_T('{n} sets', { n: r.total })) + ' · ' + size + '</div></div>' +
            state +
          '</div>' +
          '<div class="bg" style="margin-top:.35rem">' + action + remove + '</div>' +
          '<div class="t-foot" id="pack-status-' + esc(r.id) + '" aria-live="polite"></div>' +
        '</div>';
    }).join('');

    box.innerHTML =
      '<div class="card">' +
        '<div class="card-hd"><h3><i class="ph ph-package"></i> ' + esc(PACK_T('Subject packs')) + '</h3>' + tag + '</div>' +
        '<p class="t-foot" style="line-height:1.55;margin-bottom:var(--sp-2)">' +
          esc(PACK_T('Take a whole subject with you: download it once, and each later visit only fetches what is missing and replaces sets that changed.')) +
        '</p>' +
        '<div class="t-foot" style="margin-bottom:.3rem">' + sizeLine + '</div>' +
        '<div>' + rows + '</div>' +
      '</div>';
  },

  _note(id, text){
    const el = document.getElementById('pack-status-' + id);
    if (el) el.textContent = text || '';
  },

  /* Delta sync. Missing sets are downloaded; sets already on the device are
     re-checked against the CDN and rewritten only when their content differs.
     A failed re-check keeps the copy already saved. */
  async sync(id){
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
          if (prev == null) {
            await QUIZ._fetch(ref.fid, ref.key);
            added++;
          } else {
            let fresh = null;
            try { fresh = await QUIZ._fetchFromCDN(ref.fid, 12000, { fresh: true }); }
            catch (e) { fresh = null; }
            if (fresh == null || (typeof fresh === 'object' && !Array.isArray(fresh) && fresh.success === false)) {
              unchanged++;                        /* keep the saved copy */
            } else if (JSON.stringify(prev) === JSON.stringify(fresh)) {
              unchanged++;
            } else if (await QDB.set(ref.key, fresh)) {
              updated++;
              this._sizes.delete(ref.key);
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
    toast(PACK_T('🗑 Removed {n} sets from {name}', { n: have.length, name: pack.name }));
    await this.render();
  }
};

window.PACKS = PACKS;
