// js/features/syllabus.js — syllabus progress, mock paper, Loksewa scheme composer.
// MUST load AFTER: core/state.js (S), core/text.js (esc), core/storage.js,
// core/toast.js (toast), core/loksewa.js (normalizeLoksewaScheme,
// composeLoksewaPaper, loksewaGroupFor), core/question.js (normQ),
// data/chapters-data.js (ChapterData), features/quiz-engine.js (QUIZ).
// QUIZ._fetch / startWith / _showLoader / _hideLoader are call-time only.

window.SYLLABUS_PROGRESS = {
  /* Progress for a set of files: questions answered against questions known. */
  _span(refs, cov, fcount){
    let total = 0, seen = 0;
    refs.forEach(r => {
      const n = fcount[r.fid];
      if (n != null) total += n;
      const c = cov[r.fid];
      if (c && c.p) for (let i = 0; i < c.p.length; i++) if (c.p[i] !== '0') seen++;
    });
    return { seen: seen, total: total, pct: total ? Math.min(100, Math.round((seen / total) * 100)) : 0 };
  },

  _bar(label, s, marks){
    return '<div class="sp-item"><div class="sp-l"><span>' + esc(label) + '</span>' +
      '<span class="t-cap mono">' + (marks ? esc(marks) + ' marks \u00b7 ' : '') +
      s.seen + ' / ' + (s.total || '?') + ' \u00b7 ' + s.pct + '%</span></div>' +
      '<div class="pb"><div class="pb-f" style="width:' + s.pct + '%"></div></div></div>';
  },

  render(){
    const box = document.getElementById('syllabus-slot');
    if (!box) return;
    const allRefs = (typeof ChapterData !== 'undefined') ? ChapterData.allFileRefs() : [];
    if (!allRefs.length){ box.innerHTML = ''; return; }
    const cov = S.cov || {}, fcount = S.fcount || {};

    /* First the groups that carry marks in this student's paper: the same
       groups the marks map and the mock paper rank by, so "how far through
       Geotechnical Engineering am I" has an answer that matches the exam. */
    const scheme = (typeof LKS !== 'undefined' && LKS.scheme) ? LKS.scheme() : null;
    const groups = [];
    ((scheme && scheme.groups) || []).forEach(g => {
      if (!(g.marks > 0)) return;
      const refs = allRefs.filter(r =>
        (Array.isArray(g.chapters) && g.chapters.length)
          ? g.chapters.indexOf(r.ch) !== -1
          : (g.level && r.lv === g.level));
      if (!refs.length) return;
      groups.push({ label: g.name, marks: g.marks, s: this._span(refs, cov, fcount) });
    });

    /* Then the levels, which is the only breakdown that exists before a scheme
       is known (a first visit, offline, or a paper without groups). */
    const levels = [];
    (function(){ const o=['level7','level5','gk','iq']; const all=(typeof LEVELS!=='undefined'?LEVELS:o); all.forEach(lv=>{if(o.indexOf(lv)===-1)o.push(lv);}); return o.map(lv=>[lv, ({level7:'Level 7',level5:'Level 5',gk:'GK',iq:'IQ'})[lv] || ((typeof LEVEL_LABELS!=='undefined'&&LEVEL_LABELS[lv])?LEVEL_LABELS[lv]:lv)]); })().forEach(entry => {
      const refs = allRefs.filter(r => r.lv === entry[0]);
      if (refs.length) levels.push({ label: entry[1], s: this._span(refs, cov, fcount) });
    });

    if (!groups.length && !levels.length){ box.innerHTML = ''; return; }
    box.innerHTML =
      '<div class="card">' +
        '<div class="card-hd"><h3><i class="ph ph-books"></i> Syllabus progress</h3>' +
          (groups.length ? '<span class="ctag ta">By marks</span>' : '') + '</div>' +
        (groups.length
          ? '<div class="t-foot" style="margin-bottom:var(--sp-2)">How far you have got in each group your paper is marked on.</div>' +
            groups.map(g => this._bar(g.label, g.s, g.marks)).join('')
          : '') +
        (levels.length
          ? (groups.length ? '<div class="t-foot" style="margin:var(--sp-4) 0 var(--sp-2)"><b>By level</b></div>' : '') +
            levels.map(l => this._bar(l.label, l.s)).join('')
          : '') +
      '</div>';
  }
};

