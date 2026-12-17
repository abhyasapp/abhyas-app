// js/features/subj-exam.js — the 100-mark paper and its 3-hour + 20-minute
// two-phase timer.

/* One place for this screen's messages, so they follow the app's language.
   I18N falls back to the English key, so an untranslated string still reads. */
const SUBJEX_T = (s, v) => (typeof I18N !== 'undefined'
  ? I18N.t(s, v)
  : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m)));

const EXAM_GROUPS = {
  A: { name: "Group A — Structure + Geotech",    marks: 30, chapterIds: ["structure","geotech"] },
  B: { name: "Group B — Water Resource",         marks: 25, chapterIds: ["irrigationAndCo"] },
  C: { name: "Group C — Transportation",         marks: 25, chapterIds: ["transportAndCo"] },
  D: { name: "Group D — Public Health",          marks: 20, chapterIds: ["publicHealth"] }
};

let EXAM = null;
let _examTick = null;
let _pendingExamFile = null;

function _restoreExam() {
  try {
    const raw = localStorage.getItem(LS_EXAM);
    EXAM = raw ? JSON.parse(raw) : null;
  } catch (e) { EXAM = null; }
  if (EXAM && !EXAM.deadlineAt) EXAM = null;
}
function _persistExam() {
  try {
    if (EXAM) localStorage.setItem(LS_EXAM, JSON.stringify(EXAM));
    else localStorage.removeItem(LS_EXAM);
  } catch (e) { window.warnCaught && window.warnCaught('js/features/subj-exam.js', e); }
}
function _clearExam() {
  EXAM = null;
  try { localStorage.removeItem(LS_EXAM); } catch (e) { window.warnCaught && window.warnCaught('js/features/subj-exam.js', e); }
}

function _questionsByGroup(gKey){
  const meta = EXAM_GROUPS[gKey];
  if(!meta) return [];
  return meta.chapterIds.flatMap(id => _questionsByChapter(id));
}

function _generateExam(){
  const sections = [];
  for(const [key, meta] of Object.entries(EXAM_GROUPS)){
    const pool = _questionsByGroup(key).map(q => ({ ...q, marks: _validMarks(q.marks) }));
    const picked = [];
    const used = new Set();
    let remaining = meta.marks;
    for(const q of _shuffle(pool)){
      if(q.marks <= remaining){
        picked.push(q);
        used.add(q.id);
        remaining -= q.marks;
      }
      if(remaining <= 0) break;
    }
    if(remaining > 0){
      for(const q of _shuffle(pool)){
        if(used.has(q.id)) continue;
        const m = Math.min(q.marks, remaining);
        picked.push({ ...q, marks: m });
        used.add(q.id);
        remaining -= m;
        if(remaining <= 0) break;
      }
    }
    sections.push({ group: key, name: meta.name, targetMarks: meta.marks, questions: picked });
  }
  const now = Date.now();
  if (typeof _markSubjAttempted === 'function') {
    _markSubjAttempted(sections.flatMap(s => s.questions.map(q => q.id)));
  }
  return {
    generatedAt: now,
    deadlineAt: now + TIMERS.examSeconds * 1000,
    /* v1.32: the upload window opens when the write timer hits zero. */
    uploadEndsAt: now + (TIMERS.examSeconds + TIMERS.examUploadSeconds) * 1000,
    sections,
    submitted: false,
    submittedAt: 0
  };
}

function _examStepper(step, queued){
  const steps = [
    { n: 1, label: 'Write paper' },
    { n: 2, label: 'Scan / PDF' },
    { n: 3, label: queued ? 'Saved offline' : 'Submitted' }
  ];
  return '<div class="subj-stepper" role="list" aria-label="Paper progress">' +
    steps.map(s => {
      const cls = s.n < step ? 'done' : s.n === step ? 'on' : '';
      return '<div class="subj-step ' + cls + '" role="listitem">' +
        '<span class="subj-step-n">' + (s.n < step ? '<i class="ph ph-check"></i>' : s.n) + '</span>' +
        '<span>' + s.label + '</span>' +
      '</div>';
    }).join('') +
  '</div>';
}

