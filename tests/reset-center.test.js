// The reset center clears only what was chosen, in the place that was chosen.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

describe('reset center', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  const seed = () => p.ev(`(() => {
    localStorage.setItem('abhyas_qnotes', JSON.stringify({ 'q:1': 'note' }));
    localStorage.setItem('abhyas_qnote_meta', JSON.stringify({ 'q:1': { q: 'Q', at: 1 } }));
    localStorage.setItem('abhyas_bk', JSON.stringify([{ uid: 'b1', qid: 1 }]));
    localStorage.setItem('abhyas_wr', JSON.stringify([{ uid: 'w1', qid: 2 }]));
    localStorage.setItem('abhyas_prog', JSON.stringify({ total: 3, correct: 2, sessions: [] }));
    localStorage.setItem('abhyas_pre_reset_snapshot', JSON.stringify({ at: 1 }));
    S.bk = [{ uid: 'b1', qid: 1 }]; S.wr = [{ uid: 'w1', qid: 2 }];
    QNOTE._cache = null; QNOTE._metaCache = null;
    window.__qdbCleared = 0;
    if (!QDB.__origClear) QDB.__origClear = QDB.clear;
    QDB.clear = async () => { window.__qdbCleared++; };
  })()`);

  const state = () => p.ev(`(() => ({
    note: localStorage.getItem('abhyas_qnotes'),
    meta: localStorage.getItem('abhyas_qnote_meta'),
    bk: localStorage.getItem('abhyas_bk'),
    wr: localStorage.getItem('abhyas_wr'),
    prog: localStorage.getItem('abhyas_prog'),
    recovery: localStorage.getItem('abhyas_pre_reset_snapshot'),
    cleared: window.__qdbCleared
  }))()`);

  it('notes only: removes notes and misses, keeps saved questions, progress and downloads', async () => {
    await seed();
    await p.ev(`DATA.resetDevice(['notes'])`);
    const s = await state();
    expect(s.note).toBe(null);
    expect(s.meta).toBe(null);
    expect(s.wr).toBe(null);
    expect(s.bk).not.toBe(null);
    expect(s.prog).not.toBe(null);
    expect(s.cleared).toBe(0);
    expect(s.recovery).not.toBe(null);     // the undo copy is kept
  });

  it('downloads ticked: the offline cache is cleared', async () => {
    await seed();
    await p.ev(`DATA.resetDevice(['downloads'])`);
    const s = await state();
    expect(s.cleared).toBe(1);
    expect(s.note).not.toBe(null);         // notes untouched
  });

  it('settings ticked: the Drive link and local settings go', async () => {
    await seed();
    const out = await p.ev(`(async () => {
      localStorage.setItem('abhyas_theme', 'dark');
      localStorage.setItem('abhyas_drive_last_backup_v1', '{}');
      CLOUD_UI._accessToken = 'tok';
      await DATA.resetDevice(['settings']);
      return { theme: localStorage.getItem('abhyas_theme'), drive: localStorage.getItem('abhyas_drive_last_backup_v1'), token: CLOUD_UI._accessToken };
    })()`);
    expect(out.theme).toBe(null);
    expect(out.drive).toBe(null);
    expect(out.token).toBe(null);
  });

  it("Drive reset deletes only this app's own backup files", async () => {
    const out = await p.ev(`(async () => {
      CLOUD_UI._accessToken = 'tok';
      const okRes = (o) => ({ ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o), clone() { return this; } });
      window.__deleted = [];
      window.fetch = async (url, init) => {
        const u = String(url);
        if (u.includes('/drive/v3/files?') && decodeURIComponent(u).includes('name contains')) {
          return okRes({ files: [
            { id: 'a', name: 'abhyas_backup_2026-12-01.json' },
            { id: 'b', name: 'abhyas_notes_missed.json' },
            { id: 'c', name: 'holiday-photo.jpg' }
          ] });
        }
        if (init && init.method === 'DELETE') { window.__deleted.push(u.split('/files/')[1]); return okRes({}); }
        return okRes({});
      };
      const r = await DATA.resetDrive({ skipConfirm: true });
      return { r, deleted: window.__deleted };
    })()`);
    expect(out.r.ok).toBe(true);
    expect(out.r.deleted).toBe(2);
    expect(out.deleted).toEqual(['a', 'b']);   // the photo is left alone
  });
});
