// tests/pace.test.js — how long a question takes, against the clock the app
// itself gives in a timed test (90 seconds a question).
//
// The card exists because a paper can be lost to pacing: a student who answers
// everything right but needs 100 seconds a question runs out of time, and until
// now no screen in the app mentioned time at all.
import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import { loadGlobals, ROOT } from './helpers/load-globals.js';
import { bootPage } from '../tools/lib/boot-page.mjs';

let g, S, PACE;

const at = (hoursAgo) => Date.now() - hoursAgo * 3600 * 1000;

/* One session: n questions, the given seconds in total. */
const sess = (o) => Object.assign({
  at: at(2), mode: 'exam', chapterKey: 'Surveying', chapter: 'Surveying \u2014 Book A',
  total: 10, correct: 6, durationSec: 600, pct: 60
}, o || {});

beforeEach(() => {
  S = { prog: { total: 0, correct: 0, sessions: [] } };
  g = loadGlobals(['js/core/levels.js', 'js/features/insights.js'], {
    S,
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;'),
    document: { getElementById: () => null },
    requestAnimationFrame: (fn) => fn()
  });
  PACE = g.PACE;
});

describe('the pace figure', () => {
  it('says nothing when no session recorded a duration', () => {
    S.prog.sessions = [sess({ durationSec: 0, at: at(1) })];
    expect(PACE.data().kind).toBe('none');
  });

  it('ignores sessions too short or too small to mean anything', () => {
    S.prog.sessions = [sess({ total: 2, durationSec: 300 }), sess({ total: 40, durationSec: 5 })];
    expect(PACE.data().kind).toBe('none');
  });

  it('reports seconds per question and the share of the 90-second clock used', () => {
    S.prog.sessions = [sess({ durationSec: 600 }), sess({ durationSec: 660, at: at(3) })];
    const d = PACE.data();
    expect(d.kind).toBe('timed');
    expect(d.q).toBe(20);
    expect(d.perQ).toBe(63);
    expect(d.share).toBeCloseTo(0.7, 5);
    expect(d.accuracy).toBe(60);
  });

  it('measures timed tests only once there are two of them', () => {
    S.prog.sessions = [
      sess({ durationSec: 600 }),
      sess({ mode: 'flashcard', durationSec: 1800, at: at(5) })
    ];
    expect(PACE.data().kind).toBe('practice');
  });

  it('falls back to practice time, and says so, when nothing has been timed', () => {
    S.prog.sessions = [sess({ mode: 'flashcard', durationSec: 900 }), sess({ mode: 'flashcard', durationSec: 900, at: at(8) })];
    const d = PACE.data();
    expect(d.kind).toBe('practice');
    expect(d.verdict).toContain('Practice time includes reading the answer');
  });
});

describe('the verdict', () => {
  it('praises fast and right', () => {
    expect(PACE.verdict({ timed: true, share: 0.6, accuracy: 72, perQ: 54 })).toContain('Right and quick');
  });

  it('warns a right-but-slow student about a longer paper', () => {
    expect(PACE.verdict({ timed: true, share: 1.1, accuracy: 72, perQ: 99 })).toContain('Right but slow');
  });

  it('calls out quick but wrong', () => {
    expect(PACE.verdict({ timed: true, share: 0.5, accuracy: 40, perQ: 45 })).toContain('Quick but wrong');
  });

  it('calls out rushed', () => {
    expect(PACE.verdict({ timed: true, share: 0.95, accuracy: 45, perQ: 86 })).toContain('Rushed');
  });
});

describe('the slowest chapters', () => {
  it('lists the chapters where the clock goes, with seconds and accuracy', () => {
    S.prog.sessions = [
      sess({ chapterKey: 'Surveying', durationSec: 600 }),
      sess({ chapterKey: 'Soil Mechanics', durationSec: 900 }),
      sess({ chapterKey: 'Soil Mechanics', durationSec: 900, at: at(4) })
    ];
    const slow = PACE.slowest(3);
    expect(slow[0].name).toBe('Soil Mechanics');
    expect(slow[0].perQ).toBe(90);
    expect(slow[0].accuracy).toBe(60);
  });

  it('leaves out a chapter with too few questions to judge', () => {
    S.prog.sessions = [
      sess({ chapterKey: 'Surveying', total: 4, durationSec: 400 }),
      sess({ chapterKey: 'Soil Mechanics', durationSec: 700 })
    ];
    expect(PACE.slowest(3).map(r => r.name)).toEqual(['Soil Mechanics']);
  });
});

describe('the card', () => {
  it('asks for a timed test instead of inventing a pace', () => {
    const box = { innerHTML: '' };
    S.prog.total = 120;
    g.document.getElementById = (id) => (id === 'pace-card' ? box : null);
    PACE.render();
    expect(box.innerHTML).toContain('Take a timed test');
    expect(box.innerHTML).toContain("ON.start('exam')");
  });

  it('paints the numbers and the verdict once there is timed evidence', () => {
    const box = { innerHTML: '' };
    S.prog.sessions = [sess({ durationSec: 600 }), sess({ durationSec: 600, at: at(3) })];
    g.document.getElementById = (id) => (id === 'pace-card' ? box : null);
    PACE.render();
    expect(box.innerHTML).toContain('Per question');
    expect(box.innerHTML).toContain('60s');
    expect(box.innerHTML).toContain('Right and quick');
    expect(box.innerHTML).toContain('Surveying');
  });

  it('draws nothing at all on an account with no practice', () => {
    const box = { innerHTML: 'stale' };
    g.document.getElementById = (id) => (id === 'pace-card' ? box : null);
    PACE.render();
    expect(box.innerHTML).toBe('');
  });
});

/* The unit tests above prove the maths; this proves the card is actually
   reachable: the slot exists on the Trends tab and opening that tab paints it. */
describe('the card on the real Progress page', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('has both new slots on the Trends tab', async () => {
    const where = await p.ev(`JSON.stringify(Array.from(document.querySelectorAll('#prog-tab-heatmap > [id]')).map(e => e.id))`);
    expect(JSON.parse(where)).toEqual(expect.arrayContaining(['marks-map-slot', 'pace-card']));
  });

  it('paints the pace card when the tab is opened', async () => {
    await p.ev(`
      S.prog.sessions = [
        { at: Date.now(), mode: 'exam', chapterKey: 'Surveying', total: 10, correct: 7, durationSec: 600, pct: 70 },
        { at: Date.now() - 3600000, mode: 'exam', chapterKey: 'Surveying', total: 10, correct: 6, durationSec: 660, pct: 60 }
      ];
      PROG_TABS.show('heatmap');
    `);
    const html = await p.ev(`document.getElementById('pace-card').innerHTML`);
    expect(html).toContain('Per question');
    expect(html).toContain('63s');
    expect(html).toContain('Right and quick');
  });
});
