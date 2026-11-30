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
      HOME._markSparse();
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

  /* The main column is only the doorway card until there is something to
     continue or a timed card to show. Mark the dashboard so CSS can size
     that card against the rail instead of leaving a near-empty column. */
  _markSparse(){
    const dash = document.querySelector('.home-dash');
    const main = dash && dash.querySelector('.home-main');
    if (!main) return;
    const busy = [...main.children].some(el => el.classList && el.classList.contains('card') && !el.classList.contains('home-jump'));
    dash.classList.toggle('is-sparse', !busy);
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
        
        let dateStr = dt.toLocaleDateString(undefined,{month:'short',day:'numeric'});
        let timeStr = dt.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'});
        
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
      const cl = document.getElementById('hclock'); if(cl) cl.textContent = now.toLocaleTimeString();
      const dt = document.getElementById('hdate');   if(dt) dt.textContent = now.toLocaleDateString(undefined,{weekday:'long',year:'numeric',month:'long',day:'numeric'});
      if(typeof TT !== 'undefined') TT.renderCurrentSessionWidget('h-session');
    };
    tick();
    HOME._clockTimer = setInterval(tick, 1000);
  }
};

window.HOME = HOME;