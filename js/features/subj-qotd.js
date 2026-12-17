// js/features/subj-qotd.js — daily written question: pick, phase machine,
// render, upload, tick.
// MUST load AFTER: subj-bank.js (TIMERS, LS_QOTD, BANK, _allQuestions,
// _todayKey-related helpers), subj-pdf.js (_prepareUpload),
// core/subjective-api.js (_api), subj-queue.js (SUBJ_QUEUE),
// core/modal.js (ASK), core/toast.js (toast).

let QOTD = {
  date: '',
  questionId: '',
  marks: 0,
  startedAt: 0,
  solveEndsAt: 0,
  uploadEndsAt: 0,
  submitted: false,
  queued: false
};
let _qotdTick = null;
let _pendingQotdFile = null;
let _lastQotdPhase = null;
let _hintTick = 0;

const SUBJ_RUBRIC_ITEMS = [
  { key: 'clause', label: 'Cited relevant IS / NBC / NS clause or formula' },
  { key: 'sketch', label: 'Included neat labelled sketch & consistent units' },
  { key: 'steps',  label: 'Shown clear step-by-step calculation / derivation' },
  { key: 'time',   label: 'Checked presentation & completed within time target' }
];

function _subjRubricHtml(kind, state) {
  const rub = (state && state.rubric && typeof state.rubric === 'object') ? state.rubric : {};
  const doneCount = SUBJ_RUBRIC_ITEMS.filter(it => !!rub[it.key]).length;
  const rows = SUBJ_RUBRIC_ITEMS.map(it => {
    const on = !!rub[it.key];
    return `<label class="rubric-row${on ? ' checked' : ''}">` +
      `<input type="checkbox" ${on ? 'checked' : ''} data-on-change="SUBJ._toggleRubric('${kind}','${it.key}',this)">` +
      `<span>${esc(it.label)}</span>` +
    `</label>`;
  }).join('');
  return `<div class="rubric-box" id="subj-rubric-${kind}">` +
    `<div class="rubric-hd">` +
      `<h4><i class="ph ph-check-square-offset"></i> Written self-check rubric</h4>` +
      `<span class="rubric-score${doneCount === SUBJ_RUBRIC_ITEMS.length ? ' done' : ''}" id="subj-rubric-score-${kind}">${doneCount}/${SUBJ_RUBRIC_ITEMS.length}</span>` +
    `</div>` +
    `<div class="rubric-list">${rows}</div>` +
  `</div>`;
}

function _todayKey() {
  return (typeof window.today === 'function') ? window.today() : new Date().toISOString().slice(0, 10);
}

function _restoreQotd() {
  try {
    const raw = localStorage.getItem(LS_QOTD);
    QOTD = raw ? JSON.parse(raw) : null;
    if (QOTD && QOTD.date !== _todayKey()) QOTD = null;
  } catch (e) { QOTD = null; }
  // Ensure default shape if null
  if (!QOTD) {
    QOTD = { date: '', questionId: '', marks: 0, startedAt: 0, solveEndsAt: 0, uploadEndsAt: 0, submitted: false, queued: false };
  }
}

function _persistQotd() {
  try { localStorage.setItem(LS_QOTD, JSON.stringify(QOTD)); } catch (e) { window.warnCaught && window.warnCaught('js/features/subj-qotd.js', e); }
}
function _clearQotd() {
  QOTD = { date: '', questionId: '', marks: 0, startedAt: 0, solveEndsAt: 0, uploadEndsAt: 0, submitted: false, queued: false };
  try { localStorage.removeItem(LS_QOTD); } catch (e) { window.warnCaught && window.warnCaught('js/features/subj-qotd.js', e); }
}

function _solveSecFor(marks) {
  if (marks === 2.5) return TIMERS.solveSecondsFor2_5;
  if (marks === 5)  return TIMERS.solveSecondsFor5;
  if (marks === 10) return TIMERS.solveSecondsFor10;
  return TIMERS.solveSecondsFallback;
}

function _fmtMins(sec) {
  const m = Math.round(sec / 60);
  return m === 60 ? '1 hour' : `${m} minutes`;
}

function _todayPick() {
  const all = _allQuestions();
  if (!all.length) return null;
  const day = _todayKey();
  let h = 0;
  for (let i = 0; i < day.length; i++) h = (h * 31 + day.charCodeAt(i)) >>> 0;
  return all[h % all.length];
}

