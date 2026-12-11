// tests/cloud-drive.test.js — daily automatic Google Drive backup (progress,
// notes, wrong bank, bookmarks + cached QDB sets) and Offline chapter filtering/tabs.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

describe('daily automatic Google Drive backup & cache sync', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('decides accurately when once-per-day auto-backup should run', async () => {
    const out = await p.ev(`(() => {
      S.user = { username: 'sita', token: 'tok' };
      S.online = true; S.forcedOffline = false;
      CLOUD_UI._accessToken = 'gdrive-tok';
      CLOUD_UI._backingUp = false;
      localStorage.removeItem(CLOUD_UI.META_KEY);
      localStorage.removeItem(CLOUD_UI.AUTO_KEY);

      const d1 = new Date(2026, 11, 9, 9, 0, 0);
      const dueFresh = CLOUD_UI.shouldAutoBackup(d1);

      localStorage.setItem(CLOUD_UI.META_KEY, JSON.stringify({ user: 'sita', day: CLOUD_UI.localDayKey(d1), at: d1.getTime() }));
      const dueSameDay = CLOUD_UI.shouldAutoBackup(new Date(2026, 11, 9, 22, 0, 0));
      const dueNextDay = CLOUD_UI.shouldAutoBackup(new Date(2026, 11, 10, 8, 0, 0));

      CLOUD_UI.setAutoEnabled(false);
      const duePaused = CLOUD_UI.shouldAutoBackup(new Date(2026, 11, 10, 8, 0, 0));
      CLOUD_UI.setAutoEnabled(true);

      return { dueFresh, dueSameDay, dueNextDay, duePaused };
    })()`);
    expect(out).toEqual({
      dueFresh: true,
      dueSameDay: false,
      dueNextDay: true,
      duePaused: false
    });
  });

  it('uploads core progress/notes/wrong-bank/bookmarks plus cached QDB question sets once a day', async () => {
    const out = await p.ev(`(async () => {
      S.user = { username: 'sita', token: 'tok' };
      S.online = true; S.forcedOffline = false;
      S.prog = { total: 12, correct: 9, sessions: [{ at: Date.now(), ok: 9, tot: 12 }] };
      S.wr = [{ uid: 'q_1', misses: 2 }];
      S.bk = ['q_2'];
      S.fl = ['q_3'];
      localStorage.setItem('abhyas_qnotes', JSON.stringify({ q_1: 'Remember Terzaghi formula' }));
      localStorage.removeItem(CLOUD_UI.META_KEY);
      CLOUD_UI.setAutoEnabled(true);
      CLOUD_UI.setIncludeCache(true);

      window.__qdb = new Map([
        ['level7_5_Book_SubA', [{ q: 'Q1', options: ['A', 'B'], correct: 0 }]],
        ['studydoc:pdf_1', { blob: 'skip-large-docs' }]
      ]);
      QDB.keys = async () => [...window.__qdb.keys()];
      QDB.get = async (k) => window.__qdb.get(k);
      QDB.set = async (k, v) => { window.__qdb.set(k, v); return true; };

      const readBlob = (b) => b.text ? b.text() : new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = () => reject(r.error);
        r.readAsText(b);
      });
      const okRes = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj), clone() { return this; } });

      window.__driveUploads = {};
      window.fetch = async (url, init) => {
        if (String(url).includes('/drive/v3/files?spaces=appDataFolder')) {
          return okRes({ files: [] });
        }
        if (String(url).includes('/upload/drive/v3/files')) {
          const metaBlob = init.body.get('metadata');
          const fileBlob = init.body.get('file');
          const meta = JSON.parse(await readBlob(metaBlob));
          const body = JSON.parse(await readBlob(fileBlob));
          window.__driveUploads[meta.name] = body;
          return okRes({ id: 'id_' + meta.name });
        }
        return okRes({});
      };

      CLOUD_UI._accessToken = 'valid-token';
      const first = await CLOUD_UI.maybeAutoBackup();
      const secondSameDay = await CLOUD_UI.maybeAutoBackup();

      return {
        firstOk: first && first.ok,
        secondSkipped: !!(secondSameDay && secondSameDay.skipped),
        /* the backup is the dated copy this build writes */
        coreNotes: window.__driveUploads[CLOUD_UI.PREFIX + CLOUD_UI.localDayKey() + '.json']?.qnotes,
        coreWr: window.__driveUploads[CLOUD_UI.PREFIX + CLOUD_UI.localDayKey() + '.json']?.wr,
        coreBk: window.__driveUploads[CLOUD_UI.PREFIX + CLOUD_UI.localDayKey() + '.json']?.bk,
        cacheKeys: Object.keys(window.__driveUploads[CLOUD_UI.CACHE_FILE_NAME]?.entries || {}),
        meta: CLOUD_UI.lastBackupMeta()
      };
    })()`);

    expect(out.firstOk).toBe(true);
    expect(out.secondSkipped).toBe(true);
    expect(out.coreNotes).toEqual({ q_1: 'Remember Terzaghi formula' });
    expect(out.coreWr).toEqual([{ uid: 'q_1', misses: 2 }]);
    expect(out.coreBk).toEqual(['q_2']);
    expect(out.cacheKeys).toEqual(['level7_5_Book_SubA']);
    expect(out.meta.notes).toBe(1);
    expect(out.meta.cachedSets).toBe(1);
  });

  it('restores core data and missing cached QDB sets from Drive without overwriting newer entries', async () => {
    const out = await p.ev(`(async () => {
      S.user = { username: 'sita', token: 'tok' };
      S.prog = { total: 0, correct: 0, sessions: [] };
      S.wr = []; S.bk = []; S.fl = [];
      localStorage.setItem('abhyas_qnotes', '{}');
      window.__qdb = new Map([['existing_set', [{ q: 'local-copy' }]]]);
      QDB.keys = async () => [...window.__qdb.keys()];
      QDB.get = async (k) => window.__qdb.get(k);
      QDB.set = async (k, v) => { window.__qdb.set(k, v); return true; };

      const okRes = (obj) => ({ ok: true, status: 200, json: async () => obj, text: async () => JSON.stringify(obj), clone() { return this; } });
      const stored = {
        'abhyas_backup.json': {
          prog: { total: 4, correct: 3, sessions: [{ at: Date.now(), ok: 3, tot: 4 }] },
          wr: [{ uid: 'q_9', misses: 1 }],
          bk: ['q_10'],
          qnotes: { q_9: 'Drive note' }
        },
        'abhyas_cache_backup.json': {
          entries: {
            existing_set: [{ q: 'older-drive-copy' }],
            restored_chapter_set: [{ q: 'Restored Q', options: ['A', 'B'], correct: 1 }]
          }
        }
      };

      window.fetch = async (url) => {
        const u = String(url);
        if (u.includes('abhyas_cache_backup.json')) return okRes({ files: [{ id: 'f_cache' }] });
        if (u.includes('abhyas_backup.json')) return okRes({ files: [{ id: 'f_core' }] });
        if (u.includes('/files/f_core?alt=media')) return okRes(stored['abhyas_backup.json']);
        if (u.includes('/files/f_cache?alt=media')) return okRes(stored['abhyas_cache_backup.json']);
        return okRes({});
      };

      CLOUD_UI._accessToken = 'valid-token';
      const res = await CLOUD_UI.restore();
      return {
        ok: res && res.ok,
        cacheRestored: res && res.cacheRestored,
        notes: JSON.parse(localStorage.getItem('abhyas_qnotes') || '{}'),
        wr: S.wr,
        bk: S.bk,
        keptExisting: window.__qdb.get('existing_set')[0].q,
        restoredSet: window.__qdb.get('restored_chapter_set')[0].q
      };
    })()`);

    expect(out.ok).toBe(true);
    expect(out.cacheRestored).toBe(1);
    expect(out.notes).toEqual({ q_9: 'Drive note' });
    expect(out.wr.some(x => x.uid === 'q_9')).toBe(true);
    expect(out.bk).toContain('q_10');
    expect(out.keptExisting).toBe('local-copy');
    expect(out.restoredSet).toBe('Restored Q');
  });
});

