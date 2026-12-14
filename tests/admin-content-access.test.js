// tests/admin-content-access.test.js — regression coverage for:
//   1. Objective Q&A pack metadata & PDF payload encoding (objq.* + ABHYAS_JSON)
//   2. Subjective Q&A decimal marks, Group A–D headers, Qn# numbering, batch parser
//   3. Weekly test file extraction & health analyzer
//   4. Trial (limited) vs admin-verified Paid (unlimited) access gate
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { loadGlobals, ROOT } from './helpers/load-globals.js';

const memStore = new Map();
const mockStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => { memStore.set(k, String(v)); },
  removeItem: (k) => { memStore.delete(k); }
};

const g = loadGlobals(['js/data/subjective_chapters.js', 'js/core/qna.js', 'js/core/access.js'], {
  btoa: (s) => Buffer.from(s, 'latin1').toString('base64'),
  atob: (s) => Buffer.from(s, 'base64').toString('latin1'),
  TextEncoder,
  TextDecoder,
  localStorage: mockStorage
});

describe('objective Q&A metadata and payload encoding', () => {
  it('encodes and parses objq.<lv>.<ch>[.<topic>] separately from notes and subjective Q&As', () => {
    const id = g.objQnaChapterId('level7', 'concrete', 'Mix Design');
    expect(id).toBe('objq.level7.concrete.mix-design');
    expect(g.isObjQnaDoc({ chapterId: id })).toBe(true);
    expect(g.isAnyObjDoc({ chapterId: id })).toBe(true);
    expect(g.isAnyObjDoc({ chapterId: 'obj.level7.concrete.mix-design' })).toBe(true);
    expect(g.isObjNoteDoc({ chapterId: id })).toBe(false);
    expect(g.isQnaDoc({ chapterId: id })).toBe(false);
    expect(g.objQnaParse({ chapterId: id })).toEqual({ lv: 'level7', ch: 'concrete', topic: 'mix-design' });

    const rows = g.objQnaDocs([
      { id: 'op1', chapterId: id, title: 'Mix Design MCQs', description: '25Q · IS 10262', sortOrder: 5 },
      { id: 'on1', chapterId: 'obj.level7.concrete', title: 'Concrete Note', description: 'Summary', sortOrder: 2 }
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].qCount).toBe(25);
    expect(rows[0].kind).toBe('qna-pack');
  });

  it('round-trips UTF-8 JSON payloads embedded inside generated PDF bytes', () => {
    const sample = {
      kind: 'subj-qna',
      qn: 4,
      group: 'A',
      marks: 2.5,
      q: 'Bearing capacity of soil',
      answer: 'Use Terzaghi equation: q_u = cNc + γDfNq + 0.5γBNγ (मुख्य सूत्र)'
    };
    const encoded = g.abhyasEncodePayload(sample);
    const fakePdf = '%PDF-1.4\n/Keywords (' + encoded + ')\n%%EOF';
    const b64 = 'data:application/pdf;base64,' + Buffer.from(fakePdf, 'latin1').toString('base64');
    const out = g.abhyasExtractPayloadFromPdfBase64(b64);
    expect(out.ok).toBe(true);
    expect(out.data).toEqual(sample);
  });
});

describe('subjective Q&A decimal marks and group labels', () => {
  it('supports decimal marks (e.g. 2.5M) and maps Groups A–D', () => {
    const desc = g.qnaDescription(2.5, 'Short formula');
    expect(desc).toBe('2.5M · Short formula');
    expect(g.qnaMarksValue({ description: desc })).toBe(2.5);
    expect(g.qnaNoteText({ description: desc })).toBe('Short formula');
    expect(g.qnaGroupName('A')).toContain('Group A');
    expect(g.qnaGroupName('D')).toContain('Group D');
    expect(g.qnaGroupName('')).toBe('Other');
  });
});

describe('ACCESS_GATE trial vs verified paid enforcement', () => {
  const gate = g.ACCESS_GATE;

  function setUser(u) {
    g.S = u ? { user: u } : {};
    g.localStorage.removeItem(gate.LS_USAGE);
  }

  it('activates restrictions only for trial accounts, never for paid or logged-out states', () => {
    setUser(null);
    expect(gate.isTrial()).toBe(false);
    expect(gate.remainingMcq()).toBe(Infinity);
    expect(gate.canDownloadOffline()).toBe(true);
    expect(gate.canUseSprintDay(60)).toBe(true);

    setUser({ status: 'active', permanentAccess: true, access: { level: 'permanent', permanent: true } });
    expect(gate.isTrial()).toBe(false);
    expect(gate.isPaid()).toBe(true);
    expect(gate.remainingMcq()).toBe(Infinity);
    expect(gate.canOpenChapterSet('level7', 12)).toBe(true);
    expect(gate.canOpenStudyDoc('doc-99')).toBe(true);
    expect(gate.canDownloadOffline()).toBe(true);
    expect(gate.canUseSprintDay(45)).toBe(true);
  });

  it('enforces daily MCQ cap, chapter sets, study PDFs, sprint day 3, and offline block on trial', () => {
    setUser({ status: 'trial', isTrial: true, access: { level: 'trial', permanent: false } });
    expect(gate.isTrial()).toBe(true);
    expect(gate.remainingMcq()).toBe(gate.DAILY_MCQ_LIMIT);

    gate.recordMcq(18);
    expect(gate.remainingMcq()).toBe(gate.DAILY_MCQ_LIMIT - 18);
    gate.recordMcq(20);
    expect(gate.remainingMcq()).toBe(0);

    expect(gate.canOpenChapterSet('level7', 0)).toBe(true);
    expect(gate.canOpenChapterSet('level7', 1)).toBe(true);
    expect(gate.canOpenChapterSet('level7', 2)).toBe(false);

    expect(gate.canOpenStudyDoc('doc-a')).toBe(true);
    gate.recordStudyOpen('doc-a');
    expect(gate.canOpenStudyDoc('doc-b')).toBe(true);
    gate.recordStudyOpen('doc-b');
    /* Already-opened docs stay readable; a 3rd distinct doc is blocked */
    expect(gate.canOpenStudyDoc('doc-a')).toBe(true);
    expect(gate.canOpenStudyDoc('doc-c')).toBe(false);

    expect(gate.canDownloadOffline()).toBe(false);
    expect(gate.canUseSprintDay(1)).toBe(true);
    expect(gate.canUseSprintDay(3)).toBe(true);
    expect(gate.canUseSprintDay(4)).toBe(false);
  });
});

