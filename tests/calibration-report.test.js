// tests/calibration-report.test.js — 2.93: the calibration report turns the
// confidence taps into a read on whether the learner's certainty matches their
// answers, and refuses a verdict from a sample too small to mean anything.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ROOT } from './helpers/load-globals.js';
import { bootPage } from '../tools/lib/boot-page.mjs';

describe('confidence calibration report (2.93)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('aggregates sure, not-sure and guessed answers per level', async () => {
    await p.ev(`S.prog = { total: 0, correct: 0, sessions: [
      { total:10, correct:6, pct:60, mode:'flashcard', at:Date.now()-1000,
        calibration:{ tagged:10, sure:6, sureCorrect:3, unsure:3, unsureCorrect:2, guessed:1, guessedCorrect:1, confidentMisses:3 } }
    ] };`);
    const c = await p.ev('PROG.calibration()');
    expect(c.tagged).toBe(10);
    expect(c.surePct).toBe(50);
    expect(c.unsurePct).toBe(67);
    expect(c.guessPct).toBe(100);
    expect(c.verdict).toBe('overconfident');
  });

  it('calls underconfidence when guesses keep landing', async () => {
    await p.ev(`S.prog = { total: 0, correct: 0, sessions: [
      { total:10, correct:9, pct:90, mode:'flashcard', at:Date.now()-1000,
        calibration:{ tagged:12, sure:4, sureCorrect:4, unsure:4, unsureCorrect:4, guessed:4, guessedCorrect:3, confidentMisses:0 } }
    ] };`);
    expect(await p.ev('PROG.calibration().verdict')).toBe('underconfident');
  });

  it('refuses a verdict from a small sample', async () => {
    await p.ev(`S.prog = { total: 0, correct: 0, sessions: [
      { total:4, correct:1, pct:25, mode:'flashcard', at:Date.now()-1000,
        calibration:{ tagged:4, sure:4, sureCorrect:1, unsure:0, unsureCorrect:0, guessed:0, guessedCorrect:0, confidentMisses:3 } }
    ] };`);
    const c = await p.ev('PROG.calibration()');
    expect(c.verdict).toBe('sample');
    expect(c.enough).toBe(false);
  });

  it('renders each level and the verdict, with a way to act on it', async () => {
    await p.ev(`S.prog = { total: 0, correct: 0, sessions: [
      { total:10, correct:6, pct:60, mode:'flashcard', at:Date.now()-1000,
        calibration:{ tagged:10, sure:6, sureCorrect:3, unsure:3, unsureCorrect:2, guessed:1, guessedCorrect:1, confidentMisses:3 } }
    ] }; PROG.render();`);
    const card = p.w.document.getElementById('calibration-card');
    expect(card.hidden).toBe(false);
    const text = card.textContent.replace(/\s+/g, ' ');
    expect(text).toContain('Confidence check');
    expect(text).toContain('3 of 6 right');
    expect(text).toContain('2 of 3 right');
    expect(text).toContain('slow down on familiar-looking questions');
    expect(card.querySelector('[data-on-click="MISCONCEPTIONS.start()"]')).toBeTruthy();
  });

  it('says the verdict is still waiting when there is too little to go on', async () => {
    await p.ev(`S.prog = { total: 0, correct: 0, sessions: [
      { total:4, correct:1, pct:25, mode:'flashcard', at:Date.now()-1000,
        calibration:{ tagged:4, sure:4, sureCorrect:1, unsure:0, unsureCorrect:0, guessed:0, guessedCorrect:0, confidentMisses:3 } }
    ] }; PROG.render();`);
    const text = p.w.document.getElementById('calibration-card').textContent.replace(/\s+/g, ' ');
    expect(text).toContain('to see a verdict');
    expect(text).not.toContain('slow down on familiar-looking questions');
  });

  it('leaves the card out when nothing was ever tagged', async () => {
    await p.ev(`S.prog = { total: 0, correct: 0, sessions: [] }; PROG.render();`);
    expect(p.w.document.getElementById('calibration-card').hidden).toBe(true);
  });
});
