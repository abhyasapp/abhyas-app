// js/admin/features/subjective-grade-card.js — the reusable grading card +
// Speed Grade Deck (1-card-at-a-time inline PDF preview + ±0.5 steppers).
// MUST load AFTER: core.js (ADMIN, $, esc, escAttrJs, badge, initials,
// relTime, fullTime, TOAST, BUSY, MODAL). Uses openPdf, SUBJ_PDF.open,
// PDF_ANNOTATE.open, fetchSubmissionPdf, SUBJ_STORE at call time only.

const RUBRIC_DEFAULTS = ['Clear steps', 'Missing units', 'Good diagram', 'Review formula', 'Show working', 'Check SI units'];

const ADMIN_RUBRICS = {
  KEY: 'abhyas_admin_rubric_presets',
  list(){
    let custom = [];
    try {
      const raw = JSON.parse(localStorage.getItem(this.KEY) || '[]');
      if (Array.isArray(raw)) custom = raw.map(x => String(x || '').trim()).filter(Boolean);
    } catch (e) { custom = []; }
    const seen = new Set(RUBRIC_DEFAULTS.map(x => x.toLowerCase()));
    const clean = [];
    custom.forEach(c => {
      const k = c.toLowerCase();
      if (!seen.has(k)) { seen.add(k); clean.push(c); }
    });
    return RUBRIC_DEFAULTS.map(t => ({ text: t, custom: false })).concat(clean.map(t => ({ text: t, custom: true })));
  },
  _saveCustom(arr){
    try { localStorage.setItem(this.KEY, JSON.stringify(arr.slice(0, 20))); } catch (e) {}
  },
  openAdd(ns){
    MODAL.sheet('Add rubric preset',
      '<div class="field"><label for="rb-new-txt">Feedback chip text</label>' +
      '<input class="input" id="rb-new-txt" maxlength="48" placeholder="e.g. Units verified or Incomplete FBD" autocomplete="off"></div>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
      '<button type="button" class="btn btn-primary" style="flex:1" data-on-click="ADMIN_RUBRICS.commitAdd(\'' + escAttrJs(ns || '') + '\')">Add preset</button></div>',
      { wide: false });
    setTimeout(() => { const el = $('rb-new-txt'); if (el) el.focus(); }, 40);
  },
  commitAdd(ns){
    const val = String(($('rb-new-txt') || {}).value || '').trim();
    if (!val) return TOAST.show('Enter preset text first', 'error');
    const cur = this.list().filter(x => x.custom).map(x => x.text);
    if (!this.list().some(x => x.text.toLowerCase() === val.toLowerCase())) cur.push(val);
    this._saveCustom(cur);
    MODAL.close('sheet');
    TOAST.show('Rubric preset added', 'success', 1600);
    if (ns && window[ns] && typeof window[ns].render === 'function') window[ns].render();
  },
  remove(text, ns){
    const want = String(text || '').toLowerCase();
    const next = this.list().filter(x => x.custom && x.text.toLowerCase() !== want).map(x => x.text);
    this._saveCustom(next);
    if (ns && window[ns] && typeof window[ns].render === 'function') window[ns].render();
  },
  CRITERIA: ['Concept', 'Steps', 'Units & Diagram', 'Presentation'],
  setCriterion(ns, id, crit, rating){
    const el = $(ns + '-fb-' + id);
    if (!el) return;
    const raw = String(el.value || '');
    const m = raw.match(/\[Rubric:\s*([^\]]*)\]/i);
    const map = new Map();
    if (m && m[1]) {
      m[1].split(';').forEach(part => {
        const kv = part.split('=');
        if (kv.length === 2) {
          const k = kv[0].trim();
          const v = kv[1].trim();
          if (k && v) map.set(k.toLowerCase(), { k, v });
        }
      });
    }
    const key = String(crit || '').toLowerCase();
    const cur = map.get(key);
    if (cur && cur.v.toLowerCase() === String(rating || '').toLowerCase()) {
      map.delete(key);
    } else {
      map.set(key, { k: crit, v: rating });
    }
    const withoutTag = raw.replace(/\s*\[Rubric:\s*[^\]]*\]/gi, '').trim();
    const tagStr = map.size ? '[Rubric: ' + [...map.values()].map(x => x.k + '=' + x.v).join('; ') + ']' : '';
    el.value = [withoutTag, tagStr].filter(Boolean).join(withoutTag && tagStr ? ' ' : '');
    const box = document.getElementById(ns + '-crit-' + id);
    if (box) {
      box.querySelectorAll('button[data-crit]').forEach(btn => {
        const cKey = String(btn.dataset.crit || '').toLowerCase();
        const rVal = String(btn.dataset.rate || '').toLowerCase();
        const hit = map.get(cKey);
        const on = !!(hit && hit.v.toLowerCase() === rVal);
        btn.classList.toggle('is-on', on);
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    el.focus();
  },
  renderHtml(ns, id){
    const list = this.list();
    return '<div class="rubric-chips" aria-label="Quick feedback chips">' +
      list.map(c =>
        '<span class="rubric-chip-wrap">' +
          '<button type="button" class="rubric-chip" data-on-click="_appendRubric(\'' + ns + '\',\'' + id + '\',\'' + escAttrJs(c.text) + '\')">+ ' + esc(c.text) + '</button>' +
          (c.custom ? '<button type="button" class="rubric-chip-del" aria-label="Remove preset ' + esc(c.text) + '" data-on-click="ADMIN_RUBRICS.remove(\'' + escAttrJs(c.text) + '\',\'' + ns + '\')">×</button>' : '') +
        '</span>'
      ).join('') +
      '<button type="button" class="rubric-chip rubric-chip-add" data-on-click="ADMIN_RUBRICS.openAdd(\'' + ns + '\')">+ Custom preset</button>' +
    '</div>' +
    '<details class="sg-rubric-details">' +
      '<summary><i class="ph ph-list-checks"></i> Criterion rubric tags (optional)</summary>' +
      '<div class="sg-crit-grid" id="' + ns + '-crit-' + id + '">' +
        this.CRITERIA.map(c =>
          '<div class="sg-crit-row">' +
            '<span class="sg-crit-lbl">' + esc(c) + '</span>' +
            '<div class="sg-crit-btns">' +
              ['Good', 'Fair', 'Fix'].map(rate =>
                '<button type="button" class="sg-crit-btn is-' + rate.toLowerCase() + '" data-crit="' + esc(c) + '" data-rate="' + rate + '" aria-pressed="false" data-on-click="ADMIN_RUBRICS.setCriterion(\'' + ns + '\',\'' + id + '\',\'' + escAttrJs(c) + '\',\'' + rate + '\')">' + rate + '</button>'
              ).join('') +
            '</div>' +
          '</div>'
        ).join('') +
      '</div>' +
    '</details>';
  }
};

function _appendRubric(ns, id, text){
  const el = $(ns + '-fb-' + id);
  if (!el) return;
  const cur = (el.value || '').trim();
  if (!cur) el.value = text;
  else if (!cur.toLowerCase().includes(text.toLowerCase())) el.value = cur + ' · ' + text;
  el.focus();
}

function _gradeKey(ev, ns, id, marks){
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
    ev.preventDefault();
    if (window.SPEED_GRADE && SPEED_GRADE.modeFor(ns) === 'speed') {
      SPEED_GRADE.saveAndNext(ns, id, marks);
      return;
    }
    if (window[ns] && typeof window[ns].save === 'function') window[ns].save(id, marks);
  }
}

