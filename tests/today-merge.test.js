// tests/today-merge.test.js — Slice 3: sprint (plan), weekly and daily/hourly
// now live inside Today as panes. Old ids, hooks and deep links stay.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const tick = (ms = 250) => new Promise((r) => setTimeout(r, ms));

describe('Today holds plan, daily and weekly (user.html)', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]', waitMs: 900 }); }, 120000);
  afterAll(() => p && p.close());

  it('nests the three old screens inside #view-home and keeps their ids', async () => {
    const out = await p.ev(`(() => {
      const home = document.getElementById('view-home');
      const ids = ['today-pane-home', 'view-sprint', 'view-weekly', 'view-subj-qotd'];
      return {
        inside: ids.every(id => home.contains(document.getElementById(id))),
        classes: ids.map(id => document.getElementById(id).className),
        oldTabs: ['sprint-tabs', 'daily-tabs', 'weekly-empty'].map(id => !!document.getElementById(id)),
        noBack: !document.querySelector('.sprint-back')
      };
    })()`);
    expect(out.inside).toBe(true);
    expect(out.classes.every(c => c.includes('today-pane'))).toBe(true);
    expect(out.oldTabs).toEqual([true, true, true]);
    expect(out.noBack).toBe(true);
  });

  it('shows only one Today pane at a time and marks its tab active', async () => {
    await p.ev(`UI.go('sprint')`); await tick(300);
    const out = await p.ev(`({
      host: (document.querySelector('.view.on') || {}).id,
      cur: UI.cur,
      on: [...document.querySelectorAll('.today-pane.on')].map(e => e.id),
      tab: document.querySelector('#today-tabs button.active').dataset.tab,
      bottom: document.getElementById('bn-home').classList.contains('active'),
      hash: location.hash
    })`);
    expect(out.host).toBe('view-home');
    expect(out.cur).toBe('sprint');
    expect(out.on).toEqual(['view-sprint']);
    expect(out.tab).toBe('plan');
    expect(out.bottom).toBe(true);
    expect(out.hash).toBe('#sprint');
  });

  it('switches pane from the Today tab buttons', async () => {
    await p.ev(`UI.go('home')`); await tick(200);
    await p.ev(`document.getElementById('today-tab-btn-daily').click()`); await tick(300);
    let out = await p.ev(`({ cur: UI.cur, on: [...document.querySelectorAll('.today-pane.on')].map(e => e.id), tab: document.querySelector('#today-tabs button.active').dataset.tab })`);
    expect(out.cur).toBe('subj-qotd');
    expect(out.on).toEqual(['view-subj-qotd']);
    expect(out.tab).toBe('daily');

    await p.ev(`document.getElementById('today-tab-btn-weekly').click()`); await tick(300);
    out = await p.ev(`({ cur: UI.cur, on: [...document.querySelectorAll('.today-pane.on')].map(e => e.id), tab: document.querySelector('#today-tabs button.active').dataset.tab })`);
    expect(out.cur).toBe('weekly');
    expect(out.on).toEqual(['view-weekly']);
    expect(out.tab).toBe('weekly');

    await p.ev(`document.getElementById('today-tab-btn-today').click()`); await tick(300);
    expect(await p.ev(`UI.cur`)).toBe('home');
    expect(await p.ev(`document.getElementById('today-pane-home').classList.contains('on')`)).toBe(true);
  });

  it('keeps old deep links working (#hourly, #sprint/coverage, #weekly)', async () => {
    p.ev(`UI.go('home')`); await tick(150);
    p.ev(`location.hash = '#hourly'`); await tick(450);
    let out = await p.ev(`({ cur: UI.cur, on: [...document.querySelectorAll('.today-pane.on')].map(e => e.id), daily: document.querySelector('#daily-tabs button.active').dataset.tab })`);
    expect(out.cur).toBe('subj-qotd');
    expect(out.on).toEqual(['view-subj-qotd']);
    expect(out.daily).toBe('hourly');

    p.ev(`location.hash = '#weekly'`); await tick(450);
    out = await p.ev(`({ cur: UI.cur, on: [...document.querySelectorAll('.today-pane.on')].map(e => e.id) })`);
    expect(out.cur).toBe('weekly');
    expect(out.on).toEqual(['view-weekly']);

    p.ev(`location.hash = '#sprint/coverage'`); await tick(450);
    out = await p.ev(`({ cur: UI.cur, on: [...document.querySelectorAll('.today-pane.on')].map(e => e.id) })`);
    expect(out.cur).toBe('sprint');
    expect(out.on).toEqual(['view-sprint']);
  });

  it('arrow keys move focus and the pane between Today tabs', async () => {
    await p.ev(`document.getElementById('app').classList.add('on'); UI.go('home')`); await tick(250);
    await p.ev(`(() => { const b = document.getElementById('today-tab-btn-today'); b.focus(); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); })()`);
    await tick(300);
    expect(await p.ev(`UI.cur`)).toBe('sprint');
    expect(await p.ev(`document.activeElement.id`)).toBe('today-tab-btn-plan');
  });
});
