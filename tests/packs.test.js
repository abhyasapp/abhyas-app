// tests/packs.test.js — 2.95: a pack is one subject. It states its size, it
// downloads only what is missing, and a later check rewrites only the sets
// whose content changed.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ROOT } from './helpers/load-globals.js';
import { bootPage } from '../tools/lib/boot-page.mjs';

const REFS = [
  { lv: 'level7', ch: '5', book: 'B', subtopic: 'A', fid: 'f_soil_a', key: 'k_soil_a', name: 'Soil A' },
  { lv: 'level7', ch: '5', book: 'B', subtopic: 'B', fid: 'f_soil_b', key: 'k_soil_b', name: 'Soil B' },
  { lv: 'level7', ch: '5', book: 'B', subtopic: 'C', fid: 'f_soil_c', key: 'k_soil_c', name: 'Soil C' },
  { lv: 'level7', ch: '1', book: 'B', subtopic: 'A', fid: 'f_str_a', key: 'k_str_a', name: 'Structure A' },
  { lv: 'level7', ch: '1', book: 'B', subtopic: 'B', fid: 'f_str_b', key: 'k_str_b', name: 'Structure B' },
  { lv: 'gk', ch: '1', book: 'G', subtopic: 'A', fid: 'f_gk_a', key: 'k_gk_a', name: 'GK A' }
];

const SETUP = `
  window.__refs = ${JSON.stringify(REFS)};
  window.ChapterData = window.ChapterData || {};
  ChapterData.allFileRefs = () => window.__refs;
  ChapterData.levels = () => ['gk', 'level5', 'level7'];
  ChapterData.levelLabel = (lv) => ({ gk: 'GK', level5: 'Level 5', level7: 'Level 7' })[lv] || lv;
  ChapterData.chapterName = (lv, ch) => ({
    'level7:5': 'Soil Mechanics', 'level7:1': 'Structures', 'gk:1': 'General Awareness'
  })[lv + ':' + ch] || ('Chapter ' + ch);
  window.__db = new Map();
  window.__fetched = [];
  window.__fromCdn = [];
  QDB.get = async (k) => (window.__db.has(k) ? window.__db.get(k) : null);
  QDB.set = async (k, v) => { window.__db.set(k, v); return true; };
  QDB.del = async (k) => { window.__db.delete(k); };
  QDB.keys = async () => [...window.__db.keys()];
  QUIZ._fetch = async (fid, key) => { window.__fetched.push(key); const v = { q: [fid + '-downloaded'] }; window.__db.set(key, v); return v; };
  QUIZ._fetchFromCDN = async (fid) => { window.__fromCdn.push(fid); return (window.__cdn || {})[fid] || null; };
  ASK.confirm = async () => true;
  PACKS._sizes.clear();
  PACKS._running = false;
  localStorage.removeItem(PACKS.HASH_KEY);
  PACKS._hashes = null;
  PACKS._hashesDirty = false;
  PACKS._mf = undefined;
  PACKS._mfAt = 0;
  PACKS._mfP = null;
  PACKS._fetchManifest = async () => null;
`;

