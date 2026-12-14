// tests/daily-paper.test.js — 3.01: the 100-mark paper is built once a day in the
// content repo and served as ONE file. The app asks for today's file, falls back
// to yesterday's, then to the old local composer.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ROOT } from './helpers/load-globals.js';
import { bootPage } from '../tools/lib/boot-page.mjs';

const SETUP = `
  window.__fetched = [];
  window.__started = null;
  window.__paper = Array.from({ length: 100 }, (_, i) => ({
    id: 'q' + i,
    q: 'Question ' + i,
    options: ['A', 'B', 'C', 'D'],
    correct: i % 4,
    explain: 'Because.',
    lv: i < 50 ? 'level7' : i < 75 ? 'iq' : 'gk',
    ch: '1'
  }));
  S.online = true; S.forcedOffline = false;
  QDB.get = async () => null;
  QDB.set = async () => true;
  QUIZ._showLoader = () => {};
  QUIZ._hideLoader = () => {};
  QUIZ.startWith = (qs, mode, title, scope) => { window.__started = { n: qs.length, mode, title, scope, firstLv: qs[0] && qs[0].lv, lvs: qs.map(q => q.lv), via: 'startWith' }; };
  QUIZ._doStart = (qs, mode, title, fresh, scope) => { window.__started = { n: qs.length, mode, title, scope, firstLv: qs[0] && qs[0].lv, lvs: qs.map(q => q.lv), via: '_doStart' }; };
`;

