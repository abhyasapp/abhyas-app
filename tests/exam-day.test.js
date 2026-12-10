// tests/exam-day.test.js — 2.94: a full paper at the real length and clock,
// on demand. The paper follows the mark scheme, refuses to pretend a short
// cache is a full paper, and the results say what negative marking cost.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ROOT } from './helpers/load-globals.js';
import { bootPage } from '../tools/lib/boot-page.mjs';

const FULL_POOL = `
  const gk = Array.from({ length: 30 }, (_, i) => ({ q: { uid: 'gk' + i, q: 'GK ' + i, options: ['A', 'B'], correct: 0 }, lv: 'gk', ch: '' }));
  const iq = Array.from({ length: 30 }, (_, i) => ({ q: { uid: 'iq' + i, q: 'IQ ' + i, options: ['A', 'B'], correct: 0 }, lv: 'iq', ch: '' }));
  const l7 = Array.from({ length: 80 }, (_, i) => ({ q: { uid: 'l7' + i, q: 'L7 ' + i, options: ['A', 'B'], correct: 1 }, lv: 'level7', ch: 'c' + (i % 4) }));
  window.__pool = gk.concat(iq, l7);
  SYLLABUS_MOCK._pool = async () => window.__pool;
`;

const SHORT_POOL = `
  window.__pool = Array.from({ length: 60 }, (_, i) => ({ q: { uid: 'l7' + i, q: 'L7 ' + i, options: ['A', 'B'], correct: 1 }, lv: 'level7', ch: 'c' + (i % 4) }));
  SYLLABUS_MOCK._pool = async () => window.__pool;
`;

describe('exam-day rehearsal (2.94)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('gives the paper its own clock ratio, never under ten minutes', async () => {
    expect(await p.ev('EXAM_DAY.minutes(75)')).toBe(68);
    expect(await p.ev('EXAM_DAY.minutes(100)')).toBe(90);
    expect(await p.ev('EXAM_DAY.minutes(4)')).toBe(10);
    expect(await p.ev('EXAM_DAY.minutes(0)')).toBe(10);
  });

  it('builds a paper that follows the mark scheme exactly', async () => {
    await p.ev(FULL_POOL);
    const built = await p.ev('EXAM_DAY.build(7)');
    expect(built.total).toBe(100);
    expect(built.qs.length).toBe(100);
    expect(built.shortfalls).toEqual([]);
  });

  it('draws a different paper each run', async () => {
    await p.ev(FULL_POOL);
    const a = await p.ev(`EXAM_DAY.build(1).then(b => b.qs.map(q => q.uid).join(','))`);
    const b = await p.ev(`EXAM_DAY.build(2).then(b => b.qs.map(q => q.uid).join(','))`);
    expect(a).not.toBe(b);
  });

  it('reports which group is short instead of quietly shortening the paper', async () => {
    await p.ev(SHORT_POOL);
    const built = await p.ev('EXAM_DAY.build(3)');
    expect(built.qs.length).toBe(50);
    expect(built.shortfalls.length).toBe(2);
    expect(built.shortfalls[0].name).toBe('General Awareness & Contemporary Issues');
    expect(built.shortfalls[0].wanted).toBe(25);
    expect(built.shortfalls[0].got).toBe(0);
    expect(built.shortfalls[1].name).toBe('General Ability Test (IQ)');
    expect(built.shortfalls[1].wanted).toBe(25);
    expect(built.shortfalls[1].got).toBe(0);
  });

  it('asks before sitting a short paper, and starts nothing if the answer is no', async () => {
    await p.ev(SHORT_POOL);
    await p.ev(`
      window.__start = null;
      window.__asked = null;
      QUIZ.startWith = (qs, mode, ch, scope) => { window.__start = { n: qs.length, mode: mode, ch: ch, scope: scope }; };
      QUIZ._showLoader = () => {};
      QUIZ._hideLoader = () => {};
      ASK.confirm = async (o) => { window.__asked = o; return false; };
    `);
    await p.ev('EXAM_DAY.start()');
    expect(await p.ev('window.__asked.title')).toContain('not a full paper');
    expect(await p.ev('window.__start')).toBe(null);
  });

  it('starts the full clock and negative-marked scope once accepted', async () => {
    await p.ev(FULL_POOL);
    await p.ev(`ASK.confirm = async () => true; window.__start = null;`);
    await p.ev('EXAM_DAY.start()');
    const start = await p.ev('window.__start');
    expect(start.n).toBe(100);
    expect(start.mode).toBe('exam');
    expect(start.scope.examDay).toBe(true);
    expect(start.scope.loksewaMock).toBe(true);
    expect(start.scope.timeLimitSec).toBe(5400);
  });

  it('shows what negative marking cost on the results card', async () => {
    await p.ev(`
      S.prog = { total: 0, correct: 0, sessions: [] };
      S.quiz = {
        qs: [
          { uid: 'q1', q: 'One', options: ['A', 'B'], correct: 0 },
          { uid: 'q2', q: 'Two', options: ['A', 'B'], correct: 0 },
          { uid: 'q3', q: 'Three', options: ['A', 'B'], correct: 0 }
        ],
        ans: [0, 1, null], conf: {}, mode: 'exam', ch: 'Exam day',
        scope: { loksewaMock: true, examDay: true }, startedAt: Date.now(), run: 0, active: false
      };
      QUIZ._showResults();
    `);
    const text = p.w.document.getElementById('res-deduction').textContent;
    expect(text).toContain('Negative marking cost you 0.2 marks.');
    expect(text).toContain('(1 wrong, 1 blank)');
  });
});
