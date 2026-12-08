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

describe('Open a file — hosted question bank', () => {
  let p;
  beforeAll(async () => { p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' }); }, 120000);
  afterAll(() => p && p.close());

  const mock = `(() => {
    const files = {
      'question-bank/index.json': ${JSON.stringify(INDEX)},
      'question-bank/ch1__gk_geo_id1.json': ${JSON.stringify({ chapter: 'Geography', questions: [{ q: 'Q geo', options: ['a', 'b'], correct: 0 }] })}
    };
    window.fetch = async (url) => {
      const key = String(url).split('?')[0];
      return files[key]
        ? { ok: true, json: async () => files[key] }
        : { ok: false, status: 404, json: async () => ({}) };
    };
  })()`;

  it('lists hosted chapters grouped by subject and searches them', async () => {
    const out = await p.ev(`(async () => {
      ${mock};
      LOC._topics = null;
      await LOC.loadIndex();
      const groups = [...document.querySelectorAll('#loc-repo-file optgroup')].map(g => g.label);
      const all = [...document.querySelectorAll('#loc-repo-file option')].map(o => o.textContent);
      LOC.fillFiles('concrete');
      const only = [...document.querySelectorAll('#loc-repo-file option')].map(o => o.textContent);
      LOC.fillFiles('');
      return { groups, all, only };
    })()`);
    expect(out.groups).toEqual(['GK', 'Technical']);
    expect(out.all).toContain('Geography — 108 q');
    expect(out.only).toContain('Concrete — 836 q');
    expect(out.only).not.toContain('Geography — 108 q');
  });

  it('fetches the chosen chapter by its flat file name and loads it', async () => {
    const out = await p.ev(`(async () => {
      ${mock};
      LOC._topics = null;
      S.localQs = null;
      document.getElementById('loc-repo-file').value = '';
      await LOC.loadIndex();
      document.getElementById('loc-repo-file').value = '1';
      await LOC.openRepo();
      return {
        n: (S.localQs || []).length,
        label: LOC._label,
        info: document.getElementById('loc-info').textContent,
        pr: document.getElementById('loc-pr').disabled
      };
    })()`);
    expect(out.n).toBe(1);
    expect(out.label).toBe('Geography');
    expect(out.info).toContain('1 question');
    expect(out.pr).toBe(false);
  });

  it('with nothing chosen it fetches nothing', async () => {
    const out = await p.ev(`(async () => {
      ${mock};
      LOC._topics = null;
      await LOC.loadIndex();
      document.getElementById('loc-repo-file').value = '';
      const before = (S.localQs || []).length;
      await LOC.openRepo();
      return { before, after: (S.localQs || []).length };
    })()`);
    expect(out.after).toBe(out.before);
  });

  it('keeps the chosen chapter while the search changes, and says when nothing matches', async () => {
    const out = await p.ev(`(async () => {
      ${mock};
      LOC._topics = null;
      await LOC.loadIndex();
      const sel = document.getElementById('loc-repo-file');
      sel.value = '191';
      LOC.fillFiles('concrete');
      const kept = sel.value;
      const title = sel.title;
      LOC.fillFiles('zzz-nothing-matches');
      const empty = [...sel.options].map(o => o.textContent);
      const dropped = sel.value;
      LOC.fillFiles('');
      return { kept, title, empty, dropped, back: sel.value };
    })()`);
    expect(out.kept).toBe('191');
    expect(out.title).toContain('Concrete');
    expect(out.empty.join(' ')).toContain('No chapter matches');
    expect(out.dropped).toBe('');
  });
});
