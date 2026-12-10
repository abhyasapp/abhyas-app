// js/features/qotd-daily.js — the day's question, taken from the question bank itself.
//
// The written question below it (subj-qotd.js) is graded by an admin; this card is the
// objective one-question practice for the day. Which question it is follows the bank:
//
//   every level      the last subtopic of a chapter is the "Original Questions" bank — source
//                    copies of questions already classified under that chapter's real
//                    subtopics — so it is never the daily question.
//   gk               is the exception: its original-question bucket is the only place some
//                    topics live, so every GK file may be picked.
//
// The pick is fixed for the date (same question all day, new one tomorrow) and read-only: the
// file comes from this device when it is already downloaded, otherwise it is fetched, and the
// set is never saved. It is the first thing on the page and one tap answers it: the card then
// leaves, so the written question and the papers move up, and a one-line result stays in its
// place with the verdict, the right letter and the explanation — the reason is not thrown away
// with the card. Only that small result is kept, to count a streak.
//
// The result is tied to the QUESTION, not just the day: if the bank changes under the app and
// today's pick becomes a different question, yesterday's answer is not shown against it.
//
// MUST load AFTER: core/state.js, core/question.js (normQ), core/text.js (esc),
// core/toast.js (toast), js/features/quiz-engine.js (QUIZ), data/chapters-loader.js (at call time).

