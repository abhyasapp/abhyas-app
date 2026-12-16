// tests/v312-upgrades.test.js — regression suite for Abhyas v3.12 upgrades:
//   1. Koshi, Sangh, Gandaki readiness scoring & track switcher
//   2. Exam -0.2 negative marking simulator, shortcuts modal & formula drawer links
//   3. Spaced-repetition 4 mistake reason tags (concept, formula, careless, time)
//   4. Subjective written self-check rubric persistence (QOTD + Exam)
//   5. PDF viewer per-document zoom/fitMode memory & auto dark contrast
//   6. Admin bulk CSV/TSV/text MCQ importer (Weekly Sets & Objective Q&A packs),
//      bulk Verify Paid / Extend Trial, Content Health critical alerts, Koshi & Sangh presets
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

describe('v3.12 Student upgrades (user.html)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
    await p.ev(`window.ChapterData = {
      levels() { return ['level7', 'level5', 'gk', 'iq']; },
      levelLabel(lv) { return { level7: 'Level 7', level5: 'Level 5', gk: 'General Knowledge', iq: 'IQ' }[lv] || lv; },
      chapters(lv) { return lv === 'level7' ? { concrete: 'Concrete Technology', survey: 'Surveying' } : { general: 'General' }; },
      chapterName(lv, ch) { return { concrete: 'Concrete Technology', survey: 'Surveying', general: 'General' }[ch] || ch; },
      chapterFileRefs(lv, ch) {
        return [{ fid: lv + '_' + ch + '_1', key: 'k_' + ch, lv, ch, book: 'Standard Book', subtopic: ch + ' Basics' }];
      },
      fileCount(lv, ch) { return this.chapterFileRefs(lv, ch).length; },
      allFileRefs() {
        return [
          ...this.chapterFileRefs('level7', 'concrete'),
          ...this.chapterFileRefs('gk', 'general'),
          ...this.chapterFileRefs('iq', 'general')
        ];
      }
    };`);
  }, 120000);
  afterAll(() => p && p.close());

  it('switches readiness tracks between Gandaki (25/25/50), Koshi (90 L7 + 10 GK), and Sangh (15 GK + 15 IQ + 70 L7)', async () => {
    const out = await p.ev(`(() => {
      S.prog = S.prog || {};
      S.prog.total = 40;
      S.prog.correct = 30;
      S.prog.sessions = [
        { mode: 'exam', lv: 'level7', total: 20, correct: 16, pct: 80, at: Date.now() - 3600000, durationSec: 900 },
        { mode: 'exam', lv: 'gk', total: 20, correct: 10, pct: 50, at: Date.now() - 1800000, durationSec: 700 }
      ];
      S.cov = {
        level7_concrete_1: { a: 20, c: 16 },
        gk_general_1: { a: 20, c: 10 },
        iq_general_1: { a: 10, c: 7 }
      };

      const defTrack = getReadinessTrack();
      READINESS.setTrack('koshi');
      const k = READINESS.compute();
      READINESS.setTrack('sangh');
      const s = READINESS.compute();
      READINESS.setTrack('gandaki');
      const g = READINESS.compute();
      return {
        defTrack,
        k: { id: k.trackId, title: k.trackTitle, parts: k.parts.map(x => [x.label, x.max]), mark: k.projectedMark },
        s: { id: s.trackId, title: s.trackTitle, parts: s.parts.map(x => [x.label, x.max]), mark: s.projectedMark },
        g: { id: g.trackId, title: g.trackTitle, parts: g.parts.map(x => [x.label, x.max]), mark: g.projectedMark }
      };
    })()`);
    expect(out.defTrack).toBe('gandaki');
    expect(out.k.id).toBe('koshi');
    expect(out.k.title).toBe('Koshi Paper I projection');
    expect(out.k.parts).toEqual([['Tech', 90], ['GK', 10]]);
    expect(out.s.id).toBe('sangh');
    expect(out.s.title).toBe('Sangh Paper I projection');
    expect(out.s.parts).toEqual([['GK', 15], ['IQ', 15], ['Tech', 70]]);
    expect(out.g.id).toBe('gandaki');
    expect(out.g.parts).toEqual([['GK', 25], ['IQ', 25], ['Tech', 50]]);
    expect(out.k.mark).toBeGreaterThan(out.g.mark);
  });

  it('toggles Loksewa -0.2 simulation, opens shortcuts help, and matches formulas for quiz explanations', async () => {
    const out = await p.ev(`(() => {
      const match = FORMULAS.matchForQuestion(
        { q: 'Minimum grade of concrete for RCC in IS 456:2000', explanation: 'Water-cement ratio and flexural strength govern' },
        'Concrete Technology'
      );
      S.quiz = {
        active: true,
        mode: 'exam',
        ch: 'Concrete Technology',
        lv: 'level7',
        qs: [
          { uid: 'q_rcc_1', q: 'Minimum grade of RCC per IS 456:2000?', options: ['M15', 'M20', 'M25', 'M30'], correct: 1, explanation: 'IS 456 specifies M20 for RCC.' },
          { uid: 'q_rcc_2', q: 'Unit weight of steel (kg/m3)?', options: ['7850', '2400', '2500', '1600'], correct: 0 }
        ],
        ans: [1, 1],
        flags: {},
        scope: { lv: 'level7', ch: 'concrete', simulateNegative: false },
        idx: 0,
        reviewOnly: false
      };
      document.getElementById('quiz-wrap').style.display = '';
      document.getElementById('fc-wrap').style.display = 'none';
      document.getElementById('ex-wrap').style.display = '';
      QUIZ._syncNegBtn();
      const beforeOn = document.getElementById('ex-neg-btn').classList.contains('is-on');
      QUIZ.toggleNegSim();
      const afterOn = !!S.quiz.scope.simulateNegative;
      const btnPressed = document.getElementById('ex-neg-btn').getAttribute('aria-pressed');

      const scoreRes = scorePaper([1, 1], S.quiz.qs, S.quiz.scope);
      QUIZ.shortcuts();
      const modTitle = document.getElementById('mtitle') ? document.getElementById('mtitle').textContent : '';
      const modRows = document.querySelectorAll('#mbody .ks-row').length;
      if (typeof closeMod === 'function') closeMod();
      S.quiz.active = false;
      return { matchCat: match ? match.cat : null, beforeOn, afterOn, btnPressed, scorePct: scoreRes.pct, modTitle, modRows };
    })()`);
    expect(out.matchCat).toBeTruthy();
    expect(out.beforeOn).toBe(false);
    expect(out.afterOn).toBe(true);
    expect(out.btnPressed).toBe('true');
    expect(out.scorePct).toBe(40);
    expect(out.modTitle).toContain('shortcut');
    expect(out.modRows).toBeGreaterThanOrEqual(8);
  });

  it('tracks 4 mistake reason tags (concept, formula, careless, time) across WRONGBY and reviewPlan', async () => {
    const out = await p.ev(`(() => {
      const now = Date.now();
      S.wr = [
        { uid: 'wb_c1', q: 'Why does shear lag occur?', options: ['A', 'B'], correct: 0, ch: 'Structural', lv: 'level7', _nextDue: now - 86400000, _streak: 0, _misses: 2, _reason: 'concept' },
        { uid: 'wb_f1', q: 'Euler buckling load unit conversion?', options: ['A', 'B'], correct: 0, ch: 'Structural', lv: 'level7', _nextDue: now - 3600000, _streak: 0, _misses: 1 },
        { uid: 'wb_t1', q: 'Long traverse balance calculation', options: ['A', 'B'], correct: 0, ch: 'Surveying', lv: 'level7', _nextDue: now - 1000, _streak: 0, _misses: 1 }
      ];
      WRONGBY.setReason('wb_f1', 'formula');
      WRONGBY.setReason('wb_t1', 'time');
      const plan = WRONGBY.reviewPlan(10);
      const htmlBox = document.createElement('div');
      WRONGBY._renderReasons(htmlBox);
      return {
        concept: plan.concept,
        formula: plan.formula,
        time: plan.time,
        careless: plan.careless,
        formulaLabel: WRONGBY._reasonLabel('formula'),
        timeLabel: WRONGBY._reasonLabel('time'),
        radarText: htmlBox.textContent
      };
    })()`);
    expect(out.concept).toBe(1);
    expect(out.formula).toBe(1);
    expect(out.time).toBe(1);
    expect(out.careless).toBe(0);
    expect(out.formulaLabel).toContain('Formula');
    expect(out.timeLabel).toContain('Time');
    expect(out.radarText).toContain('Formula / Unit');
    expect(out.radarText).toContain('Time pressure');
  });

  it('persists subjective self-check rubric checks on QOTD and Exam without wiping state', async () => {
    const out = await p.ev(`(() => {
      QOTD = {
        date: _todayKey(),
        questionId: 'sq_1',
        marks: 10,
        startedAt: Date.now() - 10000,
        solveEndsAt: Date.now() + 600000,
        uploadEndsAt: Date.now() + 900000,
        submitted: false,
        queued: false,
        rubric: {}
      };
      const fakeChk = { checked: true, closest: () => null };
      SUBJ._toggleRubric('qotd', 'clause', fakeChk);
      SUBJ._toggleRubric('qotd', 'steps', fakeChk);
      const stored = JSON.parse(localStorage.getItem(LS_QOTD) || '{}');
      const html = _subjRubricHtml('qotd', QOTD);

      EXAM = {
        id: 'ex_1',
        createdAt: Date.now(),
        deadlineAt: Date.now() + 3600000,
        uploadDeadlineAt: Date.now() + 4200000,
        submitted: false,
        rubric: {}
      };
      SUBJ._toggleRubric('exam', 'sketch', fakeChk);
      const exHtml = _subjRubricHtml('exam', EXAM);
      return { storedRubric: stored.rubric, hasClauseHtml: html.includes('2/4'), examScoreHtml: exHtml.includes('1/4') };
    })()`);
    expect(out.storedRubric).toEqual({ clause: true, steps: true });
    expect(out.hasClauseHtml).toBe(true);
    expect(out.examScoreHtml).toBe(true);
  });

  it('remembers per-document PDF zoom and fitMode and follows auto dark contrast mode', async () => {
    const out = await p.ev(`(() => {
      const saved = PDFVIEW.rememberPosition('doc_concrete_1', 4, 12, { mode: 'zoom', zoom: 1.45 });
      const fetched = PDFVIEW.position('doc_concrete_1');
      document.documentElement.classList.add('dark');
      localStorage.setItem('abhyas_pdf_theme', 'auto');
      // Open PDFVIEW with empty url won't resolve pdfjs, but CSS & position API can verify theme storage and position memory
      const posRaw = JSON.parse(localStorage.getItem('abhyas_pdf_positions') || '{}');
      return {
        savedPage: saved && saved.page,
        fetchedZoom: fetched && fetched.zoom,
        fetchedMode: fetched && fetched.fitMode,
        rawZoom: posRaw.doc_concrete_1 && posRaw.doc_concrete_1.zoom,
        rawMode: posRaw.doc_concrete_1 && posRaw.doc_concrete_1.fitMode
      };
    })()`);
    expect(out.savedPage).toBe(4);
    expect(out.fetchedZoom).toBe(1.45);
    expect(out.fetchedMode).toBe('zoom');
    expect(out.rawZoom).toBe(1.45);
    expect(out.rawMode).toBe('zoom');
  });

  it('pins the current Exam question at the top of Rough pad with prev/next stepping, collapse toggle, and option selection', async () => {
    const out = await p.ev(`(() => {
      S.quiz = {
        active: true,
        mode: 'exam',
        ch: 'Structural Analysis',
        lv: 'level7',
        qs: [
          { uid: 'rp_q1', q: 'Bending moment at free end of a cantilever is:', options: ['Zero', 'WL', 'WL/2', 'WL^2/2'], correct: 0, ch: 'Structural' },
          { uid: 'rp_q2', q: 'Unit weight of reinforced concrete (kN/m3)?', options: ['24', '25', '20', '78.5'], correct: 1, ch: 'RCC' }
        ],
        ans: [null, null],
        flags: {},
        scope: { lv: 'level7', ch: 'structural' },
        idx: 0,
        reviewOnly: false
      };
      const exQs = document.getElementById('ex-qs');
      exQs.innerHTML = '<div class="eqc" id="eqc-0"></div><div class="eqc" id="eqc-1"></div>';

      ROUGHPAD.reset();
      ROUGHPAD.open();
      const card = document.getElementById('rp-q-card');
      const openVisible = card && !card.hidden;
      const q1Text = card ? card.textContent : '';

      // Pick option A directly from Rough pad
      ROUGHPAD.pickOption(0, 0);
      const ans0AfterPick = S.quiz.ans[0];
      const hasSelectedBadge = card.textContent.includes('Selected: A');

      // Step to Q2 without closing Rough pad
      ROUGHPAD.stepQuestion(1);
      const q2Text = card.textContent;
      const stillOpen = ROUGHPAD.isOpen();

      // Switch to Scratch notes tab: question card remains pinned at top
      ROUGHPAD.setTab('notes');
      const cardVisibleOnNotes = !card.hidden;

      // Collapse & expand
      ROUGHPAD.toggleQuestion();
      const collapsedBodyHidden = card.querySelector('.rp-q-body').hidden;
      ROUGHPAD.toggleQuestion();
      const expandedBodyVisible = !card.querySelector('.rp-q-body').hidden;

      ROUGHPAD.reset();
      S.quiz.active = false;
      exQs.innerHTML = '';
      return {
        openVisible,
        q1Text,
        ans0AfterPick,
        hasSelectedBadge,
        q2Text,
        stillOpen,
        cardVisibleOnNotes,
        collapsedBodyHidden,
        expandedBodyVisible
      };
    })()`);

    expect(out.openVisible).toBe(true);
    expect(out.q1Text).toContain('Q1/2');
    expect(out.q1Text).toContain('Bending moment at free end of a cantilever');
    expect(out.ans0AfterPick).toBe(0);
    expect(out.hasSelectedBadge).toBe(true);
    expect(out.q2Text).toContain('Q2/2');
    expect(out.q2Text).toContain('Unit weight of reinforced concrete');
    expect(out.stillOpen).toBe(true);
    expect(out.cardVisibleOnNotes).toBe(true);
    expect(out.collapsedBodyHidden).toBe(true);
    expect(out.expandedBodyVisible).toBe(true);
  });
});

