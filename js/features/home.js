// js/features/home.js — greeting, stats, badges, recent sessions.

const HOME = {
  render(){
    try {
      /* The greeting, date and headline numbers are the hero's job
         (js/features/home-hero.js); this only refreshes the numbers that live
         in other cards. */
      HOME.updateBadges();
      if (typeof EXAM_MODE !== 'undefined') EXAM_MODE.render();
      if (typeof STREAK !== 'undefined') STREAK.renderBar();
      HOME.renderRecent();
      HOME.tickClock();

      if(typeof WEEKLY!=='undefined') WEEKLY._renderHomeCard();
      if(typeof SB_HINTS!=='undefined') SB_HINTS.refresh();
      HOME.renderTeaser();
      HOME._markSparse();
      if(typeof HEATMAP!=='undefined' && HEATMAP.renderDashboard) HEATMAP.renderDashboard();
    } catch (e) {
      console.error('[HOME.render] Failed:', e);
    }
  },

  updateBadges(){
    const set = (id,v)=>{ const e=document.getElementById(id); if(e) e.textContent = v; };
    const dueWr = (typeof REV !== 'undefined' && REV.dueCount) ? REV.dueCount() : 0;
    set('bkc', S.bk.length); set('wrc', S.wr.length);
    
    const wrDueEl = document.getElementById('wrc-due');
    if(wrDueEl) wrDueEl.textContent = dueWr;
    
    const total = S.bk.length + dueWr;
    const bnBadge = document.getElementById('bn-badge');
    if(bnBadge){
      if(total>0){ bnBadge.textContent = total>99?'99+':total; bnBadge.style.display=''; }
      else bnBadge.style.display='none';
    }
    set('nav-bk-badge', S.bk.length);
    set('nav-wr-badge', S.wr.length);
    
    const oldDueBadge = document.getElementById('nav-wr-due-badge');
    if(oldDueBadge){ oldDueBadge.textContent = dueWr; oldDueBadge.style.display = dueWr>0?'':'none'; }
  },

  /* A brand-new account: nothing answered and no chapter opened yet. */
  _isNew(){
    try {
      const sessions = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions.length : 0;
      const opened = Object.keys(S.cov || {}).some(f => (S.cov[f] || {}).a > 0);
      return !sessions && !opened;
    } catch (e) { return false; }
  },

  /* The rail's one progress surface: the three numbers a student checks, and
     a way through to Progress for everything else. */
  renderTeaser(){
    const box = document.getElementById('home-teaser-body');
    if (!box) return;
    const p = (S.prog || {});
    const total = Number(p.total) || 0;
    const acc = total ? Math.round((Number(p.correct) || 0) / total * 100) : 0;
    const weekAgo = Date.now() - 7 * 86400000;
    const week = ((p.sessions) || []).filter(s => s && (Number(s.at) || 0) >= weekAgo).length;
    const T = (s) => (typeof I18N !== 'undefined' ? I18N.t(s) : s);
    box.innerHTML =
      '<div class="teaser-grid">' +
        '<div class="teaser-cell"><span class="n">' + acc + '%</span><span class="l">' + esc(T('accuracy')) + '</span></div>' +
        '<div class="teaser-cell"><span class="n">' + total + '</span><span class="l">' + esc(T('questions answered')) + '</span></div>' +
        '<div class="teaser-cell"><span class="n">' + week + '</span><span class="l">' + esc(T('sessions this week')) + '</span></div>' +
      '</div>';
  },

  /* The main column is only the doorway card until there is something to
     continue or a timed card to show. Mark the dashboard so CSS can size
     that card against the rail instead of leaving a near-empty column, and
     swap in the two-step setup card while the account has no history. */
  _markSparse(){
    const dash = document.querySelector('.home-dash');
    const main = dash && dash.querySelector('.home-main');
    if (!main) return;
    /* Cards arrive inside the slot divs, and the hidden setup card still
       matches a selector, so both are excluded from "there is work here". */
    const cards = main.querySelectorAll('.card:not(.home-jump):not(.home-start)').length;
    const fresh = HOME._isNew();
    dash.classList.toggle('is-sparse', cards === 0);
    /* One card leaves half the column white on a desktop; the doorway card
       fills it. Two cards already do, and the doorways only repeat the
       sidebar there. */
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
  },

  _clockTimer:null,
  tickClock(){
    if(HOME._clockTimer) clearInterval(HOME._clockTimer);
    if(!document.getElementById('hclock') && !document.getElementById('h-session')) return;
    
    const tick = ()=>{
      if (!document.body.contains(document.getElementById('hclock'))) {
        if (HOME._clockTimer) { clearInterval(HOME._clockTimer); HOME._clockTimer = null; }
        return;
      }
      const now = new Date();
      const cl = document.getElementById('hclock'); if(cl) cl.textContent = fmtTime(now);
      const dt = document.getElementById('hdate');   if(dt) dt.textContent = fmtDate(now,{weekday:'long',year:'numeric',month:'long',day:'numeric'});
      if(typeof TT !== 'undefined') TT.renderCurrentSessionWidget('h-session');
    };
    tick();
    HOME._clockTimer = setInterval(tick, 1000);
  }
};

window.HOME = HOME;