function _qotdPhase(){
  if(!QOTD || !QOTD.date) return 'idle';
  if(QOTD.submitted) return 'submitted';
  const now = Date.now();
  if(now < QOTD.solveEndsAt) return 'solving';
  if(QOTD.uploadEndsAt && now < QOTD.uploadEndsAt) return 'upload';
  return 'expired';
}

function _qotdPublicState(){
  if(!QOTD || !QOTD.date) return { phase: 'idle' };
  const phase = _qotdPhase();
  if(phase === 'submitted') return { phase, marks: QOTD.marks };
  if(phase === 'solving'){
    const leftSec = Math.max(0, Math.round((QOTD.solveEndsAt - Date.now()) / 1000));
    return { phase, leftSec, left: formatTime(leftSec), marks: QOTD.marks };
  }
  if(phase === 'upload'){
    const leftSec = Math.max(0, Math.round((QOTD.uploadEndsAt - Date.now()) / 1000));
    return { phase, leftSec, left: formatTime(leftSec), marks: QOTD.marks };
  }
  return { phase: 'expired', marks: QOTD.marks };
}

function _qotdStepper(phase, queued){
  const cur = phase === 'solving' ? 1 : phase === 'upload' ? 2 : 3;
  const steps = [
    { n: 1, label: 'Write answer' },
    { n: 2, label: 'Scan / PDF' },
    { n: 3, label: queued ? 'Saved offline' : 'Submitted' }
  ];
  return '<div class="subj-stepper" role="list" aria-label="Submission progress">' +
    steps.map(s => {
      const cls = s.n < cur ? 'done' : s.n === cur ? 'on' : '';
      return '<div class="subj-step ' + cls + '" role="listitem">' +
        '<span class="subj-step-n">' + (s.n < cur ? '<i class="ph ph-check"></i>' : s.n) + '</span>' +
        '<span>' + s.label + '</span>' +
      '</div>';
    }).join('') +
  '</div>';
}

