// tests/router-history.test.js — the URL mirrors the screen, Back returns to the
// previous one, and a pasted #hash opens that screen. Before this, Back left the
// app entirely and a hash only worked for a short hard-coded list.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const tick = (ms = 350) => new Promise(r => setTimeout(r, ms));

describe('navigation history', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]', waitMs: 900 });
    /* Downloads renders from the chapter list, which a stubbed fetch never
       loads. The screen itself is not under test here. */
    p.ev(`window.ChapterData = window.ChapterData || {}
      Object.assign(window.ChapterData, {
        allFileRefs: () => [], chapterName: () => '', levels: () => [], files: () => [],
        levelName: () => '', chapterRefs: () => []
      });`);
  }, 120000);
  afterAll(() => p && p.close());

  it('writes the screen into the URL hash', async () => {
    p.ev(`if (S.quiz) S.quiz.active = false; UI.go('offline')`);
    await tick(200);
    expect(await p.ev(`location.hash`)).toBe('#offline');
    expect(await p.ev(`(document.querySelector('.view.on') || {}).id`)).toBe('view-offline');
  });

  it('Back returns to the screen you came from', async () => {
    p.ev(`UI.go('progress')`);
    await tick(200);
    p.ev(`UI.go('library')`);
    await tick(200);
    expect(await p.ev(`location.hash`)).toBe('#library');

    p.ev(`history.back()`);
    await tick(500);
    expect(await p.ev(`(document.querySelector('.view.on') || {}).id`)).toBe('view-progress');
    expect(await p.ev(`location.hash`)).toBe('#progress');
  });

  it('opens a screen typed or pasted as a hash', async () => {
    p.ev(`location.hash = '#offline'`);
    await tick(500);
    expect(await p.ev(`(document.querySelector('.view.on') || {}).id`)).toBe('view-offline');
  });

  it('accepts the short words people already bookmark', async () => {
    p.ev(`location.hash = '#chapters'`);
    await tick(500);
    expect(await p.ev(`(document.querySelector('.view.on') || {}).id`)).toBe('view-online');
  });

  it('ignores a hash that is not a screen', async () => {
    p.ev(`UI.go('home')`);
    await tick(200);
    p.ev(`location.hash = '#not-a-real-screen'`);
    await tick(400);
    expect(await p.ev(`(document.querySelector('.view.on') || {}).id`)).toBe('view-home');
  });
});