const BULK_GRADE = {
  _sel: {},
  _items: {},
  _setFor(ns){
    if (!this._sel[ns]) this._sel[ns] = new Set();
    return this._sel[ns];
  },
  setItems(ns, items){
    this._items[ns] = Array.isArray(items) ? items : [];
    const valid = new Set(this._items[ns].map(x => String(x.id)));
    const set = this._setFor(ns);
    [...set].forEach(id => { if (!valid.has(id)) set.delete(id); });
  },
  toggle(ns, id, on){
    const set = this._setFor(ns);
    if (on) set.add(String(id)); else set.delete(String(id));
    this.syncBar(ns);
  },
  selectUngraded(ns){
    const set = this._setFor(ns);
    set.clear();
    (this._items[ns] || []).forEach(s => { if (s.status !== 'graded') set.add(String(s.id)); });
    this._repaintChecks(ns);
  },
  selectAll(ns){
    const set = this._setFor(ns);
    set.clear();
    (this._items[ns] || []).forEach(s => set.add(String(s.id)));
    this._repaintChecks(ns);
  },
  clear(ns){
    this._setFor(ns).clear();
    this._repaintChecks(ns);
  },
  _repaintChecks(ns){
    const set = this._setFor(ns);
    document.querySelectorAll('input.sg-bulk-cb[data-bulk-ns="' + ns + '"]').forEach(cb => {
      cb.checked = set.has(String(cb.dataset.bulkId || ''));
    });
    this.syncBar(ns);
  },
  syncBar(ns){
    const bar = $(ns + '-bulk-bar');
    if (!bar) return;
    const countEl = $(ns + '-bulk-count');
    const n = this._setFor(ns).size;
    if (countEl) countEl.textContent = n + ' selected';
    const applyBtn = $(ns + '-bulk-apply');
    if (applyBtn) applyBtn.disabled = n === 0;
  },
  barHtml(ns, defaultMarks){
    const items = this._items[ns] || [];
    if (!items.length || !ADMIN.can('subjective_grade')) return '';
    const n = this._setFor(ns).size;
    const ungradedN = items.filter(x => x.status !== 'graded').length;
    return '<div class="bulk-bar" id="' + ns + '-bulk-bar">' +
      '<div class="flex g2 center wrap">' +
        '<span class="t-foot mono" id="' + ns + '-bulk-count">' + n + ' selected</span>' +
        (ungradedN ? '<button type="button" class="btn btn-quiet btn-xs" data-on-click="BULK_GRADE.selectUngraded(\'' + ns + '\')">Select ungraded (' + ungradedN + ')</button>' : '') +
        '<button type="button" class="btn btn-quiet btn-xs" data-on-click="BULK_GRADE.selectAll(\'' + ns + '\')">Select all</button>' +
        '<button type="button" class="btn btn-quiet btn-xs" data-on-click="BULK_GRADE.clear(\'' + ns + '\')">Clear</button>' +
      '</div>' +
      '<div class="flex g2 center wrap">' +
        '<input type="number" class="input grade-input" id="' + ns + '-bulk-score" min="0" max="' + defaultMarks + '" step="0.5" placeholder="0–' + defaultMarks + '" aria-label="Bulk score">' +
        '<input type="text" class="input feedback-input" id="' + ns + '-bulk-fb" placeholder="Bulk feedback (optional)" aria-label="Bulk feedback">' +
        '<button type="button" class="btn btn-primary btn-sm" id="' + ns + '-bulk-apply" data-on-click="BULK_GRADE.apply(\'' + ns + '\',' + defaultMarks + ')"' + (n ? '' : ' disabled') + '><i class="ph ph-checks"></i> Apply to selected</button>' +
      '</div>' +
    '</div>';
  },
  async apply(ns, defaultMarks){
    const ids = [...this._setFor(ns)];
    if (!ids.length) return TOAST.show('Select at least one submission', 'warning');
    const rawScore = parseFloat(($(ns + '-bulk-score') || {}).value);
    if (!isFinite(rawScore) || rawScore < 0 || rawScore > defaultMarks) {
      return TOAST.show('Enter a score between 0 and ' + defaultMarks, 'error');
    }
    const fb = String(($(ns + '-bulk-fb') || {}).value || '').trim();
    const ok = await CONFIRM.ask({
      title: 'Apply score to ' + ids.length + ' submissions?',
      body: 'Set score to <b>' + rawScore + '</b>' + (fb ? (' with feedback “' + esc(fb) + '”') : '') + ' for ' + ids.length + ' selected submissions?',
      confirmText: 'Apply scores'
    });
    if (!ok) return;
    BUSY.start();
    let done = 0, fail = 0;
    const byId = new Map((this._items[ns] || []).map(x => [String(x.id), x]));
    try {
      for (const id of ids) {
        const sub = byId.get(String(id));
        const maxM = Number(sub && sub.questionMarks) || defaultMarks;
        const clamped = Math.min(maxM, Math.max(0, rawScore));
        try {
          const r = await ADMIN.post('adminGradeSubjectiveSubmission', { id, score: clamped, feedback: fb });
          if (r && r.success) done++; else fail++;
        } catch (e) { fail++; }
      }
      this._setFor(ns).clear();
      await SUBJ_STORE.load(true);
      if (window[ns] && typeof window[ns].render === 'function') window[ns].render();
      TOAST.show(fail ? ('Graded ' + done + ', ' + fail + ' failed') : ('Graded ' + done + ' submissions'), fail ? 'warning' : 'success', 3000);
    } finally {
      BUSY.stop();
    }
  },
  exportCSV(ns, defaultMarks){
    const items = this._items[ns] || [];
    if (!items.length) return TOAST.show('Nothing to export in this view', 'warning');
    const nameMap = { SUBJ_QOTD: 'qotd_marksheet.csv', SUBJ_HOURLY: 'hourly_marksheet.csv', SUBJ_EXAM: 'exam_marksheet.csv' };
    ADMIN.downloadCSV(ADMIN.toCSV(
      ['ID', 'Kind', 'Student', 'Submitted At', 'Status', 'Score', 'Max Marks', 'Feedback', 'Graded By'],
      items.map(s => [
        s.id || '', s.kind || '', s.username || '',
        s.submittedAt ? new Date(s.submittedAt).toISOString() : '',
        s.status || 'pending',
        s.status === 'graded' && s.score != null ? s.score : '',
        s.questionMarks || defaultMarks,
        s.feedback || '',
        s.gradedBy || ''
      ])
    ), nameMap[ns] || 'marksheet.csv');
    TOAST.show('Marksheet CSV downloaded', 'success', 2000);
  }
};

