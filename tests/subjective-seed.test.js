// The bundled written questions must merge once, keep their topics and source
// year, and never duplicate a question the server already returned. The bank
// is the 67 supplied Public Health questions plus the 194 questions filed from
// the All_Questions.pdf set (one per scanned question paper).
import { describe, it, expect } from 'vitest';
import { loadGlobals } from './helpers/load-globals.js';

const ctx = loadGlobals(['js/data/subjective-seed.js', 'js/features/subj-bank.js']);
const adminCtx = loadGlobals(['js/data/subjective-seed.js', 'js/admin/features/subjective-import.js']);

describe('bundled subjective questions', () => {
  it('adds all 101 Public Health questions across the three topics', () => {
    const byChapter = { publicHealth: [] };
    ctx._mergeSeedQuestions(byChapter);
    const qs = byChapter.publicHealth;
    expect(qs).toHaveLength(101);
    expect(qs.filter(q => q.topic === 'Water Supply')).toHaveLength(42);
    expect(qs.filter(q => q.topic === 'Sanitation / Sewerage')).toHaveLength(39);
    expect(qs.filter(q => q.topic === 'Environment')).toHaveLength(20);
    expect(qs.find(q => q.id === 'seed-ph-san-07').marks).toBe(2.5);
    expect(qs[0].source).toContain('2076/05/13');
    expect(qs[0].marks).toBe(10);
  });

  it('does not duplicate a question already present in the server file', () => {
    const first = ctx.SUBJECTIVE_SEED.publicHealth[0];
    const byChapter = { publicHealth: [{ q: first.q, topic: 'Water Supply', marks: 10 }] };
    ctx._mergeSeedQuestions(byChapter);
    expect(byChapter.publicHealth).toHaveLength(101);
    expect(byChapter.publicHealth.filter(q => q.q === first.q)).toHaveLength(1);
    expect(byChapter.publicHealth[0].source).toBe(first.source);
  });

  it('keeps a single exam label on every supplied question', () => {
    const byChapter = {};
    ctx._mergeSeedQuestions(byChapter);
    const supplied = byChapter.publicHealth.filter(q => /^seed-ph-/.test(q.id));
    expect(supplied).toHaveLength(67);
    expect(supplied.every(q => q.source && /\d{4}\/\d{2}\/\d{2}/.test(q.source))).toBe(true);
  });

  it('files the All_Questions set into every chapter of the syllabus', () => {
    const byChapter = {};
    ctx._mergeSeedQuestions(byChapter);
    const filed = Object.keys(byChapter).reduce((n, ch) => n + byChapter[ch].filter(q => /^seed-aq-/.test(q.id)).length, 0);
    expect(filed).toBe(194);
    expect(Object.keys(byChapter).sort()).toEqual(
      ['geotech', 'irrigationAndCo', 'miscellaneous', 'publicHealth', 'structure', 'transportAndCo']);
    expect(byChapter.structure.filter(q => /^seed-aq-/.test(q.id))).toHaveLength(26);
    expect(byChapter.geotech.filter(q => /^seed-aq-/.test(q.id))).toHaveLength(35);
    expect(byChapter.transportAndCo.filter(q => /^seed-aq-/.test(q.id))).toHaveLength(48);
    expect(byChapter.publicHealth.filter(q => /^seed-aq-/.test(q.id))).toHaveLength(34);
  });

  it('reads half marks and exam years without rounding them away', () => {
    expect(ctx._parseMarks(2.5)).toBe(2.5);
    expect(ctx._parseMarks('[2.5]')).toBe(2.5);
    expect(ctx._parseMarks('2.5+2.5=5')).toBe(5);
    expect(ctx._sourceYear('PSC–2080/10/20')).toBe('2080');
    expect(ctx._sourceYear('')).toBe('');
  });

  it('creates server import items in the three topic sections', () => {
    const items = adminCtx.SUBJADMIN.seedItems();
    expect(items).toHaveLength(101);
    expect(new Set(items.map(q => q.topic))).toEqual(new Set(['Water Supply', 'Sanitation / Sewerage', 'Environment']));
    expect(items.find(q => q.question.includes('safe management of wastewater')).marks).toBe(2.5);
    const sections = adminCtx.SUBJADMIN.seedSections();
    expect(sections.map(s => [s.topic, s.items.length])).toEqual([
      ['Water Supply', 42],
      ['Sanitation / Sewerage', 39],
      ['Environment', 20]
    ]);
  });
});