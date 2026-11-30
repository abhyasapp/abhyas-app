// tests/progress-tabs.test.js — one streak number everywhere, and a Progress
// screen that remembers its tab and can be opened on one from a link.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

describe('Progress and Home', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  /* ── one streak ── */

  it('both cards show STREAK\'s number, not the count of study days', async () => {
    const res = await p.ev(`
      const iso = (n) => { const d = new Date(); d.setDate(d.getDate() - n);
        const p = v => String(v).padStart(2, '0');
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
      /* Today and yesterday are a 2-day streak; three more study days earlier
         in the month must not inflate it to five. */
      S.stk.days = [iso(0), iso(1), iso(6), iso(9), iso(12)];
      S.stk.last = iso(0);
      STREAK.renderBar();
      HOME_HERO.render();
      const tile = [...document.querySelectorAll('#home-hero .hh-stat')]
        .find(el => /streak/i.test(el.textContent));
      ({
        streak: STREAK.currentStreak(),
        studyDays: S.stk.days.length,
        hero: tile ? tile.textContent.replace(/\\s+/g, ' ').trim() : '',
        home: document.getElementById('stk-tag').textContent,
        progress: document.getElementById('stk-tag-2').textContent,
        /* The bar is the last seven days, so it shows three studied days
           (today, yesterday, six days ago) even though the streak is two. */
        progressDays: document.querySelectorAll('#sk-bar-2 .sk-d.done').length,
        homeDays: document.querySelectorAll('#sk-bar .sk-d.done').length
      })
    `);
    expect(res.streak).toBe(2);
    expect(res.hero).toContain('2');
    expect(res.hero).not.toContain(String(res.studyDays));
    expect(res.home).toBe('🔥 2 day streak');
    expect(res.progress).toBe('🔥 2 day streak');
    expect(res.progressDays).toBe(3);
    expect(res.homeDays).toBe(3);
  });

  it('keeping a streak alive updates both cards', async () => {
    const res = await p.ev(`
      STREAK.markToday();
      ({
        streak: STREAK.currentStreak(),
        progress: document.getElementById('stk-tag-2').textContent
      })
    `);
    expect(res.streak).toBeGreaterThanOrEqual(1);
    expect(res.progress).toBe('🔥 ' + res.streak + ' day streak');
  });

  /* ── remembered and linked tabs ── */

  it('comes back to the tab you chose last', async () => {
    await p.ev(`UI.go('progress')`);
    await wait(300);
    await p.ev(`PROG_TABS.show('coverage')`);
    await wait(60);

    const chosen = await p.ev(`({
      tab: PROG_TABS.current(),
      stored: localStorage.getItem('abhyas_prog_tab'),
      hash: location.hash,
      chapters: !document.getElementById('prog-tab-coverage').hidden,
      overview: document.getElementById('prog-tab-accuracy').hidden
    })`);
    expect(chosen.tab).toBe('coverage');
    expect(chosen.stored).toBe('coverage');
    expect(chosen.hash).toBe('#progress/coverage');
    expect(chosen.chapters).toBe(true);
    expect(chosen.overview).toBe(true);

    await p.ev(`UI.go('home')`);
    await wait(200);
    await p.ev(`UI.go('progress')`);
    await wait(300);

    const back = await p.ev(`({
      tab: PROG_TABS.current(),
      chapters: !document.getElementById('prog-tab-coverage').hidden
    })`);
    expect(back.tab).toBe('coverage');
    expect(back.chapters).toBe(true);
  });

  it('opens the tab a link names, and the next visit keeps it', async () => {
    await p.ev(`UI.go('home')`);
    await wait(200);

    const view = await p.ev(`UI._viewForHash('#progress/heatmap')`);
    expect(view).toBe('progress');
    expect(await p.ev(`UI.hashTab`)).toBe('heatmap');

    await p.ev(`UI.go('progress')`);
    await wait(300);
    expect(await p.ev(`PROG_TABS.current()`)).toBe('heatmap');
    expect(await p.ev(`document.getElementById('prog-tab-heatmap').hidden`)).toBe(false);

    await p.ev(`UI.go('home')`);
    await wait(200);
    await p.ev(`UI.go('progress')`);
    await wait(300);
    expect(await p.ev(`PROG_TABS.current()`)).toBe('heatmap');
  });

  it('ignores a tab name that does not exist', async () => {
    expect(await p.ev(`UI._viewForHash('#progress/nonsense')`)).toBe('progress');
    await p.ev(`UI.go('home')`);
    await wait(150);
    await p.ev(`UI.go('progress')`);
    await wait(300);
    expect(await p.ev(`PROG_TABS.current()`)).toBe('heatmap');
  });

  it('the Home teaser is a link to the accuracy tab', () => {
    const html = fs.readFileSync(path.join(ROOT, 'user.html'), 'utf8');
    expect(html).toContain('href="#progress/accuracy"');
  });

  /* ── the tab strip is keyboard-navigable ── */

  it('is one tab stop, and the arrow keys move between tabs', async () => {
    await p.ev(`UI.go('progress')`);
    await wait(300);
    await p.ev(`PROG_TABS.show('accuracy')`);
    await wait(60);

    const stops = await p.ev(`[...document.querySelectorAll('#prog-tabs button')]
      .filter(b => b.tabIndex === 0).map(b => b.dataset.tab)`);
    expect(stops).toEqual(['accuracy']);

    /* jsdom does not move focus to a button with tabindex=-1 (a real browser
       does), so this asserts the roving stop moves, which is what tells a
       keyboard user where they are; the ring itself needs a real browser. */
    const move = async (key) => {
      await p.ev(`document.querySelector('#prog-tabs button.active')
        .dispatchEvent(new KeyboardEvent('keydown', { key: '${key}', bubbles: true }))`);
      await wait(60);
      return p.ev(`({ tab: PROG_TABS.current(),
        stop: (document.querySelector('#prog-tabs button[tabindex="0"]') || {}).dataset?.tab })`);
    };

    expect(await move('ArrowRight')).toEqual({ tab: 'heatmap', stop: 'heatmap' });
    expect(await move('ArrowRight')).toEqual({ tab: 'coverage', stop: 'coverage' });
    /* Wraps, like every other tablist. */
    expect((await move('ArrowRight')).tab).toBe('accuracy');
    expect((await move('ArrowLeft')).tab).toBe('coverage');
    expect((await move('Home')).tab).toBe('accuracy');
    expect((await move('End')).tab).toBe('coverage');

    const stopsAfter = await p.ev(`[...document.querySelectorAll('#prog-tabs button')]
      .filter(b => b.tabIndex === 0).map(b => b.dataset.tab)`);
    expect(stopsAfter).toEqual(['coverage']);
  });

  /* ── an account with no history ── */

  it('hides four zeros behind one card that says how to start', async () => {
    const res = await p.ev(`
      const keepProg = S.prog, keepDays = S.stk.days;
      S.prog = { total: 0, correct: 0, sessions: [], bestRun: 0 };
      PROG.render();
      const out = {
        stats: getComputedStyle(document.getElementById('prog-stats')).display,
        card: document.getElementById('predict-card-2').textContent.replace(/\\s+/g, ' ').trim(),
        cta: document.querySelector('#predict-card-2 [data-on-click]')
          .getAttribute('data-on-click')
      };
      S.prog = { ...keepProg, total: 5, correct: 3 }; PROG.render();
      out.statsBack = getComputedStyle(document.getElementById('prog-stats')).display;
      S.prog = keepProg; S.stk.days = keepDays; PROG.render();
      out
    `);
    expect(res.stats).toBe('none');
    expect(res.card).toContain('Start with one chapter');
    expect(res.card).not.toContain('Predicted Exam Score');
    expect(res.cta).toBe("UI.go('online')");
    expect(res.statsBack).not.toBe('none');
  });
});

