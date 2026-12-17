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
    const _syLabels = { level7:'Level 7', level5:'Level 5', gk:'GK', iq:'IQ' };
    LEVELS.map(lv => [lv, _syLabels[lv] || LEVEL_LABELS[lv] || lv]).forEach(entry => {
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
  /* The admin's mark scheme (kept from the last time the app was online), or the Gandaki Civil First Paper I default (25 GK + 25 IQ + 50 Level 7 marks). */
  scheme(){ let raw = ''; try { raw = localStorage.getItem('abhyas_lscheme') || ''; } catch (e) { window.warnCaught && window.warnCaught('js/features/syllabus.js', e); } return normalizeLoksewaScheme(raw); },
  minutes(){ return Math.max(10, Math.round(this.scheme().total * 0.9)); }     /* 100 marks = 90 minutes (Gandaki Civil First Paper I) */
};

window.SYLLABUS_MOCK = {
  /* The paper is cut at 12:00 am Nepal time, and Nepal is UTC+5:45 all year, so
     the date must not come from the phone's own time zone. */
  _nepalNow(){ return new Date(Date.now() + 345 * 60000); },
  _dateKey(d){
    /* A Date passed in is an instant in UTC; the offset is added here so the key
       is the Nepal calendar date either way. */
    const t = d && typeof d.getTime === 'function' ? d.getTime() : Date.now();
    const x = new Date(t + 345 * 60000), p = n => String(n).padStart(2, '0');
    return x.getUTCFullYear() + '-' + p(x.getUTCMonth()+1) + '-' + p(x.getUTCDate());
  },
  /* content/d<YYYYMMDD>0000000.json — 16 hex characters, so the content origin
     serves it through the same /content/<id>.json route as every other set. */
  _dailyId(dateKey){ return 'd' + String(dateKey || this._dateKey()).replace(/-/g, '') + '0000000'; },
  _dailyKey(id){ return 'daily-paper:' + id; },

  /* The 100-mark paper is built once a day in the content repo and served as ONE
     file. Until 3.00 the app built it here from every set in the scheme — up to
     495 files, about 24 MB — to keep 100 questions. Today's file is tried
     first, then yesterday's (the build runs a little before midnight), then the
     old local composer, so the button never dies. */
  async _loadDaily(){
    const tryId = async (id) => {
      let saved;
      try { saved = await QDB.get(this._dailyKey(id)); } catch (e) { saved = null; }
      if (Array.isArray(saved) && saved.length) return { id, raw: saved };
      if (typeof S !== 'undefined' && (!S.online || S.forcedOffline)) return null;
      try {
        const raw = await QUIZ._fetchFromCDN(id, 12000);
        if (Array.isArray(raw) && raw.length) {
          try { await QDB.set(this._dailyKey(id), raw); } catch (e) { /* still playable */ }
          return { id, raw };
        }
      } catch (e) { /* not published yet, or no connection */ }
      return null;
    };
    const today = await tryId(this._dailyId());
    if (today) return today;
    const y = new Date(Date.now() - 86400000);
    const prev = await tryId(this._dailyId(this._dateKey(y)));
    if (prev) { prev.previous = true; return prev; }
    return null;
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
        normQ(raw, ref.fid).forEach(q => {
          if (!q.lv) q.lv = ref.lv;
          pool.push({ q, lv: ref.lv, ch: ref.ch });
        });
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
    const scheme = LKS.scheme();
    QUIZ._showLoader('Opening today\u2019s ' + scheme.total + '-mark paper\u2026');
    let qs = [], perFile = null, previous = false, shortfalls = [], title = '';
    try {
      perFile = await this._loadDaily();
    } catch (e) { window.warnCaught && window.warnCaught('js/features/syllabus.js', e); }

    if (perFile) {
      const id = perFile.id;
      const raw = perFile.raw;
      /* normQ drops unknown fields, so the level and chapter each question came
         from are put back from the file: the results screen groups by them. */
      qs = normQ(raw, id).map(q => {
        const i = Number(String(q.uid).slice(String(id).length + 1));
        const src = Array.isArray(raw) ? raw[i] : null;
        if (src && typeof src === 'object') {
          if (src.lv) q.lv = src.lv;
          if (src.ch) q.ch = src.ch;
        }
        return q;
      });
      previous = !!perFile.previous;
      const day = id.slice(1, 9).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
      title = '\ud83d\udcdd ' + (previous ? 'Yesterday\u2019s' : 'Daily') + ' ' + scheme.total + '-mark Loksewa paper \u2014 ' + day;
      if (qs.length < 50) qs = [];        /* half a paper is worse than none */
    }

    if (!qs.length) {
      let built = { papers: [], shortfalls: [], total: scheme.total };
      try { built = await this.build(); } catch (e) { window.warnCaught && window.warnCaught('js/features/syllabus.js', e); }
      qs = built.papers;
      shortfalls = built.shortfalls;
      title = '\ud83d\udcdd Daily ' + scheme.total + '-mark Loksewa paper \u2014 ' + this._dateKey();
    }

    QUIZ._hideLoader();
    if (qs.length < 10){ toast('Not enough chapters cached yet. Open a few chapters in Chapters first.', 6000); return; }
    if (previous) toast(typeof I18N !== 'undefined' ? I18N.t('Today’s paper is not out yet. This is yesterday’s.') : 'This is yesterday’s paper.', 5000);
    if (shortfalls.length){
      toast('Short of questions for ' + shortfalls.map(s => s.name + ' (' + s.got + ' of ' + s.wanted + ')').join(', ') + '. Running a ' + qs.length + '-question paper.', 7000);
    }
    const parted = (typeof partitionDailyPaperQuestions === 'function')
      ? partitionDailyPaperQuestions(qs)
      : { questions: qs, sections: [] };
    qs = parted.questions;
    const pages = Array.isArray(parted.sections) && parted.sections.length > 1 ? parted.sections : undefined;

    /* The paper is sat in full: the "how many questions" picker that startWith
       shows above 20 would cut a 100-mark paper to 20 and make the clock and the
       cut-off look easier than the exam. */
    const scope = {
      loksewaMock: true,
      pageMode: pages ? 'free' : undefined,
      sections: pages,
      timeLimitSec: LKS.minutes() * 60,
      /* Marks the session as the day's paper, so Progress can show the mark it
         earned and which subject pulled it down. */
      dailyPaper: true,
      paperId: perFile ? perFile.id : '',
      paperDate: perFile
        ? perFile.id.slice(1, 9).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3')
        : this._dateKey()
    };
    if (typeof QUIZ._doStart === 'function') QUIZ._doStart(qs, 'exam', title, true, scope);
    else QUIZ.startWith(qs, 'exam', title, scope);
  },
  render(){
    const box = document.getElementById('syllabus-mock-slot');
    if (!box) return;
    const scheme = LKS.scheme();
    const refs = this._allRefs();
    if (!refs.some(r => loksewaGroupFor(scheme, r.lv, r.ch))){ box.innerHTML = ''; return; }
    const partOf = g => (g.level === 'gk' || g.level === 'iq') ? 'Part I' : 'Part II';
    box.innerHTML =
      '<section class="card" style="border-color:var(--accent-line)">' +
        '<div class="card-hd"><h3><i class="ph ph-note-pencil"></i> Today\u2019s ' + scheme.total + '-mark Loksewa paper</h3>' +
          '<span class="ctag ta">' + scheme.total + ' marks \u00b7 ' + LKS.minutes() + ' min</span></div>' +
        '<p class="t-foot" style="margin-bottom:var(--sp-3);line-height:1.55">' +
          '3-page Gandaki PPSC Paper I format: <b>Page 1 GK</b> (25) \u00b7 <b>Page 2 IQ</b> (25) \u00b7 <b>Page 3 Technicals</b> (50). Pass: <b>40</b>, <b>\u22120.2</b> wrong, <b>0</b> blank. Same paper all day; new one tomorrow.</p>' +
        scheme.groups.map(g => '<div class="syl-row"><span class="syl-label">' + esc(g.name) + ' <span class="t-cap">(' + partOf(g) + ')</span></span><span class="syl-marks">' + g.marks + '</span></div>').join('') +
        '<button type="button" class="btn btn-solid btn-blk" style="margin-top:var(--sp-3)" data-on-click="SYLLABUS_MOCK.start()">' +
          '<i class="ph ph-play-circle"></i> Start today\u2019s paper</button>' +
      '</section>';
  }
};