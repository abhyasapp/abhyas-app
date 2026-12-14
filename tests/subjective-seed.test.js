// Subjective seed and data start blank until admin uploads/commits new questions,
// while seed-merge helpers, mark parsing, and year extraction stay intact.
import { describe, it, expect } from 'vitest';
import { loadGlobals } from './helpers/load-globals.js';

const ctx = loadGlobals(['js/data/subjective-data.js', 'js/data/subjective-seed.js', 'js/features/subj-bank.js']);
const adminCtx = loadGlobals(['js/data/subjective-data.js', 'js/data/subjective-seed.js', 'js/admin/features/subjective-import.js']);

describe('cleared subjective seed and bank', () => {
  it('ships empty SUBJECTIVE_SEED, SUBJECTIVE_DATA and SUBJECTIVE_FILE_REFS', () => {
    expect(ctx.SUBJECTIVE_SEED).toEqual({});
    expect(ctx.SUBJECTIVE_DATA).toEqual({});
    expect(ctx.SUBJECTIVE_FILE_REFS).toEqual([]);
    expect(adminCtx.SUBJADMIN.seedItems()).toEqual([]);
    expect(adminCtx.SUBJADMIN.seedSections()).toEqual([]);
  });

  it('resolves loadBank() cleanly without an error banner when bank is intentionally empty', async () => {
    const bank = await ctx.loadBank(true);
    expect(bank.loaded).toBe(true);
    expect(bank.error).toBeNull();
    expect(Object.keys(bank.byChapter)).toEqual([]);
  });

  it('still merges future/runtime seed items without duplicating existing ones', () => {
    ctx.SUBJECTIVE_SEED = {
      publicHealth: [
        { id: 's1', topic: 'Water Supply', marks: 10, source: 'PSC–2080/10/20', q: 'Explain rapid sand filter?' },
        { id: 's2', topic: 'Sanitation / Sewerage', marks: 2.5, source: 'Koshi–2080/10/27', q: 'Define self-cleaning velocity?' }
      ]
    };
    const byChapter = { publicHealth: [{ q: 'Explain rapid sand filter?', topic: 'Water Supply', marks: 10 }] };
    ctx._mergeSeedQuestions(byChapter);
    expect(byChapter.publicHealth).toHaveLength(2);
    expect(byChapter.publicHealth[0].source).toBe('PSC–2080/10/20');
    expect(byChapter.publicHealth[1].marks).toBe(2.5);
  });

  it('reads half marks and exam years without rounding them away', () => {
    expect(ctx._parseMarks(2.5)).toBe(2.5);
    expect(ctx._parseMarks('[2.5]')).toBe(2.5);
    expect(ctx._parseMarks('2.5+2.5=5')).toBe(5);
    expect(ctx._sourceYear('PSC–2080/10/20')).toBe('2080');
    expect(ctx._sourceYear('')).toBe('');
  });
});