function _renderExam(){
  const body = document.getElementById('subj-exam-body');
  if(!body) return;

  if(!BANK.loaded){
    body.innerHTML = _emptyCard('ph-circle-notch','Loading…','Fetching the syllabus.');
    return;
  }
  if(!_allQuestions().length){
    body.innerHTML = _emptyCard('ph-note-pencil','No paper to build yet',
      BANK.error || 'No written questions have been added yet.',
      BANK.error ? _retryBtn : '');
    return;
  }

  /* v1.32: migrate an EXAM saved before uploadEndsAt existed. */
  if(EXAM && EXAM.deadlineAt && !EXAM.uploadEndsAt){
    EXAM.uploadEndsAt = EXAM.deadlineAt + TIMERS.examUploadSeconds * 1000;
    _persistExam();
  }

  if(EXAM && EXAM.submitted){
    let qItem = null;
    if (EXAM.queued) {
      try {
        const user = (typeof S !== 'undefined' && S && S.user) ? S.user : null;
        if (user && typeof SUBJ_QUEUE !== 'undefined') qItem = SUBJ_QUEUE.forUser(user.username).find(x => x.kind === 'exam' && x.questionId === 'exam_' + EXAM.generatedAt);
      } catch (e) { window.warnCaught && window.warnCaught('js/features/subj-exam.js', e); }
    }
    const failed = !!(qItem && qItem.failed);
    body.innerHTML = `
      <div class="card">
        ${_examStepper(3, !!EXAM.queued)}
        <div class="qotd-head">
          <div>
            <div class="qotd-meta">${EXAM.queued ? (failed ? 'Saved, not sent' : 'Queued on this device') : 'Exam Submitted'}</div>
            <div style="font-size:.9rem;font-weight:700;color:var(--${failed ? 'ros' : EXAM.queued ? 'amb' : 'grn'});margin-top:.15rem">${failed ? 'Needs one more try' : EXAM.queued ? 'Will send when online' : 'Sent for grading'}</div>
          </div>
          <div class="qotd-marks">100</div>
        </div>
        <p style="font-size:.78rem;color:var(--t3);line-height:1.55;margin-bottom:.85rem">
          ${failed
            ? 'The PDF is still on this device, but the last sends did not reach the server. Nothing has been deleted. Try again while you are online, or open My submissions to manage it.'
            : EXAM.queued
              ? 'Your paper is saved locally and will be sent to admin automatically when you are back online.'
              : 'Submitted at ' + fmtDateTime(EXAM.submittedAt) + '. Admin will grade it and you\'ll get a push notification when it\'s done.'}
        </p>
        ${failed && qItem && qItem.lastError ? `<p style="font-size:.72rem;color:var(--t3);margin-top:-.4rem;margin-bottom:.85rem">${esc(qItem.lastError)}</p>` : ''}
        ${EXAM.queued ? `<div class="bg" style="margin-bottom:.55rem">
          <button type="button" class="btn btn-sm btn-a" data-on-click="SUBJ_QUEUE.retry('exam','${escAttrJs('exam_' + EXAM.generatedAt)}')"><i class="ph ph-paper-plane-tilt"></i> Try sending now</button>
          <button type="button" class="btn btn-sm btn-quiet" data-on-click="SUBJ_QUEUE.discard('exam','${escAttrJs('exam_' + EXAM.generatedAt)}')">Discard</button>
        </div>` : ''}
        <button type="button" class="btn btn-r btn-blk" data-on-click="SUBJ._examReset()">
          <i class="ph ph-arrow-counter-clockwise"></i> Discard &amp; Start a Fresh Paper
        </button>
      </div>`;
    return;
  }

  if(!EXAM){
    const cdMs = _customExamCooldownRemainingMs();
    const cooldownNote = cdMs > 0
      ? `<p style="font-size:.7rem;color:var(--ros);margin-top:.6rem;text-align:center"><i class="ph ph-clock"></i> Custom builder available again in <b>${_fmtCooldown(cdMs)}</b></p>`
      : '';
    const trialBanner = (typeof ACCESS_GATE !== 'undefined' && ACCESS_GATE.isTrial())
      ? `<div class="trial-bar" style="margin-bottom:var(--sp-3)"><div class="trial-bar-main"><i class="ph ph-lock-simple"></i><span><b>Trial plan</b> · Proper 100-mark written exams and admin grading unlock once your payment is verified.</span></div><a class="btn btn-sm btn-solid" href="index.html?pay=1">Upgrade</a></div>`
      : '';
    body.innerHTML = `
      ${trialBanner}
      <div class="card">
        <div class="card-hd"><h3><i class="ph ph-note-pencil"></i> Proper Exam — 100 Marks</h3>
          <span class="ctag ta">Group A/B/C/D</span></div>
        <p style="font-size:.78rem;color:var(--t3);line-height:1.6;margin-bottom:.85rem">
          A full paper: 30 marks Structure+Geotech, 25 Water Resource, 25 Transportation,
          20 Public Health &amp; Misc — matching the Loksewa L7 Civil pattern. You get
          <b>3 hours</b> to write, then <b>20 minutes</b> to photograph your answers and
          upload a single PDF. Submit before the upload window closes.
        </p>
        <button type="button" class="btn btn-solid btn-lg btn-blk" data-on-click="SUBJ._examGenerate()">
          <i class="ph ph-dice-five"></i> Generate a Random Paper
        </button>
        ${cooldownNote}
      </div>`;
    return;
  }

  const _now = Date.now();
  const _writing = _now < EXAM.deadlineAt;
  const _uploading = !_writing && _now < EXAM.uploadEndsAt;
  const _expired = !_writing && !_uploading;
  const writeLeftSec  = Math.max(0, Math.round((EXAM.deadlineAt  - _now) / 1000));
  const uploadLeftSec = Math.max(0, Math.round((EXAM.uploadEndsAt - _now) / 1000));

  const _phaseLabel = _writing ? 'Total exam time left'
                    : _uploading ? 'Upload window closes in'
                    : 'Time is up';
  const _phaseClass = _uploading ? ' upload' : '';
  const _timerText  = _writing ? formatTime(writeLeftSec, true) : formatTime(uploadLeftSec, true);
  const _urgent = (_writing && writeLeftSec < 300) || (_uploading && uploadLeftSec < 120);

  const parts = [];
  parts.push(`
    <div class="card">
      ${_examStepper(_writing ? 1 : 2, false)}
      <div class="qotd-head">
        <div>
          <div class="qotd-meta">Proper Exam — ${_writing ? 'In Progress' : _uploading ? 'Upload Phase' : 'Time is Up'}</div>
          <div style="font-size:1rem;font-weight:800;color:var(--t1);margin-top:.15rem">Full 100-Mark Paper</div>
        </div>
        <div class="qotd-marks">100</div>
      </div>
      <div class="qotd-timer${_phaseClass}${_urgent ? ' urgent' : ''}" id="exam-tmr">${_timerText}</div>
      <div class="qotd-timer-lbl" id="exam-tmr-lbl">${_phaseLabel}</div>
    </div>`);

  parts.push(`
    <div class="card">
      <div class="card-hd"><h3><i class="ph ph-printer"></i> Print this paper</h3><span class="ctag tg">${EXAM.sections.reduce((n, s) => n + (s.questions || []).length, 0)} questions</span></div>
      <p style="font-size:.74rem;color:var(--t3);line-height:1.55;margin-bottom:.7rem">
        Prints the exact generated paper, including its marks total and group breakdown. Model answers go on a separate page after the paper.
      </p>
      <label class="flex center" style="gap:.45rem;font-size:.76rem;font-weight:600;margin-bottom:.65rem;cursor:pointer">
        <input type="checkbox" id="exam-print-instr" checked>
        <span>Include exam instructions</span>
      </label>
      <button type="button" class="btn btn-secondary btn-blk" data-on-click="SUBJ._examPrint()">
        <i class="ph ph-printer"></i> Print full paper
      </button>
    </div>`);

  EXAM.sections.forEach(sec => {
    parts.push(`
      <div class="card">
        <div class="card-hd"><h3>${esc(sec.name)}</h3><span class="ctag tg">${sec.targetMarks} marks</span></div>
        ${sec.questions.length
          ? sec.questions.map((q,i) => `
              <div class="subj-q-row">
                <span class="qn">${i+1}.</span>
                <span class="qt">${esc(q.q)}${q.source ? `<span class="qsrc">${esc(q.source)}</span>` : ''}</span>
                <span class="qm ${_markClass(q.marks)}">${q.marks}M</span>
              </div>`).join('')
          : '<p style="font-size:.72rem;color:var(--t3);padding:.4rem .3rem">No questions available for this group yet.</p>'}
      </div>`);
  });

  if(_expired){
    parts.push(`
      <div class="card">
        <div class="card-hd"><h3><i class="ph ph-clock-countdown"></i> Time is up</h3></div>
        <div class="banner banner-danger" style="margin:0 0 var(--sp-3)">
          <i class="ph ph-clock-countdown"></i>
          <span>The 3-hour writing window and the ${Math.round(TIMERS.examUploadSeconds/60)}-minute upload window for this paper have both closed. Start a fresh paper to try again.</span>
        </div>
        <button type="button" class="btn btn-r btn-blk" data-on-click="SUBJ._examReset()">
          <i class="ph ph-arrow-counter-clockwise"></i> Start a Fresh Paper
        </button>
      </div>`);
  } else {
    const hasStage = typeof SUBJ_STAGE !== 'undefined' && SUBJ_STAGE.hasReady('exam');
    const warnHtml = (_uploading && typeof SUBJ_ALERT !== 'undefined') ? SUBJ_ALERT.warnBannerHtml('exam', uploadLeftSec) : '';
    if (_uploading && typeof SUBJ_ALERT !== 'undefined') SUBJ_ALERT.checkCutoff5m('exam', 'exam_' + EXAM.generatedAt, uploadLeftSec);
    parts.push(`
      <div class="card">
        <div class="card-hd"><h3><i class="ph ph-file-arrow-up"></i> Upload Answer PDF</h3></div>
        <div id="exam-warn-slot">${warnHtml}</div>
        ${_uploading ? '<div class="banner banner-warning" style="margin-bottom:var(--sp-3)"><i class="ph ph-hourglass"></i><span><b>Writing time is over.</b> Upload your paper \u2014 the window closes in ' + formatTime(uploadLeftSec, true) + '.</span></div>' : ''}
        <label class="qotd-drop" for="exam-pdf">
          <input type="file" id="exam-pdf" accept="application/pdf,.pdf,image/*" multiple data-on-change="SUBJ._examFile(this)">
          <span class="ii"><i class="ph ph-file-pdf"></i></span>
          <span class="dn">Choose photos or a PDF of your paper</span>
          <span class="ds">Select all page photos at once — preview &amp; reorder before submitting (under 8 MB)</span>
        </label>
        <div id="exam-file-slot"></div>
        ${typeof _subjRubricHtml === 'function' ? _subjRubricHtml('exam', EXAM) : ''}
        <button type="button" class="btn btn-solid btn-lg btn-blk" id="exam-submit" style="margin-top:.7rem" ${(_pendingExamFile || hasStage) ? '' : 'disabled'} data-on-click="SUBJ._examSubmit()">
          <i class="ph ph-paper-plane-tilt"></i> Submit Paper for Grading
        </button>
        <button type="button" class="btn btn-r btn-blk" style="margin-top:.5rem" data-on-click="SUBJ._examReset()">
          <i class="ph ph-arrow-counter-clockwise"></i> Discard &amp; Start Over
        </button>
      </div>`);
  }

  body.innerHTML = parts.join('');
  if(_pendingExamFile){
    const slot = document.getElementById('exam-file-slot');
    if(slot) slot.innerHTML = `<div class="qotd-file-chip">
      <i class="ph ph-file-pdf" style="color:var(--grn);font-size:1.1rem"></i>
      <span class="fn">${esc(_pendingExamFile.filename)}</span>
      <span style="font-size:.66rem;color:var(--t3)">${Math.round(_pendingExamFile.size/1024)} KB</span>
      <button type="button" aria-label="Remove file" data-on-click="SUBJ._examClearFile()"><i class="ph ph-x"></i></button>
    </div>`;
  } else if (typeof SUBJ_STAGE !== 'undefined' && SUBJ_STAGE.getPages('exam').length) {
    const slot = document.getElementById('exam-file-slot');
    if (slot) slot.innerHTML = SUBJ_STAGE.renderHtml('exam');
  }
  _startExamTick();
}

