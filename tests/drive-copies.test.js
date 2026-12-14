// tests/drive-copies.test.js — 3.04: Drive keeps seven dated copies of the
// progress backup instead of one file, and an older copy can be restored.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import { ROOT } from './helpers/load-globals.js';
import { bootPage } from '../tools/lib/boot-page.mjs';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

const FAKE = `
  window.__calls = [];
  window.__files = [];
  for (let d = 4; d <= 11; d++) {
    const dd = d < 10 ? '0' + d : String(d);
    window.__files.push({ id: 'id' + d, name: 'abhyas_backup_2026-12-' + dd + '.json', size: 1200 + d, modifiedTime: '' });
  }
  window.__stored = { prog: { total: 11, correct: 7, sessions: [] }, qnotes: {} };
  window.fetch = async (url, opts = {}) => {
    const u = String(url);
    const du = decodeURIComponent(u);
    const method = String(opts.method || 'GET').toUpperCase();
    window.__calls.push({ url: u, method });
    const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
    if (u.includes('/upload/drive/v3/files')) {
      const md = opts.body && opts.body.get ? JSON.parse(await opts.body.get('metadata').text()) : {};
      const name = md.name || '';
      const existing = window.__files.find(f => f.name === name);
      if (existing) return reply({ id: existing.id });
      const id = 'new' + window.__files.length;
      window.__files.push({ id: id, name: name, size: 1300, modifiedTime: '' });
      return reply({ id: id });
    }
    if (method === 'DELETE') {
      const id = u.split('/files/')[1].split('?')[0];
      window.__files = window.__files.filter(f => f.id !== id);
      return reply({}, 204);
    }
    if (u.includes('alt=media')) return reply(window.__stored);
    if (u.includes('orderBy=name')) {
      const list = window.__files.slice().sort((a, b) => (a.name < b.name ? 1 : -1));
      return reply({ files: list });
    }
    if (du.includes("name='")) {
      const want = du.split("name='")[1].split("'")[0];
      return reply({ files: window.__files.filter(f => f.name === want) });
    }
    return reply({});
  };
  S.user = { username: 'demo', token: 't' };
  S.online = true;
  QDB.keys = async () => [];
  PSYNC.mergeIn = async () => ({ ok: true });
  window.__renderCalls = 0;
`;

