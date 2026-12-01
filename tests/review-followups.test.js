// review-followups.test.js — 2.92 follow-ups: forecast, leeches, storage heal.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ROOT } from './helpers/load-globals.js';
import { bootPage } from '../tools/lib/boot-page.mjs';

const DAY = 24 * 60 * 60 * 1000;

describe('Review follow-ups (2.92)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('forecast counts tomorrow and the next seven days', async () => {
    await p.ev(`
      const now = Date.now();
      S.wr = [
        { uid: 'f1', q: 'Overdue', correct: 0, _streak: 0, _nextDue: now - 1000 },
        { uid: 'f2', q: 'Due tomorrow', correct: 0, _streak: 0, _nextDue: now + ${DAY} },
        { uid: 'f3', q: 'Due in 3d', correct: 0, _streak: 0, _nextDue: now + ${3 * DAY} },
        { uid: 'f4', q: 'Due in 10d', correct: 0, _streak: 0, _nextDue: now + ${10 * DAY} }
      ];
      S.prog = { total: 0, correct: 0, sessions: [] };
    `);
    const tomorrow = await p.ev('REV.dueTomorrow()');
    const week = await p.ev('REV.dueWeek()');
    // Tomorrow includes f2 (exact +24h falls inside tomorrow's local day).
    expect(tomorrow).toBeGreaterThanOrEqual(1);
    // This week includes the overdue, tomorrow and 3-day items, but not +10d.
    expect(week).toBe(3);
  });

  it('leeches is safe when the wrong-bank cache is empty', async () => {
    expect(await p.ev('Array.isArray(REV.leeches())')).toBe(true);
    expect(await p.ev('REV.leeches().length')).toBe(0);
    // No throw when there is nothing to focus.
    expect(await p.ev('REV.startLeeches()')).toBeUndefined();
  });

  it('heal repairs a malformed record exactly once', async () => {
    await p.ev(`
      S.wr = [{ uid: 'bad1', q: 'Bad due', correct: 0, _streak: -5, _nextDue: NaN, _addedAt: 'not-a-date' }];
      S.prog = { total: 0, correct: 0, sessions: [] };
      REV._healed = false;
    `);
    const changed = await p.ev('REV.healOnce()');
    expect(changed).toBeGreaterThanOrEqual(2);
    const after = await p.ev('S.wr[0]');
    expect(Number.isFinite(after._nextDue)).toBe(true);
    expect(after._streak).toBe(0);
    expect(Number.isFinite(after._addedAt)).toBe(true);
    // The flag makes a second call a no-op, so every render stays cheap.
    expect(await p.ev('REV.healOnce()')).toBe(0);
  });

  it('a malformed due date is still due, and the week forecast includes it', async () => {
    await p.ev(`
      S.wr = [{ uid: 'bad2', q: 'No due', correct: 0, _streak: 0, _nextDue: NaN }];
      S.prog = { total: 0, correct: 0, sessions: [] };
    `);
    expect(await p.ev('REV.dueCount()')).toBe(1);
    expect(await p.ev('REV.dueWeek()')).toBe(1);
  });
});
