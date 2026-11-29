// tests/question-supsub.test.js — superscripts/subscripts survive rich-text cleanup.
// _plainText strips HTML tags, but <sup>/<sub> carry meaning: flatten them to
// the base line and x² becomes x2. Convert to unicode super/subscript instead.
import { describe, it, expect } from 'vitest';
import { loadGlobals } from './helpers/load-globals.js';

const g = loadGlobals(['js/core/question.js'], {
  document: {
    addEventListener() {},
    querySelector() { return null; },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
  },
  location: { origin: 'https://example.test' },
  addEventListener() {},
  postMessage() {},
});

describe('rich-text cleanup keeps superscript/subscript meaning', () => {
  it('converts <sup> to unicode superscript', () => {
    expect(g._plainText('x<sup>2</sup>')).toBe('x²');
  });

  it('converts <sub> to unicode subscript', () => {
    expect(g._plainText('H<sub>2</sub>O')).toBe('H₂O');
  });

  it('keeps unmapped characters verbatim instead of dropping them', () => {
    expect(g._plainText('x<sup>n+1</sup>')).toBe('xⁿ⁺¹');
  });

  it('strips other tags normally while converting sup/sub', () => {
    expect(g._plainText('<p>x<sup>2</sup> + y<sub>1</sub></p>')).toBe('x² + y₁');
  });

  it('decodes &sup2; / &sup3; / &sup1; entities to unicode', () => {
    expect(g._plainText('m&sup2; and m&sup3; and x&sup1;')).toBe('m² and m³ and x¹');
  });

  it('leaves plain text without tags untouched', () => {
    expect(g._plainText('A wall 3 m high')).toBe('A wall 3 m high');
  });

  it('flows through normQ for question text and options', () => {
    const [item] = g.normQ([{ q: 'x<sup>2</sup>', options: ['a<sub>1</sub>', 'b'], correct: 0 }], 'local');
    expect(item.q).toBe('x²');
    expect(item.options).toEqual(['a₁', 'b']);
  });
});