// tests/day-scheduling.test.js — 2.93: a review unlocks at the start of its
// day, not at the exact clock time it was answered, and old records move onto
// the same rule without losing their due day.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ROOT } from './helpers/load-globals.js';
import { bootPage } from '../tools/lib/boot-page.mjs';

describe('day-granular review scheduling (2.93)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('books the next review at local midnight of its day', async () => {
    const at = await p.ev(`(() => {
      const d = new Date(REV._dueAt(1));
      return { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds(), ms: d.getMilliseconds() };
    })()`);
    expect(at).toEqual({ h: 0, m: 0, s: 0, ms: 0 });
  });

  it('day 0 is the start of today, so a new miss is due immediately', async () => {
    const today = await p.ev('REV._dueAt(0)');
    expect(today).toBe(await p.ev('REV._dayStart(Date.now())'));
    expect(today).toBeLessThanOrEqual(Date.now());
  });

  it('a correct answer books the morning of the due day, not the same hour', async () => {
    await p.ev(`
      S.wr = [{ uid: 'dg1', q: 'Scheduled', correct: 0, _streak: 0, _nextDue: REV._dueAt(0) }];
      S.prog = { total: 0, correct: 0, sessions: [] };
      REV.trackAnswer({ uid: 'dg1' }, true, { conf: 'sure' });
    `);
    const state = await p.ev(`(() => {
      const x = S.wr[0];
      const d = new Date(x._nextDue);
      return { streak: x._streak, h: d.getHours(), m: d.getMinutes(), days: REV.daysUntil(x._nextDue) };
    })()`);
    expect(state.streak).toBe(1);
    expect(state.h).toBe(0);
    expect(state.m).toBe(0);
    // Streak 0 was one day of interval, so the answer lands tomorrow.
    expect(state.days).toBe(1);
  });

  it('tomorrow is not due now, and the badge says so', async () => {
    await p.ev(`S.wr = [
      { uid: 'dg2', q: 'Tomorrow', correct: 0, _streak: 0, _nextDue: REV._dueAt(1) },
      { uid: 'dg3', q: 'Today', correct: 0, _streak: 0, _nextDue: REV._dueAt(0) }
    ];`);
    expect(await p.ev('REV.dueCount()')).toBe(1);
    expect(await p.ev('REV.dueLabel(S.wr[0]._nextDue)')).toBe('Due tomorrow');
    expect(await p.ev('REV.dueLabel(S.wr[1]._nextDue)')).toBe('Due now');
  });

  it('heal moves an old mid-day due date onto its day start', async () => {
    await p.ev(`(() => {
      const mid = new Date(); mid.setHours(15, 40, 0, 0);
      S.wr = [{ uid: 'dg4', q: 'Old', correct: 0, _streak: 1, _nextDue: mid.getTime() }];
      REV._healed = false;
    })()`);
    expect(await p.ev('REV.healOnce()')).toBeGreaterThanOrEqual(1);
    expect(await p.ev('new Date(S.wr[0]._nextDue).getHours()')).toBe(0);
    expect(await p.ev('REV.healOnce()')).toBe(0);
  });
});