describe('seven dated copies on Drive (3.04)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('has the copies list in the panel', () => {
    expect(read('user.html')).toContain('id="cloud-copies"');
  });

  it('writes today under a dated name and drops the oldest', async () => {
    await p.ev(FAKE);
    const res = await p.ev(`
      (async () => {
        CLOUD_UI._accessToken = 'token';
        CLOUD_UI.includeCache = () => false;
        return await CLOUD_UI.backup({ silent: true });
      })()
    `);
    expect(res.ok).toBe(true);
    expect(res.copy).toMatch(/^abhyas_backup_\d{4}-\d{2}-\d{2}\.json$/);
    // 8 copies existed; one more makes 9, so two oldest are removed.
    const names = await p.ev('window.__files.map(f => f.name).sort()');
    expect(names.length).toBeLessThanOrEqual(7);
    expect(names.some(n => n.endsWith('2026-12-04.json'))).toBe(false);
    const deletes = await p.ev(`window.__calls.filter(c => c.method === 'DELETE').length`);
    expect(deletes).toBeGreaterThanOrEqual(1);
  });

  it('lists the copies newest first', async () => {
    await p.ev(FAKE);
    const copies = await p.ev(`
      (async () => { CLOUD_UI._accessToken = 'token'; return await CLOUD_UI.listCopies(); })()
    `);
    expect(copies.length).toBe(8);
    expect(copies[0].day).toBe('2026-12-11');
    expect(copies[copies.length - 1].day).toBe('2026-12-04');
  });

  it('renders a Restore button for every copy', async () => {
    await p.ev(FAKE);
    await p.ev(`
      (async () => { CLOUD_UI._accessToken = 'token'; return await CLOUD_UI.loadCopies(); })()
    `);
    const html = await p.ev(`document.getElementById('cloud-copies').innerHTML`);
    expect(html).toContain('Daily copies on Drive');
    expect(html).toContain('2026-12-11');
    expect(html).toContain('Newest');
    expect((html.match(/cloud-arrow-down/g) || []).length).toBe(8);
  });

  it('restores a chosen older copy, not the newest', async () => {
    await p.ev(FAKE);
    const res = await p.ev(`
      (async () => {
        CLOUD_UI._accessToken = 'token';
        return await CLOUD_UI.restore({ id: 'id6', day: '2026-12-06' });
      })()
    `);
    expect(res.ok).toBe(true);
    const got = await p.ev(`window.__calls.find(c => c.url.includes('id6?alt=media') || c.url.includes('/id6?alt=media'))`);
    expect(got).toBeTruthy();
  });

  it('makes the day’s copy after a paper when the newest copy is older', async () => {
    await p.ev(FAKE);
    const res = await p.ev(`
      (async () => {
        CLOUD_UI._accessToken = 'token';
        CLOUD_UI.includeCache = () => false;
        window.__files = window.__files.filter(f => !f.name.includes(CLOUD_UI.localDayKey(new Date())));
        window.__calls = [];
        return await CLOUD_UI.afterPaper();
      })()
    `);
    const want = 'abhyas_backup_' + (await p.ev('CLOUD_UI.localDayKey(new Date())')) + '.json';
    expect(res.ok).toBe(true);
    expect(res.copy).toBe(want);
  });

  it('does not back up twice in the same day', async () => {
    await p.ev(FAKE);
    const res = await p.ev(`
      (async () => {
        CLOUD_UI._accessToken = 'token';
        const todayName = 'abhyas_backup_' + CLOUD_UI.localDayKey(new Date()) + '.json';
        if (!window.__files.some(f => f.name === todayName)) {
          window.__files.push({ id: 'id_today', name: todayName, size: 1212, modifiedTime: '' });
        }
        window.__calls = [];
        return await CLOUD_UI.afterPaper();
      })()
    `);
    expect(res.skipped).toBe('fresh');
    const uploads = await p.ev(`window.__calls.filter(c => c.url.includes('/upload/')).length`);
    expect(uploads).toBe(0);
  });

  it('does nothing for a student who is not signed in', async () => {
    await p.ev(FAKE);
    const res = await p.ev(`
      (async () => { CLOUD_UI._accessToken = null; return await CLOUD_UI.afterPaper(); })()
    `);
    expect(res.skipped).toBe('setup');
  });

  it('runs after a paper session, and only then', async () => {
    await p.ev(FAKE);
    await p.ev(`
      window.__after = [];
      CLOUD_UI.afterPaper = async () => { window.__after.push(1); return { ok: true }; };
      PROG.recordSession({ at: Date.now(), mode: 'flashcard', total: 5, correct: 3, sessions: [] });
    `);
    await new Promise(r => setTimeout(r, 1800));
    expect(await p.ev('window.__after.length')).toBe(0);
    await p.ev(`PROG.recordSession({ at: Date.now(), mode: 'exam', dailyPaper: true, total: 100, correct: 50 });`);
    await new Promise(r => setTimeout(r, 1800));
    expect(await p.ev('window.__after.length')).toBe(1);
  });

  it('falls back to the old single file when no dated copy exists', async () => {
    await p.ev(FAKE);
    const res = await p.ev(`
      (async () => {
        window.__files = [{ id: 'old', name: 'abhyas_backup.json', size: 900, modifiedTime: '' }];
        CLOUD_UI._accessToken = 'token';
        return await CLOUD_UI.restore();
      })()
    `);
    expect(res.ok).toBe(true);
    const legacy = await p.ev(`window.__calls.some(c => decodeURIComponent(c.url).includes("name='abhyas_backup.json'"))`);
    expect(legacy).toBe(true);
    const readOld = await p.ev(`window.__calls.some(c => c.url.includes('/old?alt=media'))`);
    expect(readOld).toBe(true);
  });
});
