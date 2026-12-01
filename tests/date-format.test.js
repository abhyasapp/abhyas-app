// tests/date-format.test.js — dates follow the app's language, not the phone's.
//
// 2.86 translated the words but left every date on the device locale, so a Nepali
// screen read "परीक्षण · ३ दिन बाँकी" beside 12/3/2026, and a printed revision sheet
// carried an English date. These three helpers are the only way a date reaches the
// screen, and the last test keeps it that way.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, it, expect } from 'vitest';
import { ROOT, loadGlobals } from './helpers/load-globals.js';
import { gaps } from '../tools/i18n-runtime-gaps.mjs';

const en = loadGlobals(['js/core/format.js']);
const ne = loadGlobals(['js/core/format.js'], { I18N: { lang: 'ne', t: (s) => s } });
const run = (ctx, expr) => vm.runInContext(expr, ctx);

const WHEN = new Date(Date.UTC(2026, 11, 1, 6, 30));

describe('fmtDate / fmtDateTime / fmtTime', () => {
  it('renders a Nepali date when the app is in Nepali', () => {
    const s = String(run(ne, 'fmtDate(new Date(Date.UTC(2026, 11, 1, 6, 30)))'));
    expect(s).toMatch(/२०२६/);
    expect(s).not.toMatch(/2026/);
  });
  it('renders a Nepali weekday and month in a long date', () => {
    const s = String(run(ne, "fmtDate(new Date(Date.UTC(2026, 11, 1, 6, 30)), {weekday:'long',year:'numeric',month:'long',day:'numeric'})"));
    expect(s).toMatch(/डिसेम्बर/);
  });
  it('keeps an English app in English', () => {
    const s = String(run(en, 'fmtDate(new Date(Date.UTC(2026, 11, 1, 6, 30)))'));
    expect(s).toMatch(/2026/);
  });
  it('accepts a stored timestamp as well as a Date', () => {
    en.__iso = WHEN.toISOString();
    const s = String(run(en, 'fmtDate(__iso)'));
    expect(s).toMatch(/2026/);
  });
  it('an unreadable value returns an empty string, never "Invalid Date"', () => {
    expect(String(run(en, "fmtDate('not a date')"))).toBe('');
    expect(String(run(en, "fmtDateTime(undefined)"))).toBe('');
  });
  it('formats a time without a date', () => {
    const s = String(run(en, 'fmtTime(new Date(Date.UTC(2026, 11, 1, 6, 30)))'));
    expect(s).not.toMatch(/2026/);
    expect(s.length).toBeGreaterThan(0);
  });
});

describe('no screen reaches for the device locale directly', () => {
  const skip = new Set(['js/core/format.js']);
  const files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== 'admin') walk(full); }
      else if (e.name.endsWith('.js')) files.push(path.relative(ROOT, full).replace(/\\/g, '/'));
    }
  })(path.join(ROOT, 'js'));

  it('every date goes through fmtDate / fmtDateTime / fmtTime', () => {
    const offenders = [];
    for (const f of files) {
      if (skip.has(f)) continue;
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      if (/\.toLocaleDateString\(|\.toLocaleString\(|\.toLocaleTimeString\(/.test(src)) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });
});

describe('runtime strings', () => {
  it('every T(…) key has a Nepali line, so a translated label cannot fall back to English', () => {
    const missing = gaps();
    expect([...missing.keys()]).toEqual([]);
  });
});
