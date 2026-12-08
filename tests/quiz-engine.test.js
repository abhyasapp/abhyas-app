// The quiz engine: what happens when an answer is recorded, locked, or taken
// back. Every student answer passes through these paths, and until now no test
// called them directly.
//
// normQ may shuffle or renumber options, so every test reads the correct index
// from the normalised set instead of assuming the order it wrote.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const RAW = [
  { q: 'Q one?', options: ['A1', 'B1', 'C1', 'D1'], correct: 1, explanation: 'Because B1.', uid: 'L7-3_1' },
  { q: 'Q two?', options: ['A2', 'B2', 'C2', 'D2'], correct: 0, explanation: '', uid: 'L7-3_2' },
  { q: 'Q three?', options: ['A3', 'B3', 'C3', 'D3'], correct: 3, uid: 'L7-3_3' }
];

const reset = `(mode) => {
  QUIZ.startWith(normQ({ chapter: 'Engine', questions: ${JSON.stringify(RAW)} }, 'local'), mode, 'Engine test');
  return {
    n: S.quiz.qs.length,
    idx: S.quiz.idx,
    mode: S.quiz.mode,
    run: S.quiz.run,
    best: S.quiz.bestRun,
    ans: S.quiz.ans.slice(),
    corrects: S.quiz.qs.map(q => q.correct),
    optCounts: S.quiz.qs.map(q => q.options.length)
  };
}`;

describe('quiz engine — flashcard', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('starts the set at the first question with nothing answered', async () => {
    const out = await p.ev(`(${reset})('flashcard')`);
    expect(out.n).toBe(3);
    expect(out.idx).toBe(0);
    expect(out.mode).toBe('flashcard');
    expect(out.ans).toEqual([null, null, null]);
    expect(out.run).toBe(0);
  });

  it('a correct answer is recorded, starts a run, and shows the explanation', async () => {
    const out = await p.ev(`(() => {
      const s = (${reset})('flashcard');
      const right = s.corrects[0];
      QUIZ.fcAnswer(right);
      return {
        right,
        ans: S.quiz.ans[0], run: S.quiz.run, best: S.quiz.bestRun,
        /* the set may be shuffled, so look for the explanation rather than
           assuming it sits on the first question */
        expl: (S.quiz.qs.find(q => q.explanation) || {}).explanation || ''
      };
    })()`);
    expect(out.ans).toBe(out.right);
    expect(out.run).toBe(1);
    expect(out.best).toBe(1);
    expect(out.expl).toContain('Because B1');
  });

  it('a locked answer cannot be replaced by a second click', async () => {
    const out = await p.ev(`(() => {
      const s = (${reset})('flashcard');
      const right = s.corrects[0];
      const other = (right + 1) % s.optCounts[0];
      QUIZ.fcAnswer(right);
      QUIZ.fcAnswer(other);
      return { right, ans: S.quiz.ans[0], run: S.quiz.run };
    })()`);
    expect(out.ans).toBe(out.right);
    expect(out.run).toBe(1);
  });

  it('a wrong answer leaves the run at zero', async () => {
    const out = await p.ev(`(() => {
      const s = (${reset})('flashcard');
      const wrong = (s.corrects[0] + 1) % s.optCounts[0];
      QUIZ.fcAnswer(wrong);
      return { wrong, ans: S.quiz.ans[0], run: S.quiz.run, best: S.quiz.bestRun };
    })()`);
    expect(out.ans).toBe(out.wrong);
    expect(out.run).toBe(0);
    expect(out.best).toBe(0);
  });

  it('advancing moves one question at a time and stops at the last', async () => {
    // fcNav ignores a repeat within 200ms (the double-tap guard), so wait
    // between presses the way a student actually would.
    const out = await p.ev(`(async () => {
      (${reset})('flashcard');
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const seen = [S.quiz.idx];
      QUIZ.fcNav(1); await wait(300); seen.push(S.quiz.idx);
      QUIZ.fcNav(1); await wait(300); seen.push(S.quiz.idx);
      return { seen, last: S.quiz.qs.length - 1 };
    })()`);
    expect(out.seen).toEqual([0, 1, out.last]);
  });

  it('a double-tap within 200ms only moves once', async () => {
    const out = await p.ev(`(() => {
      (${reset})('flashcard');
      QUIZ.fcNav(1); QUIZ.fcNav(1); QUIZ.fcNav(1);
      return S.quiz.idx;
    })()`);
    expect(out).toBe(1);
  });
});

describe('quiz engine — option buttons', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('the tag select has a name', async () => {
    const out = await p.ev(`(() => {
      (${reset})('flashcard');
      const sel = document.querySelector('#fc-acts select');
      return sel ? sel.getAttribute('aria-label') : 'missing';
    })()`);
    expect(out).toBe('Tag this question');
  });
});

describe('quiz engine — timed test', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('starts an exam with every question unanswered', async () => {
    const out = await p.ev(`(${reset})('exam')`);
    expect(out.mode).toBe('exam');
    expect(out.ans).toEqual([null, null, null]);
  });

  it('clicking an option records it, and clicking it again takes it back', async () => {
    const out = await p.ev(`(() => {
      (${reset})('exam');
      QUIZ.exAnswer(0, 2);
      const picked = S.quiz.ans[0];
      QUIZ.exAnswer(0, 2);
      const cleared = S.quiz.ans[0];
      return { picked, cleared };
    })()`);
    expect(out.picked).toBe(2);
    expect(out.cleared).toBeNull();
  });

  it('choosing a different option replaces the previous one, not both', async () => {
    const out = await p.ev(`(() => {
      (${reset})('exam');
      QUIZ.exAnswer(1, 0);
      QUIZ.exAnswer(1, 3);
      return { ans: S.quiz.ans[1] };
    })()`);
    expect(out.ans).toBe(3);
  });

  it('clearing an answer puts the question back to unanswered', async () => {
    const out = await p.ev(`(() => {
      (${reset})('exam');
      QUIZ.exAnswer(2, 1);
      const before = S.quiz.ans[2];
      QUIZ.clearAnswer(2);
      return { before, after: S.quiz.ans[2] };
    })()`);
    expect(out.before).toBe(1);
    expect(out.after).toBeNull();
  });
});
