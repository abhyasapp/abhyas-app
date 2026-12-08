// js/features/local-file.js — practise a set from files on this computer, or
// from the question bank hosted with the app.
//
// Two sources, one loader:
//   1. .json files (or a folder) picked from this computer;
//   2. question-bank/index.json + question-bank/<file>, fetched from this site
//      and treated exactly like a picked file.
// Opening is READ-ONLY: it fills S.localQs and starts the quiz. Nothing is
// downloaded into QDB, no chapter is changed and no progress is written.
//
// MUST load AFTER: core/state.js, core/question.js (normQ), core/text.js
// (pluralize, esc), core/toast.js (toast).

const LOC = {
  _label: '',
  _topics: null,

  /* Read one File as text. */
  _readFile(f) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = e => resolve(String(e.target.result || ''));
      r.onerror = () => reject(new Error('read failed'));
      r.readAsText(f);
    });
  },

  /* Read picked files, then hand the parsed JSON to _ingest. */
  async _load(files) {
    const list = Array.from(files || []).filter(f => f && /\.json$/i.test(f.name));
    if (!list.length) { toast('❌ Choose a .json question file'); return []; }

    const nameEl = document.getElementById('loc-file-name');
    if (nameEl) nameEl.textContent = list.length === 1 ? list[0].name : list.length + ' files';
    const info = document.getElementById('loc-info');
    if (info) { info.style.display = ''; info.style.color = ''; info.textContent = 'Reading ' + pluralize(list.length, 'file') + '…'; }

    const raws = [];
    let bad = 0;
    for (const f of list) {
      try {
        const raw = JSON.parse(await this._readFile(f));
        if (raw && typeof raw === 'object') raws.push({ name: f.name, raw });
        else bad++;
      } catch (e) { bad++; }
    }
    return this._ingest(raws, bad);
  },

  /* Parse already-read JSON documents into S.localQs. Used by both sources. */
  _ingest(raws, bad) {
    raws = raws || [];
    bad = bad || 0;
    const all = [];
    let withQuestions = 0;
    let firstChapter = '';
    raws.forEach((item, i) => {
      /* A unique fid per file so question uids cannot collide when several
         files are opened together. A single file keeps the old 'local'. */
      const fid = raws.length === 1 ? 'local' : 'local' + (i + 1);
      const qs = (() => { try { return normQ(item.raw, fid); } catch (e) { return []; } })();
      if (!qs || !qs.length) { bad++; return; }
      withQuestions++;
      all.push(...qs);
      if (!firstChapter) {
        const named = String(item.raw.chapter || item.raw.chapter_title || '').trim();
        if (named) firstChapter = named;
      }
    });

    const info = document.getElementById('loc-info');
    if (!all.length) {
      if (info) {
        info.style.display = '';
        info.style.color = 'var(--ros,#B3261E)';
        info.textContent = '❌ No valid questions found in ' + pluralize(raws.length, 'file') + '.';
      }
      toast('❌ No valid questions found in those files');
      return [];
    }

    S.localQs = all;
    const first = raws[0] && raws[0].name;
    LOC._label = withQuestions === 1
      ? (firstChapter || first || 'Local File')
      : (firstChapter ? firstChapter + ' + ' + (withQuestions - 1) + ' more' : withQuestions + ' files');

    const pr = document.getElementById('loc-pr'), ex = document.getElementById('loc-ex');
    if (pr) pr.disabled = false;
    if (ex) ex.disabled = false;
    if (info) {
      info.style.display = '';
      info.style.color = '';
      info.textContent = `✅ ${pluralize(all.length, 'question')} loaded from "${LOC._label}"` + (bad ? ` (${pluralize(bad, 'file')} skipped)` : '');
    }
    toast(`✅ ${pluralize(all.length, 'question')} ready`);
    return all;
  },

  /* data-on-change on the file and folder inputs: pass the input element. */
  onFile(input) {
    return this._load(input && input.files);
  },

  /* ── the question bank hosted with the app ─────────────────────────── */

  /* Tell the student whether the hosted bank is on this device. The service
     worker keeps question-bank/* in its shell cache, so this is a cache
     lookup, not a second download. */
  _bankUrl(p) {
    try { return new URL('question-bank/' + p, document.baseURI).href; } catch (e) { return ''; }
  },
  async repoState() {
    const el = document.getElementById('loc-repo-state');
    if (!el) return;
    let saved = false;
    try {
      const url = this._bankUrl('index.json');
      if (url && typeof caches !== 'undefined' && caches.match) saved = !!(await caches.match(url));
    } catch (e) { saved = false; }
    el.innerHTML = saved
      ? '<i class="ph ph-check-circle" style="color:var(--success)"></i> Saved on this device \u2014 chapters you open here also open with no connection.'
      : '<i class="ph ph-cloud-arrow-down"></i> Opens with a connection; after that it is saved on this device.';
  },

  /* Fetch question-bank/index.json once and fill the chapter picker. */
  async loadIndex() {
    const sel = document.getElementById('loc-repo-file');
    if (this._topics) { this.fillFiles(''); this.repoState(); return this._topics; }
    if (sel) sel.innerHTML = '<option value="">Loading…</option>';
    try {
      const r = await fetch('question-bank/index.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const o = await r.json();
      const topics = Array.isArray(o && o.topics) ? o.topics : [];
      this._topics = topics.filter(t => t && t.chapter && t.file);
      this.fillFiles('');
      this.repoState();
      return this._topics;
    } catch (e) {
      if (sel) sel.innerHTML = '<option value="">Question bank unavailable offline</option>';
      this.repoState();
      return [];
    }
  },

  /* data-on-input on the search box: narrow the chapter list by name. */
  fillFiles(q) {
    const sel = document.getElementById('loc-repo-file');
    if (!sel) return;
    /* Remember the choice: typing in the search box must not silently forget
       the chapter the student already picked. */
    const keep = sel.value;
    const typed = String(q || '').trim();
    const needle = typed.toLowerCase();
    const topics = (this._topics || []).filter(t => !needle
      || (String(t.chapter) + ' ' + String(t.subject || '')).toLowerCase().indexOf(needle) !== -1);

    const groups = [];
    const by = new Map();
    topics.forEach(t => {
      const s = String(t.subject || 'Questions');
      if (!by.has(s)) { by.set(s, []); groups.push(s); }
      by.get(s).push(t);
    });

    let html = '<option value="">Choose a chapter…</option>';
    groups.forEach(s => {
      html += '<optgroup label="' + esc(s) + '">';
      by.get(s).forEach(t => {
        html += '<option value="' + esc(String(t.chapter_id)) + '">' + esc(String(t.chapter))
          + ' — ' + (Number(t.count) || 0) + ' q</option>';
      });
      html += '</optgroup>';
    });
    /* A search that matches nothing used to leave a one-item list that looked
       like the bank was empty. Say what happened instead. */
    if (!groups.length && typed) {
      html += '<option value="" disabled>No chapter matches “' + esc(typed) + '”</option>';
    }

    sel.innerHTML = html;
    /* Keep the earlier pick when it survives the filter; otherwise fall back to
       the placeholder, which is what a native select does anyway. */
    if (keep && Array.prototype.some.call(sel.options, o => o.value === keep)) sel.value = keep;
    this.label(sel);
  },

  /* The selected chapter is what the picker shows, and a long name is clipped
     at phone widths, so keep the full text available as a tooltip. */
  label(sel) {
    sel = sel || document.getElementById('loc-repo-file');
    if (!sel) return;
    const o = sel.selectedOptions && sel.selectedOptions[0];
    sel.title = o && o.value ? String(o.textContent) : '';
  },

  /* data-on-click: fetch the chosen chapter from the site and load it. */
  async openRepo() {
    const sel = document.getElementById('loc-repo-file');
    const id = sel && sel.value;
    const t = (this._topics || []).find(x => String(x.chapter_id) === String(id));
    if (!t) { toast('Choose a chapter first'); return []; }

    /* index.json stores a Windows path; the files sit flat beside it. */
    const base = String(t.file).split(/[\\/]/).pop();
    const info = document.getElementById('loc-info');
    if (info) { info.style.display = ''; info.style.color = ''; info.textContent = 'Downloading “' + t.chapter + '”…'; }

    try {
      const r = await fetch('question-bank/' + encodeURIComponent(base), { cache: 'no-cache' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const raw = await r.json();
      this.repoState();
      return this._ingest([{ name: base, raw }]);
    } catch (e) {
      if (info) {
        info.style.display = '';
        info.style.color = 'var(--ros,#B3261E)';
        info.textContent = '❌ Could not open that chapter. Check your connection and try again.';
      }
      toast('❌ Could not open that chapter');
      return [];
    }
  },

  start(mode) {
    if (!S.localQs || !S.localQs.length) { toast('Open a set first'); return; }
    QUIZ.startWith([...S.localQs], mode, LOC._label || 'Local File');
  }
};

window.LOC = LOC;

/* Warm the hosted list when the screen opens (and when a direct #local load
   settles), so the select is ready by the time the student looks at it. */
if (typeof UI !== 'undefined' && UI.onEnter) UI.onEnter('local', () => LOC.loadIndex());
function _repoBoot() { try { if (UI.cur === 'local') LOC.loadIndex(); } catch (e) { /* router not ready */ } }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(_repoBoot, 0));
else setTimeout(_repoBoot, 0);
