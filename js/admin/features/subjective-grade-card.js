// js/admin/features/subjective-grade-card.js — the reusable grading card +
// Speed Grade Deck (1-card-at-a-time inline PDF preview + ±0.5 steppers).
// MUST load AFTER: core.js (ADMIN, $, esc, escAttrJs, badge, initials,
// relTime, fullTime, TOAST, BUSY, MODAL). Uses openPdf, SUBJ_PDF.open,
// PDF_ANNOTATE.open, fetchSubmissionPdf, SUBJ_STORE at call time only.

const RUBRIC_CHIPS = ['Clear steps', 'Missing units', 'Good diagram', 'Review formula'];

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

function gradeCard(s, ns, defaultMarks, showQuestion){
  const graded = s.status === 'graded';
  const marks = s.questionMarks || defaultMarks;
  const id = escAttrJs(s.id);
  const hasPdf = !!(s.pdfUrl && typeof driveFileId === 'function' && driveFileId(s.pdfUrl));
  const replaced = !!s.pdfReplacedAt;
  const canGrade = ADMIN.can('subjective_grade');
  const rubricRow = !graded && canGrade
    ? '<div class="rubric-chips" aria-label="Quick feedback chips">' +
        RUBRIC_CHIPS.map(c =>
          '<button type="button" class="rubric-chip" data-on-click="_appendRubric(\'' + ns + '\',\'' + id + '\',\'' + escAttrJs(c) + '\')">+ ' + esc(c) + '</button>'
        ).join('') +
      '</div>'
    : '';
  return '<div class="sub-card' + (graded ? ' graded' : '') + '" tabindex="0">' +
    '<div class="sub-top">' +
      '<div><div class="sub-user"><span class="avatar">' + esc(initials(s.username)) + '</span>' + esc(s.username) + '</div>' +
      '<div class="sub-meta"><span title="' + esc(fullTime(s.submittedAt)) + '">' + relTime(s.submittedAt) + '</span>' +
      '<span>Out of ' + marks + '</span></div></div>' +
      '<div class="flex g2 center wrap">' +
        (replaced ? '<span class="badge badge-success flat" title="Replaced ' + esc(fullTime(s.pdfReplacedAt)) + (s.pdfReplacedBy ? ' by ' + esc(s.pdfReplacedBy) : '') + '"><i class="ph ph-check-circle"></i> PDF updated</span>' : '') +
        badge(graded ? 'graded' : 'ungraded', graded ? 'Graded' : 'Needs a score') +
      '</div>' +
    '</div>' +
    (showQuestion && s.questionText ? '<div class="sub-q">' + esc(s.questionText) + '</div>' : '') +
    '<div class="sub-acts">' +
      (hasPdf
        ? '<button class="btn btn-secondary btn-sm" data-on-click="openPdf(\'' + id + '\',\'' + escAttrJs(s.username || '') + '\')"><i class="ph ph-file-pdf"></i> Open answer PDF</button>'
        : '<button class="btn btn-secondary btn-sm" disabled><i class="ph ph-file-pdf"></i> No PDF attached</button>') +
      (hasPdf && canGrade
        ? '<button class="btn btn-quiet btn-sm" data-on-click="SUBJ_PDF.open(\'' + id + '\',\'' + escAttrJs(s.username || '') + '\',\'' + escAttrJs(s.pdfUrl || '') + '\')" title="Overwrite the Drive file with an uploaded copy"><i class="ph ph-upload-simple"></i> Replace PDF</button>'
        : '') +
      (hasPdf && canGrade
        ? '<button class="btn btn-quiet btn-sm" data-on-click="PDF_ANNOTATE.open(\'' + id + '\',\'' + escAttrJs(s.username || '') + '\',\'' + escAttrJs(s.pdfUrl || '') + '\')" title="Read and mark the paper in the browser"><i class="ph ph-highlighter-circle"></i> Mark the paper</button>'
        : '') +
      (graded
        ? '<span class="sub-score">' + s.score + ' / ' + marks + '</span>' +
          '<span class="t-cap">by ' + esc(s.gradedBy || 'admin') + '</span>' +
          '<button class="btn btn-quiet btn-sm" style="margin-left:auto" data-on-click="' + ns + '.regrade(\'' + id + '\')"><i class="ph ph-pencil-simple"></i> Change score</button>'
        : '<label class="sr-only" for="' + ns + '-score-' + id + '">Score out of ' + marks + '</label>' +
          '<input class="input grade-input" type="number" inputmode="decimal" step="0.5" min="0" max="' + marks + '" placeholder="0–' + marks + '" id="' + ns + '-score-' + id + '" data-on-keydown="_gradeKey(event,\'' + ns + '\',\'' + id + '\',' + marks + ')">' +
          '<label class="sr-only" for="' + ns + '-fb-' + id + '">Feedback</label>' +
          '<input class="input feedback-input" type="text" placeholder="Feedback for the student (Ctrl+Enter saves)" id="' + ns + '-fb-' + id + '" data-on-keydown="_gradeKey(event,\'' + ns + '\',\'' + id + '\',' + marks + ')">' +
          '<button class="btn btn-primary btn-sm" data-on-click="' + ns + '.save(\'' + id + '\',' + marks + ')">Save score</button>') +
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
    '<div class="flex g2 mt4"><button class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
    '<button class="btn btn-primary" style="flex:1" id="rg-save" data-on-click="_regradeCommit(\'' + escAttrJs(id) + '\',' + marks + ')">Save score</button></div>',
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
    if (!items || !items.length) return emptyHtml;
    if (this.modeFor(ns) !== 'speed') {
      return items.map(s => gradeCard(s, ns, defaultMarks, showQuestion)).join('');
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
      '</div>' +
      '<div class="field">' +
        '<label for="' + ns + '-fb-' + id + '">Feedback</label>' +
        '<textarea class="textarea" id="' + ns + '-fb-' + id + '" placeholder="Feedback for the student (Ctrl+Enter saves & advances)" data-on-keydown="_gradeKey(event,\'' + ns + '\',\'' + id + '\',' + marks + ')">' + fbValue + '</textarea>' +
        '<div class="rubric-chips" aria-label="Quick feedback chips">' +
          RUBRIC_CHIPS.map(c =>
            '<button type="button" class="rubric-chip" data-on-click="_appendRubric(\'' + ns + '\',\'' + id + '\',\'' + escAttrJs(c) + '\')">+ ' + esc(c) + '</button>'
          ).join('') +
        '</div>' +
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

    return head + '<div class="sg-deck">' + preview + panel + '</div>';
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
  }
};

window.SPEED_GRADE    = SPEED_GRADE;
window._regradeCommit = _regradeCommit;
window._appendRubric  = _appendRubric;
window._gradeKey      = _gradeKey;