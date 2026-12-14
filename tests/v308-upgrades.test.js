import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { loadGlobals } from './helpers/load-globals.js';
import { ROOT } from './helpers/load-globals.js';

describe('v3.08 Sprint Plan enhancements', () => {
  const { SPRINT_PLAN: P } = loadGlobals(['js/core/levels.js', 'js/features/sprint-plan.js']);

  it('orders each day as GK -> IQ -> Technical (Level 7 -> Level 5)', () => {
    const units = [
      { fid: 'l7-a', lv: 'level7', ch: 'c1', name: 'L7', n: 40, seen: 0 },
      { fid: 'l5-a', lv: 'level5', ch: 'c2', name: 'L5', n: 40, seen: 0 },
      { fid: 'iq-a', lv: 'iq', ch: 'c3', name: 'IQ', n: 40, seen: 0 },
      { fid: 'gk-a', lv: 'gk', ch: 'c4', name: 'GK', n: 40, seen: 0 }
    ];
    const plan = P.buildPlan({ units, today: '2026-02-01', start: '2026-02-01', exam: '2026-03-31' });
    const lvs = plan.todaySlices.map(s => s.lv);
    expect(lvs).toEqual(['gk', 'iq', 'level7', 'level5']);
  });

  it('respects dailyCap and flags capOverflow when cap cannot finish everything before exam', () => {
    const units = [
      { fid: 'gk-1', lv: 'gk', ch: '1', name: 'GK 1', n: 200, seen: 0 },
      { fid: 'l7-1', lv: 'level7', ch: '2', name: 'L7 1', n: 400, seen: 0 }
    ];
    const capped = P.buildPlan({
      units, today: '2026-02-01', start: '2026-02-01', exam: '2026-02-15', dailyCap: 25
    });
    expect(capped.dailyCap).toBe(25);
    expect(capped.quotaToday).toBeLessThanOrEqual(25);
    expect(capped.capOverflow).toBe(true);
    expect(capped.capOverflowCount).toBeGreaterThan(0);
    expect(capped.schedule.every(d => d.newTarget <= 25)).toBe(true);
  });

  it('excludes deferred fids from todaySlices while scheduling them in subsequent days', () => {
    const units = [
      { fid: 'gk-1', lv: 'gk', ch: '1', name: 'GK 1', n: 30, seen: 0 },
      { fid: 'l7-1', lv: 'level7', ch: '2', name: 'L7 1', n: 30, seen: 0 },
      { fid: 'l7-2', lv: 'level7', ch: '3', name: 'L7 2', n: 30, seen: 0 }
    ];
    const plan = P.buildPlan({
      units, today: '2026-02-01', start: '2026-02-01', exam: '2026-02-20',
      deferFids: ['gk-1']
    });
    expect(plan.todaySlices.some(s => s.fid === 'gk-1')).toBe(false);
    expect(plan.schedule.slice(1).flatMap(d => d.slices).some(s => s.fid === 'gk-1')).toBe(true);
  });
});

