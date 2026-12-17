// tests/study-tabs.test.js — Slice 4: Chapters, Mixed practice, Full paper and
// Written are tabs of one Study screen. Old ids, hooks and deep links stay.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const tick = (ms = 250) => new Promise((r) => setTimeout(r, ms));

describe('Study holds its four tabs (user.html)', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]', waitMs: 900 }); }, 120000);
  afterAll(() => p && p.close());

  it('nests the old screens inside #view-online and keeps their ids', async () => {
    const out = await p.ev(`(() => {
      const host = document.getElementById('view-online');
      const ids = ['study-pane-online', 'view-psycho', 'view-subj-exam', 'study-pane-written', 'view-subj-list', 'view-subj-mine'];
      return {
        inside: ids.every(id => host.contains(document.getElementById(id))),
        panels: ids.every(id => document.getElementById(id).getAttribute('role') === 'tabpanel'),
        oldIds: ['chgrid', 'psy-levels', 'fp-tabs', 'subj-list-body', 'subj-mine-body'].map(id => !!document.getElementById(id)),
        heads: host.querySelectorAll('.pg-head').length
      };
    })()`);
    expect(out.inside).toBe(true);
    expect(out.panels).toBe(true);
    expect(out.oldIds).toEqual([true, true, true, true, true]);
    expect(out.heads).toBe(1);
  });

  it('shows only one Study pane and marks its tab active', async () => {
    await p.ev(`UI.go('psycho')`); await tick(300);
    const out = await p.ev(`({
      host: (document.querySelector('.view.on') || {}).id,
      cur: UI.cur,
      on: [...document.querySelectorAll('.study-pane.on')].map(e => e.id),
      tab: document.querySelector('#study-tabs button.active').dataset.tab,
      bottom: document.getElementById('bn-study').classList.contains('active'),
      hash: location.hash
    })`);
    expect(out.host).toBe('view-online');
    expect(out.cur).toBe('psycho');
    expect(out.on).toEqual(['view-psycho']);
    expect(out.tab).toBe('psycho');
    expect(out.bottom).toBe(true);
    expect(out.hash).toBe('#psycho');
  });

  it('switches pane from the Study tabs', async () => {
    await p.ev(`UI.go('online')`); await tick(200);
    await p.ev(`document.getElementById('study-tab-btn-subj-exam').click()`); await tick(300);
    let out = await p.ev(`({ cur: UI.cur, on: [...document.querySelectorAll('.study-pane.on')].map(e => e.id), tab: document.querySelector('#study-tabs button.active').dataset.tab })`);
    expect(out.cur).toBe('subj-exam');
    expect(out.on).toEqual(['view-subj-exam']);
    expect(out.tab).toBe('subj-exam');

    await p.ev(`document.getElementById('study-tab-btn-written').click()`); await tick(350);
    out = await p.ev(`({
      cur: UI.cur,
      on: [...document.querySelectorAll('.study-pane.on')].map(e => e.id),
      inner: [...document.querySelectorAll('.written-pane.on')].map(e => e.id),
      tab: document.querySelector('#study-tabs button.active').dataset.tab,
      wtab: document.querySelector('#written-tabs button.active').dataset.tab
    })`);
    expect(out.cur).toBe('subj-list');
    expect(out.on).toEqual(['study-pane-written']);
    expect(out.inner).toEqual(['view-subj-list']);
    expect(out.tab).toBe('written');
    expect(out.wtab).toBe('list');

    await p.ev(`document.getElementById('written-tab-btn-mine').click()`); await tick(300);
    out = await p.ev(`({ cur: UI.cur, inner: [...document.querySelectorAll('.written-pane.on')].map(e => e.id), wtab: document.querySelector('#written-tabs button.active').dataset.tab })`);
    expect(out.cur).toBe('subj-mine');
    expect(out.inner).toEqual(['view-subj-mine']);
    expect(out.wtab).toBe('mine');

    await p.ev(`document.getElementById('study-tab-btn-online').click()`); await tick(300);
    expect(await p.ev(`UI.cur`)).toBe('online');
    expect(await p.ev(`document.getElementById('study-pane-online').classList.contains('on')`)).toBe(true);
  });

  it('keeps old deep links working (#chapters, #subj-exam, #subj-mine, #subj-list)', async () => {
    await p.ev(`UI.go('home')`); await tick(150);
    p.ev(`location.hash = '#subj-mine'`); await tick(450);
    let out = await p.ev(`({ cur: UI.cur, host: (document.querySelector('.view.on') || {}).id, on: [...document.querySelectorAll('.study-pane.on')].map(e => e.id), inner: [...document.querySelectorAll('.written-pane.on')].map(e => e.id), tab: document.querySelector('#study-tabs button.active').dataset.tab })`);
    expect(out.cur).toBe('subj-mine');
    expect(out.host).toBe('view-online');
    expect(out.on).toEqual(['study-pane-written']);
    expect(out.inner).toEqual(['view-subj-mine']);
    expect(out.tab).toBe('written');

    p.ev(`location.hash = '#chapters'`); await tick(450);
    out = await p.ev(`({ cur: UI.cur, on: [...document.querySelectorAll('.study-pane.on')].map(e => e.id), tab: document.querySelector('#study-tabs button.active').dataset.tab })`);
    expect(out.cur).toBe('online');
    expect(out.on).toEqual(['study-pane-online']);
    expect(out.tab).toBe('online');

    p.ev(`location.hash = '#subj-exam/objective'`); await tick(450);
    out = await p.ev(`({ cur: UI.cur, host: (document.querySelector('.view.on') || {}).id, on: [...document.querySelectorAll('.study-pane.on')].map(e => e.id) })`);
    expect(out.cur).toBe('subj-exam');
    expect(out.host).toBe('view-online');
    expect(out.on).toEqual(['view-subj-exam']);
  });

  it('arrow keys move focus and the pane between Study tabs', async () => {
    await p.ev(`document.getElementById('app').classList.add('on'); UI.go('online')`); await tick(250);
    await p.ev(`(() => { const b = document.getElementById('study-tab-btn-online'); b.focus(); b.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); })()`);
    await tick(300);
    expect(await p.ev(`UI.cur`)).toBe('psycho');
    expect(await p.ev(`document.activeElement.id`)).toBe('study-tab-btn-psycho');
  });
});
