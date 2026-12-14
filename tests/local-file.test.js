// Open a file: reads .json question files from this computer, or chapter files
// hosted with the app (question-bank/). Both go through the same loader.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const FILE_A = JSON.stringify({ chapter: 'Estimating', questions: [{ q: 'Q one', options: ['a', 'b'], correct: 0 }] });
const FILE_B = JSON.stringify({ chapter: 'Concrete', questions: [{ q: 'Q two', options: ['a', 'b'], correct: 1 }] });

const INDEX = {
  topics: [
    { subject: 'GK', chapter: 'Geography', chapter_id: 1, count: 108, file: 'exametix\\topics\\ch1__gk_geo_id1.json' },
    { subject: 'Technical', chapter: 'Concrete', chapter_id: 191, count: 836, file: 'exametix\\topics\\ch191__concrete_id191.json' }
  ]
};

describe('Open a file — computer source', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('has file and folder pickers and no chapter-tree picker', async () => {
    const out = await p.ev(`(() => ({
      bank: typeof LOC.openBank + '|' + typeof LOC.fillBank + '|' + !!document.getElementById('loc-bank-file'),
      dir: !!document.getElementById('loc-dir'),
      multi: !!(document.getElementById('loc-file') || {}).multiple
    }))()`);
    expect(out.bank).toBe('undefined|undefined|false');
    expect(out.dir).toBe(true);
    expect(out.multi).toBe(true);
  });

  it('loads one file', async () => {
    const out = await p.ev(`(async () => {
      S.localQs = null;
      const f = new File([${JSON.stringify(FILE_A)}], 'ch1.json', { type: 'application/json' });
      await LOC._load([f]);
      return {
        n: (S.localQs || []).length, label: LOC._label,
        pr: document.getElementById('loc-pr').disabled,
        info: document.getElementById('loc-info').textContent
      };
    })()`);
    expect(out.n).toBe(1);
    expect(out.label).toBe('Estimating');
    expect(out.pr).toBe(false);
    expect(out.info).toContain('1 question');
  });

  it('combines several files with unique question uids', async () => {
    const out = await p.ev(`(async () => {
      S.localQs = null;
      const a = new File([${JSON.stringify(FILE_A)}], 'ch1.json', { type: 'application/json' });
      const b = new File([${JSON.stringify(FILE_B)}], 'ch2.json', { type: 'application/json' });
      await LOC._load([a, b]);
      return {
        n: (S.localQs || []).length,
        label: LOC._label,
        unique: new Set((S.localQs || []).map(q => q.uid)).size,
        qs: (S.localQs || []).map(q => q.q)
      };
    })()`);
    expect(out.n).toBe(2);
    expect(out.label).toBe('Estimating + 1 more');
    expect(out.unique).toBe(2);
    expect(out.qs).toEqual(['Q one', 'Q two']);
  });

  it('skips a file that is not valid JSON and keeps the valid ones', async () => {
    const out = await p.ev(`(async () => {
      S.localQs = null;
      const good = new File([${JSON.stringify(FILE_B)}], 'ok.json', { type: 'application/json' });
      const bad = new File(['not json {'], 'bad.json', { type: 'application/json' });
      await LOC._load([bad, good]);
      return { n: (S.localQs || []).length, info: document.getElementById('loc-info').textContent };
    })()`);
    expect(out.n).toBe(1);
    expect(out.info).toContain('skipped');
  });

  it('ignores a non-json file', async () => {
    const out = await p.ev(`(async () => {
      S.localQs = null;
      document.getElementById('loc-pr').disabled = true;
      await LOC._load([new File(['hello'], 'notes.txt', { type: 'text/plain' })]);
      return { n: S.localQs && S.localQs.length, pr: document.getElementById('loc-pr').disabled };
    })()`);
    expect(out.n).toBeFalsy();
    expect(out.pr).toBe(true);
  });
});

describe('Open a file — hosted bank removed', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  it('keeps only the local file/folder source without #loc-repo-card', async () => {
    const out = await p.ev(`(() => ({
      repoCard: !!document.getElementById('loc-repo-card'),
      repoFile: !!document.getElementById('loc-repo-file'),
      loadIndex: typeof LOC.loadIndex,
      openRepo: typeof LOC.openRepo,
      tabLabel: (document.getElementById('offline-tab-btn-local') || {}).textContent || ''
    }))()`);
    expect(out.repoCard).toBe(false);
    expect(out.repoFile).toBe(false);
    expect(out.loadIndex).toBe('undefined');
    expect(out.openRepo).toBe('undefined');
    expect(out.tabLabel.trim()).toBe('Local files');
  });
});

