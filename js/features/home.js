// js/features/home.js — greeting, stats, badges, recent sessions.

const HOME = {
  render(){
    try {
      /* The greeting, date and headline numbers are the hero's job
         (js/features/home-hero.js); this only refreshes the numbers that live
         in other cards. */
      HOME.updateBadges();
      HOME.renderQuotaBar();
      if (typeof EXAM_MODE !== 'undefined') EXAM_MODE.render();
      if (typeof STREAK !== 'undefined') STREAK.renderBar();
      HOME.renderRecent();

      if(typeof WEEKLY!=='undefined') WEEKLY._renderHomeCard();
      if(typeof SB_HINTS!=='undefined') SB_HINTS.refresh();
      HOME.renderTeaser();
      HOME._markSparse();
      if(typeof HEATMAP!=='undefined' && HEATMAP.renderDashboard) HEATMAP.renderDashboard();
    } catch (e) {
      console.error('[HOME.render] Failed:', e);
    }
  },

  renderQuotaBar(){
    const el = document.getElementById('trial-quota-bar');
    if (!el) return;
    if (typeof ACCESS_GATE === 'undefined' || !ACCESS_GATE.isTrial()) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    const T = (s, p) => (typeof I18N !== 'undefined' && I18N.t) ? I18N.t(s, p) : s;
    const u = ACCESS_GATE.usage();
    const rem = ACCESS_GATE.remainingMcq();
    const pdfUsed = Math.min(ACCESS_GATE.FREE_STUDY_PDFS, (u.studyDocIds || []).length);
    el.hidden = false;
    el.className = 'trial-bar';
    el.innerHTML =
      '<div class="trial-bar-main">' +
        '<i class="ph ph-hourglass-medium" aria-hidden="true"></i>' +
        '<span><b>' + esc(T('Trial plan (Limited)')) + '</b> · ' +
          esc(rem + '/' + ACCESS_GATE.DAILY_MCQ_LIMIT + ' MCQs left today · ' +
          ACCESS_GATE.FREE_SETS_PER_CHAPTER + ' sets/ch · ' +
          pdfUsed + '/' + ACCESS_GATE.FREE_STUDY_PDFS + ' PDFs') +
        '</span>' +
      '</div>' +
      '<a class="btn btn-sm btn-solid" href="index.html?pay=1">' + esc(T('Upgrade')) + '</a>';
  },

  updateBadges(){
    const set = (id,v)=>{ const e=document.getElementById(id); if(e) e.textContent = v; };
    const dueWr = (typeof REV !== 'undefined' && REV.dueCount) ? REV.dueCount() : 0;
    set('bkc', S.bk.length); set('wrc', S.wr.length);

    const total = S.bk.length + dueWr;
    const bnBadge = document.getElementById('bn-badge');
    if(bnBadge){
      if(total>0){ bnBadge.textContent = total>99?'99+':total; bnBadge.style.display=''; }
      else bnBadge.style.display='none';
    }
    set('nav-bk-badge', S.bk.length);
    set('nav-wr-badge', S.wr.length);
  },

  /* A brand-new account: nothing answered and no chapter opened yet. */
  _isNew(){
    try {
      const sessions = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions.length : 0;
      const opened = Object.keys(S.cov || {}).some(f => (S.cov[f] || {}).a > 0);
      return !sessions && !opened;
    } catch (e) { return false; }
  },

  /* The rail's one standing surface: non-duplicate Gandaki readiness, due
     reviews, and sessions this week — never repeating Hero accuracy/total. */
  renderTeaser(){
    const box = document.getElementById('home-teaser-body');
    if (!box) return;
    const p = (S.prog || {});
    const weekAgo = Date.now() - 7 * 86400000;
    const week = ((p.sessions) || []).filter(s => s && (Number(s.at) || 0) >= weekAgo).length;
    const dueWr = (typeof REV !== 'undefined' && REV.dueCount) ? (REV.dueCount() || 0) : 0;
    let projStr = '—';
    try {
      const rd = (typeof READINESS !== 'undefined' && READINESS.compute) ? READINESS.compute() : null;
      if (rd && typeof rd.projectedMark === 'number') projStr = rd.projectedMark + '/100';
      else if (rd && typeof rd.score === 'number') projStr = rd.score + '%';
    } catch (e) { /* ignore */ }
    const T = (s) => (typeof I18N !== 'undefined' ? I18N.t(s) : s);
    box.innerHTML =
      '<div class="teaser-grid">' +
        '<div class="teaser-cell"><span class="n">' + esc(projStr) + '</span><span class="l">' + esc(T('projected mark')) + '</span></div>' +
        '<div class="teaser-cell"><span class="n">' + dueWr + '</span><span class="l">' + esc(T('due today')) + '</span></div>' +
        '<div class="teaser-cell"><span class="n">' + week + '</span><span class="l">' + esc(T('sessions this week')) + '</span></div>' +
      '</div>';
  },

  /* The main column holds the guided loop and daily/timed cards. Mark the
     dashboard fresh until the first session or opened chapter. */
  _markSparse(){
    const dash = document.querySelector('.home-dash');
    const main = dash && dash.querySelector('.home-main');
    if (!main) return;
    const cards = main.querySelectorAll('.card:not(.home-start)').length;
    const fresh = HOME._isNew();
    dash.classList.toggle('is-sparse', cards === 0);
    dash.classList.toggle('has-work', cards >= 2);
    dash.classList.toggle('is-new', fresh);
    const setup = document.getElementById('home-start');
    if (setup) setup.hidden = !fresh;
  },

  renderRecent(){
    const el = document.getElementById('recent-sessions');
    if(!el) return;
    const sessions = (S.prog.sessions||[]).slice(0,6);
    
    if(!sessions.length){
      el.innerHTML = '<div class="empty"><div class="empty-i"><i class="ph ph-trend-up"></i></div><p>No sessions yet — start a quiz!</p></div>';
      return;
    }

    requestAnimationFrame(() => {
      const mIc = m => m==='exam' ? '<i class="ph ph-note-pencil"></i>'
                      : m==='flashcard' ? '<i class="ph ph-lightning"></i>'
                      : '<i class="ph ph-chart-bar"></i>';
      
      el.innerHTML = sessions.map(s=>{
        if (!s || !s.at) return '';
        const chName = String(s.chapter || 'Study');
        const ic = chName.includes('Wrong')     ? '<i class="ph ph-x-circle" style="color:var(--danger)"></i>'
                 : chName.includes('Daily')     ? '<i class="ph ph-star" style="color:var(--warning)"></i>'
                 : chName.includes('Bookmarks') ? '<i class="ph ph-star" style="color:var(--accent)"></i>'
                 : mIc(s.mode);
        
        const pct = Number(s.pct) || 0;
        const cls = pct>=70?'tg':pct>=40?'ta':'tr';
        
        let dt = new Date(s.at);
        if (isNaN(dt.getTime())) dt = new Date();
        
        let dateStr = fmtDate(dt,{month:'short',day:'numeric'});
        let timeStr = fmtTime(dt,{hour:'2-digit',minute:'2-digit'});
        
        if (dt.toDateString() === new Date().toDateString()) {
          dateStr = 'Today';
        } else if (dt.toDateString() === new Date(Date.now() - 86400000).toDateString()) {
          dateStr = 'Yesterday';
        }

        return `<div class="sess-row">
          <span class="sess-ic">${ic}</span>
          <div class="sess-info">
            <div class="sess-ch">${esc(chName)}</div>
            <div class="sess-ts">${dateStr} · ${timeStr}</div>
          </div>
          <span class="ctag ${cls}">${pct}%</span>
        </div>`;
      }).join('');
    });
  }
};

if (typeof document !== 'undefined' && document.addEventListener) {
  const _refreshHomeStanding = () => {
    try { HOME.renderTeaser(); HOME.updateBadges(); } catch (e) { /* ignore */ }
  };
  document.addEventListener('abhyas:progress', _refreshHomeStanding);
  document.addEventListener('abhyas:progress-updated', _refreshHomeStanding);
}

window.HOME = HOME;