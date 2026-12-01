// tests/backup-tabs.test.js — Backup is a tabbed page now, built from the same
// control as Progress, with one board at the top that says whether the work is safe.
//
// It was four collapsible sections: whichever one was shut hid the thing a
// student came for, and "where is my backup?" had five different answers in five
// different corners.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const wait = (ms) => new Promise(r => setTimeout(r, ms));

const visiblePanels = `Array.from(document.querySelectorAll('#view-data [role=tabpanel]')).filter(p => !p.hidden).map(p => p.id)`;

describe('Backup as tabs', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('shows four tabs and exactly one panel', async () => {
    await p.ev(`localStorage.removeItem('abhyas_data_tab'); UI.go('home'); UI.go('data'); BACKUP_TABS.show('backup');`);
    expect(await p.ev(`document.querySelectorAll('#data-tabs button[role=tab]').length`)).toBe(4);
    expect(await p.ev(visiblePanels)).toEqual(['data-tab-backup']);
    expect(await p.ev(`document.querySelector('#data-tabs button.active').dataset.tab`)).toBe('backup');
  });

  it('is one tab stop, and the arrow keys move inside it', async () => {
    expect(await p.ev(`[...document.querySelectorAll('#data-tabs button')].filter(b => b.tabIndex === 0).length`)).toBe(1);
    await p.ev(`const b = document.querySelector('#data-tabs button.active'); b.focus();
      b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));`);
    expect(await p.ev(`document.querySelector('#data-tabs button.active').dataset.tab`)).toBe('display');
    expect(await p.ev(visiblePanels)).toEqual(['data-tab-display']);
  });

  it('remembers the tab and names it in the address bar', async () => {
    await p.ev(`BACKUP_TABS.show('storage')`);
    expect(await p.ev(`localStorage.getItem('abhyas_data_tab')`)).toBe('storage');
    expect(await p.ev(`location.hash`)).toBe('#backup/storage');
    expect(await p.ev(visiblePanels)).toEqual(['data-tab-storage']);
  });

  it('opens the tab a link names', async () => {
    await p.ev(`UI.go('home')`);
    await wait(200);
    expect(await p.ev(`UI._viewForHash('#backup/recover')`)).toBe('data');
    expect(await p.ev(`UI.hashTab`)).toBe('recover');
    await p.ev(`UI.go('data')`);
    await wait(300);
    expect(await p.ev(`document.querySelector('#data-tabs button.active').dataset.tab`)).toBe('recover');
    expect(await p.ev(visiblePanels)).toEqual(['data-tab-recover']);
  });

  it('keeps the real cards reachable on every tab', async () => {
    expect(await p.ev(`!!document.getElementById('display-card-body')`)).toBe(true);
    expect(await p.ev(`!!document.getElementById('storage-card-body')`)).toBe(true);
    expect(await p.ev(`!!document.getElementById('recover-cloud')`)).toBe(true);
    expect(await p.ev(`!!document.getElementById('cloud-btn-row')`)).toBe(true);
  });
});

describe('Backup at a glance', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('sits above everything else on the Backup tab and names every group', async () => {
    await p.ev(`UI.go('data'); BACKUP_TABS.show('backup');`);
    expect(await p.ev(`document.querySelector('#data-tab-backup').firstElementChild.id`)).toBe('backup-overview');
    const html = await p.ev(`document.getElementById('backup-overview').innerHTML`);
    expect(html).toContain('Backup at a glance');
    expect(html).toContain('Progress and practice');
    expect(html).toContain('Notes, saved questions and the miss list');
    expect(html).toContain('Downloaded question files');
  });

  /* The states come from PSYNC.describe(), which the sync engine already keeps
     honest; here we only check the board says what it is given. */
  const withState = (state, text) => p.ev(`(() => {
    PSYNC.describe = () => ({ state: '${state}', text: ${JSON.stringify(text)} });
    window.BACKUP_OVERVIEW.render();
    return document.getElementById('backup-overview').innerHTML;
  })()`);

  it('says "In progress" while an upload is running, not "Backed up"', async () => {
    const html = await withState('syncing', 'Uploading\u2026');
    expect(html).toContain('In progress');
    expect(html).toContain('Working');
    expect(html).not.toContain('All safe');
  });

  it('says "Backed up" when the server has everything', async () => {
    const html = await withState('synced', 'Backed up. Your progress is safe.');
    expect(html).toContain('Backed up');
    expect(html).toContain('Your progress is safe');
  });

  it('never claims a cloud copy for data that lives only on this device', async () => {
    const html = await withState('local', 'Saved on this device.');
    expect(html).toContain('Only on this device until you connect Drive');
    expect(html).toContain('This device');
  });
});

describe('the sidebar leads with the run you left open', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('moves the item that continues it to the top of its group, with a chip', async () => {
    const out = await p.ev(`(() => {
      RESUME_UI.pending = () => 'Exam';
      NAV.renderSidebar();
      const sec = document.querySelector('#sb-nav .sb-sec[data-group="practice"]');
      const first = sec.querySelector('.sb-item').id;
      const chip = sec.querySelector('.sb-badge.busy');
      return { first: first, chip: chip ? chip.textContent : '' };
    })()`);
    expect(out.first).toBe('nav-psycho');   // Mixed practice, not its designed third place
    expect(out.chip).toBe('In progress');
  });

  it('marks a chapter run on Chapters without moving anything', async () => {
    const out = await p.ev(`(() => {
      RESUME_UI.pending = () => 'Practice';
      NAV.renderSidebar();
      const sec = document.querySelector('#sb-nav .sb-sec[data-group="practice"]');
      return { ids: [...sec.querySelectorAll('.sb-item')].map(b => b.id),
               chip: (document.getElementById('sb-progress-badge') || {}).textContent || '' };
    })()`);
    expect(out.ids.slice(0, 3)).toEqual(['nav-online', 'nav-sprint', 'nav-psycho']);
    expect(out.chip).toBe('In progress');
  });

  it('leaves the designed order alone when nothing is open', async () => {
    const out = await p.ev(`(() => {
      RESUME_UI.pending = () => '';
      NAV.renderSidebar();
      const sec = document.querySelector('#sb-nav .sb-sec[data-group="practice"]');
      return { ids: [...sec.querySelectorAll('.sb-item')].map(b => b.id), chip: sec.querySelector('.sb-badge.busy') };
    })()`);
    expect(out.ids).toEqual(['nav-online', 'nav-sprint', 'nav-psycho', 'nav-hourly', 'nav-weekly']);
    expect(out.chip).toBeFalsy();
  });
});
