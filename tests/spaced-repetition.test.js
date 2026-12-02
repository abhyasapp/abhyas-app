// tests/spaced-repetition.test.js — the wrong bank schedules revisits on a
// 1/3/7/14-day ladder, surfaces due items on the home due strip, and
// graduates a question after five correct answers. No network.
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const SEED = `
  localStorage.removeItem(REV.MASTERED_KEY);
  S.wr = [];
  S.prog = { total: 0, correct: 0, sessions: [] };
  WRONGBY._missCache = null;
`;

describe('spaced repetition for the wrong bank', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  beforeEach(async () => { await p.ev(SEED); });
  afterAll(() => p && p.close());

  it('uses the 1/3/7/14-day ladder by streak', async () => {
    expect(await p.ev(`REV.intervalFor(0, 'sure')`)).toBe(1);
    expect(await p.ev(`REV.intervalFor(1, 'sure')`)).toBe(3);
    expect(await p.ev(`REV.intervalFor(2, 'sure')`)).toBe(7);
    expect(await p.ev(`REV.intervalFor(3, 'sure')`)).toBe(14);
    // Confidence caps the interval.
    expect(await p.ev(`REV.intervalFor(2, 'guess')`)).toBe(1);
    expect(await p.ev(`REV.intervalFor(2, 'unsure')`)).toBe(3);
  });

  it('schedules a correct answer one ladder step ahead', async () => {
    await p.ev(`S.wr = [{ uid: 'f_soil_0', q: 'Which soil holds water?', options: ['Clay', 'Sand'], correct: 0, _streak: 0, _nextDue: Date.now() }];`);
    await p.ev(`REV.trackAnswer({ uid: 'f_soil_0' }, true)`);
    expect(await p.ev('S.wr[0]._streak')).toBe(1);
    /* One ladder step is one day, and a day now means "the start of that
       calendar day" rather than the same clock time tomorrow. */
    expect(await p.ev('S.wr[0]._nextDue')).toBe(await p.ev('REV._dueAt(1)'));
  });

  it('brings a missed question back immediately', async () => {
    await p.ev(`REV.trackAnswer({ uid: 'f_new_0', q: 'New?', options: ['A', 'B'], correct: 0 }, false)`);
    const item = await p.ev(`S.wr.find(x => x.uid === 'f_new_0')`);
    expect(item).not.toBeNull();
    expect(item._nextDue).toBeLessThanOrEqual(Date.now());
  });

  it('graduates after five correct answers', async () => {
    await p.ev(`S.wr = [{ uid: 'f_soil_0', q: 'Which soil holds water?', options: ['Clay', 'Sand'], correct: 0, _streak: 0, _nextDue: Date.now() }];`);
    for (let i = 0; i < 5; i++) await p.ev(`REV.trackAnswer({ uid: 'f_soil_0' }, true)`);
    expect(await p.ev('S.wr.length')).toBe(0);
    expect(await p.ev(`REV._masteredLoad().some(x => x.uid === 'f_soil_0')`)).toBe(true);
  });

  it('surfaces due items daily on the home due strip', async () => {
    await p.ev(`S.wr = [{ uid: 'f_soil_0', q: 'Which soil holds water?', _nextDue: Date.now() - 1000, _streak: 0 }];`);
    const out = await p.ev(`(() => { const items = _dueItems(); const due = items.find(x => /ready again/i.test(x.title)); return due ? { title: due.title, meta: due.meta } : null; })()`);
    expect(out).not.toBeNull();
    expect(out.title).toContain('ready again');
  });

  it('does not surface items that are not due yet', async () => {
    await p.ev(`S.wr = [{ uid: 'f_soil_0', q: 'Future', _nextDue: Date.now() + 7 * 86400000, _streak: 1 }];`);
    const out = await p.ev(`(() => { const items = _dueItems(); return items.some(x => /ready again/i.test(x.title)); })()`);
    expect(out).toBe(false);
  });

  it('treats a missing or malformed due date as due, never stuck', async () => {
    await p.ev(`S.wr = [
      { uid: 'f_a_0', q: 'A', _nextDue: NaN },
      { uid: 'f_b_1', q: 'B' }
    ];`);
    expect(await p.ev('REV.dueCount()')).toBe(2);
    expect(await p.ev(`WRONGBY._due({ _nextDue: NaN })`)).toBe(true);
    expect(await p.ev(`WRONGBY._due({})`)).toBe(true);
    expect(await p.ev(`WRONGBY._due({ _nextDue: Date.now() + 86400000 })`)).toBe(false);
  });

  it('counts due questions for badges', async () => {
    await p.ev(`S.wr = [
      { uid: 'f_a_0', q: 'A', _nextDue: Date.now() - 1000 },
      { uid: 'f_b_1', q: 'B', _nextDue: Date.now() + 86400000 }
    ];`);
    expect(await p.ev('REV.dueCount()')).toBe(1);
    expect(await p.ev('REV.dueWrong().length')).toBe(1);
  });
});
