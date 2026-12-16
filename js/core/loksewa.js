// js/core/loksewa.js — the Loksewa mark scheme, its default, and the paper composer.

const LOKSEWA_NEGATIVE = 0.2;

function isLoksewaFormat(scope) {
  return !!(scope && (scope.weeklyId || scope.loksewaMock || scope.hourlySprint || scope.simulateNegative));
}

/* The usual Loksewa pass mark. */
const LOKSEWA_CUTOFF = 0.4;

/* Marks for one paper: +1 correct, \u22120.2 wrong, 0 skipped. */
function loksewaScore(correct, wrong, total) {
  const outOf = Number(total) || 0;
  const score = (Number(correct) || 0) - (Number(wrong) || 0) * LOKSEWA_NEGATIVE;
  return {
    score,
    pct: outOf ? Math.round((score / outOf) * 1000) / 10 : 0,
    cutOff: outOf * LOKSEWA_CUTOFF,
    passed: score >= outOf * LOKSEWA_CUTOFF
  };
}

/* Pure scoring for a finished paper \u2014 no DOM, no storage. `answers[i]` is the
   chosen option index, or null/undefined when the question was left blank.
   `pct` is the figure the results ring, the session history and the weekly record
   use: the negatively marked percentage for a Loksewa paper (never below zero),
   otherwise plain accuracy. `rawPct` is always correct/total. */
function scorePaper(answers, questions, scope) {
  const qs = Array.isArray(questions) ? questions : [];
  const ans = Array.isArray(answers) ? answers : [];
  let correct = 0, wrong = 0, skipped = 0;
  qs.forEach((q, i) => {
    const a = ans[i];
    if (a === null || a === undefined) skipped++;
    else if (q && isOk(a, q.correct)) correct++;
    else wrong++;
  });
  const total = qs.length;
  const rawPct = total ? Math.round((correct / total) * 100) : 0;
  const loksewa = (total && isLoksewaFormat(scope)) ? loksewaScore(correct, wrong, total) : null;
  return {
    total, correct, wrong, skipped, rawPct,
    pct: loksewa ? Math.max(0, loksewa.pct) : rawPct,
    loksewa
  };
}

const GANDAKI_SYLLABUS = Object.freeze({
  authority: 'Gandaki Province PSC',
  service: 'Local Engineering Service, Civil Group, Officer Level 7',
  paper1: {
    marks: 100, minutes: 90, passMarks: 40, negativeRatio: LOKSEWA_NEGATIVE,
    part1: {
      title: 'General Awareness & General Ability Test',
      marks: 50,
      groups: [
        { name: 'General Awareness & Contemporary Issues', marks: 25, level: 'gk' },
        { name: 'General Ability Test (IQ)', marks: 25, level: 'iq' }
      ]
    },
    part2: { title: 'General Technical Subject (Civil)', marks: 50, level: 'level7' }
  },
  paper2: { marks: 100, minutes: 180, passMarks: 40, shortCount: 4, shortMarks: 5, longCount: 8, longMarks: 10 }
});

const LEVEL7_TOPIC_MARKS = [
  { name: 'Engineering Survey',                             marks: 7, rank: 6,  match: /survey/ },
  { name: 'Construction Materials',                         marks: 6, rank: 3,  match: /construction material|building material/ },
  { name: 'Geotechnical Engineering',                       marks: 6, rank: 5,  match: /geotech|soil/ },
  { name: 'Construction Management',                        marks: 6, rank: 4,  match: /construction manag|project manag/ },
  { name: 'Structural Engineering',                         marks: 5, rank: 10, match: /structur/ },
  { name: 'Concrete Technology',                            marks: 5, rank: 1,  match: /concrete/ },
  { name: 'Estimating, Costing, Specification & Valuation', marks: 5, rank: 2,  match: /estimat|costing/ },
  { name: 'Engineering Drawing',                            marks: 4, rank: 7,  match: /drawing|drafting/ },
  { name: 'Engineering Economics',                          marks: 3, rank: 8,  match: /economic/ },
  { name: 'Professional Practices',                         marks: 3, rank: 9,  match: /professional/ }
];

const _loksewaIdent = v => /^[A-Za-z0-9_.-]{1,40}$/.test(String(v));

