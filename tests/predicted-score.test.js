// tests/predicted-score.test.js — the predicted exam score must not claim more
// than the data supports.
//
// Three practice runs used to be reported as "72% ± 3%" with no timed test in
// the sample, which reads as a precise forecast of an exam the student has
// never sat. These tests pin the three honesty rules: no prediction without
// exam-mode practice, confidence bounded by sample size, and a margin that
// widens when there is little to go on.
import { describe, it, expect, beforeEach } from 'vitest';
import { loadGlobals } from './helpers/load-globals.js';

let g, S, PROG;
const DAY = 24 * 60 * 60 * 1000;

/** n sessions, oldest last, with the given modes cycling through the list. */
const sessions = (n, modes, pct = 70) => Array.from({ length: n }, (_, i) => ({
  at: Date.now() - i * 3600 * 1000,
  mode: modes ? modes[i % modes.length] : 'flashcard',
  chapter: 'Concrete',
  total: 20,
  correct: Math.round((pct / 100) * 20),
  pct,
}));

beforeEach(() => {
  S = { prog: { total: 0, correct: 0, sessions: [] }, stk: { days: [] }, user: { username: 'ram' } };
  g = loadGlobals(['js/features/progress.js'], {
    S, LS: { PROG: 'abhyas_prog' },
    _save: () => true, today: () => '2026-11-30',
    document: { getElementById() { return null; }, addEventListener() {}, visibilityState: 'visible' },
    addEventListener() {},
    setTimeout, clearTimeout,
    toast: () => {},
  });
  PROG = g.PROG;
});

describe('a prediction needs exam-mode practice', () => {
  it('says nothing about a score under three sessions', () => {
    S.prog.sessions = sessions(2, ['exam']);
    expect(PROG.predict()).toBe(null);
  });

  it('reports practice accuracy as provisional when no timed test was taken', () => {
    S.prog.sessions = sessions(6, ['flashcard']);
    const p = PROG.predict();
    expect(p.provisional).toBe(true);
    expect(p.examSessions).toBe(0);
    expect(p.predicted).toBe(70);
  });

  it('turns into a real prediction once one timed test is in the sample', () => {
    S.prog.sessions = sessions(12, ['flashcard', 'exam']);
    const p = PROG.predict();
    expect(p.provisional).toBe(false);
    expect(p.examSessions).toBe(6);
  });
});

describe('confidence is bounded by the sample', () => {
  it('never calls a short sample high confidence', () => {
    S.prog.sessions = sessions(4, ['exam'], 80);
    const p = PROG.predict();
    expect(p.confidence).toBe('Low');
  });

  it('allows high confidence only from a large, consistent, timed sample', () => {
    S.prog.sessions = sessions(24, ['exam'], 72);
    const p = PROG.predict();
    expect(p.confidence).toBe('High');
    expect(p.margin).toBeLessThanOrEqual(8);
  });

  it('drops confidence when the sessions disagree with each other', () => {
    const steady = sessions(24, ['exam'], 72);
    S.prog.sessions = steady;
    const calm = PROG.predict();

    S.prog.sessions = steady.map((s, i) => ({ ...s, pct: i % 2 ? 30 : 96 }));
    const noisy = PROG.predict();

    expect(calm.confidence).toBe('High');
    expect(noisy.confidence).toBe('Low');
    expect(noisy.margin).toBeGreaterThan(calm.margin);
  });
});

describe('the margin widens when there is little to go on', () => {
  const floorFor = (n) => {
    S.prog.sessions = sessions(n, ['exam'], 70);
    return PROG.predict().margin;
  };

  it('never claims ±3% from a handful of sessions', () => {
    expect(floorFor(3)).toBeGreaterThanOrEqual(12);
    expect(floorFor(6)).toBeGreaterThanOrEqual(12);
  });

  it('tightens in steps as the sample grows', () => {
    expect(floorFor(12)).toBe(8);
    expect(floorFor(20)).toBe(5);
  });

  it('lets real spread win over the floor', () => {
    S.prog.sessions = sessions(20, ['exam'], 50).map((s, i) => ({ ...s, pct: i < 10 ? 10 : 90 }));
    expect(PROG.predict().margin).toBeGreaterThan(5);
  });
});
