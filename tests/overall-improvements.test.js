// tests/overall-improvements.test.js — end-to-end regression checks for the v3.11
// cohesive upgrade across student, index, and admin surfaces.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const fetchReply = () => 'window.ChapterData = window.ChapterData || [];';

describe('static reliability & bundle trims', () => {
  it('eliminates native confirm() and window.open() across modified feature modules', () => {
    const files = [
      'js/features/data.js',
      'js/features/today-plan.js',
      'js/features/pdf-viewer.js',
      'js/features/submissions.js',
      'js/admin/features/subjective-pdf.js',
      'js/features/print-q.js'
    ];
    for (const f of files) {
      const src = read(f);
      expect(src, `${f} should not call native confirm()`).not.toMatch(/(?:^|[^\w.])(?:window\.)?confirm\s*\(/);
      expect(src, `${f} should not call window.open()`).not.toMatch(/\bwindow\.open\s*\(/);
    }
  });

  it('keeps Admin CSS external in css/admin.css and trims What\'s new to 2.97+', () => {
    const adminHtml = read('admin.html');
    const adminCss = read('css/admin.css');
    expect(adminHtml).toContain('<link rel="stylesheet" href="css/admin.css">');
    expect(adminHtml).not.toMatch(/<style[^>]*>[\s\S]{500,}<\/style>/);
    expect(adminCss).toContain('.sd-count');
    expect(adminCss).toContain('.verify-paid-btn');

    const wn = read('js/features/whats-new.js');
    expect(wn).toContain("version: '3.11'");
    expect(wn).toContain("version: '2.97'");
    expect(wn).not.toContain("version: '2.96'");
    expect(wn).not.toContain("version: '2.50'");
  });

  it('explains Trial (Limited) vs admin-verified Paid access clearly on index.html', () => {
    const idxHtml = read('index.html');
    expect(idxHtml).toContain('30 MCQs/day');
    expect(idxHtml).toContain('2 sets/chapter');
    expect(idxHtml).toContain('Sprint Days 1–3');
    expect(idxHtml).toContain('pay-back-trial');
  });
});

describe('index.html ?pay=1 deep-link routing for trial users', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'index.html?pay=1', {
      fetchReply: () => ({
        success: true,
        paymentAmount: 100,
        token: 'tok_trial_123',
        username: 'trial_student',
        status: 'trial',
        isTrial: true,
        permanentAccess: false,
        access: { level: 'trial', permanent: false, trialExpiresAt: Date.now() + 3600000 }
      })
    });
  }, 120000);
  afterAll(() => p && p.close());

  it('routes a signed-in trial user to the payment form with a Back to trial button', async () => {
    await p.ev(`
      document.getElementById('in-user').value = 'trial_student';
      document.getElementById('in-pass').value = 'password123';
      document.getElementById('btn-login').click();
    `);
    await new Promise((r) => setTimeout(r, 150));
    const payPanelVisible = await p.ev(`document.getElementById('form-payment').style.display !== 'none'`);
    const backBtnVisible = await p.ev(`document.getElementById('pay-back-trial').style.display !== 'none'`);
    expect(payPanelVisible).toBe(true);
    expect(backBtnVisible).toBe(true);
  });
});