function gradeCard(s, ns, defaultMarks, showQuestion){
  const graded = s.status === 'graded';
  const marks = s.questionMarks || defaultMarks;
  const id = escAttrJs(s.id);
  const hasPdf = !!(s.pdfUrl && typeof driveFileId === 'function' && driveFileId(s.pdfUrl));
  const replaced = !!s.pdfReplacedAt;
  const canGrade = ADMIN.can('subjective_grade');
  const checked = BULK_GRADE._setFor(ns).has(String(s.id));
  const rubricRow = !graded && canGrade ? ADMIN_RUBRICS.renderHtml(ns, id) : '';
  return '<div class="sub-card' + (graded ? ' graded' : '') + '" tabindex="0">' +
    '<div class="sub-top">' +
      '<div class="flex g2 center">' +
        (canGrade ? '<input type="checkbox" class="sg-bulk-cb" data-bulk-ns="' + ns + '" data-bulk-id="' + esc(String(s.id)) + '"' + (checked ? ' checked' : '') + ' data-on-change="BULK_GRADE.toggle(\'' + ns + '\',\'' + id + '\',this.checked)" aria-label="Select ' + esc(s.username || 'submission') + '">' : '') +
        '<div><div class="sub-user"><span class="avatar">' + esc(initials(s.username)) + '</span>' + esc(s.username) + '</div>' +
        '<div class="sub-meta"><span title="' + esc(fullTime(s.submittedAt)) + '">' + relTime(s.submittedAt) + '</span>' +
        '<span>Out of ' + marks + '</span></div></div>' +
      '</div>' +
      '<div class="flex g2 center wrap">' +
        (replaced ? '<span class="badge badge-success flat" title="Replaced ' + esc(fullTime(s.pdfReplacedAt)) + (s.pdfReplacedBy ? ' by ' + esc(s.pdfReplacedBy) : '') + '"><i class="ph ph-check-circle"></i> PDF updated</span>' : '') +
        badge(graded ? 'graded' : 'ungraded', graded ? 'Graded' : 'Needs a score') +
      '</div>' +
    '</div>' +
    (showQuestion && s.questionText ? '<div class="sub-q">' + esc(s.questionText) + '</div>' : '') +
    '<div class="sub-acts">' +
      (hasPdf
        ? '<button type="button" class="btn btn-secondary btn-sm" data-on-click="openPdf(\'' + id + '\',\'' + escAttrJs(s.username || '') + '\')"><i class="ph ph-file-pdf"></i> Open answer PDF</button>'
        : '<button type="button" class="btn btn-secondary btn-sm" disabled><i class="ph ph-file-pdf"></i> No PDF attached</button>') +
      (hasPdf && canGrade
        ? '<button type="button" class="btn btn-quiet btn-sm" data-on-click="SUBJ_PDF.open(\'' + id + '\',\'' + escAttrJs(s.username || '') + '\',\'' + escAttrJs(s.pdfUrl || '') + '\')" title="Overwrite the Drive file with an uploaded copy"><i class="ph ph-upload-simple"></i> Replace PDF</button>'
        : '') +
      (hasPdf && canGrade
        ? '<button type="button" class="btn btn-quiet btn-sm" data-on-click="PDF_ANNOTATE.open(\'' + id + '\',\'' + escAttrJs(s.username || '') + '\',\'' + escAttrJs(s.pdfUrl || '') + '\')" title="Read and mark the paper in the browser"><i class="ph ph-highlighter-circle"></i> Mark the paper</button>'
        : '') +
      (graded
        ? '<span class="sub-score">' + s.score + ' / ' + marks + '</span>' +
          '<span class="t-cap">by ' + esc(s.gradedBy || 'admin') + '</span>' +
          '<button type="button" class="btn btn-quiet btn-sm" style="margin-left:auto" data-on-click="' + ns + '.regrade(\'' + id + '\')"><i class="ph ph-pencil-simple"></i> Change score</button>'
        : '<label class="sr-only" for="' + ns + '-score-' + id + '">Score out of ' + marks + '</label>' +
          '<input class="input grade-input" type="number" inputmode="decimal" step="0.5" min="0" max="' + marks + '" placeholder="0–' + marks + '" id="' + ns + '-score-' + id + '" data-on-keydown="_gradeKey(event,\'' + ns + '\',\'' + id + '\',' + marks + ')">' +
          '<label class="sr-only" for="' + ns + '-fb-' + id + '">Feedback</label>' +
          '<input class="input feedback-input" type="text" placeholder="Feedback for the student (Ctrl+Enter saves)" id="' + ns + '-fb-' + id + '" data-on-keydown="_gradeKey(event,\'' + ns + '\',\'' + id + '\',' + marks + ')">' +
          '<button type="button" class="btn btn-primary btn-sm" data-on-click="' + ns + '.save(\'' + id + '\',' + marks + ')">Save score</button>') +
    '</div>' +
    rubricRow +
    (graded && s.feedback ? '<div class="sub-feedback">' + esc(s.feedback) + '</div>' : '') +
  '</div>';
}