describe('each screen is its own screen', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  /* #view-home{display:flex} outranks .view{display:none}, so a bare id rule
     left the whole dashboard stacked above Progress, Sprint and Settings. */
  it('does not leave Home laid out underneath the other screens', async () => {
    await p.ev(`UI.go('home')`);
    await wait(300);
    expect(await p.ev(`getComputedStyle(document.getElementById('view-home')).display`)).toBe('flex');

    await p.ev(`UI.go('progress')`);
    await wait(300);
    const away = await p.ev(`({
      display: getComputedStyle(document.getElementById('view-home')).display,
      height: document.getElementById('view-home').getBoundingClientRect().height
    })`);
    expect(away.display).toBe('none');
    expect(away.height).toBe(0);
  });
});

describe('the streak strip describes itself', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
  }, 120000);
  afterAll(() => p && p.close());

  it('names the studied days and the streak instead of seven letters', async () => {
    const res = await p.ev(`
      const iso = (n) => { const d = new Date(); d.setDate(d.getDate() - n);
        const p = v => String(v).padStart(2, '0');
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()); };
      S.stk.days = [iso(0), iso(1)];
      STREAK.renderBar();
      const bar = document.getElementById('sk-bar-2');
      ({ role: bar.getAttribute('role'), label: bar.getAttribute('aria-label') })
    `);
    expect(res.role).toBe('img');
    expect(res.label).toContain('2 of the last 7 days studied');
    expect(res.label).toContain('2 day streak');
  });
});
