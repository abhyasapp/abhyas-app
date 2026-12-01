// js/features/print-q.js — one-tap printable revision sheet per chapter file.
// MUST load AFTER: core/question.js (normQ), core/text.js (esc, escAttrJs),
// features/quiz-engine.js (QUIZ), data/chapters-data.js (ChapterData).
// Uses toast at call time only.

/* One place for this screen's messages, so they follow the app's language.
   I18N falls back to the English key, so an untranslated string still reads. */
const PRINT_T = (s, v) => (typeof I18N !== 'undefined'
  ? I18N.t(s, v)
  : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m)));

window.PRINT_Q = {
  _slug(s){
    return String(s || 'missed').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'missed';
  },

  _download(html, filename){
    try{
      const blob = new Blob([html], { type:'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = filename; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return true;
    }catch(e){
      window.warnCaught && window.warnCaught('js/features/print-q.js', e);
      return false;
    }
  },

  /* A chapter's missed questions, with the correct option marked and any
     explanation/note included, so the downloaded file is useful offline. */
  missedHtml(items, title){
    const qs = (Array.isArray(items) ? items : []).filter(q => q && (q.q || q.question || q.text));
    const label = title || 'Missed questions';
    const date = fmtDate(new Date());
    const textOf = q => String(q.q || q.question || q.text || '');
    const optionsOf = q => Array.isArray(q.options) ? q.options : [];
    const correctIndex = q => optionsOf(q).findIndex((o, j) => String(j) === String(q.correct) || j === Number(q.correct));

    const rows = qs.map((q, i) => {
      const ci = correctIndex(q);
      const opts = optionsOf(q).map((o, j) =>
        '<div class="opt' + (j === ci ? ' correct' : '') + '">' +
          String.fromCharCode(65 + j) + '. ' + esc(String(o)) +
          (j === ci ? ' <span class="tick">&#10003;</span>' : '') +
        '</div>'
      ).join('');
      const why = q._reason === 'concept' ? 'Concept gap' : q._reason === 'careless' ? 'Careless' : '';
      const note = ((typeof QNOTE !== 'undefined' && QNOTE.get) ? QNOTE.get(q) : '') || q._note || '';
      let miss;
      try { miss = (typeof WRONGBY !== 'undefined' && WRONGBY.missCount) ? WRONGBY.missCount(q) : 0; }
      catch (e) { miss = 0; }
      const metaBits = [];
      if (why) metaBits.push(why);
      if (miss > 0) metaBits.push('missed ' + miss + '\u00d7');
      const answer = ci >= 0
        ? String.fromCharCode(65 + ci) + '. ' + esc(String(optionsOf(q)[ci]))
        : (q.correct != null ? esc(String(q.correct)) : '');

      return '<div class="q">' +
        '<div class="q-line"><span class="q-num">Q' + (i + 1) + '.</span> ' + esc(textOf(q)) + '</div>' +
        /* The published question number, the same chip the quiz screen shows:
           a printed sheet a learner hands to a teacher must be quotable. */
        (typeof qMetaHtml === 'function' ? qMetaHtml(q) : '') +
        (opts ? '<div class="opts">' + opts + '</div>' : '') +
        (metaBits.length ? '<div class="meta-q">' + metaBits.join(' \u00b7 ') + '</div>' : '') +
        (q.explanation ? '<div class="expl"><b>Why:</b> ' + esc(String(q.explanation)) + '</div>' : '') +
        (note ? '<div class="note"><b>Your note:</b> ' + esc(String(note)) + '</div>' : '') +
        (answer ? '<div class="answer"><b>Answer:</b> ' + answer + '</div>' : '') +
      '</div>';
    }).join('');

    return '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(label) + '</title><style>' +
      '@page{size:A4;margin:14mm}' +
      'body{font:11pt/1.55 Georgia,"Times New Roman",serif;color:#111;max-width:186mm;margin:0 auto;padding:12px}' +
      'h1{font-size:14pt;font-weight:700;margin:0 0 4px;border-bottom:2px solid #111;padding-bottom:4px}' +
      '.meta{font-size:9pt;color:#666;margin-bottom:14px}' +
      '.q{margin:10px 0;padding:8px 0;border-bottom:1px solid #eee;page-break-inside:avoid}' +
      '.q-line{font-weight:600}' +
      '.q-num{font-weight:700;margin-right:6px}' +
      '.qmeta{display:flex;flex-wrap:wrap;gap:4px;margin:2px 0 4px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}' +
      '.qmeta-chip{display:inline-block;padding:1px 6px;border:1px solid #ddd;border-radius:9px;font-size:8pt;color:#333;background:#f7f7f7}' +
      '.qmeta-chip b{font-weight:700;color:#111}' +
      '.opts{margin:4px 0 0 20px;font-size:10pt;color:#333}' +
      '.opt{margin:1px 0}' +
      '.opt.correct{font-weight:700;color:#111}' +
      '.tick{color:#1a7f37}' +
      '.meta-q,.answer,.expl,.note{font-size:9pt;margin-top:5px;color:#555}' +
      '.answer{color:#111}' +
      '.footer{margin-top:16px;font-size:8pt;color:#999;text-align:center}' +
      '</style></head><body>' +
      '<h1>' + esc(label) + '</h1>' +
      '<div class="meta">Abhyas missed-question sheet \u00b7 ' + qs.length + ' question' + (qs.length === 1 ? '' : 's') + ' \u00b7 ' + date + '</div>' +
      (rows || '<p>No missed questions in this chapter.</p>') +
      '<div class="footer">Generated by Abhyas \u00b7 abhyasbymku@gmail.com</div>' +
      '</body></html>';
  },

  missed(items, title){
    const qs = (Array.isArray(items) ? items : []).filter(q => q && (q.q || q.question || q.text));
    if (!qs.length) { toast(PRINT_T('No missed questions to download here.')); return false; }
    const label = title || 'Missed questions';
    const ok = this._download(this.missedHtml(qs, label), 'Abhyas_missed_' + this._slug(label) + '.html');
    toast(ok
      ? (qs.length === 1
          ? PRINT_T('Downloaded 1 missed question. Open the file to print or save as PDF.')
          : PRINT_T('Downloaded {n} missed questions. Open the file to print or save as PDF.', { n: qs.length }))
      : PRINT_T('Could not create the download. Try again.'), ok ? 6000 : 4000);
    return ok;
  },

  async sheet(fid, title){
    if(!fid){ toast(PRINT_T('Not available.')); return; }
    const ref = (typeof chapterRef === 'function') ? chapterRef(fid) : null;
    if(!ref){ toast(PRINT_T('That chapter is not registered.')); return; }

    toast(PRINT_T('Preparing the sheet…'), 2500);
    let qs;
    try {
      const raw = await QUIZ._fetch(ref.fid, ref.key);
      qs = normQ(raw, ref.fid);
    } catch(e){
      toast(PRINT_T('Could not load the questions — try again online.'));
      return;
    }
    if(!qs.length){ toast(PRINT_T('No questions to print.')); return; }

    const label = title || (ChapterData.chapterName(ref.lv, ref.ch) + ' — ' + ref.book + ' — ' + ref.subtopic);
    const html =
      '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(label) + '</title>' +
      '<style>' +
        '@page{size:A4;margin:14mm}' +
        'body{font:11pt/1.55 Georgia,"Times New Roman",serif;color:#111;max-width:186mm;margin:0 auto;padding:12px}' +
        'h1{font-size:14pt;font-weight:700;margin:0 0 4px;border-bottom:2px solid #111;padding-bottom:4px}' +
        '.meta{font-size:9pt;color:#666;margin-bottom:14px}' +
        '.q{margin:10px 0;padding:8px 0;border-bottom:1px solid #eee;page-break-inside:avoid}' +
        '.q-num{font-weight:700;margin-right:6px}' +
      '.qmeta{display:flex;flex-wrap:wrap;gap:4px;margin:2px 0 4px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}' +
      '.qmeta-chip{display:inline-block;padding:1px 6px;border:1px solid #ddd;border-radius:9px;font-size:8pt;color:#333;background:#f7f7f7}' +
      '.qmeta-chip b{font-weight:700;color:#111}' +
        '.opts{margin:4px 0 0 20px;font-size:10pt;color:#333}' +
        '.opt{display:inline-block;margin-right:14px}' +
        '.answers{margin-top:22px;padding:10px;background:#f5f5f5;border:1px solid #ccc;border-radius:4px;font-size:9pt;page-break-before:always}' +
        '.ans-grid{display:grid;grid-template-columns:repeat(10,1fr);gap:4px;margin-top:6px}' +
        '.ans-cell{font-family:monospace;text-align:center;padding:2px 0}' +
        '.footer{margin-top:16px;font-size:8pt;color:#999;text-align:center}' +
      '</style></head><body>' +
      '<h1>' + esc(label) + '</h1>' +
      '<div class="meta">Abhyas revision sheet · ' + qs.length + ' questions · ' + fmtDate(new Date()) + '</div>' +
      qs.map((q,i) => {
        const opts = (q.options || []).map((o,j) =>
          '<span class="opt">' + String.fromCharCode(65+j) + '. ' + esc(String(o)) + '</span>'
        ).join('');
        return '<div class="q">' +
          '<div><span class="q-num">Q' + (i+1) + '.</span>' + esc(q.q) + '</div>' +
          (typeof qMetaHtml === 'function' ? qMetaHtml(q) : '') +
          (opts ? '<div class="opts">' + opts + '</div>' : '') +
        '</div>';
      }).join('') +
      '<div class="answers">' +
        '<strong>Answer key</strong>' +
        '<div class="ans-grid">' +
          qs.map((q,i) => '<span class="ans-cell">' + (i+1) + ': ' +
            (q.correct != null ? String.fromCharCode(65 + Number(q.correct)) : '?') + '</span>').join('') +
        '</div>' +
      '</div>' +
      '<div class="footer">Generated by Abhyas · abhyasbymku@gmail.com</div>' +
      '</body></html>';

    let w = null;
    try { w = window.open('', '_blank'); } catch(e){ w = null; }
    if(!w){
      const blob = new Blob([html], { type:'text/html' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = (label.replace(/[^a-zA-Z0-9]+/g, '_') || 'sheet') + '.html';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast(PRINT_T('Pop-up blocked — the sheet was downloaded instead.'), 5000);
      return;
    }
     w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(function(){ try { w.focus(); w.print(); } catch (e) { window.warnCaught && window.warnCaught('js/features/print-q.js', e); } }, 400);
  },

  /* A whole written chapter file, not just the questions that match the
     current browse filter. Model answers and hints go in a separate key so
     the first pages can be handed out as a question paper. */
  subjSheetHtml(items, title, meta){
    const qs = (Array.isArray(items) ? items : []).filter(q => q && q.q);
    const label = title || 'Written questions';
    const date = fmtDate(new Date());
    const marksOf = q => q.marks ? String(q.marks).replace(/\.0$/, '') + ' M' : '';
    const rows = qs.map((q, i) => {
      const bits = [q.topic, q.source].filter(Boolean).map(String);
      return '<div class="q">' +
        '<div class="q-head"><div class="q-line"><span class="q-num">Q' + (i + 1) + '.</span> ' + esc(String(q.q)) + '</div>' +
          (marksOf(q) ? '<span class="marks">' + esc(marksOf(q)) + '</span>' : '') +
        '</div>' +
        (bits.length ? '<div class="q-meta">' + esc(bits.join(' \u00b7 ')) + '</div>' : '') +
      '</div>';
    }).join('');
    const answerRows = qs.map((q, i) => {
      const model = String(q.modelAnswer || '').trim();
      const hint = String(q.hint || '').trim();
      if (!model && !hint) return '';
      return '<div class="a"><span class="a-num">Q' + (i + 1) + '.</span><div>' +
        (model ? '<div>' + esc(model) + '</div>' : '') +
        (hint ? '<div class="a-hint"><b>Hint:</b> ' + esc(hint) + '</div>' : '') +
      '</div></div>';
    }).join('');
    return '<!doctype html><html><head><meta charset="utf-8"><title>' + esc(label) + '</title><style>' +
      '@page{size:A4;margin:14mm}' +
      'body{font:11pt/1.55 Georgia,"Times New Roman",serif;color:#111;max-width:186mm;margin:0 auto;padding:12px}' +
      'h1{font-size:14pt;font-weight:700;margin:0 0 4px;border-bottom:2px solid #111;padding-bottom:4px}' +
      '.meta{font-size:9pt;color:#666;margin-bottom:14px}' +
      '.q{margin:10px 0;padding:8px 0;border-bottom:1px solid #eee;page-break-inside:avoid}' +
      '.q-head{display:flex;gap:12px;align-items:flex-start}' +
      '.q-line{flex:1;font-weight:600}' +
      '.q-num{font-weight:700;margin-right:6px}' +
      '.qmeta{display:flex;flex-wrap:wrap;gap:4px;margin:2px 0 4px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}' +
      '.qmeta-chip{display:inline-block;padding:1px 6px;border:1px solid #ddd;border-radius:9px;font-size:8pt;color:#333;background:#f7f7f7}' +
      '.qmeta-chip b{font-weight:700;color:#111}' +
      '.marks{font-weight:700;white-space:nowrap;font-size:10pt}' +
      '.q-meta{font-size:9pt;color:#666;margin-top:4px}' +
      '.key{margin-top:22px;padding-top:10px;border-top:2px solid #111;page-break-before:always}' +
      '.key h2{font-size:12pt;margin:0 0 8px}' +
      '.a{display:flex;gap:8px;margin:8px 0;page-break-inside:avoid}' +
      '.a-num{font-weight:700;white-space:nowrap}' +
      '.a-hint{font-size:9pt;color:#555;margin-top:2px}' +
      '.footer{margin-top:16px;font-size:8pt;color:#999;text-align:center}' +
      '</style></head><body>' +
      '<h1>' + esc(label) + '</h1>' +
      '<div class="meta">Abhyas written question set \u00b7 ' + qs.length + ' question' + (qs.length === 1 ? '' : 's') +
        (meta ? ' \u00b7 ' + esc(meta) : '') + ' \u00b7 ' + date + '</div>' +
      (rows || '<p>No written questions in this set.</p>') +
      (answerRows ? '<div class="key"><h2>Model answers</h2>' + answerRows + '</div>' : '') +
      '<div class="footer">Generated by Abhyas \u00b7 abhyasbymku@gmail.com</div>' +
      '</body></html>';
  },

  async subjSheet(chapterId, title){
    if (!chapterId) { toast(PRINT_T('Choose a written chapter first.')); return; }
    let bank = (typeof BANK !== 'undefined') ? BANK : null;
    if (!bank || !bank.loaded) {
      try { bank = await loadBank(); } catch (e) { bank = null; }
    }
    const qs = (bank && bank.byChapter && bank.byChapter[chapterId]) || [];
    if (!qs.length) { toast(PRINT_T('No written questions to print in this chapter.')); return; }
    const ch = (window.SUBJECTIVE_DATA && window.SUBJECTIVE_DATA[chapterId]) || {};
    const label = title || ((ch.icon ? ch.icon + ' ' : '') + (ch.name || chapterId));
    const group = ch.group ? 'Group ' + ch.group : '';
    const html = this.subjSheetHtml(qs, label, group);
    let w = null;
    try { w = window.open('', '_blank'); } catch (e) { w = null; }
    if (!w) {
      const ok = this._download(html, 'Abhyas_written_' + this._slug(label) + '.html');
      toast(ok ? PRINT_T('Pop-up blocked \u2014 the written set was downloaded instead.') : PRINT_T('Could not create the download. Try again.'), 5000);
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(function(){ try { w.focus(); w.print(); } catch (e) { window.warnCaught && window.warnCaught('js/features/print-q.js', e); } }, 400);
  },

  /* The generated Full paper is the printable set. It is not a chapter bank:
     the sections and questions here are exactly what the student is about to
     write, so re-numbering or adding other questions would change the paper. */
  examSheetHtml(exam, opts){
    const o = opts || {};
    const sections = ((exam && exam.sections) || []).map(sec => ({
      name: String(sec.name || sec.group || 'Questions'),
      questions: (Array.isArray(sec.questions) ? sec.questions : []).filter(q => q && q.q)
    })).filter(sec => sec.questions.length);
    const all = sections.reduce((a, sec) => a.concat(sec.questions), []);
    const total = all.reduce((n, q) => n + (Number(q.marks) || 0), 0);
    const marksOf = q => q.marks ? String(q.marks).replace(/\.0$/, '') + ' M' : '';
    const date = fmtDate(new Date());
    const groups = sections.map(sec => {
      const m = sec.questions.reduce((n, q) => n + (Number(q.marks) || 0), 0);
      return esc(sec.name) + ' \u2014 ' + m + ' marks';
    }).join(' \u00b7 ');
    const body = sections.map(sec => {
      const m = sec.questions.reduce((n, q) => n + (Number(q.marks) || 0), 0);
      return '<section class="sec"><div class="sec-head"><h2>' + esc(sec.name) + '</h2><span>' + m + ' marks</span></div>' +
        sec.questions.map((q, i) => '<div class="q"><span class="q-num">' + (i + 1) + '.</span>' +
          '<span class="q-text">' + esc(String(q.q)) + '</span>' +
          (marksOf(q) ? '<span class="marks">' + esc(marksOf(q)) + '</span>' : '') + '</div>').join('') +
      '</section>';
    }).join('');
    const answerSections = sections.map(sec => {
      const rows = sec.questions.map((q, i) => {
        const model = String(q.modelAnswer || '').trim();
        const hint = String(q.hint || '').trim();
        if (!model && !hint) return '';
        return '<div class="a"><span class="a-num">' + (i + 1) + '.</span><div>' +
          (model ? '<div>' + esc(model) + '</div>' : '') +
          (hint ? '<div class="a-hint"><b>Hint:</b> ' + esc(hint) + '</div>' : '') +
        '</div></div>';
      }).filter(Boolean).join('');
      return rows ? '<h3>' + esc(sec.name) + '</h3>' + rows : '';
    }).filter(Boolean).join('');
    const instructions = o.instructions === false ? '' :
      '<div class="instructions"><h2>Instructions</h2><ol>' +
        '<li>Time allowed: <b>3 hours</b>.</li>' +
        '<li>This paper contains <b>' + all.length + '</b> questions and totals <b>' + total + '</b> marks.</li>' +
        '<li>Answer all questions.</li>' +
        '<li>The marks for each question are shown in brackets.</li>' +
        '<li>Write your answers in the answer book provided.</li>' +
      '</ol></div>';
    return '<!doctype html><html><head><meta charset="utf-8"><title>Full paper</title><style>' +
      '@page{size:A4;margin:14mm}' +
      'body{font:11pt/1.55 Georgia,"Times New Roman",serif;color:#111;max-width:186mm;margin:0 auto;padding:12px}' +
      'h1{font-size:15pt;font-weight:700;margin:0 0 4px;border-bottom:2px solid #111;padding-bottom:4px}' +
      '.meta{font-size:9pt;color:#666;margin-bottom:12px}' +
      '.summary{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;border:1px solid #bbb;padding:8px;margin:10px 0}' +
      '.summary div{text-align:center}.summary .k{display:block;font-size:8pt;text-transform:uppercase;letter-spacing:.06em;color:#666}' +
      '.summary .v{display:block;font-size:14pt;font-weight:700}' +
      '.groups{font-size:9pt;color:#555;margin:0 0 12px}' +
      '.instructions{border:1px solid #ccc;padding:8px 12px;margin:12px 0}' +
      '.instructions h2{font-size:10pt;margin:0 0 4px}.instructions ol{margin:0;padding-left:18px;font-size:9.5pt}' +
      '.sec{margin-top:14px}.sec-head{display:flex;align-items:baseline;justify-content:space-between;border-bottom:1px solid #111;padding-bottom:3px}' +
      '.sec-head h2{font-size:11.5pt;margin:0}.sec-head span{font-size:9pt;font-weight:700}' +
      '.q{display:flex;gap:7px;margin:8px 0;page-break-inside:avoid}' +
      '.q-num{font-weight:700;min-width:18px}.q-text{flex:1}.marks{font-weight:700;white-space:nowrap;font-size:9.5pt}' +
      '.key{margin-top:22px;padding-top:10px;border-top:2px solid #111;page-break-before:always}' +
      '.key h2{font-size:12pt;margin:0 0 8px}.key h3{font-size:10pt;margin:12px 0 4px}' +
      '.a{display:flex;gap:8px;margin:7px 0;page-break-inside:avoid}.a-num{font-weight:700;white-space:nowrap}' +
      '.a-hint{font-size:9pt;color:#555;margin-top:2px}' +
      '.footer{margin-top:16px;font-size:8pt;color:#999;text-align:center}' +
      '</style></head><body>' +
      '<h1>Full paper</h1>' +
      '<div class="meta">Abhyas written paper \u00b7 ' + all.length + ' questions \u00b7 ' + total + ' marks \u00b7 ' + date + '</div>' +
      '<div class="summary"><div><span class="k">Total marks</span><span class="v">' + total + '</span></div>' +
        '<div><span class="k">Questions</span><span class="v">' + all.length + '</span></div>' +
        '<div><span class="k">Time allowed</span><span class="v">3 hours</span></div></div>' +
      (groups ? '<div class="groups">' + groups + '</div>' : '') +
      instructions + body +
      (answerSections ? '<div class="key"><h2>Model answers</h2>' + answerSections + '</div>' : '') +
      '<div class="footer">Generated by Abhyas \u00b7 abhyasbymku@gmail.com</div>' +
      '</body></html>';
  },

  examSheet(exam, opts){
    if (!exam || !Array.isArray(exam.sections)) { toast(PRINT_T('Generate a paper first.')); return; }
    const html = this.examSheetHtml(exam, opts || {});
    let w = null;
    try { w = window.open('', '_blank'); } catch (e) { w = null; }
    if (!w) {
      const ok = this._download(html, 'Abhyas_full_paper.html');
      toast(ok ? PRINT_T('Pop-up blocked \u2014 the full paper was downloaded instead.') : PRINT_T('Could not create the download. Try again.'), 5000);
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
    setTimeout(function(){ try { w.focus(); w.print(); } catch (e) { window.warnCaught && window.warnCaught('js/features/print-q.js', e); } }, 400);
  }
};