function _renderQotd(){
  const body = document.getElementById('subj-qotd-body');
  if(!body) return;

  if(!BANK.loaded){
    body.innerHTML = _emptyCard('ph-circle-notch','Loading…','Fetching today\'s question.');
    return;
  }
  if(!_allQuestions().length){
    body.innerHTML = _emptyCard('ph-sun-horizon','No question today',
      BANK.error || 'No written questions have been added yet. Check back soon.',
      BANK.error ? _retryBtn : '');
    return;
  }

  if(QOTD.date && !QOTD.submitted && !QOTD.uploadEndsAt && Date.now() >= QOTD.solveEndsAt){
    QOTD.uploadEndsAt = QOTD.solveEndsAt + TIMERS.uploadSeconds * 1000;
    _persistQotd();
  }

  const phase = _qotdPhase();
  const q = (QOTD.date && QOTD.questionId)
    ? (_allQuestions().find(x => x.id === QOTD.questionId) || _todayPick())
    : _todayPick();

  if(!q){ body.innerHTML = _emptyCard('ph-sun-horizon','Nothing today','Check back tomorrow.'); return; }

  if(phase === 'idle'){
    body.innerHTML = `
      <div class="card">
        <div class="qotd-head">
          <div>
            <div class="qotd-meta">Gandaki Paper II \u00b7 Written Practice</div>
            <div style="font-size:.9rem;font-weight:700;color:var(--t1);margin-top:.15rem">${esc(_chapterNameOf(q.chapterId))}</div>
            <div style="font-size:.66rem;color:var(--t3);margin-top:.1rem">${esc(q.topic || '')}${q.source ? ' \u00b7 ' + esc(q.source) : ''}</div>
          </div>
          <div class="qotd-marks ${_markClass(q.marks)}">${q.marks} marks</div>
        </div>
        <p style="font-size:.78rem;color:var(--t3);line-height:1.55;margin-bottom:.85rem">
          You get <b>${_fmtMins(_solveSecFor(q.marks))}</b> to write, then <b>${TIMERS.uploadSeconds/60} minutes</b>
          to photograph/scan and upload a PDF. Admin grades it after that. One attempt.
        </p>
        <button type="button" class="btn btn-solid btn-lg btn-blk" data-on-click="SUBJ._qotdBegin()">
          <i class="ph ph-play"></i> Start ${q.marks}-Mark Question
        </button>
      </div>`;
    return;
  }

  if(phase === 'submitted'){
    if(QOTD.queued){
      let qItem = null;
      try {
        const user = (typeof S !== 'undefined' && S && S.user) ? S.user : null;
        if (user && typeof SUBJ_QUEUE !== 'undefined') qItem = SUBJ_QUEUE.forUser(user.username).find(x => x.kind === 'qotd' && x.questionId === QOTD.questionId);
      } catch (e) { window.warnCaught && window.warnCaught('js/features/subj-qotd.js', e); }
      const failed = !!(qItem && qItem.failed);
      body.innerHTML = `
        <div class="card qotd-done">
          ${_qotdStepper(phase, true)}
          <span class="big"><i class="ph ${failed ? 'ph-warning-circle' : 'ph-cloud-slash'}" style="color:var(--${failed ? 'ros' : 'amb'})"></i></span>
          <h3 style="color:var(--${failed ? 'ros' : 'amb'})">${failed ? 'Saved, but not sent' : 'Queued on this device'}</h3>
          <p>${failed
            ? 'Your answer is still on this device. The last few sends did not reach the server, so it needs one more try while you are online. Nothing has been deleted.'
            : 'Your answer is saved locally and will be sent to admin the moment you are back online.'}</p>
          ${failed && qItem && qItem.lastError ? `<p style="font-size:.72rem;color:var(--t3);margin-top:.4rem">${esc(qItem.lastError)}</p>` : ''}
          <div class="bg mt3" style="justify-content:center">
            <button type="button" class="btn btn-sm btn-a" data-on-click="SUBJ_QUEUE.retry('qotd','${escAttrJs(QOTD.questionId)}')"><i class="ph ph-paper-plane-tilt"></i> Try sending now</button>
            <button type="button" class="btn btn-sm btn-quiet" data-on-click="SUBJ_QUEUE.discard('qotd','${escAttrJs(QOTD.questionId)}')">Discard</button>
          </div>
        </div>`;
      _stopQotdTick();
      return;
    }
    body.innerHTML = `
      <div class="card qotd-done">
        ${_qotdStepper(phase, false)}
        <span class="big"><i class="ph ph-check-circle" style="color:var(--grn)"></i></span>
        <h3>Submitted for review</h3>
        <p>Your answer was sent to admin at ${fmtTime(QOTD.submittedAt)}.</p>
        <p style="margin-top:.5rem">Come back tomorrow for a fresh question.</p>
      </div>`;
    _stopQotdTick();
    return;
  }

  if(phase === 'solving'){
    const left = Math.max(0, Math.round((QOTD.solveEndsAt - Date.now()) / 1000));
    const total = _solveSecFor(QOTD.marks);
    body.innerHTML = `
      <div class="card">
        ${_qotdStepper(phase, false)}
        <div class="qotd-head">
          <div>
            <div class="qotd-meta">Now Solving</div>
            <div style="font-size:.9rem;font-weight:700;color:var(--t1);margin-top:.15rem">${esc(_chapterNameOf(q.chapterId))}</div>
            <div style="font-size:.66rem;color:var(--t3);margin-top:.1rem">${esc(q.topic || '')}${q.source ? ' · ' + esc(q.source) : ''}</div>
          </div>
          <div class="qotd-marks ${_markClass(q.marks)}">${q.marks} marks</div>
        </div>
        <div class="qotd-q">${esc(q.q)}</div>
        ${q.hint ? `<div style="font-size:.72rem;color:var(--t3);font-style:italic;margin-top:-.4rem;margin-bottom:.85rem">${esc(q.hint)}</div>` : ''}
        <div class="qotd-timer ${left < 120 ? 'urgent' : ''}" id="qotd-tmr">${formatTime(left)}</div>
        <div class="qotd-timer-lbl">Time left to write</div>
        <div class="qotd-phase-bar"><div class="qotd-phase-fill" id="qotd-bar" style="width:${(left/total)*100}%"></div></div>
        <p style="font-size:.72rem;color:var(--t3);text-align:center;line-height:1.55">
          Write on paper. A <b>${TIMERS.uploadSeconds/60}-minute upload window</b> opens automatically when the timer hits zero.
        </p>
      </div>`;
    _startQotdTick();
    return;
  }

  if(phase === 'upload'){
    const left = Math.max(0, Math.round((QOTD.uploadEndsAt - Date.now()) / 1000));
    const total = TIMERS.uploadSeconds;
    const warnHtml = (typeof SUBJ_ALERT !== 'undefined') ? SUBJ_ALERT.warnBannerHtml('qotd', left) : '';
    const hasStage = typeof SUBJ_STAGE !== 'undefined' && SUBJ_STAGE.hasReady('qotd');
    if (typeof SUBJ_ALERT !== 'undefined') SUBJ_ALERT.checkCutoff5m('qotd', 'qotd_' + QOTD.date, left);
    body.innerHTML = `
      <div class="card">
        ${_qotdStepper(phase, false)}
        <div class="qotd-head">
          <div>
            <div class="qotd-meta">Upload Window</div>
            <div style="font-size:.9rem;font-weight:700;color:var(--sky);margin-top:.15rem">Send your answer now</div>
          </div>
          <div class="qotd-marks ${_markClass(q.marks)}">${q.marks} marks</div>
        </div>
        <div class="qotd-timer upload ${left < 60 ? 'urgent' : ''}" id="qotd-tmr">${formatTime(left)}</div>
        <div class="qotd-timer-lbl">Upload closes in</div>
        <div class="qotd-phase-bar"><div class="qotd-phase-fill upload" id="qotd-bar" style="width:${(left/total)*100}%"></div></div>
        <div id="qotd-warn-slot">${warnHtml}</div>
        <label class="qotd-drop" for="qotd-pdf">
          <input type="file" id="qotd-pdf" accept="application/pdf,.pdf,image/*" multiple data-on-change="SUBJ._qotdFile(this)">
          <span class="ii"><i class="ph ph-file-pdf"></i></span>
          <span class="dn">Choose photos or a PDF of your answer</span>
          <span class="ds">Select all your page photos at once — preview &amp; reorder before submitting.</span>
        </label>
        <div id="qotd-file-slot"></div>
        ${_subjRubricHtml('qotd', QOTD)}
        <button type="button" class="btn btn-solid btn-lg btn-blk" id="qotd-submit" style="margin-top:.7rem" disabled data-on-click="SUBJ._qotdSubmit()">
          <i class="ph ph-paper-plane-tilt"></i> Submit for Review
        </button>
      </div>`;
    if(_pendingQotdFile){
      _renderQotdFileChip(_pendingQotdFile);
      const b = document.getElementById('qotd-submit'); if(b) b.disabled = false;
    } else if (hasStage && typeof SUBJ_STAGE !== 'undefined' && SUBJ_STAGE.getPages('qotd').length) {
      const slot = document.getElementById('qotd-file-slot');
      if (slot) slot.innerHTML = SUBJ_STAGE.renderHtml('qotd');
      const b = document.getElementById('qotd-submit'); if(b) b.disabled = false;
    }
    _startQotdTick();
    return;
  }

  body.innerHTML = `
    <div class="card qotd-done">
      <span class="big"><i class="ph ph-clock-countdown" style="color:var(--ros)"></i></span>
      <h3 style="color:var(--ros)">Upload window closed</h3>
      <p>Nothing was submitted for today's question in time.</p>
    </div>`;
  _stopQotdTick();
}