window.LKS = {
  /* The admin's mark scheme (kept from the last time the app was online), or the built-in default (25 GK + the 50 Level 7 marks by topic). */
  scheme(){ let raw = ''; try { raw = localStorage.getItem('abhyas_lscheme') || ''; } catch (e) { window.warnCaught && window.warnCaught('js/features/syllabus.js', e); } return normalizeLoksewaScheme(raw); },
  minutes(){ return Math.max(10, Math.round(this.scheme().total * 0.8)); }     /* 75 marks = 60 minutes */
};

window.SYLLABUS_MOCK = {
  _dateKey(){
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth()+1) + '-' + p(d.getDate());
  },
  _seed(){ return parseInt(this._dateKey().replace(/-/g, ''), 10) || 20250101; },
  _rng(seed){
    let a = seed >>> 0;
    return function(){ a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  },
  _allRefs(){ return (typeof ChapterData !== 'undefined') ? ChapterData.allFileRefs() : []; },
  /* Every question from every chapter the scheme draws on, remembered with its level and chapter. */
  async _pool(scheme){
    const pool = [];
    for (const ref of this._allRefs()){
      if (!loksewaGroupFor(scheme, ref.lv, ref.ch)) continue;
      try {
        const raw = await QUIZ._fetch(ref.fid, ref.key);
        normQ(raw, ref.fid).forEach(q => pool.push({ q, lv: ref.lv, ch: ref.ch }));
      } catch (e) { window.warnCaught && window.warnCaught('js/features/syllabus.js', e); }
    }
    return pool;
  },
  /* The paper follows the scheme exactly: each group contributes its marks, chapters take turns inside a group,
     and the same paper is built for everyone all day (seeded by the date). */
  async build(){
    const scheme = LKS.scheme();
    const pool = await this._pool(scheme);
    const r = composeLoksewaPaper(scheme, pool, this._rng(this._seed()));
    return { papers: r.questions, shortfalls: r.shortfalls, scheme, total: r.total };
  },
  async start(){
    QUIZ._showLoader('Building today\u2019s ' + LKS.scheme().total + '-mark paper\u2026');
    let built = { papers: [], shortfalls: [], total: 75 };
    try { built = await this.build(); } catch (e) { window.warnCaught && window.warnCaught('js/features/syllabus.js', e); }
    QUIZ._hideLoader();
    if (built.papers.length < 10){ toast('Not enough chapters cached yet. Open a few chapters in Chapters first.', 6000); return; }
    if (built.shortfalls.length){
      toast('Short of questions for ' + built.shortfalls.map(s => s.name + ' (' + s.got + ' of ' + s.wanted + ')').join(', ') + '. Running a ' + built.papers.length + '-question paper.', 7000);
    }
    QUIZ.startWith(
      built.papers, 'exam',
      '\ud83d\udcdd Daily ' + built.total + '-mark Loksewa paper \u2014 ' + this._dateKey(),
      { loksewaMock: true, timeLimitSec: LKS.minutes() * 60 }
    );
  },
  render(){
    const box = document.getElementById('syllabus-mock-slot');
    if (!box) return;
    const scheme = LKS.scheme();
    const refs = this._allRefs();
    if (!refs.some(r => loksewaGroupFor(scheme, r.lv, r.ch))){ box.innerHTML = ''; return; }
    box.innerHTML =
      '<section class="card" style="border-color:var(--accent-line)">' +
        '<div class="card-hd"><h3><i class="ph ph-note-pencil"></i> Today\u2019s ' + scheme.total + '-mark Loksewa paper</h3>' +
          '<span class="ctag ta">' + scheme.total + ' marks \u00b7 ' + LKS.minutes() + ' min</span></div>' +
        '<p class="t-foot" style="margin-bottom:var(--sp-3);line-height:1.55">' +
          'Built to the syllabus mark scheme. Same paper all day; new one tomorrow. ' +
          'Loksewa scoring: <b>+1</b> correct, <b>\u22120.2</b> wrong, <b>0</b> skipped.</p>' +
        scheme.groups.map(g => '<div class="syl-row"><span class="syl-label">' + esc(g.name) + '</span><span class="syl-marks">' + g.marks + '</span></div>').join('') +
        '<button class="btn btn-solid btn-blk" style="margin-top:var(--sp-3)" data-on-click="SYLLABUS_MOCK.start()">' +
          '<i class="ph ph-play-circle"></i> Start today\u2019s paper</button>' +
      '</section>';
  }
};