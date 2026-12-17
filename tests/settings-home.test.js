// tests/settings-home.test.js — the Slice 1 Settings home: one list of eight
// sections with live values, search, phone detail pages and deep links.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const tick = (ms = 250) => new Promise((r) => setTimeout(r, ms));

describe('Settings home (user.html)', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('lists eight sections with a current value on each row', async () => {
    p.ev(`UI.go('data')`); await tick(400);
    expect(await p.ev(`document.querySelectorAll('#set-list .list-row').length`)).toBe(8);
    const keys = await p.ev(`[...document.querySelectorAll('#set-list .list-row')].map(b => b.dataset.section)`);
    expect(keys).toEqual(['account', 'display', 'plan', 'storage', 'backup', 'security', 'recover', 'help']);
    expect(await p.ev(`!!document.getElementById('set-val-display')`)).toBe(true);
    expect(await p.ev(`!!document.getElementById('set-val-storage')`)).toBe(true);
    expect(await p.ev(`!!document.getElementById('set-val-plan')`)).toBe(true);
  });

  it('does not open a detail page when Settings first opens on a phone', async () => {
    expect(await p.ev(`document.getElementById('set-layout').classList.contains('set-open')`)).toBe(false);
  });

  it('search filters the section rows and shows an empty message', async () => {
    p.ev(`SETTINGS.filter('privacy')`);
    expect(await p.ev(`[...document.querySelectorAll('#set-list .list-row')].filter(b => !b.hidden).map(b => b.dataset.section)`)).toEqual(['security']);
    p.ev(`SETTINGS.filter('zzzz-no-match')`);
    expect(await p.ev(`document.getElementById('set-empty').hidden`)).toBe(false);
    p.ev(`SETTINGS.filter('')`);
    expect(await p.ev(`[...document.querySelectorAll('#set-list .list-row')].filter(b => !b.hidden).length`)).toBe(8);
  });

  it('opens a section detail and the back button returns to the list', async () => {
    p.ev(`SETTINGS.open('storage')`); await tick(300);
    expect(await p.ev(`document.getElementById('set-layout').classList.contains('set-open')`)).toBe(true);
    expect(await p.ev(`document.getElementById('data-tab-storage').hidden`)).toBe(false);
    expect(await p.ev(`document.getElementById('data-tab-account').hidden`)).toBe(true);
    p.ev(`SETTINGS.back()`); await tick(100);
    expect(await p.ev(`document.getElementById('set-layout').classList.contains('set-open')`)).toBe(false);
  });

  it('opens a section from a #settings/<section> link', async () => {
    p.ev(`UI.go('home')`); await tick(150);
    expect(await p.ev(`UI._viewForHash('#settings/storage')`)).toBe('data');
    expect(await p.ev(`UI.hashTab`)).toBe('storage');
    p.ev(`UI.go('data')`); await tick(400);
    expect(await p.ev(`document.getElementById('data-tab-storage').hidden`)).toBe(false);
    expect(await p.ev(`document.getElementById('set-layout').classList.contains('set-open')`)).toBe(true);
  });

  it('changes the weekly goal from the plan section', async () => {
    p.ev(`SETTINGS.open('plan')`); await tick(200);
    expect(await p.ev(`!!document.getElementById('set-weekly-goal')`)).toBe(true);
    p.ev(`SETTINGS.weeklyGoal('210')`);
    expect(await p.ev(`PROG.weeklyGoal()`)).toBe(210);
    expect(await p.ev(`document.getElementById('set-val-plan').textContent`)).toContain('210');
    p.ev(`SETTINGS.weeklyGoal('140')`);
  });

  it('keeps the old Backup links working (backup, storage, recover)', async () => {
    p.ev(`UI.go('data'); BACKUP_TABS.show('storage');`);
    expect(await p.ev(`document.querySelector('#data-tabs button.active').dataset.tab`)).toBe('storage');
    p.ev(`BACKUP_TABS.show('recover');`);
    expect(await p.ev(`document.querySelector('#data-tabs button.active').dataset.tab`)).toBe('recover');
  });
});
