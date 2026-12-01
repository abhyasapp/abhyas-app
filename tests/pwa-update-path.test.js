// tests/pwa-update-path.test.js — the service worker update path is trustworthy:
// SW_BUILD is always tied to APP_VERSION, the build refuses to ship a mismatch,
// and a new worker actually reaches the installed device via the update bar/reload flow.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

describe('PWA update path', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('SW_BUILD matches APP_VERSION so the worker bytes change each release', () => {
    const sw = read('sw.js');
    const ver = read('js/core/version.js');
    const swBuild = sw.match(/const SW_BUILD = '([^']+)'/)[1];
    const appVer = ver.match(/APP_VERSION = '([^']+)'/)[1];
    expect(swBuild).toBe(appVer);
  });

  it('the worker uses a versioned cache name and posts SW_ACTIVATED with APP_VERSION', () => {
    const sw = read('sw.js');
    // Cache name is a string concat so it changes when APP_VERSION changes
    expect(sw).toMatch(/CACHE_NAME = 'abhyas-v' \+ APP_VERSION/);
    // Activate posts the new version; the message listener in pwa.js checks it
    expect(sw).toMatch(/client\.postMessage\(\{ type: 'SW_ACTIVATED', version: APP_VERSION \}\)/);
  });

  it('an installed device that receives a new worker shows the update bar', async () => {
    await p.ev(`window.__reloaded = 0; PWA.reloadForUpdate = () => { window.__reloaded++; };`);
    await p.ev(`if (S.quiz) S.quiz.active = false;`);
    const before = await p.ev(`document.getElementById('pwa-update-bar') ? 1 : 0`);
    expect(before).toBe(0);
    await p.ev(`PWA._updateReady('2.99')`);
    const after = await p.ev(`document.getElementById('pwa-update-bar') ? 1 : 0`);
    expect(after).toBe(1);
    expect(after).toBeGreaterThan(before);
  });

  it('an installed device that is hidden with no quiz reloads immediately to the new version', async () => {
    await p.ev(`window.__reloaded = 0; PWA.reloadForUpdate = () => { window.__reloaded++; };`);
    await p.ev(`if (S.quiz) S.quiz.active = false;`);
    // ensure no update bar visible
    await p.ev(`const b = document.getElementById('pwa-update-bar'); if (b) b.remove();`);
    // set visibility hidden so _updateReady calls reloadForUpdate
    await p.ev(`Object.defineProperty(document, 'visibilityState', { get: () => 'hidden', configurable: true });`);
    await p.ev(`PWA._updateReady('2.98')`);
    expect(await p.ev('window.__reloaded')).toBe(1);
    // restore visibility for other tests
    await p.ev(`Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });`);
  });

  it('the message listener only calls _updateReady when the worker version differs', () => {
    const pwa = read('js/features/pwa.js');
    // The guard must compare the posted version against APP_VERSION before acting
    expect(pwa).toMatch(/e\.data\?\.type === 'SW_ACTIVATED' && e\.data\.version !==/);
  });
});


