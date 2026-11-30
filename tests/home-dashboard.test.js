// Home's dashboard invariants: the sparse/new flags the layout depends on, the
// single progress surface in the rail, and one primary action on the screen.
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { describe, it, expect } from 'vitest';
import { ROOT, loadGlobals } from './helpers/load-globals.js';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const esc = (s) => String(s == null ? '' : s)
  .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const SHELL = (main) =>
  '<div class="home-dash"><div class="home-main">' + main + '</div><aside class="home-rail"></aside></div>';

/* A DOM of its own, so the test never depends on the runner's globals. */
function dom(html) {
  return new JSDOM('<!doctype html><html><body>' + html + '</body></html>').window.document;
}

function load(html, state) {
  const doc = dom(html);
  const g = loadGlobals(['js/features/home.js'], {
    document: doc,
    esc,
    I18N: { t: (s) => s },
    S: state,
  });
  return { HOME: g.HOME, doc };
}

const EMPTY = '<section class="card home-start" id="home-start" hidden></section>' +
  '<div class="home-duo"></div>' +
  '<section class="card home-jump" aria-labelledby="home-jump-h"></section>';

const WITH_CARD = '<div class="home-duo"><div id="exam-mode-slot"><section class="card"><h3>Exam</h3></section></div></div>' +
  '<section class="card home-jump"></section>';

describe('home dashboard flags', () => {
  it('marks a new account sparse and shows the two-step setup card', () => {
    const { HOME, doc } = load(SHELL(EMPTY), { prog: { sessions: [] }, cov: {} });
    HOME._markSparse();
    const dash = doc.querySelector('.home-dash');
    expect(dash.classList.contains('is-sparse')).toBe(true);
    expect(dash.classList.contains('is-new')).toBe(true);
    expect(doc.getElementById('home-start').hidden).toBe(false);
  });

  it('clears sparse as soon as a card arrives in a slot', () => {
    const { HOME, doc } = load(SHELL(WITH_CARD), { prog: { sessions: [] }, cov: {} });
    HOME._markSparse();
    expect(doc.querySelector('.home-dash').classList.contains('is-sparse')).toBe(false);
  });

  it('stops calling an account new after the first session', () => {
    const { HOME, doc } = load(SHELL(EMPTY), { prog: { sessions: [{ at: Date.now(), fid: 'L7-1' }] }, cov: {} });
    HOME._markSparse();
    expect(doc.querySelector('.home-dash').classList.contains('is-new')).toBe(false);
    expect(doc.getElementById('home-start').hidden).toBe(true);
  });

  it('counts an opened chapter as history even before a session is saved', () => {
    const { HOME, doc } = load(SHELL(EMPTY), { prog: { sessions: [] }, cov: { 'L7-1': { a: 3 } } });
    HOME._markSparse();
    expect(doc.querySelector('.home-dash').classList.contains('is-new')).toBe(false);
  });
});

describe('home progress teaser', () => {
  it('shows accuracy, questions answered and the last seven days', () => {
    const doc = dom('<div id="home-teaser-body"></div>');
    const weekAgo = Date.now() - 8 * 86400000;
    const g = loadGlobals(['js/features/home.js'], {
      document: doc,
      esc,
      I18N: { t: (s) => s },
      S: { prog: { total: 184, correct: 132, sessions: [{ at: Date.now() }, { at: weekAgo }] }, cov: {} },
    });
    g.HOME.renderTeaser();
    const text = doc.getElementById('home-teaser-body').textContent;
    expect(text).toContain('72%');
    expect(text).toContain('184');
    expect(text).toContain('sessions this week');
  });
});

describe('home has one next action', () => {
  const html = read('user.html');
  const hero = read('js/features/home-hero.js');
  const homeUi = read('js/features/home-ui.js');

  it('the hero renders the next action from NEXTUP', () => {
    expect(hero).toContain('NEXTUP.pick');
    expect(hero).toContain('next.cta');
    expect(hero).toContain('hh-cta');
  });

  it('the old second continue card is gone', () => {
    expect(html).not.toContain('id="nextup-slot"');
    expect(homeUi).not.toMatch(/NEXTUP\.render/);
  });

  it('the rail carries one progress surface, not four', () => {
    const home = html.slice(html.indexOf('id="view-home"'), html.indexOf('id="view-sprint"'));
    expect(home).toContain('home-teaser');
    for (const id of ['forecast-slot', 'badges-strip', 'weekly-board-slot', 'digest-slot']) {
      expect(home).not.toContain('id="' + id + '"');
    }
    expect(home).not.toContain('id="home-detail"');
  });

  it('the doorway card is a heading level below the hero', () => {
    expect(html).toMatch(/<h2 id="home-jump-h">/);
  });

  it('only lays Home out while it is the visible screen', () => {
    /* An id rule beats .view{display:none}, so a bare #view-home left the whole
       dashboard above Progress, Sprint and Settings. */
    const css = read('css/app.css');
    expect(css).not.toMatch(/#view-home\s*\{[^}]*display:/);
    expect(css).toContain('#view-home.on{display:flex');
  });
});
