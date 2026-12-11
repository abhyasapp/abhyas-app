// A note keeps the complete question that belongs to it: full text, options and
// the correct answer, with the LaTeX the content published. This is what makes a
// notes-only Drive pull or backup file readable without the chapter file.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

describe('a note carries its complete question', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
    await p.ev(`localStorage.removeItem('abhyas_qnotes'); localStorage.removeItem('abhyas_qnote_meta'); QNOTE._cache = null; QNOTE._metaCache = null;`);
  }, 120000);
  afterAll(() => p && p.close());

  it('saves the full question, every option, the answer and the explanation', async () => {
    const out = await p.ev(`(() => {
      const q = {
        uid: 'f1_0', qid: 48213, pqn: 'G0011.110001',
        q: 'A soil sample has \\\\( e = 0.8 \\\\) and \\\\( G_s = 2.7 \\\\). What is the dry unit weight?',
        options: ['16.2 kN/m3', '18.4 kN/m3'],
        correct: 1,
        explanation: 'Use \\\\( \\\\gamma_d = \\\\frac{G_s \\\\gamma_w}{1+e} \\\\)'
      };
      QNOTE.set(q, 'Remember: dry weight uses e, not n.');
      const m = QNOTE.meta(q);
      return { m, note: QNOTE.get(q), question: QNOTE.question(q) };
    })()`);
    expect(out.note).toBe('Remember: dry weight uses e, not n.');
    expect(out.m.q).toContain('soil sample');
    expect(out.m.q).toContain('\\( e = 0.8 \\)');
    expect(out.m.options).toEqual(['16.2 kN/m3', '18.4 kN/m3']);
    expect(out.m.correct).toBe(1);
    expect(out.m.explanation).toContain('\\gamma_d');
    expect(out.m.pqn).toBe('G0011.110001');
    expect(out.question).toContain('soil sample');
  });

  it('finds the question through the saved lists when only a key is given', async () => {
    const out = await p.ev(`(() => {
      S.wr = [{ uid: 'f2_3', qid: 777, pqn: 'G0011.120001', q: 'What is the unit of torque?', options: ['Nm', 'N/m'], correct: 0 }];
      QNOTE.set('q:777', 'Torque uses Nm.');
      return QNOTE.meta('q:777');
    })()`);
    expect(out.q).toBe('What is the unit of torque?');
    expect(out.options).toEqual(['Nm', 'N/m']);
  });

  it('clears the question copy with the note', async () => {
    const out = await p.ev(`(() => {
      QNOTE.set('q:777', '');
      return { meta: QNOTE.meta('q:777'), note: QNOTE.get('q:777') };
    })()`);
    expect(out.note).toBe('');
    expect(out.meta).toBe(null);
  });

  it('builds a card with the question and options, and the answer marked', async () => {
    const out = await p.ev(`(() => {
      QNOTE.set({ qid: 900, q: 'Factor \\\\( x^2-1 \\\\)', options: ['(x-1)(x+1)', 'x+1'], correct: 0 }, 'difference of squares');
      return QNOTE.cardHtml('q:900');
    })()`);
    expect(out).toContain('Factor');
    expect(out).toContain('\\( x^2-1 \\)');
    expect(out).toContain('A) (x-1)(x+1)');
    expect(out).toContain('shc');
  });
});