describe('v3.08 UI upgrades: Quick Jump, No Objective Print, OBJ_QNA, Full Paper tabs', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', { fetchReply: () => 'window.ChapterData = window.ChapterData || [];' });
    await p.ev(`window.ChapterData = {
      levels() { return ['level7', 'level5', 'gk', 'iq']; },
      levelLabel(lv) { return { level7: 'Level 7', level5: 'Level 5', gk: 'General Knowledge', iq: 'IQ' }[lv] || lv; },
      chapters(lv) { return lv === 'level7' ? { concrete: 'Concrete Technology', survey: 'Surveying' } : { general: 'General' }; },
      chapterName(lv, ch) { return { concrete: 'Concrete Technology', survey: 'Surveying', general: 'General' }[ch] || ch; },
      chapterFileRefs(lv, ch) {
        return [{ fid: lv + '_' + ch + '_1', key: 'k_' + ch, lv, ch, book: 'Standard Book', subtopic: ch + ' Basics' }];
      },
      fileCount(lv, ch) { return this.chapterFileRefs(lv, ch).length; },
      allFileRefs() { return this.chapterFileRefs('level7', 'concrete'); }
    };`);
  }, 120000);
  afterAll(() => p && p.close());

  it('restores cascading 4-step Quick Jump on Chapters and removes chapter print icons', async () => {
    const out = await p.ev(`(async () => {
      UI.go('online');
      QUICK_JUMP.init();
      const qjExists = !!document.getElementById('quick-jump-card');
      const lvEl = document.getElementById('qj-lv');
      const lvs = [...lvEl.options].map(o => o.value).filter(Boolean);
      QUICK_JUMP.onLevel(lvs[0]);
      const chEl = document.getElementById('qj-ch');
      const chs = [...chEl.options].map(o => o.value).filter(Boolean);
      QUICK_JUMP.onChapter(chs[0]);
      const bkEl = document.getElementById('qj-bk');
      const bks = [...bkEl.options].map(o => o.value).filter(Boolean);
      QUICK_JUMP.onBook(bks[0]);
      const subEl = document.getElementById('qj-sub');
      const subs = [...subEl.options].map(o => o.value).filter(Boolean);
      QUICK_JUMP.onSubtopic(subs[0]);
      const prDisabled = document.getElementById('qj-pr').disabled;
      const exDisabled = document.getElementById('qj-ex').disabled;

      // Also open a chapter modal and confirm no objective print button exists
      CH_GRID.open(lvs[0], chs[0]);
      const chPrintBtns = document.querySelectorAll('.ch-row-print').length;
      if (typeof closeMod === 'function') closeMod();
      const sheetRes = await PRINT_Q.sheet(lvs[0], chs[0], bks[0]);
      return { qjExists, lvCount: lvs.length, chDisabled: chEl.disabled, bkDisabled: bkEl.disabled, subDisabled: subEl.disabled, prDisabled, exDisabled, chPrintBtns, sheetRes };
    })()`);
    expect(out.qjExists).toBe(true);
    expect(out.lvCount).toBeGreaterThanOrEqual(3);
    expect(out.chDisabled).toBe(false);
    expect(out.bkDisabled).toBe(false);
    expect(out.subDisabled).toBe(false);
    expect(out.prDisabled).toBe(false);
    expect(out.exDisabled).toBe(false);
    expect(out.chPrintBtns).toBe(0);
    expect(out.sheetRes).toBe(false);
  });

  it('separates Objective Q&As in Study library and jumps from active quiz', async () => {
    const out = await p.ev(`(async () => {
      S.quiz = {
        active: true, idx: 0,
        qs: [{ q: 'What is Slump cone height in mm?', options: ['100', '200', '300', '400'], correct: 2, explanation: 'Standard slump cone is 300 mm tall.', uid: 'test_slump_0' }],
        ans: [2],
        scope: { lv: 'level7', ch: 'concrete', sub: 'Workability' }
      };
      OBJ_QNA.fromCurrent();
      await new Promise(r => setTimeout(r, 40));
      const tabActive = document.getElementById('lib-hub-btn-obj-qna').classList.contains('active');
      const text = document.getElementById('obj-qna-body').textContent;
      return { tabActive, text };
    })()`);
    expect(out.tabActive).toBe(true);
    expect(out.text).toContain('What is Slump cone height in mm?');
    expect(out.text).toContain('Standard slump cone is 300 mm tall.');
  });

  it('separates Full paper into Objective (Koshi default + Sangh 3-page) and Subjective tabs', async () => {
    const out = await p.ev(`(() => {
      UI.go('subj-exam/objective');
      const objActive = document.getElementById('fp-btn-objective').classList.contains('active');
      const objInFullPaper = !!document.querySelector('#view-subj-exam #mock-builder-slot #mock-builder-card');
      const noneInPsycho = !document.querySelector('#view-psycho #mock-builder-slot');
      const koshiPreset = MOCK_BUILDER._activePreset;
      const koshiSecs = MOCK_BUILDER._sections.map(s => ({ q: s.count, m: s.mins, chs: s.chapters.slice() }));
      const noOldPresets = !document.body.innerHTML.includes('Loksewa 100') && !document.body.innerHTML.includes('30Q Sprint');

      MOCK_BUILDER.loadTemplate('sangh');
      const sanghSecs = MOCK_BUILDER._sections.map(s => ({ title: s.title, q: s.count, m: s.mins, chs: s.chapters.slice() }));

      MOCK_BUILDER.clearAll();
      const afterClearCount = MOCK_BUILDER._sections.length;
      MOCK_BUILDER.loadTemplate('koshi');

      UI.go('subj-exam/subjective');
      const subjActive = document.getElementById('fp-btn-subjective').classList.contains('active');
      const subjBuilderVisible = !document.getElementById('fp-panel-subjective').hidden && !!document.getElementById('exam-builder');
      return { objActive, objInFullPaper, noneInPsycho, koshiPreset, koshiSecs, noOldPresets, sanghSecs, afterClearCount, subjActive, subjBuilderVisible };
    })()`);
    expect(out.objActive).toBe(true);
    expect(out.objInFullPaper).toBe(true);
    expect(out.noneInPsycho).toBe(true);
    expect(out.noOldPresets).toBe(true);
    expect(out.koshiPreset).toBe('koshi');
    expect(out.koshiSecs.map(s => s.q)).toEqual([90, 10]);
    expect(out.koshiSecs[0].chs).toContain('level7:concrete');
    expect(out.koshiSecs[1].chs).toContain('gk:general');
    expect(out.sanghSecs.map(s => s.q)).toEqual([25, 25, 50]);
    expect(out.sanghSecs[0].chs).toContain('gk:general');
    expect(out.sanghSecs[1].chs).toContain('iq:general');
    expect(out.sanghSecs[2].chs).toContain('level7:concrete');
    expect(out.afterClearCount).toBe(0);
    expect(out.subjActive).toBe(true);
    expect(out.subjBuilderVisible).toBe(true);
  });

  it('surfaces admin objective topic notes in Objective Q&As and connects topics to Quiz', async () => {
    const out = await p.ev(`(async () => {
      STUDYDOCS.docs = [
        { id: 'obj1', chapterId: 'obj.level7.concrete.concrete-basics', title: 'Slump & Workability Sheet', description: 'Standard slump cone height 300 mm.', category: 'notes', status: 'published', sortOrder: 1, sizeBytes: 1200 },
        { id: 'sub1', chapterId: 'geotech', title: 'Subjective Soil Notes', description: '', category: 'notes', status: 'published', sortOrder: 100, sizeBytes: 900 }
      ];
      STUDYDOCS.loaded = true;
      OBJ_QNA.openChapter('level7', 'concrete');
      await new Promise(r => setTimeout(r, 50));
      const oqnaText = document.getElementById('obj-qna-body').textContent;
      const chSel = [...document.getElementById('obj-qna-ch').options].map(o => o.value);

      let launched = null;
      const origLoad = QUIZ.load;
      QUIZ.load = (fid, key, mode, name, scope) => { launched = { fid, key, mode, name, scope }; };
      await OBJ_QNA.practiseTopic('level7', 'concrete', 'concrete Basics', 'exam');
      QUIZ.load = origLoad;

      return { oqnaText, chSel, launched };
    })()`);
    expect(out.oqnaText).toContain('Slump & Workability Sheet');
    expect(out.oqnaText).toContain('Standard slump cone height 300 mm.');
    expect(out.oqnaText).not.toContain('Subjective Soil Notes');
    expect(out.chSel).toContain('level7|concrete');
    expect(out.launched).toMatchObject({ fid: 'level7_concrete_1', mode: 'exam' });
  });
});