describe('offline tabs and chapter search filtering', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('switches between Chapters, By level and Saved on device tabs cleanly', async () => {
    const out = await p.ev(`(() => {
      UI.go('offline');
      OFFLINE_TABS.show('chapters');
      const t1 = Array.from(document.querySelectorAll('#view-offline [role=tabpanel]')).filter(x => !x.hidden).map(x => x.id);
      OFFLINE_TABS.show('levels');
      const t2 = Array.from(document.querySelectorAll('#view-offline [role=tabpanel]')).filter(x => !x.hidden).map(x => x.id);
      OFFLINE_TABS.show('saved');
      const t3 = Array.from(document.querySelectorAll('#view-offline [role=tabpanel]')).filter(x => !x.hidden).map(x => x.id);
      return { t1, t2, t3 };
    })()`);
    expect(out.t1).toEqual(['offline-tab-chapters']);
    expect(out.t2).toEqual(['offline-tab-levels']);
    expect(out.t3).toEqual(['offline-tab-saved']);
  });

  it('filters chapter packs by search query, level and saved status', async () => {
    const out = await p.ev(`(() => {
      const sample = [
        { id: 'level7:5', ch: '5', lv: 'level7', level: 'Level 7', name: 'Soil Mechanics', cached: 3, missing: 0 },
        { id: 'level7:1', ch: '1', lv: 'level7', level: 'Level 7', name: 'Structures', cached: 0, missing: 4 },
        { id: 'gk:1', ch: '1', lv: 'gk', level: 'GK', name: 'Geography of Nepal', cached: 1, missing: 2 }
      ];
      return {
        byQuery: PACKS.filterRows(sample, 'soil', '', '').map(r => r.id),
        byLevel: PACKS.filterRows(sample, '', 'gk', '').map(r => r.id),
        savedOnly: PACKS.filterRows(sample, '', '', 'saved').map(r => r.id),
        missingOnly: PACKS.filterRows(sample, '', '', 'missing').map(r => r.id)
      };
    })()`);
    expect(out.byQuery).toEqual(['level7:5']);
    expect(out.byLevel).toEqual(['gk:1']);
    expect(out.savedOnly).toEqual(['level7:5', 'gk:1']);
    expect(out.missingOnly).toEqual(['level7:1', 'gk:1']);
  });
});

