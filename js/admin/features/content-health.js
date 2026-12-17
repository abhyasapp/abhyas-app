// js/admin/features/content-health.js — one queue for question quality.
//
// Reports and most-missed questions already live on two separate screens.
// This view joins them by uid so a question that is both reported and heavily
// missed rises to the top, with the evidence and the fix action in one place.
//
// MUST load AFTER: core.js (ADMIN, $, esc, escAttrJs, BUSY, TOAST),
// features/dashboard.js (CHAPTERS, MISSED), report/adminreport.js (QREPORTS).
// All are read at call time.

window.HEALTH = {
  _loading: false,
  _reports: [],
  _missed: [],
  _rows: [],
  _qmap: {},
  _term: '',
  _filter: 'all',

  setFilter(v) {
    this._filter = ['all', 'critical', 'combined', 'reported', 'missed'].includes(v) ? v : 'all';
    const sel = $('ch-filter');
    if (sel && sel.value !== this._filter) sel.value = this._filter;
    this.paint();
  },

  filterCritical() {
    this.setFilter(this._filter === 'critical' ? 'all' : 'critical');
  },

  _isCritical(r) {
    return !!(r && (Number(r.wrongRate) >= 60 || Number(r.open) >= 2));
  },

  search(v) {
    this._term = String(v || '').toLowerCase().trim();
    this.paint();
  },

  clearFilters() {
    this._term = '';
    this._filter = 'all';
    const s = $('ch-search'); if (s) s.value = '';
    const f = $('ch-filter'); if (f) f.value = 'all';
    this.paint();
  },

  _chapter(fileId) {
    try {
      return (typeof CHAPTERS !== 'undefined' && CHAPTERS.labelFor) ? CHAPTERS.labelFor(fileId) : '';
    } catch (e) { return ''; }
  },

  _reason(r) {
    const labels = {
      wrong_answer: 'Wrong answer', unclear: 'Unclear wording', typo: 'Typo',
      incomplete: 'Incomplete', image_problem: 'Image problem', other: 'Other'
    };
    return labels[r] || r || 'Reported';
  },

  _buildRows() {
    const map = new Map();
    const rowFor = (uid, qid) => {
      const key = uid ? 'u:' + uid : 'q:' + qid;
      let row = map.get(key);
      if (!row) {
        row = { key: key, uid: uid || '', qid: qid || null, fileId: '', questionSnapshot: '',
          reportId: '', open: 0, total: 0, reasons: {}, latest: 0,
          wrongRate: null, uniqueStudents: 0, totalAttempts: 0, hasMissed: false };
        map.set(key, row);
      }
      return row;
    };

    (this._reports || []).forEach(r => {
      if (!r) return;
      const row = rowFor(r.uid, r.qid);
      row.fileId = row.fileId || r.fileId || '';
      row.questionSnapshot = row.questionSnapshot || r.questionSnapshot || '';
      row.total++;
      if (r.status === 'open') {
        row.open++;
        if (!row.reportId) row.reportId = r.id;
      } else if (!row.reportId) {
        row.reportId = r.id;
      }
      const reason = r.reason || 'other';
      row.reasons[reason] = (row.reasons[reason] || 0) + 1;
      row.latest = Math.max(row.latest, Number(r.reportedAt) || 0);
    });

    (this._missed || []).forEach(m => {
      if (!m) return;
      const row = rowFor(m.uid, null);
      row.hasMissed = true;
      row.fileId = row.fileId || m.fileId || '';
      if (row.index == null && m.index != null) row.index = Number(m.index);
      row.wrongRate = m.wrongRate != null ? Number(m.wrongRate) : (m.accuracy != null ? 100 - Number(m.accuracy) : null);
      row.uniqueStudents = Math.max(row.uniqueStudents, Number(m.uniqueStudents) || 0);
      row.totalAttempts = Math.max(row.totalAttempts, Number(m.total) || 0);
    });

    this._rows = [...map.values()].map(row => {
      row.chapter = this._chapter(row.fileId);
      row.kind = row.open && row.hasMissed ? 'combined' : row.open ? 'reported' : 'missed';
      row.score = row.open * 12 + (row.wrongRate || 0) + Math.min(20, row.uniqueStudents) + (row.kind === 'combined' ? 10 : 0);
      row.text = this._questionText(row) || row.questionSnapshot;
      return row;
    }).sort((a, b) => b.score - a.score || b.latest - a.latest);
  },

  _questionText(row) {
    if (!row.fileId || row.index == null) return '';
    const list = this._qmap[row.fileId];
    const q = list && list[row.index];
    return q ? (q.q || q.question || q.stem || q.text || '') : '';
  },

  _asList(raw) {
    if (Array.isArray(raw)) return raw;
    if (raw && Array.isArray(raw.questions)) return raw.questions;
    if (raw && Array.isArray(raw.data)) return raw.data;
    if (raw && Array.isArray(raw.items)) return raw.items;
    return null;
  },

  async _hydrate() {
    const want = [...new Set(this._missed
      .filter(m => m && m.fileId && !this._qmap[m.fileId])
      .map(m => m.fileId))].slice(0, 24);
    if (!want.length) return;
    const readEntry = v => {
      if (v == null) return null;
      if (typeof v === 'string') { try { return this._asList(JSON.parse(v)); } catch (e) { return null; } }
      if (v && typeof v.content === 'string') { try { return this._asList(JSON.parse(v.content)); } catch (e) { return null; } }
      return this._asList(v);
    };
    const BATCH = 8;
    for (let i = 0; i < want.length; i += BATCH) {
      const part = want.slice(i, i + BATCH);
      if (part.length) {
        try {
          const b = await ADMIN.post('getFiles', { fileIds: part.join(',') });
          const files = b && b.success ? (b.files || b.data || b.results) : null;
          if (files && typeof files === 'object') {
            part.forEach(fid => { const list = readEntry(files[fid]); if (list) this._qmap[fid] = list; });
          }
        } catch (e) { /* per-file fallback below */ }
      }
      for (const fid of part) {
        if (this._qmap[fid]) continue;
        try {
          const f = await ADMIN.post('getFile', { fileId: fid });
          const list = readEntry(f && (f.result !== undefined ? f.result : f));
          this._qmap[fid] = list || [];
        } catch (e) { this._qmap[fid] = []; }
      }
    }
  },

  async load(force) {
    if (this._loading) return;
    const box = $('ch-list');
    if (!box) return;
    if (!force && this._rows.length) { this.paint(); return; }
    this._loading = true;
    box.innerHTML = '<div class="sk-block"><div class="skeleton sk-80"></div><div class="skeleton sk-60"></div></div>' +
      '<div class="sk-block"><div class="skeleton sk-70"></div><div class="skeleton sk-40"></div></div>';
    let reports = null, missed = null, errors = [];
    try {
      const [rr, mr] = await Promise.all([
        ADMIN.post('adminListQuestionReports').catch(e => ({ success: false, error: e.message })),
        ADMIN.post('adminMostMissedQuestions', { minAttempts: 3, limit: 60, level: '', chapter: '' })
          .catch(e => ({ success: false, error: e.message }))
      ]);
      if (rr && rr.success) reports = rr.reports || rr.qreports || [];
      else errors.push((rr && rr.error) || 'Reports could not load.');
      if (mr && mr.success) missed = mr.results || [];
      else errors.push((mr && mr.error) || 'Most-missed questions could not load.');
      this._reports = reports || [];
      this._missed = missed || [];
      if (reports === null && missed === null) throw new Error(errors.join(' '));
      await this._hydrate();
      this._buildRows();
      this.paint();
      if (errors.length) TOAST.show('Some content health data did not load: ' + errors[0], 'warning', 6000);
    } catch (e) {
      box.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' +
        esc(e.message || 'Could not load content health.') +
        ' <button type="button" class="btn btn-sm btn-quiet" data-on-click="HEALTH.load(true)">Try again</button></span></div>';
    } finally {
      this._loading = false;
    }
  },

  _visible() {
    const t = this._term;
    return this._rows.filter(r => {
      if (this._filter === 'critical' && !this._isCritical(r)) return false;
      if (this._filter === 'combined' && r.kind !== 'combined') return false;
      if (this._filter === 'reported' && !r.open) return false;
      if (this._filter === 'missed' && !r.hasMissed) return false;
      if (!t) return true;
      return [r.text, r.questionSnapshot, r.uid, r.qid, r.chapter]
        .join(' ').toLowerCase().indexOf(t) !== -1;
    });
  },

  _metrics(rows) {
    const box = $('ch-metrics');
    if (!box) return;
    const open = rows.reduce((n, r) => n + r.open, 0);
    const combined = rows.filter(r => r.kind === 'combined').length;
    const wrong = rows.filter(r => Number(r.wrongRate) >= 50).length;
    box.innerHTML =
      '<div class="metric"><div class="v">' + rows.length + '</div><div class="l">Questions in the queue</div></div>' +
      '<div class="metric"><div class="v">' + open + '</div><div class="l">Open reports</div></div>' +
      '<div class="metric"><div class="v">' + combined + '</div><div class="l">Reported and heavily missed</div></div>' +
      '<div class="metric"><div class="v">' + wrong + '</div><div class="l">Missed by half or more</div></div>';
  },

  _rowHtml(r, i) {
    const title = r.text || r.questionSnapshot || ('Question ' + (r.uid || r.qid || ''));
    const reasons = Object.keys(r.reasons).map(k => this._reason(k) + ' \u00d7' + r.reasons[k]).join(' \u00b7 ');
    const reportAction = r.reportId
      ? '<button type="button" class="btn btn-secondary btn-sm" data-on-click="HEALTH.fix(\'' + escAttrJs(r.reportId) + '\')"><i class="ph ph-pencil-simple"></i> Fix the question</button>'
      : '';
    const crit = this._isCritical(r);
    return '<div class="miss">' +
      '<div class="miss-top">' +
        '<div class="miss-q"><div class="t-cap" style="margin-bottom:3px">#' + (i + 1) +
          (crit ? ' <span class="ctag tr">Critical</span>' : '') +
          (r.kind === 'combined' ? ' <span class="ctag tr">Reported + missed</span>' : r.open ? ' <span class="ctag ta">Reported</span>' : ' <span class="ctag">Heavily missed</span>') +
        '</div>' + esc(String(title).slice(0, 260)) + '</div>' +
        '<div class="miss-rate"><div class="v">' + (r.wrongRate == null ? '—' : r.wrongRate + '%') + '</div>' +
          '<div class="l">' + (r.totalAttempts ? r.totalAttempts + ' answers' : 'no practice data') + '</div></div>' +
      '</div>' +
      '<div class="miss-tags">' +
        (r.chapter ? '<span class="badge flat">' + esc(r.chapter) + '</span>' : '') +
        (r.qid ? '<span class="badge flat mono">qid ' + esc(String(r.qid)) + '</span>' : '') +
        (r.open ? '<span class="badge warn">' + r.open + ' open report' + (r.open === 1 ? '' : 's') + '</span>' : '') +
        (r.uniqueStudents ? '<span class="badge flat">' + r.uniqueStudents + ' student' + (r.uniqueStudents === 1 ? '' : 's') + '</span>' : '') +
      '</div>' +
      (reasons ? '<div class="t-cap" style="margin-top:var(--sp-2)">' + esc(reasons) + '</div>' : '') +
      '<div class="miss-meta">' +
        '<span>' + (r.total ? r.total + ' report' + (r.total === 1 ? '' : 's') : 'No reports') + '</span>' +
        (r.latest ? '<span>last ' + esc(relTime(r.latest)) + '</span>' : '') +
      '</div>' +
      '<div class="bg mt3">' + reportAction +
        (r.open ? '<button type="button" class="btn btn-quiet btn-sm" data-on-click="HEALTH.showReports()">Open reports</button>' : '') +
        (r.hasMissed ? '<button type="button" class="btn btn-quiet btn-sm" data-on-click="HEALTH.showMissed()">Most-missed list</button>' : '') +
      '</div>' +
    '</div>';
  },

  _paintAlerts() {
    const box = $('ch-alerts');
    if (!box) return;
    if (!this._rows.length) { box.innerHTML = ''; return; }
    const crits = this._rows.filter(r => this._isCritical(r));
    if (!crits.length) {
      box.innerHTML = '<div class="banner banner-accent"><i class="ph ph-shield-check"></i><span>No critical alerts (&ge;60% wrong rate or 2+ open reports).</span></div>';
      return;
    }
    const highMiss = crits.filter(r => Number(r.wrongRate) >= 60).length;
    const multiRep = crits.filter(r => Number(r.open) >= 2).length;
    const details = [
      highMiss ? highMiss + ' at \u226560% miss rate' : '',
      multiRep ? multiRep + ' with 2+ open reports' : ''
    ].filter(Boolean).join(' \u00b7 ');
    const active = this._filter === 'critical';
    box.innerHTML =
      '<div class="banner banner-danger" style="justify-content:space-between;flex-wrap:wrap">' +
        '<div class="flex center g2"><i class="ph ph-warning-octagon"></i>' +
          '<span><b>' + crits.length + ' critical question' + (crits.length === 1 ? '' : 's') + '</b>' +
          (details ? ' \u00b7 ' + esc(details) : '') + '</span></div>' +
        '<button type="button" class="btn btn-sm ' + (active ? 'btn-quiet' : 'btn-danger') + '" data-on-click="HEALTH.filterCritical()">' +
          (active ? 'Show all' : 'Filter critical (' + crits.length + ')') +
        '</button>' +
      '</div>';
  },

  paint() {
    const rows = this._visible();
    this._paintAlerts();
    this._metrics(rows);
    const box = $('ch-list');
    if (!box) return;
    if (!rows.length) {
      box.innerHTML = '<div class="empty"><i class="ph ph-check-circle"></i><div class="t">Nothing in this queue</div>' +
        '<div class="d">No question matches the current filter. Try All, or reload the data.</div></div>';
      return;
    }
    box.innerHTML = rows.map((r, i) => this._rowHtml(r, i)).join('');
  },

  async fix(reportId) {
    if (typeof QREPORTS === 'undefined') return TOAST.show('The reports screen is not loaded.', 'error');
    try {
      if (!Array.isArray(QREPORTS.all) || !QREPORTS.all.some(r => r.id === reportId)) await QREPORTS.load(true);
      QREPORTS.editQ(reportId);
    } catch (e) { TOAST.show(e.message || 'Could not open that report.', 'error'); }
  },

  showReports() {
    UI.nav('qreports');
  },

  showMissed() {
    UI.nav('dashboard');
    setTimeout(() => {
      const el = $('missed-list');
      if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
  },

  switchTab(tab) {
    const next = tab === 'validator' ? 'validator' : 'queue';
    const bar = $('ch-tabs');
    if (bar) {
      bar.querySelectorAll('button[role="tab"]').forEach(b => {
        const on = b.dataset.tab === next;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
    }
    const qPanel = $('ch-panel-queue');
    const vPanel = $('ch-panel-validator');
    if (qPanel) qPanel.hidden = (next !== 'queue');
    if (vPanel) vPanel.hidden = (next !== 'validator');
    if (next === 'validator' && typeof BANK_VALIDATOR !== 'undefined') BANK_VALIDATOR.init();
  },

  exportCSV() {
    const rows = this._visible();
    if (!rows.length) return TOAST.show('Nothing to export', 'warning');
    ADMIN.downloadCSV(ADMIN.toCSV(
      ['Question', 'UID', 'QID', 'Chapter', 'Open reports', 'Total reports', 'Wrong rate %', 'Students', 'Answers'],
      rows.map(r => [
        r.text || r.questionSnapshot || '', r.uid || '', r.qid || '', r.chapter || '',
        r.open, r.total, r.wrongRate == null ? '' : r.wrongRate, r.uniqueStudents, r.totalAttempts
      ])
    ), 'content_health.csv');
  }
};

window.BANK_VALIDATOR = {
  _scanning: false,
  _inited: false,
  _summary: { files: 0, targetFiles: 0, questions: 0, errors: 0, warnings: 0, scannedAt: 0 },
  _issues: [],
  _filter: 'all',
  _level: '',
  _term: '',

  init() {
    if (!this._inited) {
      this._inited = true;
      this._populateLevels();
    }
    this.paint();
  },

  _populateLevels() {
    const sel = $('bv-level');
    if (!sel || sel.options.length > 1) return;
    if (typeof ChapterData === 'undefined' || typeof ChapterData.levels !== 'function') return;
    try {
      ChapterData.levels().forEach(lv => {
        const label = typeof ChapterData.levelLabel === 'function' ? ChapterData.levelLabel(lv) : lv;
        sel.insertAdjacentHTML('beforeend', '<option value="' + escAttrJs(lv) + '">' + esc(label) + '</option>');
      });
    } catch (e) { window.warnCaught && window.warnCaught('js/admin/features/content-health.js', e); }
  },

  setFilter(v) {
    this._filter = String(v || 'all');
    this.paint();
  },

  setLevel(v) {
    this._level = String(v || '');
  },

  search(v) {
    this._term = String(v || '').toLowerCase().trim();
    this.paint();
  },

  clearFilters() {
    this._filter = 'all';
    this._term = '';
    const f = $('bv-filter'); if (f) f.value = 'all';
    const s = $('bv-search'); if (s) s.value = '';
    this.paint();
  },

  _extractOptions(q) {
    if (!q || typeof q !== 'object') return [];
    if (Array.isArray(q.options)) return q.options.map(x => String(x == null ? '' : x).trim()).filter(Boolean);
    if (Array.isArray(q.opts)) return q.opts.map(x => String(x == null ? '' : x).trim()).filter(Boolean);
    const keys = ['a', 'b', 'c', 'd', 'e'];
    const keyed = keys.map(k => q[k] != null ? q[k] : q[k.toUpperCase()]).filter(v => v != null && String(v).trim() !== '');
    return keyed.map(v => String(v).trim());
  },

  _resolveCorrectIdx(q) {
    if (!q || typeof q !== 'object') return null;
    if (q.correct !== undefined && q.correct !== null && q.correct !== '') return Number(q.correct);
    if (q.ans !== undefined && q.ans !== null && q.ans !== '') {
      const s = String(q.ans).trim().toUpperCase();
      if (/^[A-E]$/.test(s)) return s.charCodeAt(0) - 65;
      return Number(q.ans);
    }
    if (q.answer !== undefined && q.answer !== null && q.answer !== '') return Number(q.answer);
    return null;
  },

  validateQuestion(q, meta) {
    const out = [];
    const stem = String((q && (q.q || q.question || q.Question || q.stem || q.ques || q.text)) || '').trim();
    const qid = q && (q.qid != null ? q.qid : q.id != null ? q.id : q.uid) != null
      ? String(q.qid != null ? q.qid : q.id != null ? q.id : q.uid).trim()
      : '';
    const opts = this._extractOptions(q);
    const corr = this._resolveCorrectIdx(q);
    const exp = String((q && (q.exp || q.explanation || q.solution || q.rationale || q.ans_exp)) || '').trim();
    const img = String((q && (q.img || q.image || q.imgUrl)) || '').trim();
    const base = {
      fid: meta.fid || '',
      level: meta.level || '',
      chapter: meta.chapter || '',
      index: meta.index,
      qid,
      stem: stem.slice(0, 180),
      raw: q || null
    };

    if (!stem) {
      out.push({ ...base, severity: 'error', code: 'empty_stem', label: 'Empty stem', detail: 'Question stem is missing or blank.' });
    }
    if (!qid) {
      out.push({ ...base, severity: 'warning', code: 'missing_qid', label: 'Missing QID', detail: 'No qid/id identifier found on this item.' });
    }
    if (opts.length < 4) {
      out.push({ ...base, severity: 'error', code: 'few_options', label: 'Too few options', detail: 'Found ' + opts.length + ' non-empty option(s); expected at least 4.' });
    }
    if (corr === null || !Number.isInteger(corr) || corr < 0 || (opts.length > 0 && corr >= opts.length)) {
      out.push({ ...base, severity: 'error', code: 'bad_correct_idx', label: 'Invalid answer key', detail: 'Resolved answer index "' + String(q && (q.correct ?? q.ans ?? q.answer ?? 'missing')) + '" is out of range for ' + opts.length + ' options.' });
    }
    if (!exp) {
      out.push({ ...base, severity: 'warning', code: 'missing_explanation', label: 'No explanation', detail: 'Explanation field is empty.' });
    }
    if (img) {
      const okImg = /^(https?:\/\/|data:image\/|assets\/|images\/|img\/|\.\/|\/)/i.test(img) && !/\s/.test(img);
      if (!okImg) {
        out.push({ ...base, severity: 'warning', code: 'broken_img', label: 'Suspect image path', detail: 'Image field "' + img.slice(0, 60) + '" is not a clean URL or relative asset path.' });
      }
    }
    return out;
  },

  auditChapters(entries) {
    const issues = [];
    const seenQids = new Map();
    let totalQuestions = 0;

    (entries || []).forEach(entry => {
      if (!entry) return;
      const meta = {
        fid: entry.fid || '',
        level: entry.level || '',
        chapter: entry.chapter || HEALTH._chapter(entry.fid) || entry.fid || ''
      };
      if (entry.error || !Array.isArray(entry.questions)) {
        issues.push({
          ...meta, index: null, qid: '', stem: '', raw: null,
          severity: 'error', code: 'parse_error', label: 'Unreadable chapter file',
          detail: entry.error || 'Could not parse JSON array of questions.'
        });
        return;
      }
      if (!entry.questions.length) {
        issues.push({
          ...meta, index: null, qid: '', stem: '', raw: null,
          severity: 'warning', code: 'empty_file', label: 'Empty chapter',
          detail: 'Chapter file contains 0 questions.'
        });
        return;
      }
      entry.questions.forEach((q, idx) => {
        totalQuestions++;
        const qMeta = { ...meta, index: idx };
        const qIssues = this.validateQuestion(q, qMeta);
        issues.push(...qIssues);

        const qid = q && (q.qid != null ? q.qid : q.id != null ? q.id : q.uid) != null
          ? String(q.qid != null ? q.qid : q.id != null ? q.id : q.uid).trim()
          : '';
        if (qid) {
          const prev = seenQids.get(qid);
          if (prev) {
            issues.push({
              ...qMeta,
              qid,
              stem: String((q && (q.q || q.question || q.stem || q.text)) || '').trim().slice(0, 180),
              raw: q,
              severity: 'error',
              code: 'duplicate_qid',
              label: 'Duplicate QID',
              detail: 'QID "' + qid + '" also appears in ' + prev + '.'
            });
          } else {
            seenQids.set(qid, (meta.level ? meta.level + ' · ' : '') + meta.chapter + ' #' + (idx + 1));
          }
        }
      });
    });

    const rank = { error: 0, warning: 1 };
    issues.sort((a, b) => (rank[a.severity] - rank[b.severity]) || a.chapter.localeCompare(b.chapter));
    return {
      issues,
      summary: {
        files: (entries || []).length,
        questions: totalQuestions,
        errors: issues.filter(i => i.severity === 'error').length,
        warnings: issues.filter(i => i.severity === 'warning').length
      }
    };
  },

  _readList(v) {
    if (v == null) return { error: 'Empty file response.' };
    if (typeof v === 'string') {
      try {
        const parsed = JSON.parse(v);
        const list = HEALTH._asList(parsed);
        return list ? { questions: list } : { error: 'JSON did not contain a question list.' };
      } catch (e) { return { error: 'Invalid JSON syntax.' }; }
    }
    if (v && v.success === false) return { error: v.error || 'Fetch failed.' };
    if (v && typeof v.content === 'string') return this._readList(v.content);
    const list = HEALTH._asList(v);
    return list ? { questions: list } : { error: 'Unsupported chapter format.' };
  },

  async runScan() {
    if (this._scanning) return;
    if (typeof ChapterData === 'undefined' || typeof ChapterData.allFileRefs !== 'function') {
      return TOAST.show('Chapter metadata has not loaded yet.', 'warning');
    }
    const allRefs = ChapterData.allFileRefs() || [];
    const targetRefs = this._level ? allRefs.filter(r => r.lv === this._level) : allRefs;
    if (!targetRefs.length) return TOAST.show('No chapters found for that level.', 'warning');

    this._scanning = true;
    const btn = $('bv-scan-btn');
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }

    const entries = [];
    const total = targetRefs.length;
    const paintProgress = (done, note) => {
      const st = $('bv-status');
      if (st) st.textContent = note || ('Scanning ' + done + ' / ' + total + ' chapters...');
    };
    paintProgress(0);

    try {
      const BATCH = 6;
      let blocked = '';
      for (let i = 0; i < total; i += BATCH) {
        if (blocked) break;
        const chunk = targetRefs.slice(i, i + BATCH);
        const fids = chunk.map(r => r.fid);
        let batchMap = {};
        try {
          const res = await ADMIN.post('getFiles', { fileIds: fids.join(',') });
          if (res && res.success === false && /session|unauthori[sz]ed/i.test(String(res.error || ''))) {
            blocked = res.error;
            break;
          }
          if (res && res.success) batchMap = res.files || res.data || res.results || {};
        } catch (e) { /* per-file fallback below */ }

        for (const ref of chunk) {
          if (blocked) break;
          const levelName = typeof ChapterData.levelLabel === 'function' ? ChapterData.levelLabel(ref.lv) : ref.lv;
          const chapterName = typeof ChapterData.chapterName === 'function' ? ChapterData.chapterName(ref.lv, ref.ch) : ref.ch;
          let parsed = batchMap && batchMap[ref.fid] !== undefined ? this._readList(batchMap[ref.fid]) : null;
          if (!parsed || parsed.error) {
            try {
              const single = await ADMIN.post('getFile', { fileId: ref.fid });
              if (single && single.success === false && /session|unauthori[sz]ed/i.test(String(single.error || ''))) {
                blocked = single.error;
                break;
              }
              const payload = single && (single.result !== undefined ? single.result : single);
              parsed = this._readList(payload);
            } catch (e) {
              parsed = { error: e.message || 'Network error reading chapter.' };
            }
          }
          entries.push({ fid: ref.fid, level: levelName, chapter: chapterName, ...parsed });
          paintProgress(entries.length);
        }
      }

      if (blocked) {
        paintProgress(entries.length, 'Scan stopped: ' + blocked);
        TOAST.show(blocked, 'error');
      } else {
        const result = this.auditChapters(entries);
        this._issues = result.issues;
        this._summary = { ...result.summary, targetFiles: total, scannedAt: Date.now() };
        paintProgress(total, 'Last scan finished ' + relTime(this._summary.scannedAt) + ' · ' + total + ' chapter(s), ' + this._summary.questions + ' question(s).');
        this.paint();
        TOAST.show(
          result.summary.errors
            ? ('Found ' + result.summary.errors + ' error(s) and ' + result.summary.warnings + ' warning(s)')
            : ('Clean MCQ structure across ' + result.summary.questions + ' questions'),
          result.summary.errors ? 'warning' : 'success'
        );
      }
    } finally {
      this._scanning = false;
      if (btn) { btn.disabled = false; btn.classList.remove('loading'); }
    }
  },

  _visible() {
    const f = this._filter;
    const t = this._term;
    return this._issues.filter(i => {
      if (f === 'error' && i.severity !== 'error') return false;
      if (f === 'warning' && i.severity !== 'warning') return false;
      if (['duplicate_qid', 'bad_correct_idx', 'few_options', 'missing_explanation', 'broken_img'].includes(f) && i.code !== f) return false;
      if (!t) return true;
      return [i.level, i.chapter, i.qid, i.stem, i.label, i.detail, i.fid]
        .join(' ').toLowerCase().includes(t);
    });
  },

  paint() {
    const mBox = $('bv-metrics');
    const s = this._summary;
    if (mBox) {
      mBox.innerHTML =
        '<div class="metric"><div class="v">' + (s.files || 0) + '</div><div class="l">Files scanned</div></div>' +
        '<div class="metric"><div class="v">' + (s.questions || 0) + '</div><div class="l">Questions checked</div></div>' +
        '<div class="metric"><div class="v">' + (s.errors || 0) + '</div><div class="l">Critical errors</div></div>' +
        '<div class="metric"><div class="v">' + (s.warnings || 0) + '</div><div class="l">Warnings</div></div>';
    }
    const list = $('bv-list');
    if (!list) return;
    if (!s.scannedAt) {
      list.innerHTML = '<div class="empty"><i class="ph ph-shield-check"></i><div class="t">Ready to validate the question bank</div>' +
        '<div class="d">Run a scan to check chapter files for invalid answer keys, fewer than 4 options, duplicate QIDs, missing explanations, and broken images.</div></div>';
      return;
    }
    const rows = this._visible();
    if (!rows.length) {
      list.innerHTML = '<div class="empty"><i class="ph ph-check-circle"></i><div class="t">' +
        (this._issues.length ? 'No issues match this filter' : 'All checked questions passed') +
        '</div><div class="d">' +
        (this._issues.length ? 'Adjust the severity or issue filter above.' : 'Zero structural errors or warnings found in this scan.') +
        '</div></div>';
      return;
    }
    const maxShow = 120;
    const shown = rows.slice(0, maxShow);
    list.innerHTML = shown.map((r, idx) => {
      const realIdx = this._issues.indexOf(r);
      const sevBadge = r.severity === 'error'
        ? '<span class="badge badge-danger"><i class="ph ph-x-circle"></i> Error</span>'
        : '<span class="badge badge-warning"><i class="ph ph-warning"></i> Warning</span>';
      return '<div class="bv-item">' +
        '<div class="bv-top">' +
          '<div class="bv-badges">' + sevBadge +
            '<span class="badge flat">' + esc(r.label) + '</span>' +
            (r.level ? '<span class="badge flat">' + esc(r.level) + '</span>' : '') +
            '<span class="badge flat">' + esc(r.chapter) + '</span>' +
            (r.qid ? '<span class="badge flat mono">qid ' + esc(r.qid) + '</span>' : '') +
          '</div>' +
          '<div class="bv-acts">' +
            '<button type="button" class="btn btn-quiet btn-sm" data-on-click="BANK_VALIDATOR.inspect(' + realIdx + ')"><i class="ph ph-code"></i> Inspect</button>' +
          '</div>' +
        '</div>' +
        (r.stem ? '<div class="bv-stem">' + (r.index != null ? '#' + (r.index + 1) + ' · ' : '') + esc(r.stem) + '</div>' : '') +
        '<div class="bv-detail">' + esc(r.detail) + '</div>' +
      '</div>';
    }).join('') + (rows.length > maxShow ? '<div class="t-foot center">Showing first ' + maxShow + ' of ' + rows.length + ' issues — export CSV to view all.</div>' : '');
  },

  inspect(idx) {
    const r = this._issues[idx];
    if (!r) return;
    const json = r.raw ? JSON.stringify(r.raw, null, 2) : '(No raw question payload — file-level error)';
    MODAL.sheet(r.label + ' — ' + r.chapter,
      '<div class="bv-badges mb3">' +
        '<span class="badge ' + (r.severity === 'error' ? 'badge-danger' : 'badge-warning') + '">' + (r.severity === 'error' ? 'Error' : 'Warning') + '</span>' +
        (r.qid ? '<span class="badge flat mono">qid ' + esc(r.qid) + '</span>' : '') +
        (r.fid ? '<span class="badge flat mono">fileId ' + esc(r.fid) + '</span>' : '') +
      '</div>' +
      '<p class="t-callout mb3">' + esc(r.detail) + '</p>' +
      '<pre class="bv-pre">' + esc(json) + '</pre>' +
      '<div class="flex g2 mt4">' +
        (r.qid ? '<button type="button" class="btn btn-secondary btn-sm" data-on-click="copyText(\'' + escAttrJs(r.qid) + '\',\'QID copied\')"><i class="ph ph-copy"></i> Copy QID</button>' : '') +
        '<button type="button" class="btn btn-quiet btn-sm spacer" data-on-click="MODAL.close(\'sheet\')">Close</button>' +
      '</div>',
      { wide: true }
    );
  },

  exportCSV() {
    const rows = this._visible();
    if (!rows.length) return TOAST.show('Run a scan first — nothing to export', 'warning');
    ADMIN.downloadCSV(ADMIN.toCSV(
      ['Severity', 'Code', 'Issue', 'Level', 'Chapter', 'Question #', 'QID', 'File ID', 'Stem', 'Detail'],
      rows.map(r => [
        r.severity, r.code, r.label, r.level, r.chapter,
        r.index != null ? r.index + 1 : '',
        r.qid || '', r.fid || '', r.stem || '', r.detail || ''
      ])
    ), 'bank_health_validator_' + localISODate(new Date()) + '.csv');
    TOAST.show('Validator CSV downloaded', 'success');
  }
};