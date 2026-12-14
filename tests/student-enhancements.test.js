import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

describe('Student enhancements: Rough Pad, Exam Shortcuts, Topic Analytics & Sync Diagnostics', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', {
      fetchReply: () => 'window.ChapterData = window.ChapterData || [];',
      waitMs: 900,
    });
  }, 120000);
  afterAll(() => p && p.close());

  it('supports ROUGHPAD pen/eraser strokes, undo, notes, and reset cleanly', async () => {
    const out = await p.ev(`(() => {
      ROUGHPAD.reset();
      ROUGHPAD.open('sketch');
      const opened = ROUGHPAD.isOpen();
      ROUGHPAD.setTool('pen');
      ROUGHPAD._strokes.push({ tool: 'pen', pts: [[0.1, 0.1], [0.4, 0.4]] });
      ROUGHPAD.setTool('eraser');
      ROUGHPAD._strokes.push({ tool: 'eraser', pts: [[0.2, 0.2], [0.3, 0.3]] });
      const countBeforeUndo = ROUGHPAD._strokes.length;
      ROUGHPAD.undo();
      const countAfterUndo = ROUGHPAD._strokes.length;
      ROUGHPAD.setTab('notes');
      const ta = document.getElementById('rp-notes');
      ta.value = 'Sigma = M*y/I';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      const notesVal = ROUGHPAD._notes;
      ROUGHPAD.clear();
      const countAfterClear = ROUGHPAD._strokes.length;
      ROUGHPAD.reset();
      const openAfterReset = ROUGHPAD.isOpen();
      const notesAfterReset = ROUGHPAD._notes;
      return {
        opened, countBeforeUndo, countAfterUndo, notesVal,
        countAfterClear, openAfterReset, notesAfterReset
      };
    })()`);

    expect(out.opened).toBe(true);
    expect(out.countBeforeUndo).toBe(2);
    expect(out.countAfterUndo).toBe(1);
    expect(out.notesVal).toBe('Sigma = M*y/I');
    expect(out.countAfterClear).toBe(0);
    expect(out.openAfterReset).toBe(false);
    expect(out.notesAfterReset).toBe('');
  });

  it('handles exam keyboard shortcuts (1-5/A-E, S for rough pad, F for flag, Esc close)', async () => {
    const out = await p.ev(`(async () => {
      const qs = [
        { qid: 'q1', q: 'Unit of force?', options: ['Newton', 'Joule', 'Watt', 'Pascal'], correct: 0, explanation: 'SI unit is N', lv: 'level5', ch: 0 },
        { qid: 'q2', q: 'Unit of work?', options: ['Newton', 'Joule', 'Watt', 'Pascal'], correct: 1, explanation: 'SI unit is J', lv: 'level5', ch: 0 }
      ];
      QUIZ.startWith(qs, 'exam', 'Shortcut Demo', { sessionKind: 'practice' });
      const press = (key) => document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));

      const curIdx = QUIZ._exCurrent();
      press('2');
      const chosenByNumber = S.quiz.ans[curIdx];
      press('a');
      const chosenByLetter = S.quiz.ans[curIdx];
      press('f');
      const flagged = (S.quiz.marked instanceof Set) && S.quiz.marked.has(curIdx);
      press('s');
      const padOpen = ROUGHPAD.isOpen();
      press('Escape');
      const padClosedOnEsc = !ROUGHPAD.isOpen();
      S.quiz.ans = S.quiz.ans.map(v => v == null ? 0 : v);
      await QUIZ.submitExam();
      await new Promise(r => setTimeout(r, 40));
      UI.go('home');
      return { chosenByNumber, chosenByLetter, flagged, padOpen, padClosedOnEsc };
    })()`);

    expect(out.chosenByNumber).toBe(1);
    expect(out.chosenByLetter).toBe(0);
    expect(out.flagged).toBe(true);
    expect(out.padOpen).toBe(true);
    expect(out.padClosedOnEsc).toBe(true);
  });

  it('renders topic analytics with net scores and filters review cards by search text', async () => {
    const out = await p.ev(`(async () => {
      window.ChapterData = window.ChapterData || {};
      ChapterData.chapterName = (lv, ch) => ({ 0: 'Surveying', 1: 'Hydraulics' }[ch] || ('Ch ' + ch));
      ChapterData.levelLabel = () => 'Level 5';
      const qs = [
        { qid: 's1', q: 'Theodolite measures horizontal angle', options: ['Yes', 'No', 'Maybe', 'Never'], correct: 0, explanation: 'Optical transit', lv: 'level5', ch: 0 },
        { qid: 's2', q: 'Prismatic compass measures whole circle bearing', options: ['True', 'False', 'Half', 'None'], correct: 0, explanation: 'WCB 0-360', lv: 'level5', ch: 0 },
        { qid: 'h1', q: 'Bernoulli equation assumes steady inviscid flow', options: ['True', 'False', 'Turbulent', 'Plastic'], correct: 0, explanation: 'Energy head constant', lv: 'level5', ch: 1 }
      ];
      QUIZ.startWith(qs, 'exam', 'Analytics Test', { sessionKind: 'practice' });
      S.quiz.qs.forEach((q, idx) => {
        S.quiz.ans[idx] = (q.qid === 's2') ? 1 : 0;
      });
      await QUIZ.submitExam();
      await new Promise(r => setTimeout(r, 40));

      const analyticsEl = document.getElementById('res-topic-analytics');
      const analyticsHtml = analyticsEl ? analyticsEl.innerHTML : '';
      const beforeCards = document.querySelectorAll('#res-review > .qcard:not([hidden])').length;
      QUIZ.filterReviewSearch('bernoulli');
      const matchedCards = document.querySelectorAll('#res-review > .qcard:not([hidden])').length;
      QUIZ.filterReviewSearch('');
      QUIZ.focusResultTopic('level5:1');
      const focusedCards = document.querySelectorAll('#res-review > .qcard:not([hidden])').length;
      UI.go('home');
      return { analyticsHtml, beforeCards, matchedCards, focusedCards };
    })()`);

    expect(out.analyticsHtml).toContain('Surveying');
    expect(out.analyticsHtml).toContain('Hydraulics');
    expect(out.analyticsHtml).toContain('Drill weak topic');
    expect(out.beforeCards).toBe(3);
    expect(out.matchedCards).toBe(1);
    expect(out.focusedCards).toBe(1);
  });

  it('bounds SYNC_LOG to 60 entries and renders SYNC_DIAG drawer with live events and snapshots', async () => {
    const out = await p.ev(`(() => {
      SYNC_LOG.clear();
      for (let i = 0; i < 72; i++) SYNC_LOG.record('info', 'Event #' + i);
      const count = SYNC_LOG.list().length;
      const latestMsg = SYNC_LOG.list()[0].msg;
      SYNC_DIAG.open();
      const open = SYNC_DIAG.isOpen();
      const drawerHtml = document.getElementById('sd-body').innerHTML;
      SYNC_DIAG.close();
      return { count, latestMsg, open, drawerHtml };
    })()`);

    expect(out.count).toBe(60);
    expect(out.latestMsg).toBe('Event #71');
    expect(out.open).toBe(true);
    expect(out.drawerHtml).toContain('Sync now');
    expect(out.drawerHtml).toContain('Pull &amp; merge');
    expect(out.drawerHtml).toContain('Recent sync events');
    expect(out.drawerHtml).toContain('Event #71');
  });
});
