// tests/speed-grade-and-composer.test.js — Admin Speed Grade Deck + Composer Validation.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

const adminFetch = () => 'window.ChapterData = window.ChapterData || [];';

describe('Admin Speed Grade Deck & Weekly Set Bank Health (3.07)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'admin.html', { fetchReply: adminFetch, waitMs: 1200 });
  }, 120000);
  afterAll(() => p && p.close());

  it('toggles List vs Speed grade mode, steps score by ±0.5, and advances on Save & Next', async () => {
    const out = await p.ev(`(async () => {
      localStorage.removeItem('abhyas_admin_grade_mode');
      ADMIN.creds = { user: 'grader', token: 'tok', expires: Date.now() + 3600000 };
      ADMIN._perms = { role: 'owner', features: {} };
      SUBJ_STORE.all = [
        { id: 's1', kind: 'qotd', username: 'ram', status: 'submitted', questionMarks: 10, questionText: 'Explain shear stress in beams', submittedAt: Date.now() - 60000 },
        { id: 's2', kind: 'qotd', username: 'sita', status: 'submitted', questionMarks: 10, questionText: 'Explain Terzaghi equation', submittedAt: Date.now() - 30000 }
      ];
      SUBJ_STORE.load = async () => {};
      let posted = null;
      ADMIN.post = async (action, payload) => {
        posted = { action, payload };
        const hit = SUBJ_STORE.all.find(x => x.id === payload.id);
        if (hit) { hit.status = 'graded'; hit.score = payload.score; hit.feedback = payload.feedback; }
        return { success: true };
      };

      SPEED_GRADE.setMode('SUBJ_QOTD', 'speed');
      const box = document.getElementById('qotd-list');
      const deckHtml = box.innerHTML;
      const stepped = SPEED_GRADE.stepScore('SUBJ_QOTD', 's1', 10, 7.5);
      const stepped2 = SPEED_GRADE.stepScore('SUBJ_QOTD', 's1', 10, 0.5);
      const fb = document.getElementById('SUBJ_QOTD-fb-s1');
      if (fb) fb.value = 'Good work';

      await SPEED_GRADE.saveAndNext('SUBJ_QOTD', 's1', 10);
      const afterId = SPEED_GRADE.idByNs.SUBJ_QOTD;
      const deckAfter = box.innerHTML;

      const modePersisted = localStorage.getItem('abhyas_admin_grade_mode');
      SPEED_GRADE.setMode('SUBJ_QOTD', 'list');
      return { modePersisted, deckHtml, stepped, stepped2, posted, afterId, deckAfter };
    })()`);

    expect(out.modePersisted).toContain('speed');
    expect(out.deckHtml).toContain('Submission 1 of 2');
    expect(out.deckHtml).toContain('2 ungraded');
    expect(out.stepped).toBe(7.5);
    expect(out.stepped2).toBe(8);
    expect(out.posted).toEqual({
      action: 'adminGradeSubjectiveSubmission',
      payload: { id: 's1', score: 8, feedback: 'Good work' },
    });
    expect(out.afterId).toBe('s2');
    expect(out.deckAfter).toContain('Submission 2 of 2');
    expect(out.deckAfter).toContain('1 ungraded');
  });

  it('supports one-tap score presets (0/40/60/80/100%) and renders hourly queue on Today', async () => {
    const out = await p.ev(`(() => {
      ADMIN.creds = { user: 'grader', token: 'tok', expires: Date.now() + 3600000 };
      ADMIN._perms = { role: 'owner', features: {} };
      SUBJ_STORE.all = [
        { id: 'h1', kind: 'hourly', username: 'hari', status: 'submitted', questionMarks: 5, submittedAt: Date.now() }
      ];
      TODAY.render();
      const qHtml = document.getElementById('queue').innerHTML;
      SPEED_GRADE.setMode('SUBJ_HOURLY', 'speed');
      SUBJ_HOURLY.render();
      const presets = document.querySelectorAll('#hourly-list .sg-preset-btn').length;
      const p40 = SPEED_GRADE.setPreset('SUBJ_HOURLY', 'h1', 5, 0.4);
      const p80 = SPEED_GRADE.setPreset('SUBJ_HOURLY', 'h1', 5, 0.8);
      const val = document.getElementById('SUBJ_HOURLY-score-h1').value;
      SPEED_GRADE.setMode('SUBJ_HOURLY', 'list');
      return { qHtml, presets, p40, p80, val };
    })()`);
    expect(out.qHtml).toContain('Hourly tests to grade');
    expect(out.qHtml).toContain("UI.nav('subj-hourly')");
    expect(out.presets).toBe(5);
    expect(out.p40).toBe(2);
    expect(out.p80).toBe(4);
    expect(out.val).toBe('4');
  });

  it('analyzes question banks for Gandaki groups, duplicates, missing keys, and missing explanations', async () => {
    const out = await p.ev(`(() => {
      const sample = [
        { q: 'Capital of Gandaki?', options: ['Pokhara', 'Kathmandu'], correct: 0, explanation: 'Pokhara is capital.', group: 'GK' },
        { q: 'Capital   of Gandaki?', options: ['Pokhara', 'Kathmandu'], correct: 0, explanation: '', group: 'GK' },
        { q: 'Next number: 2, 4, 8, ?', options: ['12', '16'], correct: 5, group: 'IQ' },
        { q: 'Concrete M20 ratio?', options: ['1:1.5:3', '1:2:4'], correct: 0, explanation: 'IS 456', lv: 'level5' }
      ];
      const qs = WEEKLYSETS.extractQuestions({ questions: sample });
      const rep = WEEKLYSETS.analyzeBank(qs);
      const html = WEEKLYSETS.renderHealthHtml(rep);
      return { rep, html };
    })()`);

    expect(out.rep.total).toBe(4);
    expect(out.rep.duplicates).toBe(1);
    expect(out.rep.missingKey).toBe(1);
    expect(out.rep.missingExpl).toBe(2);
    expect(out.rep.groups).toEqual({ GK: 2, IQ: 1, Technical: 1, Other: 0 });
    expect(out.html).toContain('4 questions');
    expect(out.html).toContain('GK: 2');
    expect(out.html).toContain('IQ: 1');
    expect(out.html).toContain('Technical: 1');
    expect(out.html).toContain('1 duplicate stem');
    expect(out.html).toContain('1 missing answer key');
  });
});

