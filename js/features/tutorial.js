// js/features/tutorial.js — interactive 4-step welcome sheet, seen once per account.
// MUST load AFTER: core/storage.js (_load, _save), core/state.js (S).
// Text and action labels follow the app language through I18N.

const TUTORIAL = {
  _seenKey: 'abhyas_tut_seen',
  _idx: 0,
  _lockAt: 0,

  _T(s, v){ return (typeof I18N !== 'undefined' ? I18N.t(s, v) : s); },

  _steps: [
    {
      icon: '<i class="ph ph-compass"></i>',
      kicker: 'Step {n} of {t} · Practice',
      title: 'Practice at your own pace',
      body: '<p>' + 'Pick any chapter to drill, or tap the <b>30-minute session</b> on Home for a mix of due reviews, weak spots and new questions.' + '</p>' +
            '<p>' + 'Use <b>Mixed practice</b> to build a full timed paper with Loksewa negative marking.' + '</p>'
    },
    {
      icon: '<i class="ph ph-note-pencil"></i>',
      kicker: 'Step {n} of {t} · Written answers',
      title: 'Daily written question & PDF upload',
      body: '<p>' + 'Answer one timed written question every day, or a full paper in <b>Full paper</b>.' + '</p>' +
            '<p>' + 'Upload your answer as one PDF — even when signal drops, it waits on this device and sends when you are online.' + '</p>'
    },
    {
      icon: '<i class="ph ph-brain"></i>',
      kicker: 'Step {n} of {t} · Review & library',
      title: 'Review, notes and model answers',
      body: '<p>' + 'Questions you miss or mark <b>Guessed</b> return in <b>Weak spots</b> until you master them.' + '</p>' +
            '<p>' + '<b>Study library</b> holds model answers, notes and question-and-answer PDFs by syllabus. During practice, press <b>R</b> for formulas, <b>P</b> for the Pomodoro timer and <b>?</b> for shortcuts.' + '</p>'
    },
    {
      icon: '<i class="ph ph-cloud-arrow-down"></i>',
      kicker: 'Step {n} of {t} · Downloads & exam date',
      title: 'Study offline and set your exam date',
      body: '<p>' + 'Save chapters and PDFs in <b>Downloads</b> so they open with no internet.' + '</p>' +
            '<p>' + 'Set your exam date to shape your daily plan and readiness score.' + '</p>',
      actions: [
        { label: 'Set exam date', exam: true },
        { label: 'Open Downloads', view: 'offline' }
      ]
    }
  ],

  /* Every visible string goes through _T at render time, so a language switch
     before opening the tour shows the right language. */
  _translated(str){ return this._T(str).replace(/<b>/g, '<b>').replace(/<\/b>/g, '</b>'); },

  maybeAutoOpen(user){
    if(!user || !user.username) return;
    if (typeof S !== 'undefined' && S.prog && Number(S.prog.total) > 0) return;
    const seen = _load(TUTORIAL._seenKey, {});
    const legacy = _load('abhyas_tutorial_seen', {});
    if(seen[user.username] || legacy[user.username]) return;
    setTimeout(()=>TUTORIAL.open(), 600);
  },

  open(){
    if(document.getElementById('tut-modal')) return;
    TUTORIAL._idx = 0;
    const T = (s, v) => TUTORIAL._T(s, v);
    const modal = document.createElement('div');
    modal.id = 'tut-modal';
    modal.className = 'tut-backdrop';
    modal.innerHTML = `
      <div class="tut-card">
        <div id="tut-dots" class="tut-dots" role="tablist" aria-label="${escAttrJs(T('Onboarding steps'))}"></div>
        <div class="tut-scroll" id="tut-body"></div>
        <div class="tut-nav">
          <button type="button" id="tut-prev" class="btn btn-quiet">${esc(T('Back'))}</button>
          <button type="button" id="tut-next" class="btn btn-solid tut-next">${esc(T('Next'))} →</button>
        </div>
        <button type="button" id="tut-skip" class="tut-skip">${esc(T('Skip tour'))}</button>
      </div>`;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', T('Welcome to Abhyas'));
    modal.addEventListener('keydown', e => {
      if (e.key === 'Escape') { TUTORIAL._finish(); return; }
      if (e.key === 'ArrowRight') { e.preventDefault(); TUTORIAL._next(); return; }
      if (e.key === 'ArrowLeft') { e.preventDefault(); TUTORIAL._prev(); }
    });
    document.body.appendChild(modal);
    document.getElementById('tut-prev').onclick = () => TUTORIAL._prev();
    document.getElementById('tut-next').onclick = () => TUTORIAL._next();
    document.getElementById('tut-skip').onclick = () => TUTORIAL._finish();
    TUTORIAL._render();
    try { document.getElementById('tut-next').focus(); } catch (e) { window.warnCaught && window.warnCaught('js/features/tutorial.js', e); }
  },

  _go(i){
    const now = Date.now();
    if (now - TUTORIAL._lockAt < 180) return;
    TUTORIAL._lockAt = now;
    TUTORIAL._idx = Math.max(0, Math.min(TUTORIAL._steps.length - 1, i));
    TUTORIAL._render();
  },

  _prev(){
    if (TUTORIAL._idx > 0) TUTORIAL._go(TUTORIAL._idx - 1);
  },

  _next(){
    if (TUTORIAL._idx < TUTORIAL._steps.length - 1) TUTORIAL._go(TUTORIAL._idx + 1);
    else TUTORIAL._finish();
  },

  _jump(view){
    TUTORIAL._finish();
    try { if (typeof UI !== 'undefined' && UI.go) UI.go(view); else if (typeof NAV !== 'undefined' && NAV.go) NAV.go(view); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/tutorial.js', e); }
  },

  _exam(){
    TUTORIAL._finish();
    try {
      if (typeof SPRINT !== 'undefined' && typeof SPRINT.examDialog === 'function') SPRINT.examDialog();
      else if (typeof TODAY_PLAN !== 'undefined' && typeof TODAY_PLAN.examDialog === 'function') TODAY_PLAN.examDialog();
      else if (typeof UI !== 'undefined' && UI.go) UI.go('sprint');
    } catch (e) { window.warnCaught && window.warnCaught('js/features/tutorial.js', e); }
  },

  _render(){
    const T = (s, v) => TUTORIAL._T(s, v);
    const E = (s) => (typeof esc === 'function' ? esc(s) : String(s == null ? '' : s));
    const idx = TUTORIAL._idx;
    const total = TUTORIAL._steps.length;
    const step = TUTORIAL._steps[idx];
    const body = document.getElementById('tut-body');
    const dots = document.getElementById('tut-dots');
    const prev = document.getElementById('tut-prev');
    const next = document.getElementById('tut-next');
    if (dots) {
      dots.innerHTML = TUTORIAL._steps.map((s, i) =>
        '<button type="button" class="tut-dot' + (i === idx ? ' on' : '') + '" aria-label="' + E(T('Step {n}', { n: i + 1 })) + '" aria-selected="' + (i === idx ? 'true' : 'false') + '" data-tut-dot="' + i + '"></button>'
      ).join('');
      dots.querySelectorAll('[data-tut-dot]').forEach(b => {
        b.onclick = () => TUTORIAL._go(Number(b.dataset.tutDot));
      });
    }
    if (body) {
      const quickHtml = Array.isArray(step.actions) && step.actions.length
        ? '<div class="tut-actions">' + step.actions.map(a =>
            '<button type="button" class="btn btn-sm btn-quiet" ' +
              (a.exam ? 'data-tut-exam="1"' : 'data-tut-jump="' + E(a.view) + '"') + '>' +
              E(T(a.label)) + ' →</button>'
          ).join('') + '</div>'
        : '';
      const kicker = T(step.kicker, { n: idx + 1, t: total });
      body.innerHTML = `
        <div class="tut-kicker">${E(kicker)}</div>
        <div class="tut-ico">${step.icon}</div>
        <div class="tut-title">${E(T(step.title))}</div>
        <div class="tut-copy">${TUTORIAL._translated(step.body)}</div>
        ${quickHtml}`;
      body.querySelectorAll('[data-tut-jump]').forEach(b => {
        b.onclick = () => TUTORIAL._jump(b.dataset.tutJump);
      });
      body.querySelectorAll('[data-tut-exam]').forEach(b => {
        b.onclick = () => TUTORIAL._exam();
      });
    }
    if (prev) { prev.style.visibility = idx === 0 ? 'hidden' : 'visible'; prev.textContent = T('Back'); }
    if (next) next.textContent = idx === total - 1 ? T("Got it — let's study!") + ' →' : T('Next') + ' →';
    const skip = document.getElementById('tut-skip');
    if (skip) skip.textContent = T('Skip tour');
  },

  _finish(){
    const modal = document.getElementById('tut-modal');
    if(modal) modal.remove();
    if(S.user && S.user.username){
      const seen = _load(TUTORIAL._seenKey, {});
      seen[S.user.username] = true;
      _save(TUTORIAL._seenKey, seen);
    }
  }
};

window.TUTORIAL = TUTORIAL;
