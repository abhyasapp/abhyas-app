// tests/v313-upgrades.test.js — regression suite for Abhyas v3.13 & v3.14 upgrades:
//   1. Single-question Exam Focus mode, streamlined Tools menu, and universal Practice Missed
//   2. Reference drawer Unified Search, Custom Formulas, and Cheat-Sheet modal
//   3. Multi-page image staging (SUBJ_STAGE) and 5-minute upload cutoff alerts (SUBJ_ALERT)
//   4. Streak Shields (STREAK.shields), Adaptive Weak-Topic Drills (REV.adaptiveCandidates),
//      Weekly Peer Percentiles (WEEKLY.peerPercentile), and Rubric Viewer (MY_SUBJ.parseRubric/compare)
//   5. Admin Visual MCQ Editor, Set Clone, Rubric Criteria, and Payments Filtered CSV export
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

describe('v3.13 & v3.14 Student upgrades (user.html)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => '[]' });
    await p.ev(`window.ChapterData = {
      levels() { return ['level7', 'gk']; },
      levelLabel(lv) { return lv === 'level7' ? 'Level 7' : 'GK'; },
      chapters(lv) { return lv === 'level7' ? { concrete: 'Concrete Technology' } : { general: 'General' }; },
      chapterName(lv, ch) { return { concrete: 'Concrete Technology', general: 'General' }[ch] || ch; },
      chapterFileRefs(lv, ch) {
        return [{ fid: lv + '_' + ch + '_1', key: 'k_' + ch, lv, ch, book: 'Standard', subtopic: 'Basics' }];
      },
      fileCount(lv, ch) { return this.chapterFileRefs(lv, ch).length; },
      allFileRefs() { return [...this.chapterFileRefs('level7', 'concrete'), ...this.chapterFileRefs('gk', 'general')]; }
    };`);
  }, 120000);
  afterAll(() => p && p.close());

  it('toggles single-question Exam Focus mode, streamlined Tools popover, and starts Practice Missed', async () => {
    const out = await p.ev(`(async () => {
      QUIZ._examFocus = false;
      S.quiz = {
        active: true,
        mode: 'exam',
        ch: 'Mock Test',
        lv: 'level7',
        qs: [
          { uid: 'q_f1', q: 'Minimum cement content in RCC?', options: ['250', '300', '320', '400'], correct: 1, explanation: 'IS 456 Table 5.' },
          { uid: 'q_f2', q: 'Unit weight of mild steel?', options: ['7850 kg/m3', '2400 kg/m3', '2500 kg/m3', '1600 kg/m3'], correct: 0 }
        ],
        ans: [1, 1], // Q1 right, Q2 wrong
        flags: {},
        scope: { lv: 'level7', ch: 'concrete' },
        idx: 0,
        reviewOnly: false
      };
      document.getElementById('quiz-wrap').style.display = '';
      document.getElementById('fc-wrap').style.display = 'none';
      document.getElementById('ex-wrap').style.display = '';
      QUIZ._renderExam();
      await new Promise(r => setTimeout(r, 40));

      // Streamlined Tools menu toggle
      const toolsBtn = document.getElementById('ex-tools-btn');
      const toolsPop = document.getElementById('ex-tools-pop');
      QUIZ.toggleToolsMenu(true);
      const popOpen = toolsPop ? !toolsPop.hidden : false;
      QUIZ.toggleToolsMenu(false);
      const popClosed = toolsPop ? !!toolsPop.hidden : false;

      // Focus mode toggle
      QUIZ.toggleExamFocus();
      const cardsVisibleWhenFocus = [...document.querySelectorAll('#ex-qs .eqc')].filter(c => !c.hidden).length;
      const focusNavVisible = !document.getElementById('ex-focus-nav').hidden;
      const focusPos0 = document.getElementById('ex-focus-pos').textContent;
      QUIZ._exStep(1);
      const focusPos1 = document.getElementById('ex-focus-pos').textContent;
      QUIZ.toggleExamFocus();
      const cardsAfterExit = [...document.querySelectorAll('#ex-qs .eqc')].filter(c => !c.hidden).length;

      // Universal Practice Missed
      QUIZ.practiceMissed();
      const started = !!(S.quiz && S.quiz.active && S.quiz.mode === 'flashcard');
      const missedSessionTitle = S.quiz && S.quiz.ch;
      const missedSessionCount = S.quiz && S.quiz.qs ? S.quiz.qs.length : 0;

      S.quiz.active = false;
      document.getElementById('ex-qs').innerHTML = '';
      return {
        hasToolsBtn: !!toolsBtn,
        popOpen,
        popClosed,
        cardsVisibleWhenFocus,
        focusNavVisible,
        focusPos0,
        focusPos1,
        cardsAfterExit,
        started,
        missedSessionTitle,
        missedSessionCount
      };
    })()`);

    expect(out.hasToolsBtn).toBe(true);
    expect(out.popOpen).toBe(true);
    expect(out.popClosed).toBe(true);
    expect(out.cardsVisibleWhenFocus).toBe(1);
    expect(out.focusNavVisible).toBe(true);
    expect(out.focusPos0).toContain('1 / 2');
    expect(out.focusPos1).toContain('2 / 2');
    expect(out.cardsAfterExit).toBe(2);
    expect(out.started).toBe(true);
    expect(out.missedSessionCount).toBe(1);
    expect(out.missedSessionTitle.toLowerCase()).toContain('missed');
  });

  it('supports Custom Formulas, Unified Search across formulas & Q&As, and printable Cheat-Sheet', async () => {
    const out = await p.ev(`(() => {
      // Open Reference drawer and compose a custom formula
      FORMULAS.open('formulas');
      FORMULAS.openCustomComposer();
      const titleInp = document.getElementById('fd-c-title');
      const catInp = document.getElementById('fd-c-cat');
      const texInp = document.getElementById('fd-c-tex');
      const noteInp = document.getElementById('fd-c-note');
      const customFormOpen = !!(titleInp && texInp);
      if (titleInp) titleInp.value = 'Development Length Check';
      if (catInp) catInp.value = 'RCC';
      if (texInp) texInp.value = 'Ld = (phi * sigma_s) / (4 * tau_bd)';
      if (noteInp) noteInp.value = 'IS 456 Cl 26.2.1';
      FORMULAS.saveCustomFormula();
      const customs = FORMULAS.allFormulas().filter(f => f.custom);

      // Seed Q&A items into OBJ_QNA index & StudyDocs
      OBJ_QNA._items = [
        {
          q: 'What is development length factor for HYSD Fe415?',
          options: ['60%', '25%', '40%', '50%'],
          correct: 0,
          chapterName: 'RCC',
          hay: 'what is development length factor for hysd fe415 rcc'
        }
      ];
      OBJ_QNA._loaded = true;
      STUDYDOCS.loaded = true;

      FORMULAS.setTab('search');
      FORMULAS._allQ = 'development';
      FORMULAS.renderUnifiedSearch();
      const searchHtml = document.getElementById('fd-list') ? document.getElementById('fd-list').innerHTML : '';

      // Open printable Cheat-Sheet modal
      FORMULAS.openCheatSheet();
      const csTitle = document.getElementById('mtitle') ? document.getElementById('mtitle').textContent : '';
      const csCards = document.querySelectorAll('#mbody .cs-card').length;
      if (typeof closeMod === 'function') closeMod();
      FORMULAS.close();

      return {
        saved: customs.some(c => c.title === 'Development Length Check'),
        customCount: customs.length,
        customFormOpen,
        foundFormula: searchHtml.includes('Development Length Check'),
        foundQna: searchHtml.includes('Fe415'),
        csTitle,
        csCards
      };
    })()`);

    expect(out.saved).toBe(true);
    expect(out.customCount).toBeGreaterThanOrEqual(1);
    expect(out.customFormOpen).toBe(true);
    expect(out.foundFormula).toBe(true);
    expect(out.foundQna).toBe(true);
    expect(out.csTitle).toContain('Cheat-Sheet');
    expect(out.csCards).toBeGreaterThanOrEqual(1);
  });

  it('stages, reorders, removes multi-page upload images and triggers 5-min cutoff alerts once per session', async () => {
    const out = await p.ev(`(() => {
      SUBJ_STAGE.clear('qotd');
      const f1 = new File(['a'], 'page1.jpg', { type: 'image/jpeg' });
      const f2 = new File(['b'], 'page2.jpg', { type: 'image/jpeg' });
      SUBJ_STAGE.addFiles('qotd', [f1, f2]);
      const namesBefore = SUBJ_STAGE._slot('qotd').pages.map(p => p.name);
      SUBJ_STAGE.move('qotd', 1, -1);
      const namesAfterMove = SUBJ_STAGE._slot('qotd').pages.map(p => p.name);
      const html = SUBJ_STAGE.renderHtml('qotd');
      SUBJ_STAGE.remove('qotd', 0);
      const countAfterRemove = SUBJ_STAGE._slot('qotd').pages.length;
      SUBJ_STAGE.clear('qotd');

      SUBJ_ALERT.resetKey('test_cutoff_1');
      const warnFirst = SUBJ_ALERT.checkCutoff5m('qotd', 'test_cutoff_1', 240);
      const warnRepeat = SUBJ_ALERT.checkCutoff5m('qotd', 'test_cutoff_1', 239);
      const banner = SUBJ_ALERT.warnBannerHtml('qotd', 240);
      const noBanner = SUBJ_ALERT.warnBannerHtml('qotd', 600);

      return {
        namesBefore,
        namesAfterMove,
        hasPreviewGrid: html.includes('subj-stage-grid'),
        countAfterRemove,
        warnFirst,
        warnRepeat,
        hasAlertBanner: banner.includes('subj-cutoff-warn'),
        noBanner
      };
    })()`);

    expect(out.namesBefore).toEqual(['page1.jpg', 'page2.jpg']);
    expect(out.namesAfterMove).toEqual(['page2.jpg', 'page1.jpg']);
    expect(out.hasPreviewGrid).toBe(true);
    expect(out.countAfterRemove).toBe(1);
    expect(out.warnFirst).toBe(true);
    expect(out.warnRepeat).toBe(false);
    expect(out.hasAlertBanner).toBe(true);
    expect(out.noBanner).toBe('');
  });

  it('computes earned Streak Shields, protected freeze days, Adaptive Weak Drills, and Weekly Peer Percentiles', async () => {
    const out = await p.ev(`(async () => {
      const iso = (n) => {
        const d = new Date();
        d.setDate(d.getDate() - n);
        const p = v => String(v).padStart(2, '0');
        return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
      };
      // 7 active days across last 10 days with a 2-day gap at offset 1 & 2 (1 grace + 1 shield)
      S.stk.days = [iso(0), iso(3), iso(4), iso(5), iso(6), iso(7), iso(8)];
      STREAK.renderBar();
      const shieldInfo = STREAK.shields();
      const freezeCells = document.querySelectorAll('#sk-bar .sk-d.freeze').length;
      const stkTag = document.getElementById('stk-tag').textContent;

      // Adaptive drill prioritizes due wrong-bank items first
      S.wr = [
        { uid: 'w1', qid: 1, q: 'Due wrong Q1', options: ['A', 'B', 'C', 'D'], correct: 0, _nextDue: Date.now() - 1000, _reason: 'careless' },
        { uid: 'w2', qid: 2, q: 'Later wrong Q2', options: ['A', 'B', 'C', 'D'], correct: 1, _nextDue: Date.now() + 86400000 }
      ];
      const adaptive = await REV.adaptiveCandidates(5);

      // Weekly Peer Percentile (estimated CDF & official standing)
      const estHigh = WEEKLY.peerPercentile({ stats: { avgPct: 50 } }, { total: 100, correct: 84, skipped: 0 });
      const off = WEEKLY.peerPercentile(null, { total: 100, correct: 70, skipped: 5, standing: { rank: 12, total: 100, percentile: 88 } });

      return {
        streakLen: STREAK.currentStreak(),
        shieldInfo,
        freezeCells,
        stkTag,
        adaptiveUids: adaptive.map(x => x.uid),
        estHigh,
        off
      };
    })()`);

    expect(out.shieldInfo.earned).toBe(1);
    expect(out.shieldInfo.used).toBe(1);
    expect(out.shieldInfo.available).toBe(0);
    expect(out.streakLen).toBe(7);
    expect(out.freezeCells).toBeGreaterThanOrEqual(1);
    expect(out.stkTag).toBe('🔥 7 day streak');
    expect(out.adaptiveUids[0]).toBe('w1');
    expect(out.estHigh.estimated).toBe(true);
    expect(out.estHigh.percentile).toBeGreaterThan(90);
    expect(out.off.estimated).toBe(false);
    expect(out.off.percentile).toBe(88);
  });

  it('parses rubric criteria tags and opens side-by-side Model Answer & Rubric Comparison viewer', async () => {
    const out = await p.ev(`(async () => {
      const parsed = MY_SUBJ.parseRubric('Verify steel area calculation. [Rubric: Concept=Good; Steps=Fair; Units & Diagram=Fix]');
      MY_SUBJ._items = [{
        id: 'sub_99',
        kind: 'qotd',
        status: 'graded',
        score: 7.5,
        questionMarks: 10,
        gradedBy: 'Admin',
        chapterId: 'ch_rcc',
        questionText: 'Design a singly reinforced beam section for limit state.',
        feedback: 'Check bar spacing. [Rubric: Concept=Good; Steps=Good; Units & Diagram=Fair]',
        submittedAt: Date.now()
      }];
      STUDYDOCS.docs = [{ id: 'doc_1', title: 'RCC Beam Model Solution', category: 'model_answer', chapterId: 'ch_rcc', status: 'published' }];
      STUDYDOCS.loaded = true;
      STUDYDOCS._at = Date.now();

      await MY_SUBJ.compare('sub_99');
      const modalHtml = document.getElementById('mbody') ? document.getElementById('mbody').innerHTML : '';
      if (typeof closeMod === 'function') closeMod();

      return {
        parsed,
        hasCompareGrid: modalHtml.includes('rubric-compare-grid'),
        hasModelDoc: modalHtml.includes('RCC Beam Model Solution'),
        hasCritPill: modalHtml.includes('Units &amp; Diagram') || modalHtml.includes('Units & Diagram'),
        hasPlainFb: modalHtml.includes('Check bar spacing.')
      };
    })()`);

    expect(out.parsed.plainFeedback).toBe('Verify steel area calculation.');
    expect(out.parsed.criteria).toEqual([
      { name: 'Concept', level: 'Good' },
      { name: 'Steps', level: 'Fair' },
      { name: 'Units & Diagram', level: 'Fix' }
    ]);
    expect(out.hasCompareGrid).toBe(true);
    expect(out.hasModelDoc).toBe(true);
    expect(out.hasCritPill).toBe(true);
    expect(out.hasPlainFb).toBe(true);
  });
});