/* v1.32: phase-aware countdown. The timer first counts the 3-hour write
   window, then the 20-minute upload window, then stops. Phase changes
   trigger a single re-render each, so the card header and labels swap
   correctly without a full-page refresh. */
function _startExamTick(){
  _stopExamTick();
  _examTick = setInterval(() => {
    if(!EXAM || EXAM.submitted){ _stopExamTick(); return; }
    const el  = document.getElementById('exam-tmr');
    const lbl = document.getElementById('exam-tmr-lbl');
    if(!el){ _stopExamTick(); return; }

    const now = Date.now();
    const writing   = now < EXAM.deadlineAt;
    const uploading = !writing && now < EXAM.uploadEndsAt;
    const expired   = !writing && !uploading;

    if(writing){
      const left = Math.max(0, Math.round((EXAM.deadlineAt - now) / 1000));
      el.textContent = formatTime(left, true);
      el.classList.remove('upload');
      el.classList.toggle('urgent', left < 300);
      if(lbl) lbl.textContent = 'Total exam time left';
      if(left <= 0 && !EXAM._enteredUpload){
        EXAM._enteredUpload = true;
        _persistExam();
        toast(SUBJEX_T('⏰ Writing time is up — upload your PDF now. You have {n} minutes.', { n: Math.round(TIMERS.examUploadSeconds/60) }), 8000);
        _renderExam();
      }
    } else if(uploading){
      const left = Math.max(0, Math.round((EXAM.uploadEndsAt - now) / 1000));
      el.textContent = formatTime(left, true);
      el.classList.add('upload');
      el.classList.toggle('urgent', left < 120);
      if(lbl) lbl.textContent = 'Upload window closes in';
      if (typeof SUBJ_ALERT !== 'undefined') {
        SUBJ_ALERT.checkCutoff5m('exam', 'exam_' + EXAM.generatedAt, left);
        const warnSlot = document.getElementById('exam-warn-slot');
        if (warnSlot) {
          const html = SUBJ_ALERT.warnBannerHtml('exam', left);
          if (warnSlot.innerHTML !== html) warnSlot.innerHTML = html;
        }
      }
      if(!EXAM._enteredUpload){
        EXAM._enteredUpload = true;
        _persistExam();
        _renderExam();
      }
    } else if(expired){
      el.textContent = '00:00:00';
      el.classList.remove('urgent', 'upload');
      if(lbl) lbl.textContent = 'Time is up';
      if(!EXAM._enteredExpired){
        EXAM._enteredExpired = true;
        _persistExam();
        toast(SUBJEX_T('⏰ Upload window closed. This paper cannot be submitted.'), 8000);
        _stopExamTick();
        _renderExam();
      }
    }
  }, 1000);
}
function _stopExamTick(){
  if(_examTick){ clearInterval(_examTick); _examTick = null; }
}