function loksewaTopicMatch(nameOrId) {
  const n = ' ' + String(nameOrId == null ? '' : nameOrId).toLowerCase()
    .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  const order = LEVEL7_TOPIC_MARKS.map((t, i) => i).sort((a, b) => LEVEL7_TOPIC_MARKS[a].rank - LEVEL7_TOPIC_MARKS[b].rank);
  for (const i of order) {
    if (LEVEL7_TOPIC_MARKS[i].match.test(n)) return Object.assign({ index: i }, LEVEL7_TOPIC_MARKS[i]);
  }
  return null;
}

function loksewaTopicScheme(chapters) {
  const list = (Array.isArray(chapters) ? chapters : []).filter(c => c && _loksewaIdent(c.id));
  if (!list.length) return null;
  const owner = {};
  list.forEach(c => {
    const hitTopic = loksewaTopicMatch(c.name || c.id);
    if (hitTopic) owner[c.id] = hitTopic.index;
  });
  const hit = new Set(Object.keys(owner).map(k => owner[k]));
  if (!hit.size) return null;
  const groups = [
    { key: 'g0', name: 'General Awareness & Contemporary Issues', marks: 25, level: 'gk', chapters: [] },
    { key: 'g1', name: 'General Ability Test (IQ)', marks: 25, level: 'iq', chapters: [] }
  ];
  let spare = 0;
  LEVEL7_TOPIC_MARKS.forEach((t, i) => {
    if (!hit.has(i)) { spare += t.marks; return; }
    groups.push({
      key: 'g' + groups.length, name: t.name, marks: t.marks, level: 'level7',
      chapters: list.filter(c => owner[c.id] === i).map(c => String(c.id))
    });
  });
  if (spare && list.some(c => owner[c.id] === undefined)) {
    groups.push({
      key: 'g' + groups.length, name: 'Other Level 7 chapters', marks: spare, level: 'level7', chapters: []
    });
  }
  const total = groups.reduce((n, g) => n + g.marks, 0);
  return { version: 1, isDefault: true, topicBased: true, total, groups };
}

function defaultLoksewaScheme() {
  try {
    if (typeof ChapterData !== 'undefined' && ChapterData && typeof ChapterData.allFileRefs === 'function') {
      const seen = {}, chs = [];
      ChapterData.allFileRefs().forEach(r => {
        if (r.lv !== 'level7' || seen[r.ch]) return;
        seen[r.ch] = 1;
        let name = '';
        try { name = ChapterData.chapterName(r.lv, r.ch) || ''; } catch (e) { window.warnCaught && window.warnCaught('js/core/loksewa.js', e); }
        chs.push({ id: r.ch, name: name || r.chName || r.ch });
      });
      const t = loksewaTopicScheme(chs);
      if (t) return t;
    }
  } catch (e) { window.warnCaught && window.warnCaught('js/core/loksewa.js', e); }
  return {
    version: 1, isDefault: true, total: 100, groups: [
      { key: 'g0', name: 'General Awareness & Contemporary Issues', marks: 25, level: 'gk', chapters: [] },
      { key: 'g1', name: 'General Ability Test (IQ)', marks: 25, level: 'iq', chapters: [] },
      { key: 'g2', name: 'Level 7 Civil Engineering', marks: 50, level: 'level7', chapters: [] }
    ]
  };
}

function normalizeLoksewaScheme(raw) {
  try {
    const o = (typeof raw === 'string') ? JSON.parse(raw || 'null') : raw;
    if (!o || !Array.isArray(o.groups)) return defaultLoksewaScheme();
    const groups = [];
    o.groups.slice(0, 20).forEach(g => {
      if (!g) return;
      const name = String(g.name == null ? '' : g.name).replace(/\s+/g, ' ').trim().slice(0, 60);
      const marks = Math.round(Number(g.marks));
      const level = String(g.level == null ? '' : g.level).trim();
      if (!name || !isFinite(marks) || marks < 1 || marks > 100 || !_loksewaIdent(level)) return;
      const chapters = (Array.isArray(g.chapters) ? g.chapters : []).map(String).filter(_loksewaIdent).slice(0, 60);
      groups.push({ key: 'g' + groups.length, name, marks, level, chapters });
    });
    const total = groups.reduce((n, g) => n + g.marks, 0);
    if (!groups.length || total < 1 || total > 200) return defaultLoksewaScheme();
    return { version: 1, isDefault: false, total, groups };
  } catch (e) { return defaultLoksewaScheme(); }
}