describe('Student Custom Paper Composer Live Summary (3.07)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', {
      fetchReply: () => 'window.ChapterData = window.ChapterData || [];',
      waitMs: 900,
    });
  }, 120000);
  afterAll(() => p && p.close());

  it('summarizes selected chapters, mark pools, and shortfall warnings in real time', async () => {
    const out = await p.ev(`(() => {
      window.SUBJECTIVE_FILE_REFS = [
        { chapterId: 'c1', name: 'Survey', group: 'A', fileId: 'f1' },
        { chapterId: 'c2', name: 'Geotech', group: 'B', fileId: 'f2' }
      ];
      window._allQuestions = () => [
        { id: 'q1', chapterId: 'c1', marks: 2.5 },
        { id: 'q2', chapterId: 'c1', marks: 5 },
        { id: 'q3', chapterId: 'c2', marks: 10 }
      ];
      const box = document.getElementById('exam-builder-chapters');
      box.innerHTML =
        '<label><input type="checkbox" class="eb-ch" value="c1" checked></label>' +
        '<label><input type="checkbox" class="eb-ch" value="c2" checked></label>';
      document.getElementById('exam-builder-marks').value = '50';
      document.getElementById('exam-builder-mode').value = 'both';
      SUBJ_BUILDER.updateSummary();
      const shortHtml = document.getElementById('exam-builder-summary').innerHTML;

      document.getElementById('exam-builder-marks').value = '15';
      SUBJ_BUILDER.updateSummary();
      const okHtml = document.getElementById('exam-builder-summary').innerHTML;
      return { shortHtml, okHtml };
    })()`);

    expect(out.shortHtml).toContain('2 chapters');
    expect(out.shortHtml).toContain('3 Qs (17.5 marks)');
    expect(out.shortHtml).toContain('Group A: 1 ch');
    expect(out.shortHtml).toContain('Group B: 1 ch');
    expect(out.shortHtml).toContain('2.5m: 1 · 5m: 1 · 10m: 1');
    expect(out.shortHtml).toContain('target is 50');
    expect(out.okHtml).not.toContain('target is 15');
  });

  it('renders Gandaki Paper I weighted projection in READINESS and routes unified library tabs', async () => {
    const out = await p.ev(`(() => {
      S.prog = {
        total: 40, correct: 28,
        sessions: [
          { at: Date.now(), mode: 'exam', pct: 70, total: 20, correct: 14, lv: 'level7' },
          { at: Date.now() - 3600000, mode: 'exam', pct: 80, total: 10, correct: 8, lv: 'gk' },
          { at: Date.now() - 7200000, mode: 'flashcard', pct: 60, total: 10, correct: 6, lv: 'iq' }
        ]
      };
      const rd = READINESS.compute();
      UI.go('studydocs');
      const libTabPdfs = UI.cur + ':' + LIB_HUB_TABS.current();
      UI.go('qna');
      const libTabQna = UI.cur + ':' + LIB_HUB_TABS.current();
      return { rd, libTabPdfs, libTabQna };
    })()`);
    expect(out.rd.projectedMark).toBeGreaterThan(0);
    expect(out.rd.passMark).toBe(40);
    expect(out.rd.breakdown.gk.max).toBe(25);
    expect(out.rd.breakdown.iq.max).toBe(25);
    expect(out.rd.breakdown.tech.max).toBe(50);
    expect(out.libTabPdfs).toBe('library:pdfs');
    expect(out.libTabQna).toBe('library:qna');
  });
});