window.QOTD_DAILY = (function () {
  'use strict';

  const KEY = 'abhyas_qotd_daily_v1';
  let _cache = null;                       // { date, ref, q } for this session only
  let _painted = '';                       // the markup already on screen, to avoid repainting

  function warn(e) { if (window.warnCaught) window.warnCaught('js/features/qotd-daily.js', e); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function dateKey(d) {
    const x = d || new Date();
    return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate());
  }
  function yesterdayKey() {
    const d = new Date(); d.setDate(d.getDate() - 1);
    return dateKey(d);
  }
  function hash(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }
  function me() { try { return String((S.user && S.user.username) || '').toLowerCase(); } catch (e) { return ''; } }

  function levelOf(ref) { return String(ref && ref.lv || '').toLowerCase(); }
  /* Source books (kind 'book') are unclassified copies of the chapter's questions; the label
     regex is only a fallback for chapter data generated before chapters-data carried `kind`. */
  function isOriginal(ref) {
    if (ref && ref.kind === 'book') return true;
    const label = [ref.book, ref.subtopic, ref.name, ref.title].filter(Boolean).join(' ');
    return /\boriginal\b/i.test(label) || /\bold\s+questions?\b/i.test(label);
  }
  /* Every file the daily question may come from. */
  function eligible(refs) {
    return (refs || []).filter((r) => {
      if (!r || !r.fid || !r.key) return false;
      if (ORIGINAL_KEEP_LEVELS.indexOf(levelOf(r)) !== -1) return true;   // GK and IQ keep their original-question files
      return !isOriginal(r);                  // technical levels: real subtopics only
    });
  }
  function allRefs() {
    try { return (typeof ChapterData !== 'undefined' && ChapterData.allFileRefs) ? ChapterData.allFileRefs() : []; }
    catch (e) { return []; }
  }

  async function pick() {
    const date = dateKey();
    if (_cache && _cache.date === date) return _cache;
    const pool = eligible(allRefs());
    if (!pool.length) return null;
    const ref = pool[hash('ref' + date) % pool.length];

    let raw;
    try { raw = await QDB.get(ref.key); } catch (e) { raw = null; }     // a downloaded set costs no network
    if (!raw) {
      if (!S.online || S.forcedOffline) return { date, ref, q: null, offline: true };
      try { raw = await QUIZ._fetchFromCDN(ref.fid, 12000); }
      catch (e) { return { date, ref, q: null, offline: false }; }
    }
    let list;
    try { list = normQ(raw, ref.fid); } catch (e) { list = []; }
    if (!list.length) return { date, ref, q: null, offline: false };
    _cache = { date, ref, q: list[hash('q' + date) % list.length] };
    return _cache;
  }

  /* ── today's result: one small record, nothing else ─────────────────────────────────── */
  function idOf(got) {
    const q = got && got.q;
    if (!got || !got.ref || !q) return '';
    return got.ref.key + '#' + String(q.qid || q.uid || q.q || '').slice(0, 60);
  }
  function stored() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      return d && d.date && (d.user || '') === me() ? d : null;
    } catch (e) { return null; }
  }
  /* The record for the question on screen now — not for whatever we answered earlier today. */
  function recordFor(got) {
    const d = stored();
    if (!d || d.date !== dateKey()) return null;
    if (got && d.picked && d.picked !== idOf(got)) return null;
    return d;
  }
  function doneToday() { return !!recordFor(_cache); }
  function streak() {
    const d = stored();
    if (!d) return 0;
    return (d.date === dateKey() || d.date === yesterdayKey()) ? (Number(d.count) || 0) : 0;
  }

  function chapterOf(ref) {
    try { return ChapterData.chapterName(ref.lv, ref.ch); } catch (e) { return 'Chapter ' + ref.ch; }
  }
  function syllabusTag(ref) {
    const lv = levelOf(ref);
    if (lv === 'gk') return 'Gandaki Paper I \u00b7 Part I (General Awareness \u00b7 25m)';
    if (lv === 'iq') return 'Gandaki Paper I \u00b7 Part I (General Ability / IQ \u00b7 25m)';
    if (lv === 'level7' && typeof window.loksewaTopicMatch === 'function') {
      const m = window.loksewaTopicMatch(chapterOf(ref) + ' ' + String(ref.ch || ''));
      if (m) return 'Gandaki Paper I \u00b7 Part II (' + m.name + ' \u00b7 ' + m.marks + 'm)';
    }
    return lv === 'level7' ? 'Gandaki Paper I \u00b7 Part II (Technical)' : '';
  }

  /* The daily answer is an answer like any other: it moves the totals, the per-question stats,
     the coverage bits, the practice history and the miss list, through the same functions the
     quiz uses. A wrong one lands in the wrong bank (due now); a right one on a missed question
     counts toward mastery exactly as it does inside a quiz. */
  function recordAnswer(got, ok) {
    const q = got.q, ref = got.ref;
    const row = { uid: q.uid, ok: !!ok };
    if (q.qid !== undefined && q.qid !== null && q.qid !== '') row.qid = q.qid;
    if (q.nid !== undefined && q.nid !== null && q.nid !== '') row.nid = q.nid;
    if (q.pqn) row.pqn = q.pqn;
    const qres = [row];
    const chapter = chapterOf(ref);

    try { if (typeof PROG !== 'undefined' && PROG.track) PROG.track(!!ok); } catch (e) { warn(e); }
    try { if (typeof QSTATS !== 'undefined' && QSTATS.recordSession) QSTATS.recordSession(qres); } catch (e) { warn(e); }
    try { if (typeof COV !== 'undefined' && COV.record) COV.record(qres); } catch (e) { warn(e); }
    try { if (typeof REV !== 'undefined' && REV.trackAnswer) REV.trackAnswer(q, !!ok); } catch (e) { warn(e); }
    const sess = {
      chapter, chapterKey: chapter, mode: 'flashcard',
      total: 1, correct: ok ? 1 : 0, wrong: ok ? 0 : 1, skipped: 0, pct: ok ? 100 : 0,
      at: Date.now(), durationSec: 0, sessionKind: 'new',
      lv: ref.lv, ch: ref.ch, book: ref.book, sub: ref.subtopic, fid: ref.fid,
      weeklyId: '', weeklyTitle: '', sprintKind: '', qres, calibration: null
    };
    try { if (typeof PROG !== 'undefined' && PROG.recordSession) PROG.recordSession(sess); } catch (e) { warn(e); }
    try { if (typeof CHAPSTATS !== 'undefined' && CHAPSTATS.record) CHAPSTATS.record(sess); } catch (e) { warn(e); }
  }

  function optHtml(text, i) {
    const look = 'display:flex;gap:.5rem;width:100%;text-align:left;align-items:flex-start;'
      + 'padding:.45rem .6rem;margin:.25rem 0;border:1px solid var(--sep);border-radius:10px;'
      + 'background:transparent;color:inherit;font:inherit;font-size:.8rem;line-height:1.45;cursor:pointer';
    return '<button type="button" data-on-click="QOTD_DAILY.answer(' + i + ')" style="' + look + '">'
      + '<b>' + String.fromCharCode(65 + i) + ')</b><span>' + esc(String(text)) + '</span></button>';
  }

  /* The page is already titled "Daily & hourly", so the card is headed by
     the chapter it comes from: repeating the page title was the duplicate. */
  function cardHtml(got) {
    const q = got.q;
    const syl = syllabusTag(got.ref);
    const meta = [syl, q.topic].filter(Boolean).join(' \u00b7 ');
    return '<section class="card" id="qotd-daily-card">'
      + '<div class="card-hd"><h3><i class="ph ph-sun-horizon"></i> ' + esc(chapterOf(got.ref)) + '</h3>'
      + '<span class="ctag ta">One question</span></div>'
      + (meta ? '<div class="t-foot" style="margin-bottom:.35rem">' + esc(meta) + '</div>' : '')
      + '<p style="font-size:.85rem;line-height:1.55;margin:0 0 .5rem">' + esc(q.q) + '</p>'
      + ((q.options || []).length ? '<div role="group" aria-label="Answer options">' + q.options.map(optHtml).join('') + '</div>' : '')
      + '<p class="t-foot" style="margin:.5rem 0 0">Tap an answer. Same question all day, a new one tomorrow.</p>'
      + '</section>';
  }

  /* Answered: the card goes, but its reason stays. One short strip — what you picked, whether
     it was right and why — instead of the explanation leaving with the card. */
  function letter(i) { return (typeof i === 'number' && i >= 0) ? String.fromCharCode(65 + i) : ''; }
  function doneHtml(got, rec) {
    const q = got.q;
    const syl = syllabusTag(got.ref);
    const correct = (typeof q.correct === 'number') ? q.correct : null;
    const chosen = (typeof rec.chosen === 'number') ? rec.chosen : null;
    const chip = rec.ok === true ? '<span class="ctag tg"><i class="ph ph-check"></i> Correct</span>'
      : rec.ok === false ? '<span class="ctag tr"><i class="ph ph-x"></i> Not this time</span>'
      : '<span class="ctag ta">Answer saved</span>';
    const line = rec.ok === true ? 'You answered ' + letter(chosen) + '.'
      : rec.ok === false
        ? 'You answered ' + letter(chosen) + (correct === null ? '.' : '; the answer is ' + letter(correct) + '.')
        : 'Your answer is saved.';
    const why = q.explanation ? ' ' + String(q.explanation) : '';
    return '<section class="card" id="qotd-daily-done">'
      + '<div class="card-hd"><h3><i class="ph ph-sun-horizon"></i> ' + esc(chapterOf(got.ref)) + '</h3>' + chip + '</div>'
      + (syl ? '<div class="t-cap" style="margin-bottom:.25rem">' + esc(syl) + '</div>' : '')
      /* role=status: after the tap the verdict and its reason are the only thing that changed. */
      + '<p role="status" style="font-size:.78rem;line-height:1.5;color:var(--ink-2);margin:.3rem 0 0">'
      + esc(line + why) + '</p>'
      + '</section>';
  }

  function paint(box, html) {
    if (html === _painted && box.childNodes.length) return;   // nothing changed: keep focus and scroll
    _painted = html;
    box.innerHTML = html;
  }

  async function render() {
    const box = document.getElementById('qotd-daily-slot');
    if (!box) return;
    const got = await pick();
    if (!got) { paint(box, ''); return; }                      // no chapter tree yet: nothing to add
    if (!got.q) {
      paint(box, got.offline
        ? '<section class="card"><div class="card-hd"><h3><i class="ph ph-sun-horizon"></i> Question of the day</h3></div>'
          + '<p class="t-foot" style="margin:0">Today\'s question is not saved on this device. Connect once and it will be here, offline, next time.</p></section>'
        : '');
      return;
    }
    /* Answered today: the card goes, so the written question and the papers move up, and
       only its short result with the reason stays. */
    const rec = recordFor(got);
    paint(box, rec ? doneHtml(got, rec) : cardHtml(got));
  }

  /* One tap, one answer, for today's question only. */
  function answer(i) {
    const got = _cache;
    if (!got || !got.q) { toast('Today\'s question is not ready yet'); return; }
    if (recordFor(got)) return;
    const correct = (typeof got.q.correct === 'number') ? got.q.correct : null;
    const ok = correct === null ? null : Number(i) === correct;
    const prev = stored();
    const count = (prev && prev.date === yesterdayKey()) ? (Number(prev.count) || 0) + 1 : 1;
    try {
      localStorage.setItem(KEY, JSON.stringify({
        user: me(), date: dateKey(), picked: idOf(got), chosen: Number(i), ok, count
      }));
    } catch (e) { warn(e); }
    if (ok !== null) recordAnswer(got, ok);      // no answer key in the file: nothing to record as right or wrong
    /* The card is replaced by the short result, which carries the reason; the toast only
       says how it went. */
    toast(ok === true ? 'Correct.' : ok === false ? 'Not this time.' : 'Answer saved.', ok === false ? 6000 : 4000);
    render().catch(warn);
  }

  if (typeof UI !== 'undefined' && UI.onEnter) UI.onEnter('subj-qotd', render);
  window.addEventListener('abhyas:chapters-updated', () => { _cache = null; _painted = ''; render().catch(warn); });

  return { render, pick, answer, eligible, dateKey, streak, doneToday, current: () => _cache };
})();