describe('student Groups A–D, Qn# numbering, and solved inline answers (user.html)', () => {
  let p;
  const fetchReply = () => 'window.ChapterData = window.ChapterData || [];';

  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply });
    const docs = [
      { id: 'sq1', chapterId: 'qna.geotech.soil-mechanics', title: 'Terzaghi assumptions', description: '10M · Shallow footing', sortOrder: 4, status: 'published' },
      { id: 'sq2', chapterId: 'qna.irrigationAndCo.hydraulics', title: 'Most economical section', description: '5M · Trapezoidal', sortOrder: 2, status: 'published' },
      { id: 'oq1', chapterId: 'objq.level7.geotech.soil-mechanics', title: 'Soil MCQs Set 1', description: '15Q · Important questions', sortOrder: 1, status: 'published' }
    ];
    p.ev(`STUDYDOCS.docs = ${JSON.stringify(docs)}; STUDYDOCS.loaded = true;`);
    p.ev('QNA.docs = STUDYDOCS.docs; QNA.loaded = true; QNA.render();');
    p.ev('if (window.OBJ_QNA) OBJ_QNA.render();');
  }, 120000);
  afterAll(() => p && p.close());

  it('separates subjective questions into Group A and Group B sections with Qn# badges and Solved answer action', () => {
    const text = p.ev('document.querySelector("#qna-body").textContent');
    expect(text).toContain('Group A');
    expect(text).toContain('Group B');
    expect(text).toContain('Qn 4.');
    expect(text).toContain('Qn 2.');
    expect(text).toContain('Solved answer');
  });

  it('keeps the Objective Notes shelf empty: uploaded objective Q&A packs are no longer listed', () => {
    const text = p.ev('document.querySelector("#obj-qna-body").textContent');
    expect(text).toContain('No objective notes yet');
    expect(text).not.toContain('Soil MCQs Set 1');
  });
});

describe('admin weekly test validator and subjective batch parser (admin.html)', () => {
  let p;
  const fetchReply = () => 'window.ChapterData = window.ChapterData || [];';

  beforeAll(async () => {
    p = await bootPage(ROOT, 'admin.html', { fetchReply });
  }, 120000);
  afterAll(() => p && p.close());

  it('validates weekly test JSON banks and detects duplicates / missing keys', () => {
    const out = p.ev(`(() => {
      const sample = WEEKLYSETS.sampleTemplate();
      const rep = WEEKLYSETS.analyzeBank(sample);
      const dup = WEEKLYSETS.analyzeBank([sample[0], Object.assign({}, sample[0], { correct: 99, explanation: '' })]);
      return { rep, dup };
    })()`);
    expect(out.rep.total).toBe(3);
    expect(out.rep.duplicates).toBe(0);
    expect(out.rep.missingKey).toBe(0);
    expect(out.dup.duplicates).toBe(1);
    expect(out.dup.missingKey).toBe(1);
    expect(out.dup.missingExpl).toBe(1);
  });

  it('parses both --- text blocks and JSON arrays for subjective solved Q&As', () => {
    const out = p.ev(`(() => {
      const txt = [
        'Qn 3 [10M] Topic: Bearing Capacity',
        'Q: Derive ultimate bearing capacity.',
        'Note: State assumptions clearly.',
        'Ans: Line 1',
        'Line 2',
        '---',
        'Qn 4 [2.5M]',
        'Q: Define void ratio.',
        'Ans: Volume of voids to volume of solids.'
      ].join('\\n');
      const a = QNA_ADMIN._parseBatchInput(txt, 1);
      const b = QNA_ADMIN._parseBatchInput(JSON.stringify([{ qn: 7, marks: 5, q: 'Quick sand', answer: 'i_cr = (G-1)/(1+e)' }]), 1);
      return { a, b };
    })()`);
    expect(out.a).toHaveLength(2);
    expect(out.a[0]).toMatchObject({ qn: 3, marks: 10, topic: 'Bearing Capacity', q: 'Derive ultimate bearing capacity.', note: 'State assumptions clearly.' });
    expect(out.a[0].answer).toContain('Line 1\nLine 2');
    expect(out.a[1]).toMatchObject({ qn: 4, marks: 2.5, q: 'Define void ratio.' });
    expect(out.b).toHaveLength(1);
    expect(out.b[0]).toMatchObject({ qn: 7, marks: 5, q: 'Quick sand', answer: 'i_cr = (G-1)/(1+e)' });
  });
});