async function saveGrade(ns, id, maxMarks, rerender){
  const scoreEl = $(ns + '-score-' + id);
  const fbEl = $(ns + '-fb-' + id);
  const score = parseFloat(scoreEl?.value);
  if (!isFinite(score) || score < 0 || score > maxMarks) {
    if (scoreEl) { scoreEl.classList.add('invalid'); scoreEl.focus(); }
    return TOAST.show('Enter a score between 0 and ' + maxMarks, 'error');
  }
  BUSY.start();
  try {
    const r = await ADMIN.post('adminGradeSubjectiveSubmission', { id, score, feedback: fbEl?.value || '' });
    if (!r.success) throw new Error(r.error || 'Could not save that score.');
    TOAST.show('Score saved', 'success', 2000);
    await SUBJ_STORE.load(true);
    rerender();
  } catch(e){ TOAST.show(e.message, 'error'); }
  BUSY.stop();
}

function regradeSheet(ns, id, defaultMarks, rerender){
  const s = SUBJ_STORE.all.find(x => x.id === id);
  if (!s) return;
  const marks = s.questionMarks || defaultMarks;
  MODAL.sheet('Change score — ' + s.username,
    '<div class="field"><label for="rg-score">Score out of ' + marks + '</label>' +
    '<input class="input mono" type="number" inputmode="decimal" step="0.5" id="rg-score" min="0" max="' + marks + '" value="' + (s.score ?? '') + '"></div>' +
    '<div class="field"><label for="rg-fb">Feedback</label>' +
    '<textarea class="textarea" id="rg-fb" placeholder="Optional note for the student">' + esc(s.feedback || '') + '</textarea></div>' +
    '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
    '<button type="button" class="btn btn-primary" style="flex:1" id="rg-save" data-on-click="_regradeCommit(\'' + escAttrJs(id) + '\',' + marks + ')">Save score</button></div>',
    { wide:false });
  window._regradeAfter = rerender;
}
async function _regradeCommit(id, marks){
  const n = parseFloat($('rg-score').value);
  if (!isFinite(n) || n < 0 || n > marks) { $('rg-score').classList.add('invalid'); return TOAST.show('Enter a score between 0 and ' + marks, 'error'); }
  const btn = $('rg-save');
  btn.classList.add('loading');
  try {
    const r = await ADMIN.post('adminGradeSubjectiveSubmission', { id, score:n, feedback: $('rg-fb').value });
    if (!r.success) throw new Error(r.error);
    MODAL.close('sheet');
    TOAST.show('Score updated', 'success');
    await SUBJ_STORE.load(true);
    if (window._regradeAfter) window._regradeAfter();
  } catch(e){ TOAST.show(e.message, 'error'); }
  btn.classList.remove('loading');
}

