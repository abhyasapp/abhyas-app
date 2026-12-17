// tests/ios-polish.test.js — regression tests for iOS-native PWA icons,
// frosted bars & collapsing nav titles, Settings haptics switch, Safari
// Add-to-Home-Screen sheets, and decluttered Today screen.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const tick = (ms = 220) => new Promise((r) => setTimeout(r, ms));

describe('iOS PWA icons, splashes and manifest compliance', () => {
  it('separates maskable and standard icons and ships iOS splash & touch assets', () => {
    const manifest = JSON.parse(read('manifest.json'));
    const anyIcons = manifest.icons.filter((i) => i.purpose === 'any');
    const maskableIcons = manifest.icons.filter((i) => i.purpose === 'maskable');
    expect(anyIcons.length).toBeGreaterThanOrEqual(2);
    expect(maskableIcons.map((i) => i.src)).toContain('icon-192-maskable.png');
    expect(maskableIcons.map((i) => i.src)).toContain('icon-512-maskable.png');
    for (const i of manifest.icons) {
      expect(i.purpose).not.toContain('any maskable');
    }
    for (const f of ['icon-180.png', 'icon-192-maskable.png', 'icon-512-maskable.png', 'splash-ios.png', 'splash-ios-dark.png']) {
      expect(fs.existsSync(path.join(ROOT, f)), f).toBe(true);
    }
  });

  it.each(['user.html', 'index.html'])('%s configures black-translucent status bar, touch icon and splash screens', (file) => {
    const html = read(file);
    expect(html).toContain('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">');
    expect(html).toContain('<link rel="apple-touch-icon" sizes="180x180" href="icon-180.png">');
    expect(html).toContain('href="splash-ios.png"');
    expect(html).toContain('href="splash-ios-dark.png"');
  });

  it('removes the scrolling home-marquee clutter from user.html', () => {
    const userHtml = read('user.html');
    expect(userHtml).not.toContain('id="home-marquee"');
    expect(userHtml).toContain('id="tb-inline-title"');
  });
});

describe('iOS UX navigation titles, haptics and install sheet (user.html)', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('syncs the collapsing navbar inline title with the active screen', async () => {
    expect(await p.ev(`document.getElementById('tb-inline-title').textContent`)).toBe('Today');
    p.ev(`UI.go('online')`); await tick(200);
    expect(await p.ev(`document.getElementById('tb-inline-title').textContent`)).toBe('Study');
    p.ev(`UI.go('library')`); await tick(200);
    expect(await p.ev(`document.getElementById('tb-inline-title').textContent`)).toBe('Library');
    p.ev(`UI.go('data')`); await tick(200);
    expect(await p.ev(`document.getElementById('tb-inline-title').textContent`)).toBe('Settings');
    p.ev(`UI.go('home')`); await tick(200);
  });

  it('provides HAPTICS toggle in Appearance settings and persists preference', async () => {
    expect(await p.ev(`HAPTICS.enabled()`)).toBe(true);
    p.ev(`SETTINGS.open('display')`); await tick(200);
    const hasRow = await p.ev(`document.getElementById('display-card-body').textContent.includes('Haptics')`);
    expect(hasRow).toBe(true);
    p.ev(`SETTINGS.toggleHaptics()`); await tick(100);
    expect(await p.ev(`HAPTICS.enabled()`)).toBe(false);
    expect(await p.ev(`localStorage.getItem('abhyas_haptics')`)).toBe('0');
    p.ev(`SETTINGS.toggleHaptics()`); await tick(100);
    expect(await p.ev(`HAPTICS.enabled()`)).toBe(true);
  });

  it('opens a 2-step Safari Add-to-Home-Screen guide sheet via PWA.openInstallGuide()', async () => {
    p.ev(`PWA.openInstallGuide()`); await tick(150);
    expect(await p.ev(`document.getElementById('mbg').classList.contains('show')`)).toBe(true);
    expect(await p.ev(`document.querySelectorAll('#mbody .pwa-guide-step').length`)).toBe(2);
    p.ev(`closeMod()`); await tick(100);
    expect(await p.ev(`document.getElementById('mbg').classList.contains('show')`)).toBe(false);
  });
});

describe('Landing Sign-In iOS polish & install sheet (index.html)', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'index.html'); }, 120000);
  afterAll(() => p && p.close());

  it('shows Add to Home Screen trigger when not standalone and opens/closes sheet', async () => {
    expect(await p.ev(`document.getElementById('idx-install-btn').hidden`)).toBe(false);
    p.ev(`APP.openInstallGuide()`); await tick(120);
    expect(await p.ev(`document.getElementById('idx-install-sheet').hidden`)).toBe(false);
    expect(await p.ev(`document.getElementById('idx-install-sheet').classList.contains('show')`)).toBe(true);
    p.ev(`APP.closeInstallGuide()`); await tick(300);
    expect(await p.ev(`document.getElementById('idx-install-sheet').hidden`)).toBe(true);
  });
});
