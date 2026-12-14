// js/features/local-file.js — practise a set from .json files on this computer.
// Opening is READ-ONLY: it fills S.localQs and starts the quiz. Nothing is
// downloaded into QDB, no chapter is changed and no progress is written.
//
// MUST load AFTER: core/state.js, core/question.js (normQ), core/text.js
// (pluralize, esc), core/toast.js (toast).

const LOC = {
  _label: '',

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

  start(mode) {
    if (!S.localQs || !S.localQs.length) { toast('Open a set first'); return; }
    QUIZ.startWith([...S.localQs], mode, LOC._label || 'Local File');
  }
};

window.LOC = LOC;
