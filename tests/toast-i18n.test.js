// tests/toast-i18n.test.js — the messages a student sees, in their language.
//
// check-i18n only reads data-i18n attributes and literal T() calls in three
// files, so a toast('…') anywhere else can ship in English and nothing notices.
// Two guarantees here: every message this release wrapped has a Nepali line, and
// the number of messages still unwrapped can only go down.
import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { ROOT } from './helpers/load-globals.js';
import { untranslatedToasts, baseline } from '../tools/check-toasts.mjs';
import { dictionaryKeys } from '../tools/check-i18n.mjs';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

describe('wrapped messages have a Nepali line', () => {
  const files = [
    'js/features/data.js',
    'js/features/review.js',
    'js/features/export-notes.js',
    'js/features/settings-ui.js',
    'js/features/quiz-engine.js',
    'js/features/weekly.js',
    'js/features/wrong-bank-ui.js',
    'js/features/today-plan.js',
    'js/features/cache.js',
    'js/features/cloud-drive.js',
    'js/features/timetable.js',
    'js/features/print-q.js',
    'js/features/subj-exam.js',
    'js/features/hourly.js'
  ];
  const have = dictionaryKeys();
  const literal = /\b(?:QUIZ_T|WEEKLY_T|WRONGBY_T|PLAN_T|DATA_T|REV_T|CACHE_T|DRIVE_T|TT_T|PRINT_T|SUBJEX_T|HOURLY_T|T)\(\s*'((?:\\.|[^'\\])*)'/g;

  for (const file of files) {
    it(file, () => {
      const src = read(file);
      /* Source may spell a character as \u2019 or as itself; the dictionary holds the
         character, so decode before comparing. */
      const keys = [...src.matchAll(literal)].map(m => m[1]
        .replace(/\\u([0-9a-fA-F]{4})/g, (x, h) => String.fromCharCode(parseInt(h, 16)))
        .replace(/\\'/g, "'"));
      expect(keys.length).toBeGreaterThan(0);
      const missing = keys.filter(k => !have.has(k));
      expect(missing).toEqual([]);
    });
  }
});

describe('the untranslated backlog', () => {
  it('never grows: wrap a new message in T(…) instead', () => {
    const found = untranslatedToasts();
    expect(baseline()).not.toBeNull();
    expect(found.length).toBeLessThanOrEqual(baseline());
  });
  it('is measured from the student app, not the admin console', () => {
    expect(untranslatedToasts().every(f => !f.file.startsWith('js/admin/'))).toBe(true);
  });
});