function _renderQotdFileChip(fileInfo){
  const slot = document.getElementById('qotd-file-slot');
  if(!slot || !fileInfo) return;
  slot.innerHTML = `<div class="qotd-file-chip">
    <i class="ph ph-file-pdf" style="color:var(--grn);font-size:1.1rem"></i>
    <span class="fn">${esc(fileInfo.filename)}</span>
    <span style="font-size:.66rem;color:var(--t3)">${Math.round(fileInfo.size/1024)} KB</span>
    <button type="button" aria-label="Remove file" data-on-click="SUBJ._qotdClearFile()"><i class="ph ph-x"></i></button>
  </div>`;
}

function _paintQotdTimer(){
  if(!QOTD || !QOTD.date) return;
  const el = document.getElementById('qotd-tmr');
  if(!el) return;
  const phase = _qotdPhase();
  let left, total;
  if(phase === 'solving'){
    left = Math.max(0, Math.round((QOTD.solveEndsAt - Date.now()) / 1000));
    total = _solveSecFor(QOTD.marks);
    el.classList.toggle('urgent', left < 120);
  } else if(phase === 'upload'){
    left = Math.max(0, Math.round((QOTD.uploadEndsAt - Date.now()) / 1000));
    total = TIMERS.uploadSeconds;
    el.classList.toggle('urgent', left < 60);
    if (typeof SUBJ_ALERT !== 'undefined') {
      SUBJ_ALERT.checkCutoff5m('qotd', 'qotd_' + QOTD.date, left);
      const warnSlot = document.getElementById('qotd-warn-slot');
      if (warnSlot) {
        const html = SUBJ_ALERT.warnBannerHtml('qotd', left);
        if (warnSlot.innerHTML !== html) warnSlot.innerHTML = html;
      }
    }
  } else return;
  el.textContent = formatTime(left);
  const bar = document.getElementById('qotd-bar');
  if(bar) bar.style.width = ((left / total) * 100) + '%';
}