function loksewaGroupFor(scheme, lv, ch) {
  const gs = (scheme && scheme.groups) || [];
  const direct = gs.find(g => g.level === lv && g.chapters.length && g.chapters.indexOf(ch) !== -1)
    || gs.find(g => g.level === lv && !g.chapters.length);
  if (direct) return direct;
  /* Legacy custom schemes without an explicit IQ group fold IQ under General Awareness. */
  if (String(lv || '').toLowerCase() === 'iq') {
    return gs.find(g => g.level === 'gk' && g.chapters.length && g.chapters.indexOf(ch) !== -1)
      || gs.find(g => g.level === 'gk' && !g.chapters.length)
      || null;
  }
  return null;
}

function _shuffled(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function composeLoksewaPaper(scheme, pool, rng) {
  const sch = scheme || defaultLoksewaScheme();
  const byGroup = {};
  sch.groups.forEach(g => { byGroup[g.key] = {}; });
  (pool || []).forEach(p => {
    const g = loksewaGroupFor(sch, p.lv, p.ch);
    if (!g) return;
    if (p.q && typeof p.q === 'object') {
      if (!p.q.lv && p.lv) p.q.lv = p.lv;
      if (!p.q.ch && p.ch) p.q.ch = p.ch;
    }
    (byGroup[g.key][p.ch] = byGroup[g.key][p.ch] || []).push(p.q);
  });
  const questions = [], perGroup = {}, shortfalls = [];
  sch.groups.forEach(g => {
    const buckets = _shuffled(Object.keys(byGroup[g.key]), rng)
      .map(ch => _shuffled(byGroup[g.key][ch], rng));
    const picked = [];
    for (let round = 0; picked.length < g.marks; round++) {
      let any = false;
      for (const b of buckets) {
        if (picked.length >= g.marks) break;
        if (round < b.length) { picked.push(b[round]); any = true; }
      }
      if (!any) break;
    }
    perGroup[g.key] = picked.length;
    if (picked.length < g.marks) {
      shortfalls.push({ key: g.key, name: g.name, wanted: g.marks, got: picked.length });
    }
    picked.forEach(q => questions.push(q));
  });
  return { questions, perGroup, shortfalls, total: sch.total };
}

function loksewaGroupRows(scheme, items, useSchemeMarks) {
  const sch = scheme || defaultLoksewaScheme();
  const rows = {};
  sch.groups.forEach(g => {
    rows[g.key] = { key: g.key, name: g.name, target: g.marks, total: 0, correct: 0, wrong: 0, skipped: 0 };
  });
  items.forEach(it => {
    const g = (it.lv != null) ? loksewaGroupFor(sch, it.lv, it.ch) : null;
    const k = g ? g.key : 'other';
    const r = rows[k] || (rows[k] = { key: 'other', name: 'Other', target: 0, total: 0, correct: 0, wrong: 0, skipped: 0 });
    r.total++;
    if (it.state === 'skipped') r.skipped++;
    else if (it.state === 'correct') r.correct++;
    else r.wrong++;
  });
  return Object.keys(rows).map(k => rows[k]).filter(r => r.total > 0).map(r => {
    const score = Math.round((r.correct - r.wrong * LOKSEWA_NEGATIVE) * 10) / 10;
    const out = useSchemeMarks && r.target ? r.target : r.total;
    return Object.assign({}, r, {
      score, outOf: out, pct: out ? Math.round((score / out) * 100) : 0
    });
  });
}

function loksewaSchemeConflict(rows) {
  if (!Array.isArray(rows) || !rows.length) return 'Add at least one group.';
  const named = {}, catchAll = {};
  for (const r of rows) {
    const name = String(r && r.name || '').trim();
    const m = Number(r && r.marks);
    if (!name) return 'Every group needs a name.';
    if (!isFinite(m) || m < 1 || m > 100 || Math.floor(m) !== m) {
      return 'Marks must be whole numbers from 1 to 100 (' + name + ').';
    }
    const chs = Array.isArray(r.chapters) ? r.chapters : [];
    if (!chs.length) {
      if (catchAll[r.level]) {
        return 'Two groups use every chapter of the same level ("' + catchAll[r.level] + '" and "' + name + '"). Tick chapters for one of them.';
      }
      catchAll[r.level] = name;
    }
    for (const c of chs) {
      const k = r.level + '|' + c;
      if (named[k]) {
        return 'A chapter can only belong to one group ("' + named[k] + '" and "' + name + '" both have it).';
      }
      named[k] = name;
    }
  }
  return '';
}
function loksewaPageBucket(q) {
  let lv = String((q && q.lv) || '').toLowerCase().trim();
  if (!lv && q && q.uid && typeof fidFromUid === 'function' && typeof chapterRef === 'function') {
    try {
      const ref = chapterRef(fidFromUid(String(q.uid)));
      if (ref && ref.lv) lv = String(ref.lv).toLowerCase().trim();
    } catch (e) { /* ignore */ }
  }
  if (lv === 'gk') return 0;
  if (lv === 'iq') return 1;
  return 2;
}

function partitionDailyPaperQuestions(qs) {
  const buckets = [[], [], []];
  (Array.isArray(qs) ? qs : []).forEach(q => {
    if (!q) return;
    buckets[loksewaPageBucket(q)].push(q);
  });
  const meta = [
    { key: 'gk', title: 'Page 1 \u00b7 GK' },
    { key: 'iq', title: 'Page 2 \u00b7 IQ' },
    { key: 'tech', title: 'Page 3 \u00b7 Technicals' }
  ];
  const questions = [];
  const sections = [];
  buckets.forEach((list, idx) => {
    if (!list.length) return;
    const start = questions.length;
    list.forEach(q => questions.push(q));
    sections.push({
      key: meta[idx].key,
      title: meta[idx].title,
      start: start,
      count: list.length
    });
  });
  return { questions, sections };
}

const READINESS_TRACKS = Object.freeze({
  koshi: Object.freeze({
    id: 'koshi',
    label: 'Koshi (90 L7 + 10 GK)',
    shortLabel: 'Koshi',
    title: 'Koshi Paper I projection',
    passMark: 40,
    parts: Object.freeze([
      Object.freeze({ key: 'tech', label: 'Tech', marks: 90 }),
      Object.freeze({ key: 'gk', label: 'GK', marks: 10 })
    ])
  }),
  sangh: Object.freeze({
    id: 'sangh',
    label: 'Sangh Federal (70 L7 + 15 GK + 15 IQ)',
    shortLabel: 'Sangh',
    title: 'Sangh Paper I projection',
    passMark: 40,
    parts: Object.freeze([
      Object.freeze({ key: 'gk', label: 'GK', marks: 15 }),
      Object.freeze({ key: 'iq', label: 'IQ', marks: 15 }),
      Object.freeze({ key: 'tech', label: 'Tech', marks: 70 })
    ])
  }),
  gandaki: Object.freeze({
    id: 'gandaki',
    label: 'Gandaki (25 GK + 25 IQ + 50 L7)',
    shortLabel: 'Gandaki',
    title: 'Gandaki Paper I projection',
    passMark: 40,
    parts: Object.freeze([
      Object.freeze({ key: 'gk', label: 'GK', marks: 25 }),
      Object.freeze({ key: 'iq', label: 'IQ', marks: 25 }),
      Object.freeze({ key: 'tech', label: 'Tech', marks: 50 })
    ])
  })
});

const READINESS_TRACK_KEY = 'abhyas_readiness_track';
function getReadinessTrack() {
  try {
    const v = String(localStorage.getItem(READINESS_TRACK_KEY) || '').toLowerCase();
    if (READINESS_TRACKS[v]) return v;
  } catch (e) { /* storage optional */ }
  return 'gandaki';
}
function setReadinessTrack(track) {
  const next = READINESS_TRACKS[track] ? track : 'gandaki';
  try { localStorage.setItem(READINESS_TRACK_KEY, next); } catch (e) { /* storage optional */ }
  return next;
}

window.GANDAKI_SYLLABUS            = GANDAKI_SYLLABUS;
window.READINESS_TRACKS            = READINESS_TRACKS;
window.getReadinessTrack           = getReadinessTrack;
window.setReadinessTrack           = setReadinessTrack;
window.LEVEL7_TOPIC_MARKS          = LEVEL7_TOPIC_MARKS;
window.loksewaTopicMatch           = loksewaTopicMatch;
window.normalizeLoksewaScheme      = normalizeLoksewaScheme;
window.loksewaSchemeConflict       = loksewaSchemeConflict;
window.defaultLoksewaScheme        = defaultLoksewaScheme;
window.composeLoksewaPaper         = composeLoksewaPaper;
window.loksewaGroupFor             = loksewaGroupFor;
window.loksewaPageBucket           = loksewaPageBucket;
window.partitionDailyPaperQuestions = partitionDailyPaperQuestions;