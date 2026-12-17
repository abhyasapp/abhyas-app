// js/features/home-hero.js — the first thing a student sees: who it is, what day it is,
// where they stand, and one button that puts them back where they left off.
//
// Everything is read from state that already exists (S.stk, S.prog, S.prog.sessions) and
// from ChapterData, so nothing new is stored. Redrawn when Home is entered and when the
// language changes; the app has no reactive store to subscribe to.
//
// Depends on: core/state.js (S), core/i18n.js (I18N), core/text.js (esc),
//             core/router.js (UI.onEnter), js/data/chapters-loader.js (ChapterData at call time).

window.HOME_HERO = (function () {
  'use strict';

  const T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);
  const E = (s) => (typeof esc === 'function' ? esc(s) : String(s == null ? '' : s));

  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
    'August', 'September', 'October', 'November', 'December'];

  function hour() {
    const d = new Date();
    return d.getHours();
  }
  function greeting() {
    const h = hour();
    if (h < 5) return T('Still up');
    if (h < 12) return T('Good morning');
    if (h < 17) return T('Good afternoon');
    if (h < 21) return T('Good evening');
    return T('Good night');
  }
  function todayLine() {
    const d = new Date();
    return T(DAYS[d.getDay()]) + ', ' + d.getDate() + ' ' + T(MONTHS[d.getMonth()]);
  }

  function name() {
    try {
      const u = (typeof S !== 'undefined' && S.user) ? S.user : null;
      const raw = u && (u.name || u.username);
      return raw ? String(raw).split(' ')[0] : '';
    } catch (e) { return ''; }
  }

  /* STREAK owns the arithmetic and this only displays it. The tile used to
     count days.length, so three study days spread over a month read as a
     "3 day streak" while Progress said 0. */
  function streakDays() {
    try {
      if (typeof STREAK !== 'undefined' && STREAK.currentStreak) return STREAK.currentStreak();
    } catch (e) { /* fall through */ }
    return 0;
  }

  function accuracy() {
    try {
      const p = S.prog || {};
      const total = Number(p.total) || 0;
      const correct = Number(p.correct) || 0;
      if (!total) return null;
      return Math.round(correct / total * 100);
    } catch (e) { return null; }
  }

  /* The most recent session whose file still resolves to a chapter. Skipping
     unresolvable entries matters: a saved local-file session can sit first in
     S.prog.sessions, and taking it blindly left the CTA saying "Pick a chapter"
     and dropping the student on the chapter list instead of their quiz. */
  function lastRef() {
    try {
      const s = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
      const refs = (typeof ChapterData !== 'undefined' && ChapterData.allFileRefs) ? ChapterData.allFileRefs() : [];
      for (const hit of s) {
        if (!hit || !hit.fid) continue;
        const ref = refs.find((r) => r.fid === hit.fid);
        if (!ref) continue;
        let chapter = '';
        try { chapter = ChapterData.chapterName(ref.lv, ref.ch) || ''; } catch (e) { chapter = ''; }
        return { fid: ref.fid, chapter: chapter, pct: Number(hit.pct) || 0, total: Number(hit.total) || 0 };
      }
      return null;
    } catch (e) { return null; }
  }

  function stat(n, label) {
    return '<div class="hh-stat"><span class="n">' + E(n) + '</span><span class="l">' + E(label) + '</span></div>';
  }

  /* The one place that decides what "continue" means. NEXTUP knows the
     unfinished exam, the unfinished run and the chapter opened last, in that
     order, so Home does not offer two competing versions of the next step. */
  function nextAction() {
    try {
      if (typeof NEXTUP !== 'undefined' && NEXTUP.pick) return NEXTUP.pick();
    } catch (e) { /* no history */ }
    return null;
  }

  /* "· 23 days to exam" next to the date, when a date is set. */
  function countdown() {
    try {
      const iso = (typeof EXAM_DATE !== 'undefined' && EXAM_DATE.get) ? EXAM_DATE.get() : '';
      if (!iso) return '';
      const p = String(iso).split('-').map(Number);
      const at = new Date(p[0], p[1] - 1, p[2]).getTime();
      if (isNaN(at)) return '';
      const days = Math.ceil((at - Date.now()) / 86400000);
      if (days < 0) return '';
      const label = days === 1 ? T('1 day to exam') : T('{n} days to exam', { n: days });
      return ' <span class="hh-count">\u00b7 ' + E(label) + '</span>';
    } catch (e) { return ''; }
  }

  /* The button and the sentence under it, built in one place so the full render
     and the in-place refresh can never disagree about what comes next. */
  /* With nothing to resume, name the chapter whose marks are worth the most
     (exam weight x the gap in accuracy) rather than a bare "Pick a chapter".
     It sits below the continue branch because getting back to the chapter you
     were in is more immediate than a suggestion; MARKS_MAP also paints the
     whole ranking on Progress > Trends. */
  function marksNext() {
    try {
      if (typeof MARKS_MAP !== 'undefined' && MARKS_MAP.next) return MARKS_MAP.next();
    } catch (e) { window.warnCaught && window.warnCaught('js/features/home-hero.js', e); }
    return null;
  }

  function nextBlock() {
    let next = nextAction();
    const last = next ? null : lastRef();
    if (!next && !last) next = marksNext();

    /* The sentence under the button explains it, so it is attached to the
       button for screen readers instead of being read as unrelated text. */
    const cta = next
      ? '<button type="button" class="hh-cta" data-on-click="' + next.go + '" aria-describedby="hh-next">' +
          '<i class="ph ph-play-circle" aria-hidden="true"></i> ' + E(next.cta) + '</button>'
      : last
      ? '<button type="button" class="hh-cta" data-on-click="HOME_HERO.continueLast()">' +
          '<i class="ph ph-play-circle" aria-hidden="true"></i> ' +
          E(T('Continue') + (last.chapter ? ': ' + last.chapter : '')) + '</button>'
      : '<button type="button" class="hh-cta" data-on-click="UI.go(\'online\')">' +
          '<i class="ph ph-books" aria-hidden="true"></i> ' + E(T('Pick a chapter and begin')) + '</button>';

    /* What that button will do, in one line, so the primary action is not a
       bare verb. A chapter with no open run still shows its last result. */
    const line = next
      ? '<p class="hh-next" id="hh-next"><b>' + E(next.title) + '</b> \u2014 ' + next.sub + '</p>'
      : (last && last.total
          ? '<p class="hh-next" id="hh-next">' + E(T('Last session: {ch} — {pct}% ({n} questions).', { ch: last.chapter || '', pct: last.pct, n: last.total })) + '</p>'
          : '');

    return { next: next, cta: cta, line: line };
  }

  /* Repaint only what NEXTUP decides. The tab dot and the Practice banner call
     this through RESUME_UI, so all three describe the same run at every
     moment: after a run ends, after one is adopted from another device, and
     after a stale run ages out. */
  function refreshNext() {
    const box = document.getElementById('home-hero');
    if (!box) return;
    const b = nextBlock();
    const btn = box.querySelector('.hh-actions .hh-cta');
    if (btn) btn.outerHTML = b.cta;
    const line = box.querySelector('.hh-next');
    if (b.line) {
      if (line) line.outerHTML = b.line;
      else {
        const greet = box.querySelector('.hh-greet');
        if (greet) greet.insertAdjacentHTML('afterend', b.line);
      }
    } else if (line) {
      line.remove();
    }
  }

  function render() {
    const box = document.getElementById('home-hero');
    if (!box) return;

    const who = name();
    const greet = greeting() + (who ? ', ' + who : '');
    const acc = accuracy();
    const streak = streakDays();
    const b = nextBlock();

    /* The numbers live in the tiles to the right, so the heading is not
       repeated as a sentence underneath it. */
    const stats = [];
    if (streak) stats.push(stat(streak, T('day streak')));
    if (acc !== null) stats.push(stat(acc + '%', T('accuracy')));
    try {
      const p = (S.prog || {});
      if (p.total) stats.push(stat(p.total, T('questions answered')));
    } catch (e) { /* no progress yet */ }

    box.innerHTML =
      '<section class="home-hero" aria-labelledby="hh-greet">' +
        '<div class="hh-lead">' +
          '<div class="hh-top"><p class="hh-kicker">' + E(todayLine()) + countdown() + '</p>' +
            '<button type="button" class="hh-refresh' + ((typeof REFRESH !== 'undefined' && REFRESH.running) ? ' is-busy' : '') + '" data-refresh-btn data-on-click="REFRESH.run()" ' +
              'aria-label="' + E(T('Refresh chapters and questions')) + '" title="' + E(T('Refresh chapters and questions')) + '">' +
              '<i class="ph ph-arrows-clockwise" aria-hidden="true"></i></button></div>' +
          '<h2 class="hh-greet" id="hh-greet">' + E(greet) + '</h2>' +
          b.line +
          '<div class="hh-actions">' + b.cta +
            /* The two quieter options travel together: a long "Continue: <chapter>" */
            '<span class="hh-more">' +
              '<button type="button" class="btn btn-quiet" data-on-click="SESSION.start()"><i class="ph ph-clock" aria-hidden="true"></i> 30-minute session</button>' +
              '<button type="button" class="btn btn-quiet" data-on-click="TODAY_PLAN.quick5()"><i class="ph ph-lightning" aria-hidden="true"></i> Just 5</button>' +
            '</span>' +
          '</div>' +
        '</div>' +
        (stats.length ? '<div class="hh-side">' + stats.join('') + '</div>' : '') +
      '</section>';
  }

  function continueLast() {
    const last = lastRef();
    if (last && typeof CH_GRID !== 'undefined' && CH_GRID.startFid) {
      CH_GRID.startFid(last.fid, 'flashcard');
      return;
    }
    if (typeof UI !== 'undefined' && UI.go) UI.go('online');
  }

  if (typeof UI !== 'undefined' && UI.onEnter) UI.onEnter('home', render);
  document.addEventListener('abhyas:lang', render);
  document.addEventListener('abhyas:progress', render);

  return { render, refreshNext, continueLast };
})();
