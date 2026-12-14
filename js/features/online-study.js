// js/features/online-study.js — Chapter fallback launcher & overall progress card.

function prettySub(name){
  return String(name == null ? '' : name)
    .replace(/^UNCLASSIFIED\s+Unclassified questions/i, 'Mixed questions')
    .replace(/\s*&\s*/g, ' & ');
}

const ON = {
  start(mode){
    if (navigator.vibrate) navigator.vibrate(10);
    if (mode === 'exam') {
      if (typeof SYLLABUS_MOCK !== 'undefined' && typeof SYLLABUS_MOCK.start === 'function') {
        SYLLABUS_MOCK.start();
      } else if (typeof UI !== 'undefined' && UI.go) {
        UI.go('psycho');
      }
      return;
    }
    if (typeof UI !== 'undefined' && UI.go) UI.go('online');
  }
};

const ONPROG = {
  metric: 'practised',
  filewiseOpen: false,

  setMetric(m){
    ONPROG.metric = m;
    document.querySelectorAll('#on-prog-tabs .mtab').forEach(b=>b.classList.toggle('active', b.dataset.m === m));
    ONPROG.render();
  },

  toggleFilewise(){
    ONPROG.filewiseOpen = !ONPROG.filewiseOpen;
    ONPROG.render();
  },

  async render(){
    const el      = document.getElementById('on-progress-card');
    const titleEl = document.getElementById('on-prog-title');
    const bodyEl  = document.getElementById('on-prog-body');
    if (!el || !titleEl || !bodyEl) return;

    const total = S.prog.total || 0, correct = S.prog.correct || 0, wrong = Math.max(0, total - correct);
    const pct = total ? Math.round((correct/total)*100) : 0;
    const T = (s) => (typeof I18N !== 'undefined' ? I18N.t(s) : s);
    titleEl.textContent = '📊 ' + T('Overall Progress');
    bodyEl.innerHTML = `
      <div class="prog-grid">
        <div class="sc"><div class="sv tcy">${total}</div><div class="stat-lbl">${esc(T('Attempted'))}</div></div>
        <div class="sc"><div class="sv tc2">${correct}</div><div class="stat-lbl">${esc(T('Correct'))}</div></div>
        <div class="sc"><div class="sv tb2">${wrong}</div><div class="stat-lbl">${esc(T('Wrong'))}</div></div>
      </div>
      <div class="pb-w" style="margin-top:.6rem"><div class="pb-l"><span>${esc(T('Accuracy'))}</span><span>${pct}%</span></div><div class="pb"><div class="pb-f" style="width:${pct}%"></div></div></div>
      <div style="font-size:.68rem;color:var(--t3);margin-top:.5rem">${esc(T('Select any chapter card above to practise, or open'))} <a class="u-link-inline" data-on-click="UI.go('progress')">${esc(T('Progress'))}</a> ${esc(T('for level & syllabus coverage.'))}</div>`;
  }
};

window.ON = ON;
window.ONPROG = ONPROG;
window.prettySub = prettySub;