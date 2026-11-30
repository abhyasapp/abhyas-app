// tests/next-up.test.js — Home shows ONE card for the place you left, ranked
// exam > practice > reading > chapter, and an exam comes back on the question
// that was on screen rather than at question 1.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const QUESTIONS = [
  { uid: 'nextup_1', q: 'Question one', options: ['A', 'B', 'C', 'D'], correct: 0, explanation: 'One.' },
  { uid: 'nextup_2', q: 'Question two', options: ['A', 'B', 'C', 'D'], correct: 0, explanation: 'Two.' },
  { uid: 'nextup_3', q: 'Question three', options: ['A', 'B', 'C', 'D'], correct: 0, explanation: 'Three.' }
];

describe('Home next up', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('offers the doorway instead when there is nothing to continue', async () => {
    await p.ev(`
      localStorage.removeItem('abhyas_practice_snap');
      localStorage.removeItem('abhyas_exam_snap');
      S.user = { username: 'nextup_test' };
      S.quiz = null;
      S.prog = { total: 0, correct: 0, sessions: [] };
      HOME_HERO.render();
    `);
    expect(await p.ev(`NEXTUP.pick()`)).toBeNull();
    expect(await p.ev(`document.querySelector('#home-hero .hh-next')`)).toBeNull();
    const hero = await p.ev(`document.getElementById('home-hero').textContent`);
    expect(hero).toContain('Pick a chapter');
    expect(await p.ev(`document.querySelectorAll('#home-hero .hh-cta').length`)).toBe(1);
  });

  it('makes unfinished practice the hero action, with the exact question', async () => {
    await p.ev(`
      localStorage.setItem('abhyas_practice_snap', JSON.stringify({
        username: 'nextup_test', ch: 'Surveying', qs: ${JSON.stringify(QUESTIONS)},
        ans: [0, null, null], idx: 1, savedAt: Date.now(), scope: null
      }));
      HOME_HERO.render();
    `);
    const txt = await p.ev(`document.getElementById('home-hero').textContent`);
    expect(txt).toContain('Unfinished practice');
    expect(txt).toContain('question 2 of 3');
    /* One primary action, and it is the one the line above describes. */
    expect(await p.ev(`document.querySelectorAll('#home-hero .hh-cta').length`)).toBe(1);
    const cta = await p.ev(`document.querySelector('#home-hero .hh-cta').textContent`);
    expect(cta).toContain('Continue at Q2');
    expect(await p.ev(`document.querySelector('#home-hero .hh-cta').getAttribute('data-on-click')`))
      .toBe('PRACTICE_RESUME.start()');
  });

  it('keeps the old resume slots out and dots the Practice tab instead', async () => {
    await p.ev('RESUME_UI.render()');
    expect(await p.ev(`document.getElementById('home-resume-legacy')`)).toBeNull();
    expect(await p.ev(`document.getElementById('bn-resume-dot').hidden`)).toBe(false);

    /* The dot's promise lands on a button, not on the chapter picker. */
    const banner = await p.ev(`document.getElementById('on-resume-slot').textContent`);
    expect(banner).toContain('Unfinished practice');
    expect(banner).toContain('Continue at Q2');
    expect(await p.ev(`document.querySelectorAll('#on-resume-slot button').length`)).toBe(1);

    await p.ev(`localStorage.removeItem('abhyas_practice_snap'); RESUME_UI.render();`);
    expect(await p.ev(`document.getElementById('bn-resume-dot').hidden`)).toBe(true);
    expect(await p.ev(`document.getElementById('on-resume-slot').innerHTML`)).toBe('');
  });

  it('keeps and restores the exam question position', async () => {
    const res = await p.ev(`
      S.quiz = null;
      localStorage.removeItem('abhyas_exam_snap');
      QUIZ._doStart(${JSON.stringify(QUESTIONS)}, 'exam', 'Next up exam', false, {});
      S.quiz.idx = 2;
      QUIZ._snapshotExam(true);
      const snap = QUIZ.examSnapshot();
      S.quiz = null;
      QUIZ._resumeSnapshot(JSON.parse(localStorage.getItem('abhyas_exam_snap')), 600);
      ({ snapIdx: snap && snap.idx, restored: S.quiz && S.quiz.idx, mode: S.quiz && S.quiz.mode });
    `);
    expect(res.snapIdx).toBe(2);
    expect(res.restored).toBe(2);
    expect(res.mode).toBe('exam');
  });
});
