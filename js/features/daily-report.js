// js/features/daily-report.js — the day's 100-mark paper, kept as a record.
//
// The paper itself is one file from the content origin (js/features/syllabus.js).
// This screen reads the sessions it produced: the mark of each day, and the
// marks by subject across those days, weakest first, with a button that builds a
// 20-question drill from that subject. A student who scores 58 can see that
// Geotechnical Engineering gave 2 of 6 and go straight at it.
//
// The session record carries `dailyPaper`, `paperDate` and `groups` (written by
// js/features/quiz-engine.js when the paper is submitted). Sessions from before
// 3.02 have none of these, so they are simply not counted here.
//
// MUST load AFTER: core/state.js (S), core/text.js (esc), core/toast.js (toast),
// core/loksewa.js (LKS, defaultLoksewaScheme), features/quiz-engine.js (QUIZ),
// data/chapters-loader.js (ChapterData at call time).

window.DAILY_REPORT = (function () {
  'use strict';

  const SLOT = 'daily-report-slot';
  const PASS = 40;          /* Gandaki Paper I pass mark, out of 100 */
  const KEEP = 10;          /* how many days the card lists */

  function warn(e) { if (window.warnCaught) window.warnCaught('js/features/daily-report.js', e); }

  function papers() {
    try {
      const list = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
      return list.filter(s => s && s.dailyPaper && Number(s.total) > 0);
    } catch (e) { return []; }
  }

  /* One row per subject, summed over the papers sat. A subject that appeared in
     three papers is judged on all three, not on the last one. */
  function subjects(list) {
    const by = new Map();
    (list || []).forEach(s => {
      (Array.isArray(s.groups) ? s.groups : []).forEach(g => {
        if (!g || !g.key) return;
        const cur = by.get(g.key) || {
          key: g.key, name: g.name || g.key, score: 0, outOf: 0,
          total: 0, correct: 0, wrong: 0, skipped: 0, papers: 0
        };
        cur.score += Number(g.score) || 0;
        cur.outOf += Number(g.outOf) || 0;
        cur.total += Number(g.total) || 0;
        cur.correct += Number(g.correct) || 0;
        cur.wrong += Number(g.wrong) || 0;
        cur.skipped += Number(g.skipped) || 0;
        cur.papers += 1;
        by.set(g.key, cur);
      });
    });
    return [...by.values()]
      .map(r => Object.assign(r, { pct: r.outOf ? Math.round((r.score / r.outOf) * 100) : 0 }))
      .sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name));
  }

  function day(s) {
    const d = String(s.paperDate || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d.slice(8) + '/' + d.slice(5, 7);
    try { return (typeof fmtDate === 'function') ? fmtDate(s.at) : new Date(s.at).toISOString().slice(0, 10); } catch (e) { return ''; }
  }

  function tone(pct) {
    return pct >= 60 ? 'var(--success)' : pct >= PASS ? 'var(--accent)' : 'var(--danger)';
  }

  function paperRows(list) {
    return list.slice(0, KEEP).map(s => {
      const mark = Math.max(0, Math.round(Number(s.pct) || 0));
      const ok = mark >= PASS;
      return '<tr>' +
        '<td class="mono">' + esc(day(s)) + '</td>' +
        '<td class="num" style="text-align:center">' + (Number(s.correct) || 0) + '</td>' +
        '<td class="num" style="text-align:center">' + (Number(s.wrong) || 0) + '</td>' +
        '<td class="num" style="text-align:center">' + (Number(s.skipped) || 0) + '</td>' +
        '<td class="num" style="text-align:right;font-weight:700;color:' + tone(mark) + '">' + mark + ' <span class="t-cap">/ 100</span></td>' +
        '<td style="text-align:center">' + (ok
          ? '<span class="ctag tg">Pass</span>'
          : '<span class="ctag tr">Below ' + PASS + '</span>') + '</td>' +
        '</tr>';
    }).join('');
  }

  function subjectRows(rows) {
    return rows.map(r => {
      const pct = Math.max(0, Math.min(100, r.pct));
      /* A subject slice can go below zero (wrong answers cost 0.2). A paper's
         score never does, so neither does this one on screen. */
      const score = Math.max(0, Math.round(r.score * 10) / 10);
      return '<div class="sp-item">' +
        '<div class="sp-l"><span>' + esc(r.name) + '</span>' +
          '<span class="t-cap mono">' + score + ' / ' + r.outOf + ' · ' + pct + '%</span></div>' +
        '<div class="pb"><div class="pb-f" style="width:' + pct + '%;background:' + tone(pct) + '"></div></div>' +
        '<div class="bg u-mt-2">' +
          '<button class="btn btn-sm btn-quiet" type="button" data-on-click="DAILY_REPORT.practise(\'' + escAttrJs(r.key) + '\')">' +
            '<i class="ph ph-target"></i> Practise 20</button>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function render() {
    const box = document.getElementById(SLOT);
    if (!box) return;
    const list = papers();
    if (!list.length) {
      box.innerHTML =
        '<section class="card" id="daily-report-card">' +
          '<div class="card-hd"><h3><i class="ph ph-chart-line"></i> Daily paper marks</h3></div>' +
          '<p class="t-foot" style="margin:0">Sit today\u2019s 100-mark paper and its mark, with the marks by subject, appears here.</p>' +
        '</section>';
      return;
    }
    const marks = list.map(s => Math.max(0, Math.round(Number(s.pct) || 0)));
    const avg = Math.round(marks.reduce((a, b) => a + b, 0) / marks.length);
    const best = Math.max.apply(null, marks);
    const subs = subjects(list);
    const weak = subs.filter(r => r.pct < PASS && r.total >= 2).slice(0, 3);

    box.innerHTML =
      '<section class="card u-mb-4" id="daily-report-card">' +
        '<div class="card-hd"><h3><i class="ph ph-chart-line"></i> Daily paper marks</h3>' +
          '<span class="ctag ta">' + list.length + ' paper' + (list.length === 1 ? '' : 's') + '</span></div>' +
        '<div class="table-wrap">' +
          '<table><thead><tr>' +
            '<th>Day</th><th style="text-align:center">Right</th><th style="text-align:center">Wrong</th>' +
            '<th style="text-align:center">Blank</th><th style="text-align:right">Mark</th><th style="text-align:center">Result</th>' +
          '</tr></thead><tbody>' + paperRows(list) + '</tbody></table>' +
        '</div>' +
        '<div class="t-foot" style="margin-top:var(--sp-2)">Average <b>' + avg + '</b> / 100 · Best <b>' + best + '</b> · Pass mark ' + PASS + '. Wrong answers cost 0.2, blanks cost nothing.</div>' +
      '</section>' +
      '<section class="card" id="daily-subject-card">' +
        '<div class="card-hd"><h3><i class="ph ph-stack"></i> Marks by subject</h3>' +
          '<span class="ctag">Weakest first</span></div>' +
        (weak.length
          ? '<p class="t-foot" style="margin:0 0 var(--sp-2)">Below the pass mark: ' +
              esc(weak.map(w => w.name).join(', ')) + '. Start with the first one.</p>'
          : '<p class="t-foot" style="margin:0 0 var(--sp-2)">Every subject is at or above ' + PASS + '%. Keep the papers coming.</p>') +
        subjectRows(subs) +
      '</section>';
  }

  /* A 20-question drill from one subject: the chapters that subject owns, at
     most six sets read (from the phone when saved), so this stays quick. */
  async function practise(key) {
    const scheme = (typeof LKS !== 'undefined' && LKS.scheme) ? LKS.scheme() : null;
    const g = ((scheme && scheme.groups) || []).find(x => x.key === key);
    if (!g) return;
    let refs;
    try {
      const all = (typeof ChapterData !== 'undefined' && ChapterData.allFileRefs) ? ChapterData.allFileRefs() : [];
      refs = all.filter(r => {
        if (r.lv !== g.level) return false;
        return (Array.isArray(g.chapters) && g.chapters.length) ? g.chapters.indexOf(r.ch) !== -1 : true;
      });
    } catch (e) { refs = []; }
    if (!refs || !refs.length) { toast(I18N.t('No chapters are open for this subject yet.')); return; }

    QUIZ._showLoader('Building a ' + g.name + ' drill\u2026');
    const pool = [];
    for (const ref of refs.slice(0, 6)) {
      try {
        const raw = await QUIZ._fetch(ref.fid, ref.key);
        normQ(raw, ref.fid).forEach(q => pool.push(q));
      } catch (e) { warn(e); }
      if (pool.length >= 20) break;
    }
    QUIZ._hideLoader();
    if (!pool.length) { toast(I18N.t('Could not load questions for this subject.')); return; }
    const picked = (typeof shuf === 'function' ? shuf(pool) : pool).slice(0, 20);
    QUIZ.startWith(picked, 'flashcard', g.name + ' \u2014 drill', { sessionKind: 'drill', lv: g.level });
  }

  if (typeof UI !== 'undefined' && UI.onEnter) UI.onEnter('progress', render);
  document.addEventListener('abhyas:progress-updated', render);

  return { render, papers, subjects, practise, PASS };
})();