function _startQotdTick(){
  _stopQotdTick();
  _lastQotdPhase = _qotdPhase();
  _qotdTick = setInterval(() => {
    if (document.hidden) return;            // nothing to repaint in a background tab; the next visible tick catches up
    const phase = _qotdPhase();
    if(phase !== _lastQotdPhase){ _lastQotdPhase = phase; _renderQotd(); }
    else _paintQotdTimer();
    if(++_hintTick % 10 === 0 && typeof window.SB_HINTS !== 'undefined') window.SB_HINTS.refresh();
  }, 1000);
}
function _stopQotdTick(){
  if(_qotdTick){ clearInterval(_qotdTick); _qotdTick = null; }
}

function _qotdBegin(){
  const q = _todayPick();
  if(!q){ toast('No question available'); return; }
  const now = Date.now();
  const solveSec = _solveSecFor(q.marks);
  QOTD = {
    date: _todayKey(),
    questionId: q.id,
    marks: q.marks,
    startedAt: now,
    solveEndsAt: now + solveSec * 1000,
    uploadEndsAt: 0,
    submitted: false,
    queued: false
  };
  if (typeof _markSubjAttempted === 'function') _markSubjAttempted(q.id);
  _persistQotd();
  _renderQotd();
  if(typeof window.SB_HINTS !== 'undefined') window.SB_HINTS.refresh();
}

