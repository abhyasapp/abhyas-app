// js/features/exam-day.js — a full exam-day rehearsal, on demand.
//
// The daily Loksewa paper (SYLLABUS_MOCK) is one fixed paper a day, seeded by
// the date. This is the same paper length and clock whenever you want to sit it,
// drawn fresh from every chapter you have cached, with Loksewa negative marking
// (+1 correct, -0.2 wrong, 0 skipped) and the real time limit. It refuses to
// quietly start on a short cache: a paper missing three chapters would make the
// clock and the cut-off look easier than the exam.
//
// MUST load AFTER: core/loksewa.js, core/text.js (esc), features/syllabus.js
// (LKS, SYLLABUS_MOCK._pool). QUIZ / ASK / toast at call time.

const EXAM_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

const EXAM_DAY = {
  SLOT: 'exam-day-slot',
  MIN_PER_MARK: 0.9,          /* 100 marks = 90 minutes (Gandaki Civil First Paper I ratio) */

  minutes(total){
    const n = Number(total);
    if (!isFinite(n) || n <= 0) return 10;
    return Math.max(10, Math.round(n * this.MIN_PER_MARK));
  },

  _rng(seed){
    let a = seed >>> 0;
    return function(){ a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  },

  /* A fresh random paper each run, not the date-seeded daily one. */
  async build(seed){
    const scheme = LKS.scheme();
    let pool = [];
    try { pool = await SYLLABUS_MOCK._pool(scheme); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/exam-day.js', e); }
    const use = Number.isFinite(Number(seed)) ? Number(seed) : (Date.now() ^ Math.floor(Math.random() * 1e9));
    const r = composeLoksewaPaper(scheme, pool, this._rng(use));
    return {
      qs: r.questions,
      perGroup: r.perGroup,
      shortfalls: r.shortfalls,
      scheme: scheme,
      total: Number(scheme.total) || 0,
      got: r.questions.length
    };
  },

  async start(){
    if (typeof S !== 'undefined' && S.quiz && S.quiz.active) {
      toast(EXAM_T('Finish or submit the paper you are already sitting first.'));
      return;
    }
    QUIZ._showLoader(EXAM_T('Building your exam-day paper…'));
    let built = null;
    try { built = await this.build(); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/exam-day.js', e); }
    QUIZ._hideLoader();
    if (!built || !built.qs.length) {
      toast(EXAM_T('No chapters cached yet. Open a few chapters first, then sit the paper offline.'), 6000);
      return;
    }
    /* A short paper pretends the exam is shorter than it is: the clock and the
       40% cut-off are both computed on fewer marks. Say so instead. */
    if (built.shortfalls.length) {
      const names = built.shortfalls.map(s => s.name + ' (' + s.got + ' of ' + s.wanted + ')').join(', ');
      if (typeof ASK === 'undefined' || !ASK.confirm) {
        toast(EXAM_T('Short of questions for {names}. Open those chapters first.', { names }), 7000);
        return;
      }
      const ok = await ASK.confirm({
        title: EXAM_T('This is not a full paper yet'),
        body: EXAM_T('You have {got} of {total} questions cached, short of: {names}. A shorter paper makes the {mins}-minute clock and the cut-off look easier than the exam.',
          { got: built.got, total: built.total, names, mins: this.minutes(built.total) }),
        ok: EXAM_T('Sit {n} anyway', { n: built.got }),
        danger: true
      });
      if (!ok) return;
    }
    /* timeLimitSec is seconds: minutes() is the paper's clock in minutes. */
    const scope = { loksewaMock: true, examDay: true, timeLimitSec: this.minutes(built.total) * 60 };
    QUIZ.startWith(built.qs, 'exam', EXAM_T('📝 Exam day — {n}-mark paper', { n: built.total }), scope);
    toast(EXAM_T('⏳ {n} minutes on the clock. Every answer is saved, so a reload resumes.', { n: this.minutes(built.total) }), 5000);
  },

  render(){
    const box = document.getElementById(this.SLOT);
    if (!box) return;
    const scheme = LKS.scheme();
    const total = Number(scheme.total) || 0;
    const minutes = this.minutes(total);
    const pass = Math.round(total * 0.4);
    box.innerHTML =
      '<section class="card" style="border-color:var(--accent-line)">' +
        '<div class="card-hd"><h3><i class="ph ph-note-pencil"></i> ' + esc(EXAM_T('Exam-day rehearsal')) + '</h3>' +
          '<span class="ctag">' + total + ' ' + esc(EXAM_T('marks')) + ' · ' + minutes + ' ' + esc(EXAM_T('min')) + ' · Pass ' + pass + '</span></div>' +
        '<p class="t-foot" style="margin-bottom:var(--sp-3);line-height:1.55">' +
          esc(EXAM_T('Full Gandaki PPSC Paper I rehearsal across General Awareness, IQ & Civil Technical groups. A reload or a closed tab resumes where you left off.')) + ' ' +
          esc(EXAM_T('Loksewa scoring:')) + ' <b>+1</b> ' + esc(EXAM_T('correct')) + ', <b>−0.2</b> ' + esc(EXAM_T('wrong')) + ', <b>0</b> ' + esc(EXAM_T('skipped')) + '.</p>' +
        '<button class="btn btn-solid btn-blk" type="button" data-on-click="EXAM_DAY.start()">' +
          '<i class="ph ph-hourglass-medium"></i> ' + esc(EXAM_T('Sit a full paper')) + '</button>' +
      '</section>';
  }
};

window.EXAM_DAY = EXAM_DAY;
