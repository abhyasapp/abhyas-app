import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

describe('Admin enhancements: Rubrics, Bulk Grading, Swipe Triage, Bank Validator & Cohort CSV', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'admin.html', {
      fetchReply: () => 'window.ChapterData = window.ChapterData || [];',
      waitMs: 1000,
    });
  }, 120000);
  afterAll(() => p && p.close());

  it('persists custom ADMIN_RUBRICS presets and renders bulk controls + swipe triage', async () => {
    const out = await p.ev(`(() => {
      localStorage.removeItem(ADMIN_RUBRICS.KEY);
      ADMIN_RUBRICS._saveCustom(['Verified FBD']);
      const list = ADMIN_RUBRICS.list();
      const hasCustom = list.some(x => x.text === 'Verified FBD' && x.custom === true);
      ADMIN_RUBRICS.remove('Verified FBD');
      const afterRemove = ADMIN_RUBRICS.list().some(x => x.text === 'Verified FBD');

      ADMIN.creds = { user: 'grader', token: 'tok', expires: Date.now() + 3600000 };
      ADMIN._perms = { role: 'owner', features: {} };
      SUBJ_STORE.all = [
        { id: 'q1', kind: 'qotd', username: 'ram', status: 'submitted', questionMarks: 10, questionText: 'Stress block', submittedAt: Date.now() - 5000 },
        { id: 'q2', kind: 'qotd', username: 'sita', status: 'graded', score: 8, questionMarks: 10, questionText: 'Bending', submittedAt: Date.now() - 9000 }
      ];
      SUBJ_STORE.load = async () => {};

      SPEED_GRADE.setMode('SUBJ_QOTD', 'list');
      SUBJ_QOTD.render();
      BULK_GRADE.selectUngraded('SUBJ_QOTD');
      const selectedUngraded = BULK_GRADE._setFor('SUBJ_QOTD').size;
      const barText = document.getElementById('SUBJ_QOTD-bulk-bar').textContent;
      BULK_GRADE.clear('SUBJ_QOTD');

      SPEED_GRADE.setMode('SUBJ_QOTD', 'speed');
      SUBJ_QOTD.render();
      const beforeSwipeId = SPEED_GRADE.idByNs.SUBJ_QOTD;
      SPEED_GRADE._handleSwipeEnd(document.getElementById('SUBJ_QOTD-sg-deck'), -100);
      const afterLeftSwipeId = SPEED_GRADE.idByNs.SUBJ_QOTD;
      SPEED_GRADE.setMode('SUBJ_QOTD', 'list');

      return { hasCustom, afterRemove, selectedUngraded, barText, beforeSwipeId, afterLeftSwipeId };
    })()`);

    expect(out.hasCustom).toBe(true);
    expect(out.afterRemove).toBe(false);
    expect(out.selectedUngraded).toBe(1);
    expect(out.barText).toContain('1 selected');
    expect(out.beforeSwipeId).toBe('q1');
    expect(out.afterLeftSwipeId).toBe('q2');
  });

  it('validates chapter banks for missing stems, <4 options, invalid answer keys, duplicate QIDs, and bad images', async () => {
    const out = await p.ev(`(() => {
      const result = BANK_VALIDATOR.auditChapters([
        {
          fid: 'f1',
          level: 'Level 5',
          chapter: 'Survey',
          questions: [
            { qid: 'Q-101', q: 'Good question stem?', options: ['A', 'B', 'C', 'D'], correct: 1, explanation: 'Valid choice B' },
            { qid: 'Q-101', q: '', options: ['Only 1', 'Only 2'], correct: 9, img: 'not a valid image path' }
          ]
        },
        {
          fid: 'f2',
          level: 'Level 5',
          chapter: 'Broken File',
          error: 'Invalid JSON syntax.'
        }
      ]);
      BANK_VALIDATOR._issues = result.issues;
      BANK_VALIDATOR._summary = { ...result.summary, scannedAt: Date.now() };
      HEALTH.switchTab('validator');
      const metricsHtml = document.getElementById('bv-metrics').innerHTML;
      const codes = result.issues.map(i => i.code);
      return { summary: result.summary, codes, metricsHtml };
    })()`);

    expect(out.summary.files).toBe(2);
    expect(out.summary.questions).toBe(2);
    expect(out.summary.errors).toBe(5); // empty_stem, few_options, bad_correct_idx, duplicate_qid, parse_error
    expect(out.summary.warnings).toBe(2); // missing_explanation, broken_img
    expect(out.codes).toContain('duplicate_qid');
    expect(out.codes).toContain('few_options');
    expect(out.codes).toContain('bad_correct_idx');
    expect(out.codes).toContain('empty_stem');
    expect(out.codes).toContain('broken_img');
    expect(out.codes).toContain('parse_error');
    expect(out.metricsHtml).toContain('Critical errors');
  });

  it('produces formula-neutralized CSV for cohort users and 30-day growth report', async () => {
    const out = await p.ev(`(() => {
      let downloads = [];
      const origDl = ADMIN.downloadCSV;
      ADMIN.downloadCSV = (content, filename) => { downloads.push({ content, filename }); };

      ADMIN.data.users = [
        { username: 'u1', name: '=CMD()', email: 'a@b.np', mobile: '9800000000', status: 'trial', createdAt: '2026-10-01T00:00:00Z' },
        { username: 'u2', name: 'Sita', email: 's@b.np', mobile: '9811111111', status: 'active', permanentAccess: true, createdAt: '2026-10-02T00:00:00Z' }
      ];
      document.getElementById('u-filter').value = 'trial';
      USERS.exportCohortCSV();

      TRENDS.last = {
        totals: { paidRate: 50, awaiting: 1, notPaid: 0, revenueEstimate: 500, amount: 500, periodSignups: 2, periodPaid: 1 },
        series: [{ date: '2026-10-01', signups: 1, paid: 0 }, { date: '2026-10-02', signups: 1, paid: 1 }]
      };
      TRENDS.exportReport();

      ADMIN.downloadCSV = origDl;
      return downloads;
    })()`);

    expect(out.length).toBe(2);
    expect(out[0].filename).toContain('students_cohort_trial_');
    expect(out[0].content).toContain("\"'=CMD()\""); // spreadsheet formula neutralized
    expect(out[0].content).not.toContain('Sita');
    expect(out[1].filename).toBe('abhyas_business_report.csv');
    expect(out[1].content).toContain('Date (NPT)');
    expect(out[1].content).toContain('2026-10-02');
  });

  it('separates Admin Subjective PDFs and Objective Topic Notes and builds obj.<lv>.<ch>.<topic> notes', async () => {
    const out = await p.ev(`(() => {
      STUDYDOCS.list = [
        { id: 'd-subj', category: 'model-answer', chapterId: 'geotech', title: 'Subjective Soil PDF', description: 'Ch1', status: 'published', sortOrder: 10, sizeBytes: 2048, uploadedAt: Date.now() },
        { id: 'd-obj', category: 'notes', chapterId: 'obj.level7.concrete.slump-test', title: 'Slump Values Table', description: '25-75mm low workability', status: 'published', sortOrder: 1, sizeBytes: 1024, uploadedAt: Date.now() }
      ];
      STUDYDOCS.loaded = true;
      STUDYDOCS.setTab('subjective');
      const subjHtml = document.getElementById('studydocs-list').textContent;
      STUDYDOCS.setTab('objective');
      const objHtml = document.getElementById('studydocs-list').textContent;

      STUDYDOCS.openObjUpload();
      document.getElementById('sd-obj-lv').value = 'gk';
      STUDYDOCS._objLvChanged();
      document.getElementById('sd-obj-ch').value = '__custom';
      STUDYDOCS._objChChanged();
      document.getElementById('sd-obj-ch-custom').value = 'nepal_geo';
      document.getElementById('sd-obj-topic').value = 'Rivers & Peaks';
      const chapterId = STUDYDOCS._selectedObjChapterId();
      MODAL.close('sheet');

      return { subjHtml, objHtml, chapterId };
    })()`);

    expect(out.subjHtml).toContain('Subjective Soil PDF');
    expect(out.subjHtml).not.toContain('Slump Values Table');
    expect(out.objHtml).toContain('Slump Values Table');
    expect(out.objHtml).toContain('25-75mm low workability');
    expect(out.objHtml).not.toContain('Subjective Soil PDF');
    expect(out.chapterId).toBe('obj.gk.nepal_geo.rivers-peaks');
  });
});