describe('Drive pull of notes + missed only, and the small file', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('the daily backup also writes the small notes + missed file', async () => {
    const out = await p.ev(`(async () => {
      S.user = { username: 'sita', token: 'tok' };
      S.online = true; S.forcedOffline = false;
      S.wr = [{ uid: 'w1', qid: 13, q: 'Missed Q', options: ['A','B'], correct: 1, explanation: 'why', misses: 2, img: 'drop-me' }];
      localStorage.setItem('abhyas_qnotes', JSON.stringify({ 'q:13': 'my note' }));
      localStorage.setItem('abhyas_qnote_meta', JSON.stringify({ 'q:13': { q: 'Missed Q', options: ['A','B'], correct: 1, at: 9 } }));
      QNOTE._cache = null; QNOTE._metaCache = null;
      QDB.keys = async () => [];
      const readBlob = (b) => b.text ? b.text() : new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '')); r.onerror = () => rej(r.error); r.readAsText(b); });
      const okRes = (o) => ({ ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o), clone() { return this; } });
      window.__driveUploads = {};
      window.fetch = async (url, init) => {
        if (String(url).includes('/drive/v3/files?spaces=appDataFolder')) return okRes({ files: [] });
        if (String(url).includes('/upload/drive/v3/files')) {
          const meta = JSON.parse(await readBlob(init.body.get('metadata')));
          window.__driveUploads[meta.name] = JSON.parse(await readBlob(init.body.get('file')));
          return okRes({ id: 'id_' + meta.name });
        }
        return okRes({});
      };
      CLOUD_UI._accessToken = 'tok';
      CLOUD_UI._backingUp = false;
      await CLOUD_UI.backup({ silent: true });
      const small = window.__driveUploads[CLOUD_UI.SMALL_FILE_NAME];
      return { notes: small && small.notes, meta: small && small.qnoteMeta, wr: small && small.wr };
    })()`);
    expect(out.notes).toEqual({ 'q:13': 'my note' });
    expect(out.meta['q:13'].q).toBe('Missed Q');
    expect(out.wr[0]).toMatchObject({ uid: 'w1', q: 'Missed Q', correct: 1 });
    expect(out.wr[0].img).toBeUndefined();
  });

  it('pullNotesOnly merges notes and misses without downloading a single set', async () => {
    const out = await p.ev(`(async () => {
      S.user = { username: 'sita', token: 'tok' };
      S.online = true; S.forcedOffline = false;
      S.wr = [];
      localStorage.setItem('abhyas_qnotes', JSON.stringify({ 'q:13': 'old local' }));
      localStorage.setItem('abhyas_qnote_meta', JSON.stringify({ 'q:13': { q: 'old Q', at: 1 } }));
      QNOTE._cache = null; QNOTE._metaCache = null;
      window.__qdbSets = 0;
      QDB.set = async () => { window.__qdbSets++; return true; };
      const okRes = (o) => ({ ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o), clone() { return this; } });
      const small = {
        notes: { 'q:13': 'new from drive', 'q:14': 'brand new' },
        qnoteMeta: { 'q:13': { q: 'New Q', options: ['A','B'], correct: 0, at: 9 }, 'q:14': { q: 'Another Q', at: 9 } },
        wr: [{ uid: 'w9', qid: 14, q: 'Another Q', options: ['A','B'], correct: 1 }]
      };
      window.fetch = async (url) => {
        const u = String(url);
        if (u.includes('abhyas_notes_missed.json')) return okRes({ files: [{ id: 'f_small' }] });
        if (u.includes('/files/f_small?alt=media')) return okRes(small);
        return okRes({});
      };
      CLOUD_UI._accessToken = 'tok';
      const res = await CLOUD_UI.pullNotesOnly();
      return { res, notes: QNOTE._load(), meta: QNOTE.meta('q:13'), wr: S.wr.map(x => x.qid), qdbSets: window.__qdbSets };
    })()`);
    expect(out.res.ok).toBe(true);
    expect(out.notes['q:13']).toBe('new from drive');   // the newer save wins
    expect(out.notes['q:14']).toBe('brand new');
    expect(out.meta.q).toBe('New Q');
    expect(out.wr).toContain(14);
    expect(out.qdbSets).toBe(0);
  });
});
