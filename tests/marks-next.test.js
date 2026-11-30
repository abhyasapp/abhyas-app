// tests/marks-next.test.js — the marks ranking has to survive being the thing
// Home points at.
//
// It was built in an earlier release and then lost its slot on Home, so nothing
// ever called it. Now that Home's hero and Progress > Trends both read it, these
// tests pin what it promises: rank by exam marks at stake, not by accuracy
// alone; do not hand a chapter full marks at stake because nobody has tried it;
// and hand NEXTUP an action it can render.
import { describe, it, expect, beforeEach } from 'vitest';
import { loadGlobals } from './helpers/load-globals.js';

/* A fresh scheme per test: rows() caches, and several tests edit the groups. */
const DEFAULT_GROUPS = [
  { key: 'g0', name: 'General Knowledge', marks: 10, level: 'gk', chapters: [] },
  { key: 'g1', name: 'Survey', marks: 30, level: 'level7', chapters: ['survey'] },
  { key: 'g2', name: 'Soil', marks: 20, level: 'level7', chapters: ['soil'] }
];
const mkScheme = (groups) => {
  const list = groups || DEFAULT_GROUPS;
  return {
    version: 1, isDefault: false, total: list.reduce((n, g) => n + g.marks, 0),
    groups: list
  };
};

let g, S, MM, scheme;

const refs = [
  { fid: 'f_survey', key: 'k_survey', lv: 'level7', ch: 'survey', book: 'Book A', subtopic: 'survey' },
  { fid: 'f_soil', key: 'k_soil', lv: 'level7', ch: 'soil', book: 'Book B', subtopic: 'soil' },
  { fid: 'f_gk', key: 'k_gk', lv: 'gk', ch: 'gk', book: 'GK', subtopic: 'gk' }
];

const NAMES = { survey: 'Surveying', soil: 'Soil Mechanics', gk: 'General Knowledge' };

function boot() {
  scheme = mkScheme();
  S = {
    prog: { total: 0, correct: 0, sessions: [] },
    chapStats: {},
    fcount: { f_survey: 30, f_soil: 20, f_gk: 10 },
    cov: {}
  };
  g = loadGlobals(['js/core/loksewa.js', 'js/features/marks-map.js'], {
    S,
    ChapterData: {
      allFileRefs: () => refs,
      chapterName: (lv, ch) => NAMES[ch] || ch,
      chapterFileRefs: (lv, ch) => refs.filter(r => r.lv === lv && r.ch === ch)
    },
    LKS: { scheme: () => scheme },
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
    escAttrJs: (s) => String(s == null ? '' : s).replace(/'/g, "\\'"),
    document: { getElementById: () => null },
    requestAnimationFrame: (fn) => fn()
  });
  MM = g.MARKS_MAP;
  MM._cache.at = 0;
  return MM;
}

const stat = (correct, attempted) => ({ correct, attempted, sessions: 1, lastAt: 1000 });

beforeEach(() => { boot(); });

describe('marks at stake decide the order, not accuracy alone', () => {
  it('puts the bigger mark group first even when the smaller one is weaker', () => {
    S.chapStats = { Surveying: stat(20, 40), Soil: stat(6, 20) };  // 50% vs 30%
    MM._cache.at = 0;
    const rows = MM.rows();
    expect(rows.map(r => r.name)).toEqual(['Surveying', 'Soil Mechanics', 'General Knowledge']);
    expect(rows[0].marks).toBe(30);
    expect(rows[1].marks).toBe(20);
  });

  it('shares a group\u2019s marks across its chapters by question count', () => {
    scheme = mkScheme([
      { key: 'g0', name: 'General Knowledge', marks: 20, level: 'gk', chapters: [] },
      { key: 'g1', name: 'Civil', marks: 40, level: 'level7', chapters: ['survey', 'soil'] }
    ]);
    S.fcount = { f_survey: 30, f_soil: 10, f_gk: 10 };
    MM._cache.at = 0;
    const rows = MM.rows();
    expect(rows.find(r => r.name === 'Surveying').marks).toBe(30);
    expect(rows.find(r => r.name === 'Soil Mechanics').marks).toBe(10);
  });

  it('gives an untouched chapter half its marks at stake, not all of them', () => {
    MM._cache.at = 0;
    const soil = MM.rows().find(r => r.name === 'Soil Mechanics');
    expect(soil.attempted).toBe(0);
    expect(soil.accuracy).toBe(0);
    expect(soil.score).toBeCloseTo(soil.marks * 0.5, 1);
  });

  it('does not let one wrong answer claim a whole chapter\u2019s marks', () => {
    S.chapStats = { Soil: stat(0, 1) };
    MM._cache.at = 0;
    const soil = MM.rows().find(r => r.name === 'Soil Mechanics');
    expect(soil.score).toBeLessThan(soil.marks * 0.7);
  });
});

describe('the next action Home can render', () => {
  it('names the chapter worth the most marks and starts it', () => {
    S.chapStats = { Surveying: stat(20, 40), Soil: stat(15, 20) };
    MM._cache.at = 0;
    const n = MM.next();
    expect(n.title).toContain('Surveying');
    expect(n.sub).toContain('30 marks at stake');
    expect(n.sub).toContain('50%');
    expect(n.cta).toBe('Study Surveying');
    expect(n.go).toContain("MARKS_MAP.start('level7','survey')");
  });

  it('says "start with" when nothing has been tried, so a new account has a first step', () => {
    MM._cache.at = 0;
    const n = MM.next();
    expect(n.title).toBe('Start with Surveying');
    expect(n.sub).toContain('not started yet');
  });

  it('returns nothing when there is no scheme or no chapter marks', () => {
    scheme = mkScheme([]);
    MM._cache.at = 0;
    expect(MM.next()).toBeNull();
  });
});

describe('the card on Progress', () => {
  it('paints the ranking into the slot and links to the full map', () => {
    const slot = { innerHTML: '' };
    g.document.getElementById = (id) => (id === 'marks-map-slot' ? slot : null);
    MM._cache.at = 0;
    MM.render();
    expect(slot.innerHTML).toContain('Highest return next');
    expect(slot.innerHTML).toContain('MARKS_MAP.openAll()');
    expect(slot.innerHTML).toContain("MARKS_MAP.start('level7','survey')");
  });
});
