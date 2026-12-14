import { JSDOM } from 'jsdom';
import { describe, it, expect } from 'vitest';
import { loadGlobals } from './helpers/load-globals.js';

const esc = (s) => String(s == null ? '' : s)
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function setup({ entries = [], readiness = null, fcount = {}, cov = {} } = {}) {
  const dom = new JSDOM('<!doctype html><html><body><section id="home-weak-heatmap"></section></body></html>');
  const chapters = {
    level7: { ch1: 'Concrete Technology', ch2: 'Soil Mechanics', ch3: 'Structural Analysis' },
    level5: { ch4: 'Surveying' },
    gk: { ch5: 'Nepal Geography' },
    iq: { ch6: 'Verbal Reasoning' }
  };
  const refs = {
    level7: {
      ch1: [{ fid: 'f1', lv: 'level7', ch: 'ch1' }],
      ch2: [{ fid: 'f2', lv: 'level7', ch: 'ch2' }],
      ch3: [{ fid: 'f3', lv: 'level7', ch: 'ch3' }]
    },
    level5: { ch4: [{ fid: 'f4', lv: 'level5', ch: 'ch4' }] },
    gk: { ch5: [{ fid: 'f5', lv: 'gk', ch: 'ch5' }] },
    iq: { ch6: [{ fid: 'f6', lv: 'iq', ch: 'ch6' }] }
  };

  const g = loadGlobals(['js/features/chapter-nav.js'], {
    document: dom.window.document,
    window: dom.window,
    requestAnimationFrame: (fn) => fn(),
    esc,
    escAttrJs: esc,
    I18N: { t: (s) => s },
    S: { cov, fcount, wr: [], prog: { sessions: [] } },
    ChapterData: {
      chapters: (lv) => chapters[lv] || {},
      chapterFileRefs: (lv, ch) => (refs[lv] && refs[lv][ch]) || [],
      chapterName: (lv, ch) => (chapters[lv] && chapters[lv][ch]) || ch
    },
    CHAPSTATS: { entries: () => entries },
    WRONGBY: { countForChapter: () => 0 },
    READINESS: { compute: () => readiness }
  });

  return { HEATMAP: g.HEATMAP, doc: dom.window.document };
}

describe('dashboard weak-topic heatmap', () => {
  it('shows baseline readiness ring and untouched tiles for Level 7 without an All levels tab', () => {
    const { HEATMAP, doc } = setup({
      fcount: { f1: 20, f2: 15, f3: 10, f4: 10, f5: 10, f6: 10 }
    });
    HEATMAP.renderDashboard();
    const root = doc.getElementById('home-weak-heatmap');
    expect(root.querySelector('.hhm-ring').classList.contains('is-idle')).toBe(true);
    expect(root.querySelector('.hhm-ring-val').textContent).toBe('0%');
    expect(root.querySelector('.hhm-ready-title').textContent).toContain('Baseline needed');
    const lvTexts = [...root.querySelectorAll('.hhm-lv-tabs button')].map((b) => b.textContent.trim());
    expect(lvTabsCheck(lvTexts)).toEqual(['Level 7', 'Level 5', 'GK', 'IQ']);
    expect(root.querySelectorAll('.hhm-tile.hm-untouched').length).toBe(3);
  });

  it('highlights weak and strong topics within Level 7 and filters cleanly to Level 5, GK, and IQ', () => {
    const { HEATMAP, doc } = setup({
      entries: [
        { chapter: 'Concrete Technology', accuracy: 88, attempted: 20, correct: 18 },
        { chapter: 'Soil Mechanics', accuracy: 45, attempted: 20, correct: 9 },
        { chapter: 'Surveying', accuracy: 68, attempted: 25, correct: 17 }
      ],
      readiness: { score: 66, acc: 67, covPct: 40, srsPct: 80, pacePct: 50, provisional: false },
      fcount: { f1: 30, f2: 30, f3: 20, f4: 30, f5: 15 },
      cov: { f1: { a: 20 }, f2: { a: 20 }, f4: { a: 25 } }
    });
    HEATMAP.renderDashboard();
    const root = doc.getElementById('home-weak-heatmap');

    expect(root.querySelector('.hhm-ring').classList.contains('is-mid')).toBe(true);
    expect(root.querySelector('.hhm-ring-val').textContent).toBe('66%');
    expect(root.querySelector('.hhm-ready-title').textContent).toContain('Building readiness');

    const tiles = [...root.querySelectorAll('.hhm-tile')];
    expect(tiles[0].classList.contains('hm-weak')).toBe(true);
    expect(tiles[0].textContent).toContain('Soil Mechanics');
    expect(tiles[0].querySelector('.hhm-drill')).not.toBeNull();

    expect(tiles[1].classList.contains('hm-strong')).toBe(true);
    expect(tiles[1].textContent).toContain('Concrete Technology');
    expect(tiles[1].querySelector('.hhm-drill')).toBeNull();

    HEATMAP.setHomeState('weak');
    expect(root.querySelectorAll('.hhm-tile').length).toBe(1);

    HEATMAP.setHomeState('all');
    HEATMAP.setHomeLevel('level5');
    expect(root.querySelectorAll('.hhm-tile').length).toBe(1);
    expect(root.querySelector('.hhm-tile').classList.contains('hm-needs')).toBe(true);
    expect(root.querySelector('.hhm-tile').textContent).toContain('Surveying');

    HEATMAP.setHomeLevel('gk');
    expect(root.querySelectorAll('.hhm-tile').length).toBe(1);
    expect(root.querySelector('.hhm-tile').textContent).toContain('Nepal Geography');

    HEATMAP.setHomeLevel('iq');
    expect(root.querySelectorAll('.hhm-tile').length).toBe(1);
    expect(root.querySelector('.hhm-tile').textContent).toContain('Verbal Reasoning');
  });
});

function lvTabsCheck(arr) { return arr; }