describe('offline subject packs (2.95)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('groups every question set under its subject, in syllabus order', async () => {
    await p.ev(SETUP);
    const packs = await p.ev(`PACKS.list(window.__refs).map(x => ({ id: x.id, name: x.name, n: x.refs.length, level: x.level }))`);
    // Level order first, then the subject's own name.
    expect(packs.map(x => x.id)).toEqual(['gk:1', 'level7:5', 'level7:1']);
    expect(packs.find(x => x.id === 'level7:5')).toMatchObject({ name: 'Soil Mechanics', n: 3, level: 'Level 7' });
  });

  it('states sizes in a readable unit', async () => {
    expect(await p.ev('PACKS.fmt(512)')).toBe('512 B');
    expect(await p.ev('PACKS.fmt(2048)')).toBe('2.0 KB');
    expect(await p.ev('PACKS.fmt(5 * 1024 * 1024)')).toBe('5.0 MB');
  });

  it('measures only what is on the device and estimates the rest', async () => {
    await p.ev(SETUP);
    await p.ev(`
      window.__db.set('k_soil_a', { q: 'x'.repeat(1000) });
      window.__db.set('k_soil_b', { q: 'y'.repeat(1000) });
    `);
    const s = await p.ev('PACKS.stats().then(r => r.rows.find(x => x.id === "level7:5"))');
    expect(s.total).toBe(3);
    expect(s.cached).toBe(2);
    expect(s.missing).toBe(1);
    expect(s.bytes).toBeGreaterThan(1000);
    // One set's worth of estimate is added for the missing set.
    expect(s.est).toBeGreaterThan(s.bytes);
  });

  it('downloads what is missing and rewrites only changed sets', async () => {
    await p.ev(SETUP);
    await p.ev(`
      window.__db.set('k_soil_a', { q: 'same' });
      window.__db.set('k_soil_b', { q: 'old' });
      window.__cdn = { f_soil_a: { q: 'same' }, f_soil_b: { q: 'new' }, f_soil_c: null };
    `);
    const out = await p.ev('PACKS.sync("level7:5")');
    expect(out).toMatchObject({ added: 1, updated: 1, unchanged: 1, failed: 0, total: 3 });
    expect(await p.ev(`window.__db.get('k_soil_a').q`)).toBe('same');
    expect(await p.ev(`window.__db.get('k_soil_b').q`)).toBe('new');
    expect(await p.ev(`window.__db.has('k_soil_c')`)).toBe(true);
    // Only the missing set went through the plain fetch path.
    expect(await p.ev('window.__fetched')).toEqual(['k_soil_c']);
  });

  it('shows the progress bar while it works and hides it after', async () => {
    await p.ev(SETUP);
    await p.ev(`QUIZ._fetch = async (fid, key) => { await new Promise(r => setTimeout(r, 400)); window.__db.set(key, { q: fid }); return { q: fid }; };`);
    await p.ev(`(window.__syncP = PACKS.sync('level7:5'), 'started')`);
    await new Promise(r => setTimeout(r, 120));
    const during = await p.ev(`getComputedStyle(document.getElementById('cpb')).display`);
    const label = await p.ev(`document.getElementById('cptxt').textContent.trim()`);
    await p.ev(`window.__syncP.then(() => 'done')`);
    const after = await p.ev(`getComputedStyle(document.getElementById('cpb')).display`);
    expect(during).toBe('block');
    expect(label).toMatch(/Construction|Soil/);
    expect(after).toBe('none');
  });

  it('keeps the saved copy when a re-check cannot be reached', async () => {
    await p.ev(SETUP);
    await p.ev(`
      window.__db.set('k_soil_a', { q: 'kept' });
      window.__cdn = {};
      QUIZ._fetchFromCDN = async () => { throw new Error('offline'); };
    `);
    const out = await p.ev('PACKS.sync("level7:5")');
    expect(out.updated).toBe(0);
    expect(await p.ev(`window.__db.get('k_soil_a').q`)).toBe('kept');
    expect(out.added).toBe(2);
  });

  it('counts failures instead of pretending a pack is complete', async () => {
    await p.ev(SETUP);
    await p.ev(`QUIZ._fetch = async () => { throw new Error('nope'); };`);
    const out = await p.ev('PACKS.sync("level7:5")');
    expect(out.failed).toBe(3);
    expect(out.added).toBe(0);
  });

  it('removes only the pack it was asked about', async () => {
    await p.ev(SETUP);
    await p.ev(`
      window.__db.set('k_soil_a', { q: 1 });
      window.__db.set('k_str_a', { q: 2 });
    `);
    await p.ev('PACKS.remove("level7:5")');
    expect(await p.ev(`window.__db.has('k_soil_a')`)).toBe(false);
    expect(await p.ev(`window.__db.has('k_str_a')`)).toBe(true);
  });

  it('checks the manifest once and reads no set whose hash still matches', async () => {
    await p.ev(SETUP);
    await p.ev(`
      window.__db.set('k_soil_a', { q: 'same' });
      window.__db.set('k_soil_b', { q: 'same' });
      localStorage.setItem(PACKS.HASH_KEY, JSON.stringify({ k_soil_a: 'aaa', k_soil_b: 'bbb' }));
      PACKS._hashes = null;
      PACKS._fetchManifest = async () => ({ f_soil_a: { md5: 'aaa', size: 10 }, f_soil_b: { md5: 'bbb', size: 10 }, f_soil_c: { md5: 'ccc', size: 10 } });
    `);
    const out = await p.ev('PACKS.sync("level7:5")');
    // Both saved sets are trusted from the manifest; only the missing one is fetched.
    expect(await p.ev('window.__fromCdn')).toEqual([]);
    expect(await p.ev('window.__fetched')).toEqual(['k_soil_c']);
    expect(out).toMatchObject({ added: 1, updated: 0, unchanged: 2, failed: 0 });
  });

  it('re-reads only the sets whose manifest hash changed', async () => {
    await p.ev(SETUP);
    await p.ev(`
      window.__db.set('k_soil_a', { q: 'same' });
      window.__db.set('k_soil_b', { q: 'old' });
      localStorage.setItem(PACKS.HASH_KEY, JSON.stringify({ k_soil_a: 'aaa', k_soil_b: 'old-b' }));
      PACKS._hashes = null;
      window.__cdn = { f_soil_b: { q: 'new' } };
      PACKS._fetchManifest = async () => ({ f_soil_a: { md5: 'aaa', size: 10 }, f_soil_b: { md5: 'new-b', size: 10 }, f_soil_c: { md5: 'ccc', size: 10 } });
    `);
    const out = await p.ev('PACKS.sync("level7:5")');
    expect(await p.ev('window.__fromCdn')).toEqual(['f_soil_b']);
    expect(out).toMatchObject({ added: 1, updated: 1, unchanged: 1, failed: 0 });
    expect(await p.ev(`window.__db.get('k_soil_b').q`)).toBe('new');
  });

  it('records the manifest hash of what it downloaded, so the next check asks for nothing', async () => {
    await p.ev(SETUP);
    await p.ev(`PACKS._fetchManifest = async () => ({ f_soil_a: { md5: 'aaa', size: 10 }, f_soil_b: { md5: 'bbb', size: 10 }, f_soil_c: { md5: 'ccc', size: 10 } });`);
    const first = await p.ev('PACKS.sync("level7:5")');
    expect(first.added).toBe(3);
    const stored = await p.ev(`JSON.parse(localStorage.getItem(PACKS.HASH_KEY))`);
    expect(stored).toMatchObject({ k_soil_a: 'aaa', k_soil_b: 'bbb', k_soil_c: 'ccc' });
    await p.ev('window.__fromCdn = []');
    const second = await p.ev('PACKS.sync("level7:5")');
    expect(second).toMatchObject({ added: 0, updated: 0, unchanged: 3, failed: 0 });
    expect(await p.ev('window.__fromCdn')).toEqual([]);
  });

  it('falls back to reading each set when the manifest is unavailable', async () => {
    await p.ev(SETUP);
    await p.ev(`
      window.__db.set('k_soil_a', { q: 'same' });
      window.__cdn = { f_soil_a: { q: 'same' } };
    `);
    const out = await p.ev('PACKS.sync("level7:5")');
    expect(out).toMatchObject({ added: 2, updated: 0, unchanged: 1, failed: 0 });
    expect(await p.ev('window.__fromCdn')).toEqual(['f_soil_a']);
  });

  it('states the published download size before a pack is downloaded', async () => {
    await p.ev(SETUP);
    await p.ev(`PACKS._fetchManifest = async () => ({ f_soil_a: { md5: 'a', size: 5000 }, f_soil_b: { md5: 'b', size: 5000 }, f_soil_c: { md5: 'c', size: 5000 } });`);
    const s = await p.ev('PACKS.stats().then(r => r.rows.find(x => x.id === "level7:5"))');
    expect(s.dl).toBe(15000);
    expect(s.est).toBe(15000);
    expect(await p.ev('PACKS.fmt(15000)')).toBe('15 KB');
  });

  it('renders a pack row with its size and a download button', async () => {
    await p.ev(SETUP);
    await p.ev(`
      window.__db.set('k_soil_a', { q: 'z'.repeat(2000) });
      PACKS.render();
    `);
    await new Promise(r => setTimeout(r, 200));
    const text = p.w.document.getElementById('packs-slot').textContent.replace(/\s+/g, ' ');
    expect(text).toContain('Subject packs');
    expect(text).toContain('Soil Mechanics');
    expect(text).toContain('Download 2');
    expect(text).toContain('KB');
  });
});
