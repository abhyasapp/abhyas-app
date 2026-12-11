// The backup picker: a student chooses what goes into the file. Only the chosen
// parts are written, and an import with `parts` merges only those parts.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

describe('backup picker', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  beforeEach(async () => {
    await p.ev(`(() => {
      S.bk = [{ uid: 'b1', qid: 11, q: 'Saved Q', options: ['A','B'], correct: 0 }];
      S.fl = [{ uid: 'f1', qid: 12, q: 'Flagged Q', options: ['A','B'], correct: 0 }];
      S.wr = [{ uid: 'w1', qid: 13, q: 'Missed Q', options: ['A','B'], correct: 0 }];
      S.prog = { total: 5, correct: 3, sessions: [{ at: 1, total: 5, correct: 3, fid: 'f1' }] };
      S.chapStats = { 'Soil Mechanics': { attempted: 5, correct: 3, lastAt: 1 } };
      localStorage.setItem('abhyas_qnotes', JSON.stringify({ 'q:11': 'my note' }));
      localStorage.setItem('abhyas_qnote_meta', JSON.stringify({ 'q:11': { q: 'Saved Q', options: ['A','B'], correct: 0, at: 5 } }));
      QNOTE._cache = null; QNOTE._metaCache = null;
    })()`);
  });

  it('a notes-only file holds the notes and their questions, nothing else', async () => {
    const out = await p.ev(`(async () => {
      BACKUP_PICK.open('notes');
      const b = await BACKUP_PICK.build();
      return { parts: b.parts, notes: b.qnotes, meta: b.qnoteMeta, hasProg: 'prog' in b, hasBk: 'bk' in b, hasWr: 'wr' in b };
    })()`);
    expect(out.parts).toEqual(['notes']);
    expect(out.notes['q:11']).toBe('my note');
    expect(out.meta['q:11'].q).toBe('Saved Q');
    expect(out.hasProg).toBe(false);
    expect(out.hasBk).toBe(false);
    expect(out.hasWr).toBe(false);
  });

  it('a missed-only file holds the miss list only', async () => {
    const out = await p.ev(`(async () => {
      BACKUP_PICK.open('missed');
      const b = await BACKUP_PICK.build();
      return { parts: b.parts, wr: b.wr.length, hasNotes: 'qnotes' in b };
    })()`);
    expect(out.parts).toEqual(['missed']);
    expect(out.wr).toBe(1);
    expect(out.hasNotes).toBe(false);
  });

  it('a progress-only file holds stats, not notes or saved questions', async () => {
    const out = await p.ev(`(async () => {
      BACKUP_PICK.open('progress');
      const b = await BACKUP_PICK.build();
      return { parts: b.parts, total: b.prog.total, hasNotes: 'qnotes' in b, hasBk: 'bk' in b };
    })()`);
    expect(out.parts).toEqual(['progress']);
    expect(out.total).toBe(5);
    expect(out.hasNotes).toBe(false);
    expect(out.hasBk).toBe(false);
  });

  it('importing a parts file merges only the parts it says it has', async () => {
    const out = await p.ev(`(async () => {
      S.bk = [];
      localStorage.setItem('abhyas_qnotes', '{}');
      QNOTE._cache = null; QNOTE._metaCache = null;
      await DATA._applyImport({ parts: ['notes'], qnotes: { 'q:11': 'from file' }, bk: [{ uid: 'x', qid: 99 }] });
      return { note: QNOTE.get('q:11'), bk: S.bk.length };
    })()`);
    expect(out.note).toBe('from file');
    expect(out.bk).toBe(0);
  });
});