function _examGenerate(){
  if (typeof ACCESS_GATE !== 'undefined' && ACCESS_GATE.isTrial()) {
    ACCESS_GATE.promptUpgrade('Proper 100-mark written exams unlock after payment verification.');
    return;
  }
  EXAM = _generateExam();
  _pendingExamFile = null;
  _persistExam();
  _renderExam();
}

async function _examReset(){
  const body = (EXAM && !EXAM.submitted)
    ? 'Any answers you have written on paper will not be submitted.'
    : 'This clears the submitted paper. You can generate a new one afterwards.';
  const ok = await ASK.confirm({
    title: 'Discard this paper?',
    body:  body,
    ok:    'Discard',
    danger: true
  });
  if(!ok) return;
  _clearExam();
  _pendingExamFile = null;
  _stopExamTick();
  _renderExam();
}

async function _examFile(input){
  const files = Array.from(input.files || []);
  if(!files.length) return;
  try{
    if (typeof SUBJ_STAGE !== 'undefined') {
      const res = await SUBJ_STAGE.addFiles('exam', files);
      input.value = '';
      if (res.mode === 'pdf') {
        _pendingExamFile = res.file;
        const slot = document.getElementById('exam-file-slot');
        if(slot) slot.innerHTML = `<div class="qotd-file-chip">
          <i class="ph ph-file-pdf" style="color:var(--grn);font-size:1.1rem"></i>
          <span class="fn">${esc(res.file.filename)}</span>
          <span style="font-size:.66rem;color:var(--t3)">${Math.round(res.file.size/1024)} KB</span>
          <button type="button" aria-label="Remove file" data-on-click="SUBJ._examClearFile()"><i class="ph ph-x"></i></button>
        </div>`;
      } else if (res.mode === 'images') {
        _pendingExamFile = null;
        const slot = document.getElementById('exam-file-slot');
        if (slot) slot.innerHTML = SUBJ_STAGE.renderHtml('exam');
      }
      const btn = document.getElementById('exam-submit');
      if (btn) btn.disabled = !SUBJ_STAGE.hasReady('exam');
      return;
    }
    if(files.some(f => /^image\//i.test(f.type || ''))) toast(SUBJEX_T('Preparing your PDF…'), 2500);
    const picked = await _prepareUpload(files);
    _pendingExamFile = picked;
    const slot = document.getElementById('exam-file-slot');
    if(slot) slot.innerHTML = `<div class="qotd-file-chip">
      <i class="ph ph-file-pdf" style="color:var(--grn);font-size:1.1rem"></i>
      <span class="fn">${esc(picked.filename)}</span>
      <span style="font-size:.66rem;color:var(--t3)">${Math.round(picked.size/1024)} KB</span>
      <button type="button" aria-label="Remove file" data-on-click="SUBJ._examClearFile()"><i class="ph ph-x"></i></button>
    </div>`;
    const btn = document.getElementById('exam-submit'); if(btn) btn.disabled = false;
  }catch(e){
    toast(SUBJEX_T('❌ {msg}', { msg: e.message || SUBJEX_T('Could not read that file') }));
    input.value = '';
  }
}
function _examFileLegacy(input){
  const f = input.files && input.files[0];
  if(!f) return;
  if(f.size > MAX_PDF_BYTES){
    toast(SUBJEX_T('❌ PDF too large — max {n} MB', { n: Math.round(MAX_PDF_BYTES/1024/1024) }));
    input.value = '';
    return;
  }
  const looksPdf = /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name);
  if(!looksPdf){
    toast(SUBJEX_T('❌ Only PDF files are accepted'));
    input.value = '';
    return;
  }
  const r = new FileReader();
  r.onload = e => {
    _pendingExamFile = { dataUrl: e.target.result, filename: f.name, size: f.size };
    const slot = document.getElementById('exam-file-slot');
    if(slot) slot.innerHTML = `<div class="qotd-file-chip">
      <i class="ph ph-file-pdf" style="color:var(--grn);font-size:1.1rem"></i>
      <span class="fn">${esc(f.name)}</span>
      <span style="font-size:.66rem;color:var(--t3)">${Math.round(f.size/1024)} KB</span>
      <button type="button" aria-label="Remove file" data-on-click="SUBJ._examClearFile()"><i class="ph ph-x"></i></button>
    </div>`;
    const btn = document.getElementById('exam-submit'); if(btn) btn.disabled = false;
  };
  r.onerror = () => toast(SUBJEX_T('❌ Could not read that file'));
  r.readAsDataURL(f);
}
function _examClearFile(){
  _pendingExamFile = null;
  if (typeof SUBJ_STAGE !== 'undefined') SUBJ_STAGE.clear('exam');
  const input = document.getElementById('exam-pdf'); if(input) input.value = '';
  const slot = document.getElementById('exam-file-slot'); if(slot) slot.innerHTML = '';
  const btn = document.getElementById('exam-submit'); if(btn) btn.disabled = true;
}

async function _examSubmit(){
  if(!EXAM){ toast(SUBJEX_T('Attach the PDF first')); return; }
  if(EXAM.uploadEndsAt && Date.now() > EXAM.uploadEndsAt){
    toast(SUBJEX_T('❌ The upload window for this paper has closed. Start a fresh paper from the Full paper tab.'), 7000);
    return;
  }
  if(!_pendingExamFile && typeof SUBJ_STAGE !== 'undefined' && SUBJ_STAGE.hasReady('exam')){
    const btn0 = document.getElementById('exam-submit');
    if(btn0){ btn0.disabled = true; btn0.innerHTML = '<span class="spin"></span>Building PDF…'; }
    try {
      _pendingExamFile = await SUBJ_STAGE.ensureBuilt('exam', 'exam');
    } catch (e) {
      if(btn0){ btn0.disabled = false; btn0.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Submit Paper for Grading'; }
      toast(SUBJEX_T('❌ {msg}', { msg: e.message || SUBJEX_T('Could not read that file') }));
      return;
    }
  }
  if(!_pendingExamFile){ toast(SUBJEX_T('Attach the PDF first')); return; }
  const btn = document.getElementById('exam-submit');
  if(btn){ btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Uploading…'; }

  /* v1.29: offline → queue instead of failing. */
  const _offline = (typeof navigator !== 'undefined' && !navigator.onLine)
    || (typeof S !== 'undefined' && S && (S.forcedOffline || !S.online));
  if(_offline){
    if(_pendingExamFile.dataUrl.length * 0.75 > SUBJ_QUEUE.MAX_BYTES){
      if(btn){ btn.disabled = false; btn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Submit Paper for Grading'; }
      toast(SUBJEX_T('❌ That paper is too large to queue offline. Reconnect and try again.'), 6000);
      return;
    }
    const paperTextQ = EXAM.sections.map(s =>
      `[${s.name}]\n` + s.questions.map((q,i) => `${i+1}. ${q.q} [${q.marks}]`).join('\n')
    ).join('\n\n').slice(0, 3000);
    const queued = SUBJ_QUEUE.add({
      username: (typeof S !== 'undefined' && S && S.user ? S.user.username : ''),
      kind: 'exam',
      questionId: 'exam_' + EXAM.generatedAt,
      questionText: paperTextQ,
      chapterId: 'exam',
      marks: 100,
      solveSec: TIMERS.examSeconds,
      startedAt: EXAM.generatedAt,
      pdfData: _pendingExamFile.dataUrl,
      filename: _pendingExamFile.filename
    });
    if (!queued) {
      if(btn){ btn.disabled = false; btn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Submit Paper for Grading'; }
      toast(SUBJEX_T('❌ This device could not save the paper. Reconnect and submit again — your PDF is still selected.'), 7000);
      return;
    }
    EXAM.submitted = true;
    EXAM.submittedAt = Date.now();
    EXAM.queued = true;
    _persistExam();
    _pendingExamFile = null;
    if (typeof SUBJ_STAGE !== 'undefined') SUBJ_STAGE.clear('exam');
    _stopExamTick();
    toast(SUBJEX_T('💾 Saved on this device — it will send automatically when you are back online.'), 6000);
    _renderExam();
    SUBJ_QUEUE.scheduleProcess();
    return;
  }

  const paperText = EXAM.sections.map(s =>
    `[${s.name}]\n` + s.questions.map((q,i) => `${i+1}. ${q.q} [${q.marks}]`).join('\n')
  ).join('\n\n').slice(0, 3000);

  const res = await _api('submitSubjectiveAnswer', {
    kind: 'exam',
    questionId: 'exam_' + EXAM.generatedAt,
    questionText: paperText,
    chapterId: 'exam',
    marks: 100,
    solveSec: TIMERS.examSeconds,
    startedAt: EXAM.generatedAt,
    pdfData: _pendingExamFile.dataUrl,
    filename: _pendingExamFile.filename
  }, 'POST');

  if(!res || !res.success){
    if(btn){ btn.disabled = false; btn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Submit Paper for Grading'; }
    toast(SUBJEX_T('❌ {msg}', { msg: (res && res.error) || SUBJEX_T('Submit failed') }));
    return;
  }

  EXAM.submitted = true;
  EXAM.submittedAt = Date.now();
  _persistExam();
  _pendingExamFile = null;
  if (typeof SUBJ_STAGE !== 'undefined') SUBJ_STAGE.clear('exam');
  _stopExamTick();
  toast(SUBJEX_T('✅ Paper submitted for grading'));
  _renderExam();
}