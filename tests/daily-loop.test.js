// tests/daily-loop.test.js — Guided Daily Loop cockpit on Home.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

describe('Guided Daily Loop cockpit (3.07)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', {
      fetchReply: () => 'window.ChapterData = window.ChapterData || [];',
      waitMs: 900,
    });
  }, 120000);
  afterAll(() => p && p.close());

  it('mounts #daily-loop-slot inside Home main column', () => {
    expect(read('user.html')).toContain('id="daily-loop-slot"');
    expect(read('js/features/home-ui.js')).toContain('window.DAILY_LOOP');
  });

  it('shows incomplete targets and computes the next step CTA cleanly', async () => {
    const out = await p.ev(`(() => {
      const origDailyDone = window.DAILY10 && DAILY10.isDone;
      const origDueCount = window.REV && REV.dueCount;
      const origMiscList = window.MISCONCEPTIONS && MISCONCEPTIONS.list;
      const origBest = window.MARKS_MAP && MARKS_MAP.best;
      const origPapers = window.DAILY_REPORT && DAILY_REPORT.papers;
      const origQotd = window.SUBJ && SUBJ._qotdPublicState;

      S.prog = { total: 0, correct: 0, sessions: [] };
      if (window.DAILY10) DAILY10.isDone = () => false;
      if (window.REV) REV.dueCount = () => 6;
      if (window.MISCONCEPTIONS) MISCONCEPTIONS.list = () => [];
      if (window.MARKS_MAP) MARKS_MAP.best = () => ({ lv: 'level7', ch: '2', name: 'Engineering Survey', marks: 7, accuracy: 0.4 });
      if (window.DAILY_REPORT) DAILY_REPORT.papers = () => [];
      if (window.SUBJ) SUBJ._qotdPublicState = () => ({ phase: 'idle' });

      DAILY_LOOP.render();
      const steps = DAILY_LOOP.steps();
      const html = document.getElementById('daily-loop-slot').innerHTML;

      if (origDailyDone) DAILY10.isDone = origDailyDone;
      if (origDueCount) REV.dueCount = origDueCount;
      if (origMiscList) MISCONCEPTIONS.list = origMiscList;
      if (origBest) MARKS_MAP.best = origBest;
      if (origPapers) DAILY_REPORT.papers = origPapers;
      if (origQotd) SUBJ._qotdPublicState = origQotd;

      return { steps, html };
    })()`);

    expect(out.steps.length).toBe(4);
    expect(out.steps[0].done).toBe(false);
    expect(out.steps[1].done).toBe(false);
    expect(out.steps[1].meta).toContain('6 questions due today');
    expect(out.steps[2].title).toContain('Engineering Survey');
    expect(out.steps[3].done).toBe(false);
    expect(out.html).toContain('Daily study loop');
    expect(out.html).toContain('0 / 4 done');
    expect(out.html).toContain('Target Engineering Survey');
  });

  it('updates completion progress live when targets are completed', async () => {
    const out = await p.ev(`(() => {
      const td = (typeof REV !== 'undefined' && REV.today) ? REV.today() : new Date().toISOString().slice(0, 10);
      const origDailyDone = window.DAILY10 && DAILY10.isDone;
      const origDueCount = window.REV && REV.dueCount;
      const origMiscList = window.MISCONCEPTIONS && MISCONCEPTIONS.list;
      const origBest = window.MARKS_MAP && MARKS_MAP.best;
      const origPapers = window.DAILY_REPORT && DAILY_REPORT.papers;
      const origQotd = window.SUBJ && SUBJ._qotdPublicState;

      S.prog = { total: 20, correct: 16, sessions: [
        { at: Date.now(), chapter: 'Engineering Survey', chapterKey: 'Engineering Survey', total: 20, correct: 16 }
      ] };
      if (window.DAILY10) DAILY10.isDone = () => true;
      if (window.REV) REV.dueCount = () => 0;
      if (window.MISCONCEPTIONS) MISCONCEPTIONS.list = () => [];
      if (window.MARKS_MAP) MARKS_MAP.best = () => ({ lv: 'level7', ch: '2', name: 'Engineering Survey', marks: 7, accuracy: 0.4 });
      if (window.DAILY_REPORT) DAILY_REPORT.papers = () => [{ paperDate: td, total: 100 }];
      if (window.SUBJ) SUBJ._qotdPublicState = () => ({ phase: 'idle' });

      DAILY_LOOP.render();
      const steps = DAILY_LOOP.steps();
      const html = document.getElementById('daily-loop-slot').innerHTML;

      if (origDailyDone) DAILY10.isDone = origDailyDone;
      if (origDueCount) REV.dueCount = origDueCount;
      if (origMiscList) MISCONCEPTIONS.list = origMiscList;
      if (origBest) MARKS_MAP.best = origBest;
      if (origPapers) DAILY_REPORT.papers = origPapers;
      if (origQotd) SUBJ._qotdPublicState = origQotd;

      return { steps, html };
    })()`);

    expect(out.steps.every(s => s.done)).toBe(true);
    expect(out.html).toContain('4 / 4 done');
    expect(out.html).toContain('All four targets complete for today.');
    expect(out.html).toContain('aria-valuenow="100"');
  });
});
