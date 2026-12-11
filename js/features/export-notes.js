// js/features/export-notes.js — export question notes as JSON or plain text.
// (Used by the Home Tools card and the Backup file card in Data.)

/* Notes are stored under a question's id ('q:48213', 'q:G0011.110001'), which means
   nothing to a person. An export must say WHICH question each note is about: the
   readable QN number, the id, and the question text whenever this device has it
   (from the Library, the saved list or the wrong bank). */
(function () {
  'use strict';

  /* The export's own messages follow the app's language (English when the key is missing). */
  const T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

  const _noteRows = () => {
    let notes = {};
    try { notes = JSON.parse(localStorage.getItem('abhyas_qnotes') || '{}') || {}; } catch (e) { notes = {}; }
    const known = [];
    try { if (typeof LIBRARY !== 'undefined' && Array.isArray(LIBRARY._entries)) known.push.apply(known, LIBRARY._entries); } catch (e) { /* optional */ }
    try { if (typeof S !== 'undefined') [S.bk, S.fl, S.wr].forEach(l => { if (Array.isArray(l)) known.push.apply(known, l); }); } catch (e) { /* optional */ }
    return Object.keys(notes).map(key => {
      const k = (typeof QKEY !== 'undefined') ? QKEY.ids(key.indexOf('q:') === 0 ? key : 'u:' + key) : {};
      let row = null;
      if (typeof QKEY !== 'undefined') row = known.find(x => x && x.q && QKEY.same(x, key.indexOf('q:') === 0 ? key : 'u:' + key)) || null;
      const r = row ? QKEY.ids(row) : k;
      /* The note carried its question when it was saved: use that copy when the
         chapter file is not on this device. */
      const saved = (typeof QNOTE !== 'undefined' && QNOTE.meta) ? QNOTE.meta(key) : null;
      return {
        qn: (r.pqn || r.nid || (row && row.qid) || (saved && (saved.pqn || saved.nid)) || '') + '',
        nid: r.nid || (saved && saved.nid) || '', pqn: r.pqn || (saved && saved.pqn) || '',
        key: key,
        question: row ? String(row.q || '') : (saved ? String(saved.q || '') : ''),
        options: (row && Array.isArray(row.options)) ? row.options.slice()
          : (saved && Array.isArray(saved.options)) ? saved.options.slice() : [],
        correct: row && row.correct != null ? row.correct : (saved ? saved.correct : undefined),
        note: String(notes[key] || '')
      };
    }).filter(x => x.note);
  };

  const _download = (name, text, type) => {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  window.EXPORTNOTES = {
    rows: _noteRows,
    run() {
      try {
        const rows = _noteRows();
        if (!rows.length) { if (typeof toast === 'function') toast(T('You have no question notes yet.')); return; }
        const raw = JSON.parse(localStorage.getItem('abhyas_qnotes') || '{}');
        const payload = {
          exportedAt: new Date().toISOString(),
          count: rows.length,
          /* readable list: which question each note is about */
          notes: rows.map(r => ({ qn: r.qn, nid: r.nid || undefined, pqn: r.pqn || undefined, question: r.question || undefined,
            options: (r.options && r.options.length) ? r.options : undefined,
            correct: r.correct === undefined ? undefined : r.correct,
            note: r.note })),
          /* the stored form, so a restore is exact */
          raw: raw
        };
        _download('abhyas_notes_' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(payload, null, 2), 'application/json');
        if (typeof toast === 'function') toast(T(rows.length === 1 ? 'Exported {n} note' : 'Exported {n} notes', { n: rows.length }));
      } catch (e) {
        if (typeof toast === 'function') toast(T('Could not export notes: {e}', { e: (e && e.message) || 'unknown' }), 5000);
      }
    },
    /* Plain text: something to print, or hand to a teacher, with the QN to quote. */
    text() {
      const rows = _noteRows();
      const lines = ['Abhyas \u2014 my question notes', 'Exported ' + fmtDate(new Date()), ''];
      rows.forEach((r, i) => {
        lines.push((i + 1) + '. ' + (r.qn ? 'QN ' + r.qn : 'Question') + (r.nid && String(r.nid) !== r.qn ? '  (id ' + r.nid + ')' : ''));
        if (r.question) lines.push('   ' + r.question.replace(/\s+/g, ' ').trim());
        lines.push('   Note: ' + r.note.replace(/\n/g, '\n         '));
        lines.push('');
      });
      return lines.join('\n');
    },
    runText() {
      try {
        const rows = _noteRows();
        if (!rows.length) { if (typeof toast === 'function') toast(T('You have no question notes yet.')); return; }
        _download('abhyas_notes_' + new Date().toISOString().slice(0, 10) + '.txt', window.EXPORTNOTES.text(), 'text/plain');
        if (typeof toast === 'function') toast(T(rows.length === 1 ? 'Exported {n} note as text' : 'Exported {n} notes as text', { n: rows.length }));
      } catch (e) {
        if (typeof toast === 'function') toast(T('Could not export notes: {e}', { e: (e && e.message) || 'unknown' }), 5000);
      }
    }
  };
})();