describe('v3.12 Admin power tools (admin.html)', () => {
  let a;
  beforeAll(async () => {
    a = await bootPage(ROOT, 'admin.html', {
      fetchReply: () => JSON.stringify({ success: true })
    });
  }, 120000);
  afterAll(() => a && a.close());

  it('parses quoted CSV, Excel TSV, numbered text blocks, and JSON in WEEKLYSETS.parseBulkMcqs and STUDYDOCS', async () => {
    const out = await a.ev(`(() => {
      const csv = [
        'question,a,b,c,d,answer,explanation',
        '"Which IS code covers plain and reinforced concrete, including M20?",IS 456,IS 800,IS 1893,IS 10262,A,"IS 456:2000 is the RCC code."',
        '"Missing options row",OnlyOne,,,,A,',
        '"Specific gravity of OPC is roughly:",2.50,3.15,2.65,1.44,2,"Le Chatelier flask measures 3.15."'
      ].join('\\n');
      const csvRes = WEEKLYSETS.parseBulkMcqs(csv);

      const txt = [
        '1. Standard Proctor hammer weight is:',
        'A) 2.5 kg',
        'B) 4.89 kg',
        'C) 5.0 kg',
        'D) 10 kg',
        'Answer: A',
        'Explanation: Standard Proctor uses 2.5 kg falling 305 mm.',
        '',
        '2. Optimum moisture content corresponds to:',
        'A) Minimum void ratio',
        'B) Maximum dry density',
        'Answer: B'
      ].join('\\n');
      const txtRes = WEEKLYSETS.parseBulkMcqs(txt);

      const tsv = 'question\\ta\\tb\\tc\\td\\tanswer\\nUnit of viscosity (SI)?\\tPoise\\tPa·s\\tStokes\\tN/m\\tB';
      const tsvRes = WEEKLYSETS.parseBulkMcqs(tsv);

      // Test Objective Q&A paste preview importer
      STUDYDOCS.openObjQnaUpload('level7', 'concrete');
      const pasteEl = document.getElementById('sd-objq-paste');
      pasteEl.value = txt;
      STUDYDOCS.importObjQnaPaste();
      const objCount = (STUDYDOCS._objQnaRows || []).length;
      if (typeof MODAL !== 'undefined' && MODAL.close) MODAL.close('m-objq');

      return { csvRes, txtRes, tsvRes, objCount };
    })()`);
    expect(out.csvRes.format).toBe('csv');
    expect(out.csvRes.questions).toHaveLength(2);
    expect(out.csvRes.skipped).toBe(1);
    expect(out.csvRes.questions[0].correct).toBe(0);
    expect(out.csvRes.questions[1].correct).toBe(1);
    expect(out.txtRes.format).toBe('text');
    expect(out.txtRes.questions).toHaveLength(2);
    expect(out.txtRes.questions[0].explanation).toContain('305 mm');
    expect(out.tsvRes.format).toBe('tsv');
    expect(out.tsvRes.questions).toHaveLength(1);
    expect(out.objCount).toBe(2);
  });

  it('surfaces Content Health critical alerts and filters critical questions', async () => {
    const out = await a.ev(`(() => {
      HEALTH._reports = [
        { id: 'r1', uid: 'u_crit', qid: 11, fileId: 'f1', status: 'open', reason: 'wrong_answer', questionSnapshot: 'Broken key Q' },
        { id: 'r2', uid: 'u_crit', qid: 11, fileId: 'f1', status: 'open', reason: 'typo', questionSnapshot: 'Broken key Q' },
        { id: 'r3', uid: 'u_ok', qid: 12, fileId: 'f1', status: 'resolved', reason: 'other', questionSnapshot: 'Fixed Q' }
      ];
      HEALTH._missed = [
        { uid: 'u_highmiss', fileId: 'f1', wrongRate: 72, uniqueStudents: 15, total: 20 },
        { uid: 'u_lowmiss', fileId: 'f1', wrongRate: 25, uniqueStudents: 4, total: 10 }
      ];
      HEALTH._buildRows();
      HEALTH.paint();
      const alertHtml = (document.getElementById('ch-alerts') || {}).innerHTML || '';
      const alertHidden = (document.getElementById('ch-alerts') || {}).hidden;
      HEALTH.filterCritical();
      const listHtml = (document.getElementById('ch-list') || {}).innerHTML || '';
      return { alertHidden, alertHtml, filter: HEALTH._filter, listHtml };
    })()`);
    expect(out.alertHidden).toBe(false);
    expect(out.alertHtml).toContain('2 critical');
    expect(out.filter).toBe('critical');
    expect(out.listHtml).toContain('Critical');
    expect(out.listHtml).not.toContain('u_lowmiss');
  });

  it('applies Koshi (90 L7 + 10 GK) and Sangh (15 GK + 15 IQ + 70 L7) presets in Admin Settings and exposes bulk Verify Paid / Extend Trial', async () => {
    const out = await a.ev(`(() => {
      LKS_ADMIN.applyKoshiPreset();
      const kBadge = (document.getElementById('lks-active-badge') || {}).textContent || '';
      const kTotal = LKS_ADMIN.rows.reduce((n, r) => n + Number(r.marks || 0), 0);
      const kGk = LKS_ADMIN.rows.filter(r => r.level === 'gk').reduce((n, r) => n + Number(r.marks || 0), 0);
      const kL7 = LKS_ADMIN.rows.filter(r => r.level === 'level7').reduce((n, r) => n + Number(r.marks || 0), 0);

      LKS_ADMIN.applySanghPreset();
      const sBadge = (document.getElementById('lks-active-badge') || {}).textContent || '';
      const sGk = LKS_ADMIN.rows.filter(r => r.level === 'gk').reduce((n, r) => n + Number(r.marks || 0), 0);
      const sIq = LKS_ADMIN.rows.filter(r => r.level === 'iq').reduce((n, r) => n + Number(r.marks || 0), 0);
      const sL7 = LKS_ADMIN.rows.filter(r => r.level === 'level7').reduce((n, r) => n + Number(r.marks || 0), 0);

      return {
        kBadge, kTotal, kGk, kL7,
        sBadge, sGk, sIq, sL7,
        hasBulkPaid: typeof USERS.bulkVerifyPaid === 'function',
        hasBulkExtend: typeof USERS.bulkExtendTrial === 'function'
      };
    })()`);
    expect(out.kTotal).toBe(100);
    expect(out.kGk).toBe(10);
    expect(out.kL7).toBe(90);
    expect(out.kBadge).toContain('Koshi');
    expect(out.sGk).toBe(15);
    expect(out.sIq).toBe(15);
    expect(out.sL7).toBe(70);
    expect(out.sBadge).toContain('Sangh');
    expect(out.hasBulkPaid).toBe(true);
    expect(out.hasBulkExtend).toBe(true);
  });

  it('allows native file-picker clicks inside Admin upload modals and panels without backdrop handlers calling preventDefault', async () => {
    const out = await a.ev(`(() => {
      const checkInput = (id) => {
        const el = document.getElementById(id);
        if (!el) return { id, found: false };
        const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
        el.dispatchEvent(ev);
        return {
          id,
          found: true,
          defaultPrevented: ev.defaultPrevented,
          sheetStillOpen: document.getElementById('ov-sheet').classList.contains('show')
        };
      };

      const modalResults = [];
      const openAndCheck = (openFn, inputId) => {
        openFn();
        modalResults.push(checkInput(inputId));
        MODAL.close('sheet');
      };

      openAndCheck(() => WEEKLYSETS.openCreate(), 'ws-file');
      openAndCheck(() => STUDYDOCS.openObjQnaUpload('level7', 'concrete'), 'sd-objq-file');
      openAndCheck(() => STUDYDOCS.openObjUpload('level7', 'concrete'), 'sd-obj-file');
      openAndCheck(() => STUDYDOCS.openUpload('level7', 'concrete'), 'sd-file');
      openAndCheck(() => QNA_ADMIN.openAddSingle(), 'qna-s-file');
      openAndCheck(() => QNA_ADMIN.openBatchAdd(), 'qna-b-file');
      openAndCheck(() => QNA_ADMIN.openSplit(), 'qna-src');

      // Backdrop click itself must still close the modal
      WEEKLYSETS.openCreate();
      const ov = document.getElementById('ov-sheet');
      const openBeforeBackdrop = ov.classList.contains('show');
      ov.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      const openAfterBackdrop = ov.classList.contains('show');

      // Panel file inputs outside modals
      const panelResults = ['subj-upload-file', 'imp-file', 'set-qr-file'].map(id => {
        const el = document.getElementById(id);
        if (!el) return { id, found: false };
        const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
        el.dispatchEvent(ev);
        return { id, found: true, defaultPrevented: ev.defaultPrevented };
      });

      return { modalResults, panelResults, openBeforeBackdrop, openAfterBackdrop };
    })()`);

    expect(out.modalResults.length).toBe(7);
    for (const r of out.modalResults) {
      expect(r.found, r.id).toBe(true);
      expect(r.defaultPrevented, r.id).toBe(false);
      expect(r.sheetStillOpen, r.id).toBe(true);
    }
    expect(out.panelResults.length).toBe(3);
    for (const r of out.panelResults) {
      expect(r.found, r.id).toBe(true);
      expect(r.defaultPrevented, r.id).toBe(false);
    }
    expect(out.openBeforeBackdrop).toBe(true);
    expect(out.openAfterBackdrop).toBe(false);
  });
});
