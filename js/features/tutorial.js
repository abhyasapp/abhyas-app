// js/features/tutorial.js — interactive 4-step welcome sheet, seen once per account.
// MUST load AFTER: core/storage.js (_load, _save), core/state.js (S).

const TUTORIAL = {
  _seenKey: 'abhyas_tut_seen',
  _idx: 0,
  _steps: [
    {
      icon: '<i class="ph ph-compass"></i>',
      kicker: 'Step 1 of 4 · Practice',
      title: 'Smart Practice & 30-Minute Daily Mix',
      body: `<p>Pick any chapter to drill, or hit the <b>30-minute daily session</b> on Home for an automatic blend of due reviews, weak spots, and fresh questions.</p>
        <p>Need a targeted exam simulation? Open <b>Mock Tests</b> to build multi-section timed papers with Loksewa negative marking.</p>`
    },
    {
      icon: '<i class="ph ph-exam"></i>',
      kicker: 'Step 2 of 4 · Written Papers',
      title: 'Daily Written Prompts & Clean PDF Uploads',
      body: `<p>Answer one timed subjective question every day plus full weekly papers to build exam-day speed.</p>
        <p>Photograph your sheets, merge them in order, and upload as a single crisp PDF — even when signal drops, pending uploads queue safely.</p>`
    },
    {
      icon: '<i class="ph ph-brain"></i>',
      kicker: 'Step 3 of 4 · Recall & Speed',
      title: 'Spaced Review, Formula Sheet & Shortcuts',
      body: `<p>Questions you miss or mark <b>Guessed</b> return on a spaced schedule until you master them four times in a row.</p>
        <p>During practice, press <b>R</b> for the Civil Engineering formula drawer, <b>P</b> for the Pomodoro timer, and <b>?</b> for all keyboard shortcuts.</p>`
    },
    {
      icon: '<i class="ph ph-cloud-arrow-down"></i>',
      kicker: 'Step 4 of 4 · Offline & Readiness',
      title: 'Download Offline Packs & Track Readiness',
      body: `<p>Save whole subject packs in <b>Offline Downloads</b> so every chapter opens instantaneously with zero internet.</p>
        <p>Set your exam date in <b>Progress</b> to unlock your composite Readiness Score and weekly pacing targets.</p>`,
      actions: [
        { label: 'Set exam date', view: 'progress' },
        { label: 'Download packs', view: 'cache' }
      ]
    }
  ],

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
    const modal = document.createElement('div');
    modal.id = 'tut-modal';
    modal.className = 'tut-backdrop';
    modal.innerHTML = `
      <div class="tut-card">
        <div id="tut-dots" class="tut-dots" role="tablist" aria-label="Onboarding steps"></div>
        <div class="tut-scroll" id="tut-body"></div>
        <div class="tut-nav">
          <button type="button" id="tut-prev" class="btn btn-quiet">Back</button>
          <button type="button" id="tut-next" class="btn btn-solid tut-next">Next →</button>
        </div>
        <button type="button" id="tut-skip" class="tut-skip">Skip tour</button>
      </div>`;
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'Welcome to Abhyas');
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
    try { if (typeof NAV !== 'undefined' && NAV.go) NAV.go(view); } catch (e) { window.warnCaught && window.warnCaught('js/features/tutorial.js', e); }
  },

  _render(){
    const idx = TUTORIAL._idx;
    const total = TUTORIAL._steps.length;
    const step = TUTORIAL._steps[idx];
    const body = document.getElementById('tut-body');
    const dots = document.getElementById('tut-dots');
    const prev = document.getElementById('tut-prev');
    const next = document.getElementById('tut-next');
    if (dots) {
      dots.innerHTML = TUTORIAL._steps.map((s, i) =>
        '<button type="button" class="tut-dot' + (i === idx ? ' on' : '') + '" aria-label="Step ' + (i + 1) + '" aria-selected="' + (i === idx ? 'true' : 'false') + '" data-tut-dot="' + i + '"></button>'
      ).join('');
      dots.querySelectorAll('[data-tut-dot]').forEach(b => {
        b.onclick = () => TUTORIAL._go(Number(b.dataset.tutDot));
      });
    }
    if (body) {
      const quickHtml = Array.isArray(step.actions) && step.actions.length
        ? '<div class="tut-actions">' + step.actions.map(a =>
            '<button type="button" class="btn btn-sm btn-quiet" data-tut-jump="' + a.view + '">' + a.label + ' →</button>'
          ).join('') + '</div>'
        : '';
      body.innerHTML = `
        <div class="tut-kicker">${step.kicker}</div>
        <div class="tut-ico">${step.icon}</div>
        <div class="tut-title">${step.title}</div>
        <div class="tut-copy">${step.body}</div>
        ${quickHtml}`;
      body.querySelectorAll('[data-tut-jump]').forEach(b => {
        b.onclick = () => TUTORIAL._jump(b.dataset.tutJump);
      });
    }
    if (prev) prev.style.visibility = idx === 0 ? 'hidden' : 'visible';
    if (next) next.textContent = idx === total - 1 ? "Got it — let's study! →" : 'Next →';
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