describe('student MCQ previews, weekly missed drills, and chapter streaks (user.html)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply });
  }, 120000);
  afterAll(() => p && p.close());

  it('renders inline MCQ pack previews and answer reveals in Study library while separating #obj-qna-body', async () => {
    const samplePackQs = [
      { q: 'Slump for lightly reinforced slab?', options: ['10 mm', '25–50 mm', '120 mm', '180 mm'], correct: 1, explanation: 'IS 456 recommends 25–50 mm for lightly reinforced sections.' },
      { q: 'Initial setting time of OPC is?', options: ['30 min', '60 min', '10 hr', '24 hr'], correct: 0, explanation: 'Minimum 30 minutes per IS 269.' }
    ];
    await p.ev(`
      S.user = { username: 'paid_user', status: 'active', permanentAccess: true, access: { level: 'permanent', permanent: true } };
      STUDYDOCS.docs = [
        { id: 'pack1', chapterId: 'objq.level7.concrete.workability', title: 'Workability & Slump Pack', description: '2Q · IS 456 Basics', sortOrder: 1, status: 'published' },
        { id: 'note1', chapterId: 'obj.level7.concrete', title: 'Concrete Note', description: 'Summary', sortOrder: 2, status: 'published' }
      ];
      STUDYDOCS.loaded = true;
      OBJ_QNA._packCache = OBJ_QNA._packCache || {};
      OBJ_QNA._packCache['pack1'] = ${JSON.stringify(samplePackQs)};
      STUDYDOCS.setCat('objq');
    `);
    await new Promise((r) => setTimeout(r, 80));

    const sdHtml = await p.ev(`document.getElementById('studydocs-body').innerHTML`);
    expect(sdHtml).toContain('Workability &amp; Slump Pack');
    expect(sdHtml).toContain('Preview MCQs');

    await p.ev(`OBJ_QNA.togglePackPreview('pack1')`);
    await new Promise((r) => setTimeout(r, 80));
    let prevText = await p.ev(`document.getElementById('studydocs-body').textContent`);
    expect(prevText).toContain('Slump for lightly reinforced slab?');
    expect(prevText).not.toContain('IS 456 recommends 25–50 mm');

    await p.ev(`OBJ_QNA.togglePackAnswer('pack1', 0)`);
    await new Promise((r) => setTimeout(r, 80));
    prevText = await p.ev(`document.getElementById('studydocs-body').textContent`);
    expect(prevText).toContain('IS 456 recommends 25–50 mm');

    await p.ev(`OBJ_QNA.practisePackFrom('pack1', 1, 'flashcard')`);
    expect(await p.ev(`S.quiz.qs[0].q`)).toBe('Initial setting time of OPC is?');
    expect(await p.ev(`S.quiz.qs.length`)).toBe(2);

    await p.ev(`OBJ_QNA.render()`);
    await new Promise((r) => setTimeout(r, 80));
    const oqText = await p.ev(`document.getElementById('obj-qna-body').textContent`);
    expect(oqText).toContain('Concrete Note');
    expect(oqText).not.toContain('Workability & Slump Pack');
  });

  it('offers Drill N missed on weekly home cards and inside flashcard weekly review (with live fallback)', async () => {
    const wkQs = [
      { uid: 'wk1', q: 'First Q', options: ['A', 'B', 'C', 'D'], correct: 0, explanation: 'Exp A' },
      { uid: 'wk2', q: 'Second Q', options: ['A', 'B', 'C', 'D'], correct: 1, explanation: 'Exp B' },
      { uid: 'wk3', q: 'Third Q', options: ['A', 'B', 'C', 'D'], correct: 2, explanation: 'Exp C' }
    ];
    await p.ev(`
      S.user = { username: 'paid_user', status: 'active', permanentAccess: true, access: { level: 'permanent', permanent: true } };
      WEEKLY.sets = [{ id: 'wk_test_1', title: 'Mock Set 1', released: true, fileId: 'f_wk1' }];
      WEEKLY.attempts = { wk_test_1: { weeklyId: 'wk_test_1', answers: [0, 0, null], total: 3, correct: 1, skipped: 1, pct: 33, at: Date.now() } };
      WEEKLY._savePaper('wk_test_1', ${JSON.stringify(wkQs)}, [0, 0, null]);
      WEEKLY._renderHomeCard();
    `);
    await new Promise((r) => setTimeout(r, 80));

    const homeCardHtml = await p.ev(`document.getElementById('weekly-sets-card').innerHTML`);
    expect(homeCardHtml).toContain('wk-card-row');
    expect(homeCardHtml).toContain('wk-missed-btn');
    expect(homeCardHtml).toContain('Drill 2 missed');

    /* Start weekly review flashcard mode WITHOUT relying on saved paper to test fallback too */
    await p.ev(`
      S.quiz = {
        qs: ${JSON.stringify(wkQs)},
        ans: [0, 0, null],
        mode: 'flashcard',
        idx: 0,
        active: true,
        reviewOnly: true,
        scope: { weeklyId: 'wk_unsaved', weeklyReviewMode: true },
        skipped: new Set(),
        shown: new Set()
      };
      document.getElementById('quiz-wrap').style.display = '';
      document.getElementById('fc-wrap').style.display = '';
      QUIZ._renderFlashcard();
    `);
    const fcBtnText = await p.ev(`document.getElementById('fc-wk-missed').textContent`);
    expect(fcBtnText).toContain('Drill 2 missed');

    await p.ev(`QUIZ.practiceWeeklyMissed()`);
    expect(await p.ev(`S.quiz.qs.length`)).toBe(2);
    expect(await p.ev(`S.quiz.ch`)).toContain('Practice missed');
    expect(await p.ev(`S.quiz.reviewOnly`)).toBe(false);
  });

  it('computes chapter streaks and quick filters independently of mastery tabs', async () => {
    const now = Date.now();
    const dayMs = 86400000;
    await p.ev(`
      window.ChapterData = {
        chapters(){ return { soil: 'Soil Mechanics', concrete: 'Concrete Tech', steel: 'Steel Structures' }; },
        chapterFileRefs(lv, ch){ return [{ fid: 'f_' + ch, key: 'k_' + ch, lv, ch, book: 'B', subtopic: ch }]; },
        allFileRefs(){ return ['soil', 'concrete', 'steel'].map(ch => ({ fid: 'f_' + ch, key: 'k_' + ch, lv: 'level7', ch, book: 'B', subtopic: ch })); },
        chapterName(lv, ch){ return ch; }
      };
      S.cov = { f_soil: { p: '11111' }, f_concrete: { p: '112' }, f_steel: {} };
      S.fcount = { f_soil: 5, f_concrete: 5, f_steel: 5 };
      S.wr = [{ uid: 'f_concrete_1', fid: 'f_concrete', lv: 'level7', ch: 'concrete', q: 'Q', options: ['A','B'], correct: 0 }];
      if (typeof WRONGBY !== 'undefined') WRONGBY._refs = null;
      S.prog = {
        sessions: [
          { lv: 'level7', ch: 'soil', fid: 'f_soil', at: ${now} },
          { lv: 'level7', ch: 'soil', fid: 'f_soil', at: ${now - dayMs} },
          { lv: 'level7', ch: 'soil', fid: 'f_soil', at: ${now - 2 * dayMs} }
        ]
      };
      CH_GRID.lv = 'level7';
      CH_GRID.mf = 'all';
      CH_GRID.qf = '';
      CH_GRID.q = '';
      CH_GRID.render();
    `);
    await new Promise(r => setTimeout(r, 80));

    const mfCount = await p.ev(`document.querySelectorAll('#chgrid .chg-mf').length`);
    const qfCount = await p.ev(`document.querySelectorAll('#chgrid .chg-qf').length`);
    expect(mfCount).toBe(4);
    expect(qfCount).toBe(2);

    const soilMeta = await p.ev(`[...document.querySelectorAll('#chgrid .chg-card')].find(c => c.textContent.includes('Soil Mechanics')).querySelector('.chg-meta').textContent`);
    expect(soilMeta).toContain('3d streak');

    await p.ev(`CH_GRID.toggleQuickFilter('missed')`);
    await new Promise(r => setTimeout(r, 80));
    let names = await p.ev(`[...document.querySelectorAll('#chgrid .chg-card .chg-name')].map(n => n.textContent.trim())`);
    expect(names).toEqual(['Concrete Tech']);

    await p.ev(`CH_GRID.toggleQuickFilter('streak')`);
    await new Promise(r => setTimeout(r, 80));
    names = await p.ev(`[...document.querySelectorAll('#chgrid .chg-card .chg-name')].map(n => n.textContent.trim())`);
    expect(names).toEqual(['Soil Mechanics']);
  });

  it('includes the in-viewer discard bar in PDFVIEW instead of browser confirm()', async () => {
    await p.ev(`
      PDFVIEW.open({ title: 'Discard Test', base64: btoa('%PDF-1.4\\n%%EOF') });
    `);
    const hasBar = await p.ev(`!!document.querySelector('.pdfv .pdfv-discard [data-a="discardyes"]')`);
    expect(hasBar).toBe(true);
    await p.ev(`PDFVIEW.close()`);
  });
});

