// tests/daily-report.test.js — 3.02: the day's paper keeps its mark, and the
// marks by subject are shown weakest first, with a drill for that subject.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import { ROOT } from './helpers/load-globals.js';
import { bootPage } from '../tools/lib/boot-page.mjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const SESSIONS = `
  S.prog = { total: 0, correct: 0, sessions: [
    { at: Date.now() - 86400000, total: 100, correct: 60, wrong: 30, skipped: 10, pct: 54,
      dailyPaper: true, paperDate: '2026-12-10', paperId: 'd202612100000000', groups: [
        { key: 'g0', name: 'General Awareness & Contemporary Issues', outOf: 25, total: 25, correct: 18, wrong: 5, skipped: 2, score: 17 },
        { key: 'g2', name: 'Engineering Survey', outOf: 7, total: 7, correct: 2, wrong: 5, skipped: 0, score: 1 }
      ] },
    { at: Date.now(), total: 100, correct: 70, wrong: 20, skipped: 10, pct: 66,
      dailyPaper: true, paperDate: '2026-12-11', paperId: 'd202612110000000', groups: [
        { key: 'g0', name: 'General Awareness & Contemporary Issues', outOf: 25, total: 25, correct: 20, wrong: 4, skipped: 1, score: 19.2 },
        { key: 'g2', name: 'Engineering Survey', outOf: 7, total: 7, correct: 3, wrong: 4, skipped: 0, score: 2.2 }
      ] },
    { at: Date.now() - 5000, total: 10, correct: 5, wrong: 5, skipped: 0, pct: 40, mode: 'flashcard' }
  ] };
`;

describe('the day’s paper is kept as a record (3.02)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('is wired into the Progress screen and the shell cache', () => {
    expect(read('user.html')).toContain('id="daily-report-slot"');
    expect(read('user.html')).toContain('js/features/daily-report.js');
    expect(read('sw.js')).toContain("./js/features/daily-report.js");
  });

  it('counts only the daily papers, not every session', async () => {
    await p.ev(SESSIONS);
    expect(await p.ev('DAILY_REPORT.papers().length')).toBe(2);
  });

  it('adds the marks by subject across papers, weakest first', async () => {
    await p.ev(SESSIONS);
    const rows = await p.ev('DAILY_REPORT.subjects(DAILY_REPORT.papers())');
    expect(rows.length).toBe(2);
    expect(rows[0].name).toBe('Engineering Survey');
    expect(rows[0].outOf).toBe(14);
    expect(rows[0].pct).toBe(23);          // (1 + 2.2) / 14
    expect(rows[1].name).toBe('General Awareness & Contemporary Issues');
    expect(rows[1].pct).toBe(72);          // (17 + 19.2) / 50
  });

  it('shows the mark of each paper and names the weak subjects', async () => {
    await p.ev(SESSIONS);
    await p.ev('DAILY_REPORT.render()');
    const html = await p.ev(`document.getElementById('daily-report-slot').innerHTML`);
    expect(html).toContain('Daily paper marks');
    expect(html).toContain('11/12');
    expect(html).toContain('10/12');
    expect(html).toContain('54');
    expect(html).toContain('66');
    expect(html).toContain('Average');
    expect(html).toContain('Engineering Survey');
    expect(html).toContain('Below the pass mark');
    expect(html).toContain('Practise 20');
  });

  it('says what to do when no paper has been sat', async () => {
    await p.ev(`S.prog = { total: 0, correct: 0, sessions: [] }; DAILY_REPORT.render();`);
    const html = await p.ev(`document.getElementById('daily-report-slot').innerHTML`);
    expect(html).toContain('appears here');
  });

  it('builds a 20-question drill from the weak subject', async () => {
    await p.ev(SESSIONS);
    await p.ev(`
      window.__started = null;
      window.ChapterData = { allFileRefs: () => ([
        { lv: 'level7', ch: '2', fid: 'aaa', key: 'k1', book: 'b', subtopic: 's' },
        { lv: 'level7', ch: '2', fid: 'bbb', key: 'k2', book: 'b', subtopic: 's' }
      ]) };
      QUIZ._fetch = async () => Array.from({ length: 30 }, (_, i) => ({ q: 'Q' + i, options: ['A', 'B'], correct: 0 }));
      QUIZ._showLoader = () => {}; QUIZ._hideLoader = () => {};
      QUIZ.startWith = (qs, mode, title, scope) => { window.__started = { n: qs.length, mode, title, scope }; };
    `);
    await p.ev(`DAILY_REPORT.practise('g2')`);
    const started = await p.ev('window.__started');
    const groupName = await p.ev(`LKS.scheme().groups.find(g => g.key === 'g2').name`);
    expect(started.n).toBe(20);
    expect(started.mode).toBe('flashcard');
    expect(started.title).toContain(groupName);
    expect(started.scope.sessionKind).toBe('drill');
  });

  it('reads the subject of a paper question from the question itself', async () => {
    await p.ev(`
      S.quiz = { qs: [
        { uid: 'd202612110000000_0', lv: 'gk', ch: '1', correct: 0 },
        { uid: 'd202612110000000_1', lv: 'level7', ch: '2', correct: 1 }
      ], ans: [0, null] };
    `);
    const items = await p.ev('QUIZ._groupItems()');
    expect(items[0]).toEqual({ lv: 'gk', ch: '1', state: 'correct' });
    expect(items[1]).toEqual({ lv: 'level7', ch: '2', state: 'skipped' });
  });
});