describe('v3.13 & v3.14 Admin power upgrades (admin.html)', () => {
  let a;
  beforeAll(async () => {
    a = await bootPage(ROOT, 'admin.html', {
      fetchReply: () => JSON.stringify({ success: true })
    });
  }, 120000);
  afterAll(() => a && a.close());

  it('opens Visual MCQ editor, duplicates/moves questions, clones Weekly Sets, toggles rubric criteria, and exports Filtered Payments CSV', async () => {
    const out = await a.ev(`(async () => {
      // Visual MCQ Editor
      WEEKLYSETS.openVisualEditor([
        { q: 'Q1 stem', options: ['A1', 'B1', 'C1', 'D1'], correct: 0, explanation: 'Exp 1' }
      ], { title: 'Week Test 5', mode: 'new' });
      WEEKLYSETS.edAdd();
      WEEKLYSETS.edSet(1, 'q', 'Q2 stem edited');
      WEEKLYSETS.edSetOpt(1, 0, 'Opt A2');
      WEEKLYSETS.edSetOpt(1, 1, 'Opt B2');
      WEEKLYSETS.edSet(1, 'correct', 1);
      WEEKLYSETS.edDuplicate(1);
      WEEKLYSETS.edMove(2, -2);
      const edCount = WEEKLYSETS._edList.length;
      const firstQ = WEEKLYSETS._edList[0].q;
      const cleaned = WEEKLYSETS._cleanEditorList();
      if (typeof MODAL !== 'undefined' && MODAL.close) MODAL.close('m-ws-editor');

      // Weekly Set cloning
      WEEKLYSETS.list = [{
        id: 'ws_1',
        title: 'Mock Week 1',
        chapterLabel: 'RCC & Survey',
        fileId: 'file_mock_1',
        releaseAt: Date.now()
      }];
      await WEEKLYSETS.cloneSet('ws_1');
      const clonedTitle = (document.getElementById('ws-title') || {}).value || '';
      const clonedFileId = (document.getElementById('ws-fileid') || {}).value || '';
      if (typeof MODAL !== 'undefined' && MODAL.close) MODAL.close('m-ws');

      // Admin criterion rubric tagger
      const gHtml = gradeCard({ id: 'sub1', username: 'ram', status: 'pending', questionMarks: 10 }, 'SUBJ_QOTD', 10, true);
      const host = document.createElement('div');
      host.innerHTML = gHtml;
      document.body.appendChild(host);
      ADMIN_RUBRICS.setCriterion('SUBJ_QOTD', 'sub1', 'Concept', 'Good');
      ADMIN_RUBRICS.setCriterion('SUBJ_QOTD', 'sub1', 'Steps', 'Fair');
      const fbVal = (document.getElementById('SUBJ_QOTD-fb-sub1') || {}).value || '';
      host.remove();

      // Filtered Payments CSV export
      let downloadedName = '';
      let downloadedCsv = '';
      const keepDl = ADMIN.downloadCSV;
      ADMIN.downloadCSV = (csv, name) => { downloadedCsv = csv; downloadedName = name; };
      ADMIN.data = ADMIN.data || {};
      ADMIN.data.payments = [
        { username: 'u1', name: 'Asha', txId: 'TX1', amount: 500, status: 'pending', submittedAt: Date.now() },
        { username: 'u2', name: 'Bikash', txId: 'TX2', amount: 500, status: 'verified', submittedAt: Date.now() }
      ];
      if (document.getElementById('p-filter')) document.getElementById('p-filter').value = 'pending';
      if (document.getElementById('p-search')) document.getElementById('p-search').value = '';
      PAYMENTS.exportFilteredCSV();
      ADMIN.downloadCSV = keepDl;

      return {
        edCount,
        firstQ,
        cleanedValid: Array.isArray(cleaned) && cleaned.length >= 2,
        clonedTitle,
        clonedFileId,
        fbVal,
        downloadedName,
        downloadedCsv
      };
    })()`);

    expect(out.edCount).toBe(3);
    expect(out.firstQ).toBe('Q2 stem edited');
    expect(out.cleanedValid).toBe(true);
    expect(out.clonedTitle).toBe('Mock Week 1 (Copy)');
    expect(out.clonedFileId).toBe('file_mock_1');
    expect(out.fbVal).toContain('[Rubric: Concept=Good; Steps=Fair]');
    expect(out.downloadedName).toContain('payments_filtered_');
    expect(out.downloadedCsv).toContain('TX1');
    expect(out.downloadedCsv).not.toContain('TX2');
  });
});