describe('admin StudyDocs filters and 1-click Paid verify (admin.html)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'admin.html', { fetchReply });
  }, 120000);
  afterAll(() => p && p.close());

  it('filters subjective and objective docs by keyword, type, level, and visibility', async () => {
    await p.ev(`
      ADMIN._perms = { role: 'owner', features: {} };
      STUDYDOCS.list = [
        { id: 'd1', title: 'RCC Design Notes', category: 'notes', chapterId: '', description: 'Slab formulas', status: 'published', sizeBytes: 1024, uploadedAt: Date.now() },
        { id: 'd2', title: 'Bridge Past Paper', category: 'past-paper', chapterId: '', description: '2080 set', status: 'hidden', sizeBytes: 2048, uploadedAt: Date.now() },
        { id: 'd3', title: 'GK Nepal Rivers MCQs', category: 'notes', chapterId: 'objq.gk.geography', description: '20Q · Rivers', status: 'published', sizeBytes: 1024, uploadedAt: Date.now() },
        { id: 'd4', title: 'Soil Compaction Note', category: 'notes', chapterId: 'obj.level7.geotech', description: 'Proctor curves', status: 'hidden', sizeBytes: 1024, uploadedAt: Date.now() }
      ];
      STUDYDOCS.loaded = true;
      STUDYDOCS.setTab('subjective');
    `);
    expect(await p.ev(`document.querySelectorAll('#studydocs-list .row').length`)).toBe(2);

    await p.ev(`STUDYDOCS.setFilter('vis', 'hidden')`);
    expect(await p.ev(`document.querySelectorAll('#studydocs-list .row').length`)).toBe(1);
    expect(await p.ev(`document.getElementById('sd-result-count').textContent`)).toBe('1 of 2');

    await p.ev(`STUDYDOCS.clearFilters()`);
    await p.ev(`STUDYDOCS.setTab('objective')`);
    expect(await p.ev(`document.querySelectorAll('#studydocs-list .row').length`)).toBe(2);

    await p.ev(`STUDYDOCS.setFilter('type', 'objq')`);
    expect(await p.ev(`document.querySelectorAll('#studydocs-list .row').length`)).toBe(1);
    expect(await p.ev(`document.getElementById('studydocs-list').textContent`)).toContain('GK Nepal Rivers MCQs');

    await p.ev(`STUDYDOCS.setFilter('level', 'level7')`);
    expect(await p.ev(`document.getElementById('studydocs-list').textContent`)).toContain('Reset filters');
    await p.ev(`STUDYDOCS.clearFilters()`);
  });

  it('shows 1-click Verify Paid on trial/pending students and calls adminReviewPayment or adminGrantAccess', async () => {
    const calls = await p.ev(`(async () => {
      const log = [];
      ADMIN._perms = { role: 'owner', features: {} };
      ADMIN.refresh = () => {};
      ADMIN.post = async (action, payload) => {
        log.push({ action, payload });
        return { success: true };
      };
      ADMIN.data.users = [
        { username: 'stu_trial', name: 'Trial One', status: 'trial', permanentAccess: false, createdAt: Date.now() },
        { username: 'stu_pending', name: 'Pending Pay', status: 'payment_pending', permanentAccess: false, createdAt: Date.now() },
        { username: 'stu_paid', name: 'Paid User', status: 'active', permanentAccess: true, createdAt: Date.now() }
      ];
      ADMIN.data.payments = [
        { username: 'stu_pending', txId: 'TX9988', status: 'pending', submittedAt: Date.now() }
      ];
      USERS.render();
      const verifyBtns = document.querySelectorAll('#users-body .verify-paid-btn').length;

      USERS.quickVerify('stu_trial');
      const trialSheet = document.getElementById('bd-sheet').textContent;
      await USERS._confirmQuickVerify('stu_trial', 'permanent');

      USERS.quickVerify('stu_pending');
      const pendSheet = document.getElementById('bd-sheet').textContent;
      await USERS._confirmQuickVerify('stu_pending', 'year');

      return { verifyBtns, trialSheet, pendSheet, log };
    })()`);

    expect(calls.verifyBtns).toBe(2);
    expect(calls.trialSheet).toContain('Paid Verified (Unlimited)');
    expect(calls.pendSheet).toContain('TX9988');
    expect(calls.log).toEqual([
      { action: 'adminGrantAccess', payload: { username: 'stu_trial', duration: 'permanent' } },
      { action: 'adminReviewPayment', payload: { username: 'stu_pending', status: 'verified', rejectionReason: '' } },
      { action: 'adminGrantAccess', payload: { username: 'stu_pending', duration: 'year' } }
    ]);
  });
});