const SPEED_GRADE = {
  KEY: 'abhyas_admin_grade_mode',
  TOGGLE_ID: { SUBJ_QOTD: 'qotd-mode-toggle', SUBJ_HOURLY: 'hourly-mode-toggle', SUBJ_EXAM: 'exam-mode-toggle' },
  idByNs: {},
  _itemsByNs: {},
  _pdfBytes: {},

  _readPrefs(){
    try { return JSON.parse(localStorage.getItem(this.KEY) || '{}') || {}; }
    catch(e){ return {}; }
  },
  _writePrefs(p){
    try { localStorage.setItem(this.KEY, JSON.stringify(p)); } catch(e){}
  },
  modeFor(ns){
    const m = this._readPrefs()[ns];
    return m === 'speed' ? 'speed' : 'list';
  },
  setMode(ns, mode){
    const next = mode === 'speed' ? 'speed' : 'list';
    const prefs = this._readPrefs();
    prefs[ns] = next;
    this._writePrefs(prefs);
    this.syncToggle(ns);
    if (window[ns] && typeof window[ns].render === 'function') window[ns].render();
  },
  syncToggle(ns){
    const box = $(this.TOGGLE_ID[ns]);
    if (!box) return;
    const mode = this.modeFor(ns);
    box.querySelectorAll('button[data-sg-mode]').forEach(btn => {
      const on = btn.dataset.sgMode === mode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  },

  stepScore(ns, id, maxMarks, delta){
    const el = $(ns + '-score-' + id);
    if (!el) return null;
    const raw = parseFloat(el.value);
    let next;
    if (!isFinite(raw)) {
      next = delta >= 0 ? Math.min(maxMarks, delta) : Math.max(0, maxMarks + delta);
    } else {
      next = Math.max(0, Math.min(maxMarks, raw + delta));
    }
    next = Math.round(next * 10) / 10;
    el.value = String(next);
    el.classList.remove('invalid');
    return next;
  },

  setPreset(ns, id, maxMarks, ratio){
    const el = $(ns + '-score-' + id);
    if (!el) return null;
    const max = Number(maxMarks) || 0;
    const next = Math.round(Math.max(0, Math.min(max, max * Number(ratio))) * 2) / 2;
    el.value = String(next);
    el.classList.remove('invalid');
    return next;
  },

  _resolveIndex(ns, items){
    if (!items.length) return -1;
    const wanted = this.idByNs[ns];
    if (wanted) {
      const idx = items.findIndex(x => x.id === wanted);
      if (idx !== -1) return idx;
    }
    const firstPending = items.findIndex(x => x.status !== 'graded');
    const chosen = firstPending !== -1 ? firstPending : 0;
    this.idByNs[ns] = items[chosen].id;
    return chosen;
  },

  nav(ns, delta){
    const items = this._itemsByNs[ns] || [];
    if (!items.length) return;
    const cur = Math.max(0, this._resolveIndex(ns, items));
    const next = (cur + delta + items.length) % items.length;
    this.idByNs[ns] = items[next].id;
    if (window[ns] && typeof window[ns].render === 'function') window[ns].render();
  },

  nextUngraded(ns){
    const items = this._itemsByNs[ns] || [];
    if (!items.length) return;
    const cur = Math.max(0, this._resolveIndex(ns, items));
    for (let step = 1; step <= items.length; step++) {
      const cand = items[(cur + step) % items.length];
      if (cand.status !== 'graded') {
        this.idByNs[ns] = cand.id;
        if (window[ns] && typeof window[ns].render === 'function') window[ns].render();
        return;
      }
    }
    TOAST.show('All items in this view are graded.', 'success', 2200);
  },

  async saveAndNext(ns, id, maxMarks){
    const scoreEl = $(ns + '-score-' + id);
    const fbEl = $(ns + '-fb-' + id);
    const score = parseFloat(scoreEl?.value);
    if (!isFinite(score) || score < 0 || score > maxMarks) {
      if (scoreEl) { scoreEl.classList.add('invalid'); scoreEl.focus(); }
      return TOAST.show('Enter a score between 0 and ' + maxMarks, 'error');
    }
    const items = this._itemsByNs[ns] || [];
    const curIdx = items.findIndex(x => x.id === id);
    let nextId = '';
    for (let step = 1; step < items.length; step++) {
      const cand = items[(Math.max(0, curIdx) + step) % items.length];
      if (cand.id !== id && cand.status !== 'graded') { nextId = cand.id; break; }
    }
    if (!nextId && items.length > 1) {
      nextId = items[(Math.max(0, curIdx) + 1) % items.length].id;
    }

    BUSY.start();
    try {
      const r = await ADMIN.post('adminGradeSubjectiveSubmission', { id, score, feedback: fbEl?.value || '' });
      if (!r.success) throw new Error(r.error || 'Could not save that score.');
      TOAST.show('Score saved', 'success', 1800);
      if (nextId) this.idByNs[ns] = nextId;
      await SUBJ_STORE.load(true);
      if (window[ns] && typeof window[ns].render === 'function') window[ns].render();
    } catch(e){ TOAST.show(e.message || 'Could not save that score.', 'error'); }
    BUSY.stop();
  },

  renderList(ns, items, defaultMarks, showQuestion, emptyHtml){
    this.syncToggle(ns);
    this._itemsByNs[ns] = items || [];
    BULK_GRADE.setItems(ns, items || []);
    if (!items || !items.length) return emptyHtml;
    if (this.modeFor(ns) !== 'speed') {
      return BULK_GRADE.barHtml(ns, defaultMarks) + items.map(s => gradeCard(s, ns, defaultMarks, showQuestion)).join('');
    }
    return this.renderDeck(ns, items, defaultMarks, showQuestion);
  },

  renderDeck(ns, items, defaultMarks, showQuestion){
    const idx = this._resolveIndex(ns, items);
    const s = items[idx];
    const marks = s.questionMarks || defaultMarks;
    const id = escAttrJs(s.id);
    const pendingCount = items.filter(x => x.status !== 'graded').length;
    const graded = s.status === 'graded';
    const hasPdf = !!(s.pdfUrl && typeof driveFileId === 'function' && driveFileId(s.pdfUrl));
    const canGrade = ADMIN.can('subjective_grade');
    const stageId = ns + '-sg-pdf-' + esc(s.id);

    const head = '<div class="sg-head">' +
      '<div class="sg-pos">' +
        '<span>Submission ' + (idx + 1) + ' of ' + items.length + '</span>' +
        '<span class="t-cap">· ' + pendingCount + ' ungraded</span>' +
      '</div>' +
      '<div class="sg-nav">' +
        '<button type="button" class="btn btn-secondary btn-sm" data-on-click="SPEED_GRADE.nav(\'' + ns + '\',-1)"' + (items.length < 2 ? ' disabled' : '') + '><i class="ph ph-caret-left"></i> Prev</button>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-on-click="SPEED_GRADE.nav(\'' + ns + '\',1)"' + (items.length < 2 ? ' disabled' : '') + '>Next <i class="ph ph-caret-right"></i></button>' +
        '<button type="button" class="btn btn-quiet btn-sm" data-on-click="SPEED_GRADE.nextUngraded(\'' + ns + '\')"' + (pendingCount === 0 ? ' disabled' : '') + '>Next ungraded</button>' +
      '</div>' +
    '</div>';

    const preview = '<div class="sg-preview">' +
      '<div class="sg-pdf-bar">' +
        '<div><div class="sub-user"><span class="avatar">' + esc(initials(s.username)) + '</span>' + esc(s.username) + '</div>' +
        '<div class="sub-meta"><span title="' + esc(fullTime(s.submittedAt)) + '">' + relTime(s.submittedAt) + '</span><span>Out of ' + marks + '</span>' +
        (graded ? badge('graded', 'Graded') : badge('ungraded', 'Needs a score')) + '</div></div>' +
        '<div class="flex g2 wrap">' +
          (hasPdf ? '<button type="button" class="btn btn-secondary btn-sm" data-on-click="openPdf(\'' + id + '\',\'' + escAttrJs(s.username || '') + '\')"><i class="ph ph-arrows-out"></i> Full viewer</button>' : '') +
          (hasPdf && canGrade ? '<button type="button" class="btn btn-quiet btn-sm" data-on-click="PDF_ANNOTATE.open(\'' + id + '\',\'' + escAttrJs(s.username || '') + '\',\'' + escAttrJs(s.pdfUrl || '') + '\')"><i class="ph ph-highlighter-circle"></i> Mark paper</button>' : '') +
          (hasPdf && canGrade ? '<button type="button" class="btn btn-quiet btn-sm" data-on-click="SUBJ_PDF.open(\'' + id + '\',\'' + escAttrJs(s.username || '') + '\',\'' + escAttrJs(s.pdfUrl || '') + '\')"><i class="ph ph-upload-simple"></i> Replace</button>' : '') +
        '</div>' +
      '</div>' +
      (showQuestion && s.questionText ? '<div class="sub-q mb3">' + esc(s.questionText) + '</div>' : '') +
      '<div class="sg-pdf-stage" id="' + stageId + '">' +
        (hasPdf
          ? '<div class="sg-pdf-empty"><span class="inline-loader">Loading answer paper…</span></div>'
          : '<div class="sg-pdf-empty"><i class="ph ph-file-dashed" style="font-size:1.5rem"></i><div>No PDF attached to this submission.</div></div>') +
      '</div>' +
    '</div>';

    const scoreValue = graded && s.score != null ? String(s.score) : '';
    const fbValue = graded && s.feedback ? esc(s.feedback) : '';
    const panel = '<div class="sg-panel">' +
      '<div class="field">' +
        '<label for="' + ns + '-score-' + id + '">Score out of ' + marks + '</label>' +
        '<div class="sg-stepper">' +
          '<button type="button" class="sg-step-btn" data-on-click="SPEED_GRADE.stepScore(\'' + ns + '\',\'' + id + '\',' + marks + ',-0.5)" aria-label="Decrease score by 0.5">−0.5</button>' +
          '<input class="input grade-input" type="number" inputmode="decimal" step="0.5" min="0" max="' + marks + '" placeholder="0–' + marks + '" value="' + esc(scoreValue) + '" id="' + ns + '-score-' + id + '" data-on-keydown="_gradeKey(event,\'' + ns + '\',\'' + id + '\',' + marks + ')">' +
          '<button type="button" class="sg-step-btn" data-on-click="SPEED_GRADE.stepScore(\'' + ns + '\',\'' + id + '\',' + marks + ',0.5)" aria-label="Increase score by 0.5">+0.5</button>' +
          '<span class="t-cap mono">/ ' + marks + '</span>' +
        '</div>' +
        '<div class="sg-presets" role="group" aria-label="Quick score presets">' +
          [[0, '0'], [0.4, '40%'], [0.6, '60%'], [0.8, '80%'], [1, '100%']].map(([ratio, lbl], i) => {
            const val = Math.round(Math.max(0, Math.min(marks, marks * ratio)) * 2) / 2;
            return '<button type="button" class="sg-preset-btn" title="Key ' + (i + 1) + ': set score to ' + val + '" ' +
              'data-on-click="SPEED_GRADE.setPreset(\'' + ns + '\',\'' + id + '\',' + marks + ',' + ratio + ')">' +
              lbl + ' <span class="mono">' + val + '</span></button>';
          }).join('') +
        '</div>' +
      '</div>' +
      '<div class="field">' +
        '<label for="' + ns + '-fb-' + id + '">Feedback</label>' +
        '<textarea class="textarea" id="' + ns + '-fb-' + id + '" placeholder="Feedback for the student (Ctrl+Enter saves & advances)" data-on-keydown="_gradeKey(event,\'' + ns + '\',\'' + id + '\',' + marks + ')">' + fbValue + '</textarea>' +
        ADMIN_RUBRICS.renderHtml(ns, id) +
      '</div>' +
      '<div class="sg-actions">' +
        '<button type="button" class="btn btn-primary grow" data-on-click="SPEED_GRADE.saveAndNext(\'' + ns + '\',\'' + id + '\',' + marks + ')">' +
          '<i class="ph ph-check"></i> Save &amp; Next' +
        '</button>' +
        '<button type="button" class="btn btn-secondary" data-on-click="SPEED_GRADE.nav(\'' + ns + '\',1)"' + (items.length < 2 ? ' disabled' : '') + '>Skip</button>' +
      '</div>' +
    '</div>';

    if (hasPdf) {
      setTimeout(() => this.loadInlinePdf(s.id, ns + '-sg-pdf-' + s.id), 0);
    }

    return head +
      '<div class="sg-swipe-hint t-cap"><i class="ph ph-hand-swipe-left"></i> Swipe left to skip · Swipe right to focus score</div>' +
      '<div class="sg-deck" id="' + ns + '-sg-deck" data-sg-ns="' + esc(ns) + '" data-sg-id="' + esc(String(s.id)) + '" data-sg-marks="' + marks + '">' +
        '<div class="sg-swipe-cue" id="' + ns + '-sg-cue" hidden></div>' +
        preview + panel +
      '</div>';
  },

  async loadInlinePdf(id, containerId){
    const box = $(containerId);
    if (!box) return;
    try {
      let bytes = this._pdfBytes[id];
      if (!bytes) {
        if (typeof fetchSubmissionPdf !== 'function') throw new Error('PDF loader unavailable');
        const res = await fetchSubmissionPdf(id);
        const chars = atob(res.base64);
        bytes = new Uint8Array(chars.length);
        for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
        const keys = Object.keys(this._pdfBytes);
        if (keys.length >= 10) delete this._pdfBytes[keys[0]];
        this._pdfBytes[id] = bytes;
      }
      if (!document.getElementById(containerId)) return;
      if (typeof pdfjsLib === 'undefined') {
        box.innerHTML = '<div class="sg-pdf-empty">Inline page preview requires pdf.js. Use <b>Full viewer</b> above to inspect the PDF.</div>';
        return;
      }
      if (pdfjsLib.GlobalWorkerOptions && !pdfjsLib.GlobalWorkerOptions.workerSrc) {
        pdfjsLib.GlobalWorkerOptions.workerSrc = './tools/vendor/pdfjs/pdf.worker.min.js';
      }
      const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
      if (!document.getElementById(containerId)) { try { doc.destroy(); } catch(e){} return; }
      const pagesWrap = document.createElement('div');
      pagesWrap.className = 'sg-pdf-pages';
      box.innerHTML = '';
      box.appendChild(pagesWrap);
      const count = Math.min(doc.numPages || 0, 16);
      const targetW = Math.max(280, (box.clientWidth || 560) - 24);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (let p = 1; p <= count; p++) {
        if (!document.getElementById(containerId)) break;
        const page = await doc.getPage(p);
        const rawVp = page.getViewport({ scale: 1 });
        const scale = Math.min(2.2, targetW / Math.max(1, rawVp.width));
        const vp = page.getViewport({ scale: scale * dpr });
        const canvas = document.createElement('canvas');
        canvas.className = 'sg-pdf-page';
        canvas.width = Math.round(vp.width);
        canvas.height = Math.round(vp.height);
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        pagesWrap.appendChild(canvas);
      }
      if (doc.numPages > count) {
        const more = document.createElement('div');
        more.className = 't-cap';
        more.textContent = 'Showing first ' + count + ' of ' + doc.numPages + ' pages — open Full viewer for all pages.';
        pagesWrap.appendChild(more);
      }
    } catch(e){
      const cur = $(containerId);
      if (cur) {
        cur.innerHTML = '<div class="sg-pdf-empty">Could not render preview (' + esc(e.message || 'error') + '). Use <b>Full viewer</b> above.</div>';
      }
    }
  },
  _handleSwipeEnd(deck, dx){
    const ns = deck && deck.dataset ? deck.dataset.sgNs : '';
    const id = deck && deck.dataset ? deck.dataset.sgId : '';
    if (!ns) return;
    if (dx <= -85) {
      this.nav(ns, 1);
      TOAST.show('Skipped to next submission', 'info', 1400);
    } else if (dx >= 85) {
      const inp = $(ns + '-score-' + id);
      if (inp) {
        inp.focus();
        inp.scrollIntoView && inp.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      TOAST.show('Score focused — pick preset or enter marks', 'info', 1500);
    }
  }
};

(function _bindDeckSwipe(){
  if (typeof document === 'undefined' || document._sgSwipeBound) return;
  document._sgSwipeBound = true;
  let startX = 0, startY = 0, activeDeck = null, engaged = false;
  document.addEventListener('touchstart', e => {
    const deck = e.target && e.target.closest ? e.target.closest('.sg-deck') : null;
    if (!deck || !e.touches || e.touches.length !== 1) return;
    if (e.target.closest('input,textarea,button,select')) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    activeDeck = deck;
    engaged = false;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!activeDeck || !e.touches || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;
    if (!engaged) {
      if (Math.abs(dx) < 20) return;
      if (Math.abs(dy) * 1.2 > Math.abs(dx)) { activeDeck = null; return; }
      engaged = true;
    }
    const clamped = Math.max(-110, Math.min(110, dx));
    activeDeck.style.transform = 'translateX(' + (clamped * 0.35).toFixed(1) + 'px)';
    const cue = activeDeck.querySelector('.sg-swipe-cue');
    if (cue) {
      cue.hidden = Math.abs(dx) < 35;
      cue.textContent = dx < 0 ? '← Skip to next' : '→ Focus score';
      cue.classList.toggle('is-skip', dx < 0);
      cue.classList.toggle('is-score', dx >= 0);
    }
  }, { passive: true });
  const endSwipe = e => {
    if (!activeDeck) return;
    const deck = activeDeck;
    const t = e.changedTouches && e.changedTouches[0];
    const dx = t ? (t.clientX - startX) : 0;
    const wasEngaged = engaged;
    activeDeck = null;
    engaged = false;
    deck.style.transform = '';
    const cue = deck.querySelector('.sg-swipe-cue');
    if (cue) cue.hidden = true;
    if (wasEngaged) SPEED_GRADE._handleSwipeEnd(deck, dx);
  };
  document.addEventListener('touchend', endSwipe, { passive: true });
  document.addEventListener('touchcancel', endSwipe, { passive: true });
})();

window.ADMIN_RUBRICS  = ADMIN_RUBRICS;
window.BULK_GRADE     = BULK_GRADE;
window.SPEED_GRADE    = SPEED_GRADE;
window._regradeCommit = _regradeCommit;
window._appendRubric  = _appendRubric;
window._gradeKey      = _gradeKey;