describe('the day’s 100-mark paper is one file (3.01)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('builds the file id from a date, and the date from Nepal time', async () => {
    expect(await p.ev(`SYLLABUS_MOCK._dailyId('2026-12-11')`)).toBe('d202612110000000');
    expect(await p.ev(`SYLLABUS_MOCK._dailyId('2026-12-11').length`)).toBe(16);
    // 18:14 UTC is 23:59 in Nepal; 18:15 UTC is the next day.
    expect(await p.ev(`SYLLABUS_MOCK._dateKey(new Date(Date.UTC(2026,11,10,18,14)))`)).toBe('2026-12-10');
    expect(await p.ev(`SYLLABUS_MOCK._dateKey(new Date(Date.UTC(2026,11,10,18,15)))`)).toBe('2026-12-11');
  });

  it('starts from one file and partitions questions into 3 pages (GK -> IQ -> Technicals)', async () => {
    await p.ev(SETUP);
    await p.ev(`
      QUIZ._fetchFromCDN = async (id) => { window.__fetched.push(id); return window.__paper; };
      SYLLABUS_MOCK._pool = async () => { throw new Error('the paper must not be built on the phone'); };
    `);
    await p.ev('SYLLABUS_MOCK.start()');
    expect(await p.ev('window.__fetched.length')).toBe(1);
    expect(await p.ev('window.__fetched[0]')).toMatch(/^d\d{8}0000000$/);
    const started = await p.ev('window.__started');
    expect(started.n).toBe(100);
    expect(started.mode).toBe('exam');
    expect(started.scope.loksewaMock).toBe(true);
    expect(started.scope.pageMode).toBe('free');
    expect(started.scope.timeLimitSec).toBe(5400);
    expect(started.title).toContain('Daily 100-mark Loksewa paper');
    // The whole paper starts: no "how many questions" picker above 20.
    expect(started.via).toBe('_doStart');
    // Strictly bucketed GK (0..24) -> IQ (25..49) -> Technicals (50..99).
    expect(started.firstLv).toBe('gk');
    expect(started.lvs[24]).toBe('gk');
    expect(started.lvs[25]).toBe('iq');
    expect(started.lvs[49]).toBe('iq');
    expect(started.lvs[50]).toBe('level7');
    expect(started.scope.sections.map(s => s.key)).toEqual(['gk', 'iq', 'tech']);
    expect(started.scope.sections.map(s => s.count)).toEqual([25, 25, 50]);
  });

  it('renders 3-page navigation tabs and bottom pager and switches pages cleanly', async () => {
    const fresh = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
    try {
      const out = await fresh.ev(`(async () => {
        const paper = [
          { uid: 'g1', q: 'GK 1', options: ['A', 'B'], correct: 0, lv: 'gk' },
          { uid: 'i1', q: 'IQ 1', options: ['A', 'B'], correct: 0, lv: 'iq' },
          { uid: 't1', q: 'Tech 1', options: ['A', 'B'], correct: 0, lv: 'level7' }
        ];
        const part = partitionDailyPaperQuestions(paper);
        QUIZ._doStart(part.questions, 'exam', 'Daily 3-Page Test', true, {
          loksewaMock: true, dailyPaper: true, timeLimitSec: 5400,
          pageMode: 'free', sections: part.sections
        });
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 20)));
        const visOn = () => Array.from(document.querySelectorAll('#ex-qs .eqc')).map(el => !el.hidden);
        const p1 = { idx: S.quiz.sectionIdx, vis: visOn(), footer: document.getElementById('ex-page-footer').textContent };
        QUIZ.switchPage(1);
        const p2 = { idx: S.quiz.sectionIdx, vis: visOn(), footer: document.getElementById('ex-page-footer').textContent };
        QUIZ.goTo(2);
        const p3 = { idx: S.quiz.sectionIdx, vis: visOn(), tabs: document.querySelectorAll('.ex-page-tab').length };
        QUIZ._stopTimer();
        return { p1, p2, p3 };
      })()`);
      expect(out.p1.idx).toBe(0);
      expect(out.p1.vis).toEqual([true, false, false]);
      expect(out.p1.footer).toContain('Page 1 of 3');
      expect(out.p2.idx).toBe(1);
      expect(out.p2.vis).toEqual([false, true, false]);
      expect(out.p2.footer).toContain('Page 2 of 3');
      expect(out.p3.idx).toBe(2);
      expect(out.p3.vis).toEqual([false, false, true]);
      expect(out.p3.tabs).toBe(3);
    } finally {
      await fresh.close();
    }
  });

  it('uses yesterday’s paper when today’s is not out yet', async () => {
    await p.ev(SETUP);
    await p.ev(`
      const today = SYLLABUS_MOCK._dailyId();
      QUIZ._fetchFromCDN = async (id) => {
        window.__fetched.push(id);
        if (id === today) throw new Error('CDN 404');
        return window.__paper;
      };
    `);
    await p.ev('SYLLABUS_MOCK.start()');
    expect(await p.ev('window.__fetched.length')).toBe(2);
    const started = await p.ev('window.__started');
    expect(started.n).toBe(100);
    expect(started.title).toContain('Yesterday');
  });

  it('opens the saved paper with no request when offline', async () => {
    await p.ev(SETUP);
    await p.ev(`
      S.online = false;
      QDB.get = async () => window.__paper;
      QUIZ._fetchFromCDN = async (id) => { window.__fetched.push(id); throw new Error('offline'); };
    `);
    await p.ev('SYLLABUS_MOCK.start()');
    expect(await p.ev('window.__fetched.length')).toBe(0);
    expect((await p.ev('window.__started')).n).toBe(100);
  });

  it('falls back to the local composer when no file exists', async () => {
    await p.ev(SETUP);
    await p.ev(`
      QUIZ._fetchFromCDN = async (id) => { window.__fetched.push(id); throw new Error('CDN 404'); };
      const gk = Array.from({ length: 30 }, (_, i) => ({ q: { uid: 'g' + i, q: 'G ' + i, options: ['A', 'B'], correct: 0 }, lv: 'gk', ch: '1' }));
      const iq = Array.from({ length: 30 }, (_, i) => ({ q: { uid: 'i' + i, q: 'I ' + i, options: ['A', 'B'], correct: 0 }, lv: 'iq', ch: '1' }));
      const l7 = Array.from({ length: 80 }, (_, i) => ({ q: { uid: 'l' + i, q: 'L ' + i, options: ['A', 'B'], correct: 1 }, lv: 'level7', ch: '1' }));
      SYLLABUS_MOCK._pool = async () => gk.concat(iq, l7);
    `);
    await p.ev('SYLLABUS_MOCK.start()');
    const started = await p.ev('window.__started');
    expect(started.n).toBe(100);
    expect(started.firstLv).toBe('gk');
    expect(await p.ev('window.__fetched.length')).toBe(2);   // today, then yesterday
  });

  it('no longer shows a second card for the same paper', async () => {
    expect(await p.ev(`!!document.getElementById('exam-day-slot')`)).toBe(false);
    expect(await p.ev(`typeof EXAM_DAY`)).toBe('undefined');
  });
});