async function _qotdFile(input){
  const files = Array.from(input.files || []);
  if(!files.length) return;
  try{
    if (typeof SUBJ_STAGE !== 'undefined') {
      const res = await SUBJ_STAGE.addFiles('qotd', files);
      input.value = '';
      if (res.mode === 'pdf') {
        _pendingQotdFile = res.file;
        _renderQotdFileChip(res.file);
      } else if (res.mode === 'images') {
        _pendingQotdFile = null;
        const slot = document.getElementById('qotd-file-slot');
        if (slot) slot.innerHTML = SUBJ_STAGE.renderHtml('qotd');
      }
      const btn = document.getElementById('qotd-submit');
      if (btn) btn.disabled = !SUBJ_STAGE.hasReady('qotd');
      return;
    }
    if(files.some(f => /^image\//i.test(f.type || ''))) toast('Preparing your PDF…', 2500);
    const picked = await _prepareUpload(files);
    _pendingQotdFile = picked;
    _renderQotdFileChip(picked);
    const btn = document.getElementById('qotd-submit'); if(btn) btn.disabled = false;
  }catch(e){
    toast('❌ ' + (e.message || 'Could not read that file'));
    input.value = '';
  }
}
function _qotdClearFile(){
  _pendingQotdFile = null;
  if (typeof SUBJ_STAGE !== 'undefined') SUBJ_STAGE.clear('qotd');
  const input = document.getElementById('qotd-pdf'); if(input) input.value = '';
  const slot = document.getElementById('qotd-file-slot'); if(slot) slot.innerHTML = '';
  const btn = document.getElementById('qotd-submit'); if(btn) btn.disabled = true;
}

let _qotdSubmitting = false;
async function _qotdSubmit(){
  if(_qotdSubmitting) return;
  _qotdSubmitting = true;
  try { return await _qotdSubmitInner(); } finally { _qotdSubmitting = false; }
}
async function _qotdSubmitInner(){
  if(!QOTD || !QOTD.date){ toast('Attach a PDF first'); return; }
  if(!_pendingQotdFile && typeof SUBJ_STAGE !== 'undefined' && SUBJ_STAGE.hasReady('qotd')){
    const btn0 = document.getElementById('qotd-submit');
    if(btn0){ btn0.disabled = true; btn0.innerHTML = '<span class="spin"></span>Building PDF…'; }
    try {
      _pendingQotdFile = await SUBJ_STAGE.ensureBuilt('qotd', 'qotd');
    } catch (e) {
      if(btn0){ btn0.disabled = false; btn0.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Submit for Review'; }
      toast('❌ ' + (e.message || 'Could not prepare PDF'));
      return;
    }
  }
  if(!_pendingQotdFile){ toast('Attach a PDF first'); return; }
  const q = _allQuestions().find(x => x.id === QOTD.questionId);
  if(!q){ toast('❌ Question no longer available'); return; }
  const btn = document.getElementById('qotd-submit');
  if(btn){ btn.disabled = true; btn.innerHTML = '<span class="spin"></span>Uploading…'; }

  const _offline = (typeof navigator !== 'undefined' && !navigator.onLine)
    || (typeof S !== 'undefined' && S && (S.forcedOffline || !S.online));
  if(_offline){
    if(_pendingQotdFile.dataUrl.length * 0.75 > SUBJ_QUEUE.MAX_BYTES){
      if(btn){ btn.disabled = false; btn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Submit for Review'; }
      toast('❌ That answer is too large to queue offline. Reconnect and try again.', 6000);
      return;
    }
    const queued = SUBJ_QUEUE.add({
      username: (typeof S !== 'undefined' && S && S.user ? S.user.username : ''),
      kind: 'qotd',
      questionId: QOTD.questionId,
      questionText: String(q.q || '').slice(0, 2000),
      chapterId: q.chapterId,
      marks: QOTD.marks,
      solveSec: _solveSecFor(QOTD.marks),
      startedAt: QOTD.startedAt,
      pdfData: _pendingQotdFile.dataUrl,
      filename: _pendingQotdFile.filename
    });
    if (!queued) {
      if(btn){ btn.disabled = false; btn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Submit for Review'; }
      toast('❌ This device could not save the answer. Reconnect and submit again — your PDF is still selected.', 7000);
      return;
    }
    QOTD.submitted = true;
    QOTD.submittedAt = Date.now();
    QOTD.queued = true;
    _persistQotd();
    _pendingQotdFile = null;
    if (typeof SUBJ_STAGE !== 'undefined') SUBJ_STAGE.clear('qotd');
    _stopQotdTick();
    toast('💾 Saved on this device — it will send automatically when you are back online.', 6000);
    _renderQotd();
    if(typeof window.SB_HINTS !== 'undefined') window.SB_HINTS.refresh();
    SUBJ_QUEUE.scheduleProcess();
    return;
  }

  const res = await _api('submitSubjectiveAnswer', {
    kind: 'qotd',
    questionId: QOTD.questionId,
    questionText: q.q.slice(0, 2000),
    chapterId: q.chapterId,
    marks: QOTD.marks,
    solveSec: _solveSecFor(QOTD.marks),
    startedAt: QOTD.startedAt,
    pdfData: _pendingQotdFile.dataUrl,
    filename: _pendingQotdFile.filename
  }, 'POST');

  if(!res || !res.success){
    if(btn){ btn.disabled = false; btn.innerHTML = '<i class="ph ph-paper-plane-tilt"></i> Submit for Review'; }
    toast('❌ ' + ((res && res.error) || 'Submit failed'));
    return;
  }

  QOTD.submitted = true;
  QOTD.submittedAt = Date.now();
  _persistQotd();
  _pendingQotdFile = null;
  if (typeof SUBJ_STAGE !== 'undefined') SUBJ_STAGE.clear('qotd');
  _stopQotdTick();
  toast('✅ Submitted — admin will grade it');
  _renderQotd();
  if(typeof window.SB_HINTS !== 'undefined') window.SB_HINTS.refresh();
}