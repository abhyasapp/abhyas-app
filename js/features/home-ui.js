// js/features/home-ui.js — home notice stack, hint refresher, hard-question
// badge, trial pill, exam-date accessor, share card.

function _briefDuration(ms){
  if (ms < 0) return 'now';
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'under a minute';
  if (mins < 60) return mins + ' min';
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + (hrs === 1 ? ' hour' : ' hours');
  const d = Math.floor(hrs / 24);
  return d + (d === 1 ? ' day' : ' days');
}

function _dueItems(){
  const out = [];

  try {
    if (typeof SUBJ !== 'undefined' && SUBJ._hasBank && SUBJ._hasBank() && SUBJ._qotdPublicState) {
      const st = SUBJ._qotdPublicState();
      if (!st || st.phase === 'idle') {
        /* Idle "Today's written question" notice removed from Home — the daily
           written question stays on its own Written answers screen. */
      } else if (st.phase === 'solving') {
        out.push({ icon:'ph-pencil-line', title:'You are writing now', sub:'Time left to finish', meta:st.left, urgent:(st.leftSec || 0) < 120, go:"UI.go('subj-qotd')" });
      } else if (st.phase === 'upload') {
        out.push({ icon:'ph-upload-simple', title:'Upload your answer', sub:'The window closes soon', meta:st.left, urgent:true, go:"UI.go('subj-qotd')" });
      }
    }
  } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }

  try {
    if (typeof WEEKLY !== 'undefined') {
      const sets = WEEKLY.sets || [], attempts = WEEKLY.attempts || {};
      sets.forEach(s => {
        if (!s.released) {
          const ms = new Date(s.releaseAt).getTime() - Date.now();
          if (ms > 0 && ms < 24 * 60 * 60 * 1000) {
            out.push({ icon:'ph-lock-simple', title:s.title, sub:'Unlocks soon', meta:'in ' + _briefDuration(ms), go:"UI.go('weekly')" });
          }
          return;
        }
        if (attempts[s.id]) return;
        const closeAt = WEEKLY.examCloseAt ? WEEKLY.examCloseAt(s) : null;
        if (closeAt && Date.now() < closeAt) {
          const left = closeAt - Date.now();
          out.push({
            icon:'ph-calendar-check', title:s.title, sub:'One attempt, closes soon',
            meta:_briefDuration(left) + ' left', urgent:left < 60 * 60 * 1000, go:"UI.go('weekly')"
          });
        }
      });
    }
  } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }

  try {
    if (typeof REV !== 'undefined' && REV.dueCount) {
      const n = REV.dueCount();
      if (n > 0) {
        const smart = n > 10 && typeof WRONGBY !== 'undefined' && typeof WRONGBY.smartStart === 'function';
        /* A forecast turns spaced repetition from a surprise into a plan:
           "12 tomorrow · 40 this week" next to today's due count. */
        const forecast = [];
        try {
          const tomorrow = typeof REV.dueTomorrow === 'function' ? REV.dueTomorrow() : 0;
          const week = typeof REV.dueWeek === 'function' ? REV.dueWeek() : 0;
          if (tomorrow > 0) forecast.push(tomorrow + ' tomorrow');
          if (week > n) forecast.push(week + ' this week');
        } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
        out.push({
          icon:'ph-arrow-counter-clockwise',
          title:(n === 1 ? '1 question is' : n + ' questions are') + ' ready again',
          sub: forecast.length ? forecast.join(' · ') : (smart ? 'Smart review picks the most urgent 10' : 'You missed these before'),
          meta: smart ? 'Review 10' : 'Review',
          go: smart ? "WRONGBY.smartStart()" : "REV.start('wr','flashcard',true)"
        });
      }
    }
  } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }

  return out;
}

function _renderDueStrip(){
  const box = $('due-strip');
  if (!box) return;
  const items = _dueItems();
  if (!items.length) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false;
  
  requestAnimationFrame(() => {
    box.innerHTML = items.slice(0, 3).map(i =>
      '<button class="due-item' + (i.urgent ? ' urgent' : '') + '" data-on-click="' + i.go + '">' +
        '<span class="due-ic"><i class="ph ' + i.icon + '"></i></span>' +
        '<span class="due-body">' +
          '<span class="due-title">' + esc(i.title) + '</span>' +
          '<span class="due-sub">' + esc(i.sub) + '</span>' +
        '</span>' +
        (i.meta ? '<span class="due-meta">' + esc(i.meta) + '</span>' : '') +
      '</button>'
    ).join('');
    if (window.ALERTS_BAR) window.ALERTS_BAR.sync();
  });
}

window.ALERTS_BAR = {
  _open: false,
  toggle(){
    this._open = !this._open;
    this.sync();
  },
  sync(){
    const box = $('home-alerts'), moreWrap = $('home-alerts-more'), btn = $('home-alerts-toggle');
    if (!box) return;
    const T = (s) => (typeof I18N !== 'undefined' ? I18N.t(s) : s);
    const order = ['due-strip', 'verify-banner', 'announce-bar', 'backup-nudge-slot', 'recovery-slot'];
    const active = [];
    order.forEach(id => {
      const el = $(id);
      if (!el) return;
      const hasBody = el.id === 'backup-nudge-slot' || el.id === 'recovery-slot'
        ? el.children.length > 0 && !el.hidden && el.style.display !== 'none'
        : !el.hidden && el.style.display !== 'none' && el.innerHTML.trim().length > 0;
      if (hasBody) active.push(el);
    });
    /* Today's due strip stays visible. When it is absent, keep the first notice
       so Home never hides everything important; the rest sit behind "Show all
       notices" until the student opens them. */
    const keepId = active.some(el => el.id === 'due-strip') ? 'due-strip' : (active[0] ? active[0].id : '');
    active.forEach(el => {
      const hide = !this._open && el.id !== keepId;
      el.style.display = hide ? 'none' : '';
      if (hide) el.dataset.alertCollapse = '1';
      else delete el.dataset.alertCollapse;
    });
    if (moreWrap) moreWrap.hidden = active.length <= 1;
    if (btn) {
      btn.textContent = this._open ? T('Hide extra notices') : T('Show all notices');
      btn.setAttribute('aria-expanded', String(!!this._open));
    }
  }
};

function _renderMarquee(){
  const bar = $('home-marquee'), track = $('marquee-track');
  if (!bar || !track) return;
  const items = _dueItems().filter(i => i.urgent);
  
  if (!items.length) { 
    bar.style.display = 'none'; 
    return; 
  }
  
  const i = items[0];
  bar.style.display = '';
  bar.classList.add('urgent');
  track.innerHTML = '<span class="marquee-item"><strong>' + esc(i.title) + '</strong> — ' + esc(i.meta || i.sub) + '</span>';
}

window.SB_HINTS = {
  refresh(){
    const qHint = $('subj-qotd-hint'), qBadge = $('subj-qotd-badge');
    if (qHint && qBadge && typeof SUBJ !== 'undefined') {
      const st = SUBJ._qotdPublicState ? SUBJ._qotdPublicState() : null;
      const ready = SUBJ._hasBank ? SUBJ._hasBank() : false;
      if (!ready)                       { qHint.textContent = 'Nothing set up yet';        qBadge.hidden = true; }
      else if (!st || st.phase === 'idle'){ qHint.textContent = 'Ready — tap to begin';    qBadge.hidden = false; }
      else if (st.phase === 'solving')  { qHint.textContent = 'Writing · ' + (st.left||''); qBadge.hidden = true; }
      else if (st.phase === 'upload')   { qHint.textContent = 'Upload window is open';     qBadge.hidden = false; }
      else if (st.phase === 'submitted'){ qHint.textContent = 'Sent for marking';          qBadge.hidden = true; }
      else                              { qHint.textContent = 'Back tomorrow';             qBadge.hidden = true; }
    }

    const wHint = $('weekly-hint'), wBadge = $('weekly-badge');
    if (wHint && wBadge && typeof WEEKLY !== 'undefined') {
      const sets = WEEKLY.sets || [], attempts = WEEKLY.attempts || {};
      const live = sets.filter(s => s.released && !attempts[s.id] && WEEKLY.examOpen && WEEKLY.examOpen(s));
      const upcoming = sets.filter(s => !s.released);
      if (live.length) {
        wHint.textContent = live.length === 1 ? 'One test is open now' : live.length + ' tests are open now';
        wBadge.hidden = false;
      } else if (upcoming.length) {
        const next = upcoming.slice().sort((a,b) => new Date(a.releaseAt) - new Date(b.releaseAt))[0];
        wHint.textContent = 'Next unlocks in ' + _briefDuration(new Date(next.releaseAt).getTime() - Date.now());
        wBadge.hidden = true;
      } else if (sets.length) {
        wHint.textContent = sets.length === 1 ? 'One set to review' : sets.length + ' sets to review';
        wBadge.hidden = true;
      } else {
        wHint.textContent = 'No sets yet';
        wBadge.hidden = true;
      }
    }

    if (typeof MY_SUBJ !== 'undefined') MY_SUBJ.refreshHint();
    if (typeof VERIFY !== 'undefined') VERIFY.render();
    if (typeof SUBJ_BUILDER !== 'undefined') SUBJ_BUILDER._updateCooldownUI();

    _renderDueStrip();
    _renderMarquee();
  }
};

window.HARDQ = {
  _map: null,
  load(){
    try {
      const raw = localStorage.getItem('abhyas_hardq');
      if (raw) {
        const o = JSON.parse(raw);
        if (o && o.map && Date.now() - o.at < 24*60*60*1000) { this._map = o.map; return; }
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
    
    if (!S.online || S.forcedOffline) return;

    /* gethardquestions is Supabase per handover §3, and requires auth. */
    const user = (typeof S !== 'undefined' && S.user) || null;
    if (!user || !user.token) return;

    const url = (typeof ABHYAS_CONFIG !== 'undefined' && ABHYAS_CONFIG.SUPABASE_URL) || '';
    if (!url) return;

    const queryString = new URLSearchParams({
      action: 'gethardquestions',
      username: user.username,
      token: user.token
    }).toString();

    const rawHardUrl = url + '?' + queryString;
    const hardUrl = (typeof abhyasProxyUrl === 'function') ? abhyasProxyUrl(rawHardUrl) : rawHardUrl;
    fetch(hardUrl, { cache: 'no-store' })
      .then(r => r.json())
      .then(d => {
        if (d && d.success && d.map) {
          this._map = d.map;
          try { localStorage.setItem('abhyas_hardq', JSON.stringify({ at: Date.now(), map: d.map })); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
        }
      })
      .catch(() => {});
  },
  forUid(uid){ return (this._map && this._map[uid]) || 0; }
};

/* The one answer to "what do I do next": an unfinished exam, then unfinished
   practice, then a reading position, then the chapter opened last. The hero
   renders it (js/features/home-hero.js), so Home has a single primary action
   instead of a card that competes with the button above it. Nothing here
   repeats the due strip, which is today's queue rather than a place you left. */
window.NEXTUP = {
  pick(){
    try {
      const ex = (typeof QUIZ !== 'undefined' && QUIZ.examSnapshot) ? QUIZ.examSnapshot() : null;
      if (ex) {
        return {
          icon:'ph-note-pencil', tag:'Exam', title:'Unfinished exam',
          sub:esc(ex.ch || 'Timed test') + ' \u2014 ' + ex.answered + ' of ' + ex.total +
              ' answered, ' + Math.max(1, Math.round(ex.left / 60)) + ' min left on the clock.',
          cta:'Resume exam', go:'QUIZ.checkResumableExam()'
        };
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }

    try {
      const s = (typeof PRACTICE_RESUME !== 'undefined') ? PRACTICE_RESUME.valid() : null;
      if (s) {
        const at = Math.max(0, Math.min(Number(s.idx) || 0, s.qs.length - 1)) + 1;
        const answered = (s.ans || []).filter(a => a !== null && a !== undefined).length;
        const mins = Math.max(1, Math.round((Date.now() - (s.savedAt || 0)) / 60000));
        return {
          icon:'ph-arrow-clockwise', tag:'Practice', title:'Unfinished practice',
          sub:esc(s.ch || 'Practice') + ' \u2014 question ' + at + ' of ' + s.qs.length +
              ', ' + answered + ' answered, ' +
              (mins < 60 ? mins + ' min ago' : Math.round(mins / 60) + ' h ago') + '.',
          cta:'Continue at Q' + at, go:'PRACTICE_RESUME.start()'
        };
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }

    try {
      const r = (typeof READING_RESUME !== 'undefined') ? READING_RESUME.recent() : null;
      if (r) {
        return {
          icon:'ph-book-open', tag:r.kind === 'qna' ? 'Question & answer' : 'Notes', title:'Unfinished reading',
          sub:esc(r.title) + ' \u2014 page ' + r.page + (r.total ? ' of ' + r.total : '') + '.',
          cta:'Continue reading', go:'READING_RESUME.open()'
        };
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }

    try {
      const ctx = (typeof TODAY_PLAN !== 'undefined' && TODAY_PLAN._resumeCtx) ? TODAY_PLAN._resumeCtx() : null;
      if (ctx) {
        const mins = Math.max(1, Math.round((Date.now() - ctx.when) / 60000));
        return {
          icon:'ph-play', tag:'Chapter', title:'Pick up where you stopped',
          sub:esc(ctx.title) + (ctx.subtopic ? ' \u00b7 ' + esc(ctx.subtopic) : '') +
              ' \u2014 last opened ' + (mins < 60 ? mins + ' min ago' : Math.round(mins / 60) + ' h ago') + '.',
          cta:'Continue chapter', go:'TODAY_PLAN.resume()'
        };
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }

    return null;
  },

};

function _renderHomeExtras(){
  try { if (typeof RECOVERY !== 'undefined') RECOVERY.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof READINESS !== 'undefined') READINESS.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof HEATMAP !== 'undefined' && HEATMAP.renderDashboard) HEATMAP.renderDashboard(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof BADGES_UI !== 'undefined') BADGES_UI.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof WEEKLY_BOARD !== 'undefined') WEEKLY_BOARD.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
}

function _refreshHints(){
  try { document.documentElement.classList.remove('focus-mode'); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof RESET_SNAPSHOT !== 'undefined') RESET_SNAPSHOT.renderCard(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof SIDEBAR   !== 'undefined') SIDEBAR.init(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { SB_HINTS.refresh(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { TRIAL_PILL.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { ANNOUNCE.load(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { _renderHomeExtras(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { HARDQ.load(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof SYLLABUS_MOCK     !== 'undefined') SYLLABUS_MOCK.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof RESUME_UI         !== 'undefined') RESUME_UI.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof SPRINT_PAGE !== 'undefined' && SPRINT_PAGE.renderHomeStrip) SPRINT_PAGE.renderHomeStrip(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof DAILY10           !== 'undefined') DAILY10.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof DAILY_LOOP        !== 'undefined') DAILY_LOOP.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof DIGEST            !== 'undefined') DIGEST.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof FORECAST          !== 'undefined') FORECAST.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof EXAM_MODE          !== 'undefined') EXAM_MODE.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (typeof SYLLABUS_PROGRESS !== 'undefined') SYLLABUS_PROGRESS.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
  try { if (window.ALERTS_BAR) window.ALERTS_BAR.sync(); } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
}

/* The trial pill in the top bar. It already linked to the payment page; what it
   never did was say it in the student's language, or look any different in the
   last three days than on day one of a month-long trial. */
window.TRIAL_PILL = {
  URGENT_MS: 3 * 86400000,
  render(){
    const b = $('tb-trial'), t = $('tb-trial-txt');
    if (!b || !t) return;
    const T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);
    let a = null;
    try { a = (S.user && S.user.access) || null; } catch (e) { window.warnCaught && window.warnCaught('js/features/home-ui.js', e); }
    if (!a || a.level !== 'trial' || !a.trialExpiresAt) { b.hidden = true; b.classList.remove('is-urgent'); return; }
    const ms = new Date(a.trialExpiresAt).getTime() - Date.now();
    b.hidden = false;
    b.classList.toggle('is-urgent', ms < this.URGENT_MS);
    if (!(ms > 0)) { t.textContent = T('Trial ended'); return; }
    const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000);
    t.textContent = h >= 48 ? T('{n}d left', { n: Math.floor(h / 24) })
      : h > 0 ? T('{h}h {m}m left', { h, m })
      : T('{m}m left', { m });
  }
};

window.EXAM_DATE = {
  KEY: 'abhyas_exam_date',
  get(){ try { return localStorage.getItem(this.KEY) || ''; } catch(e){ return ''; } }
};

window.SHARECARD = {
  _T(s, v){ return (typeof I18N !== 'undefined' ? I18N.t(s, v) : s); },
  text(){
    const p = S.prog || {}, total = Number(p.total) || 0, correct = Number(p.correct) || 0;
    const pct = total ? Math.round(correct * 100 / total) : 0;
    const days = new Set(((S.stk && S.stk.days) || []).map(String)).size;
    return total
      ? `I have practised ${total} questions on Abhyas with ${pct}% accuracy` + (days ? ` over ${days} study days` : '') + '. Loksewa preparation, one day at a time.'
      : 'I have started my Loksewa preparation on Abhyas.';
  },
  async run(){
    const text = SHARECARD.text();
    try {
      if (navigator.share){ await navigator.share({ text }); return; }
    } catch(e){ if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in a message to share.'); }
    catch(e){ toast('Could not share here. Your summary: ' + text, 8000); }
  },

  /* The weekly card: a short text and a square-ish PNG made on the device,
     so a weekly review can be shared without any server or account. */
  weeklyData(){
    const now = new Date();
    const dayIdx = (now.getDay() + 6) % 7;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayIdx).getTime();
    const end = start + 7 * 86400000;
    let q = 0, correct = 0;
    const days = {};
    const sessions = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
    sessions.forEach(s => {
      if (!s) return;
      const at = Number(s.at) || 0;
      if (at < start || at >= end) return;
      q += Number(s.total) || 0;
      correct += Number(s.correct) || 0;
      const dt = new Date(at);
      days[dt.getFullYear() + '-' + (dt.getMonth() + 1) + '-' + dt.getDate()] = 1;
    });
    let goal;
    try {
      if (typeof PROG !== 'undefined' && PROG.weeklyGoal) goal = PROG.weeklyGoal();
      else goal = Number(localStorage.getItem('abhyas_weekly_goal_guest')) || 140;
    } catch (e) { goal = 140; }
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const fmt = (ms) => { const dt = new Date(ms); return dt.getDate() + ' ' + mon[dt.getMonth()]; };
    const endDt = new Date(end - 1);
    const daysLeft = 7 - dayIdx;
    const pct = q ? Math.round(correct * 100 / q) : 0;
    return {
      q, correct, pct, activeDays: Object.keys(days).length,
      goal, daysLeft, start, end,
      range: fmt(start) + ' \u2013 ' + fmt(end - 1) + ' ' + endDt.getFullYear(),
      remain: Math.max(0, goal - q),
      perDay: Math.max(0, goal - q) > 0 ? Math.ceil(Math.max(0, goal - q) / Math.max(1, daysLeft)) : 0
    };
  },
  weeklyText(){
    const T = (s, v) => this._T(s, v);
    const d = this.weeklyData();
    if (!d.q) return T('This week on Abhyas: starting my Loksewa preparation, with a {g}-question weekly goal.', { g: d.goal });
    return T('This week on Abhyas: {q} questions, {p}% accuracy over {d} study day(s), weekly goal {g}. Loksewa preparation, one day at a time.', { q: d.q, p: d.pct, d: d.activeDays, g: d.goal });
  },
  async copyWeeklyText(){
    const T = (s, v) => this._T(s, v);
    const text = this.weeklyText();
    try { await navigator.clipboard.writeText(text); toast(T('Copied. Paste it in a message to share.')); }
    catch (e) { toast(T('Could not share here. Your summary: ') + text, 8000); }
  },
  _weeklyCanvas(){ return document.getElementById('share-weekly-canvas'); },
  weeklyCard(){
    const T = (s, v) => this._T(s, v);
    MODAL.sheet(T('Share this week'),
      '<div class="share-card-wrap"><canvas id="share-weekly-canvas" width="900" height="1120" role="img" aria-label="' + esc(T('Weekly progress card preview')) + '"></canvas></div>' +
      '<p class="t-foot">' + esc(T('Share the image, or copy the text if your device cannot share images.')) + '</p>' +
      '<div class="flex g2 mt3 share-card-actions">' +
        '<button type="button" class="btn btn-primary" data-on-click="SHARECARD.weeklyRun()"><i class="ph ph-share-network"></i> ' + esc(T('Share')) + '</button>' +
        '<button type="button" class="btn btn-quiet" data-on-click="SHARECARD.copyWeeklyText()"><i class="ph ph-copy"></i> ' + esc(T('Copy text')) + '</button>' +
        '<button type="button" class="btn btn-quiet" data-on-click="SHARECARD.weeklyDownload()"><i class="ph ph-download-simple"></i> ' + esc(T('Download image')) + '</button>' +
      '</div>');
    setTimeout(() => { this.drawWeeklyCard(this._weeklyCanvas()); }, 40);
  },
  drawWeeklyCard(canvas){
    if (!canvas || typeof canvas.getContext !== 'function') return false;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const d = this.weeklyData();
    const W = canvas.width, H = canvas.height;
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#0c3833'); bg.addColorStop(1, '#145449');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.055)';
    ctx.beginPath(); ctx.arc(W - 70, 90, 210, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(40, H - 30, 150, 0, Math.PI * 2); ctx.fill();
    const rr = (x, y, w, h, r) => {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
    };
    ctx.fillStyle = '#ffd58a';
    ctx.font = '700 26px Inter, system-ui, sans-serif';
    ctx.fillText('A B H Y A S', 64, 98);
    ctx.fillStyle = '#f6f2e9';
    ctx.font = '700 66px Georgia, serif';
    ctx.fillText('Weekly progress', 64, 190);
    ctx.fillStyle = 'rgba(246,242,233,.72)';
    ctx.font = '400 27px Inter, system-ui, sans-serif';
    ctx.fillText(d.range, 64, 242);
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    rr(64, 296, W - 128, 276, 28); ctx.fill();
    ctx.fillStyle = '#f6f2e9';
    ctx.font = '800 150px Inter, system-ui, sans-serif';
    ctx.fillText(String(d.q), 100, 505);
    ctx.font = '500 30px Inter, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(246,242,233,.78)';
    ctx.fillText(this._T('questions this week'), 104, 548);
    const stats = [
      [d.pct + '%', this._T('accuracy')],
      [String(d.activeDays), this._T('study days')],
      [String(d.goal), this._T('weekly goal')]
    ];
    const colW = (W - 128 - 40) / 3;
    ctx.font = '700 52px Inter, system-ui, sans-serif';
    stats.forEach((s, i) => {
      const x = 64 + i * (colW + 20);
      ctx.fillStyle = 'rgba(255,255,255,.09)';
      rr(x, 612, colW, 150, 22); ctx.fill();
      ctx.fillStyle = '#f6f2e9';
      ctx.fillText(s[0], x + 24, 692);
      ctx.fillStyle = 'rgba(246,242,233,.7)';
      ctx.font = '500 22px Inter, system-ui, sans-serif';
      ctx.fillText(s[1], x + 24, 732);
      ctx.font = '700 52px Inter, system-ui, sans-serif';
    });
    const barW = W - 128, barY = 830;
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    rr(64, barY, barW, 26, 13); ctx.fill();
    const pct = Math.max(0, Math.min(1, d.goal ? d.q / d.goal : 0));
    if (pct > 0) {
      ctx.fillStyle = d.remain > 0 ? '#ffd58a' : '#7fe0a4';
      rr(64, barY, Math.max(26, barW * pct), 26, 13); ctx.fill();
    }
    ctx.fillStyle = '#f6f2e9';
    ctx.font = '600 28px Inter, system-ui, sans-serif';
    const plan = d.remain > 0
      ? (d.remain + ' ' + this._T('to go') + ' \u00b7 ' + d.perDay + ' ' + this._T('questions a day for') + ' ' + d.daysLeft + ' ' + this._T('days left'))
      : this._T('Weekly goal met!');
    ctx.fillText(plan, 64, 906);
    ctx.fillStyle = 'rgba(246,242,233,.6)';
    ctx.font = '400 24px Inter, system-ui, sans-serif';
    ctx.fillText(this._T('Loksewa preparation, one day at a time.'), 64, 1040);
    ctx.textAlign = 'right';
    ctx.fillText('app.mku.name.np', W - 64, 1040);
    ctx.textAlign = 'left';
    return true;
  },
  async weeklyRun(){
    const T = (s, v) => this._T(s, v);
    const text = this.weeklyText();
    let file = null;
    try {
      const canvas = this._weeklyCanvas();
      if (canvas && canvas.toBlob && typeof File === 'function') {
        const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
        if (blob) file = new File([blob], 'abhyas-week.png', { type: 'image/png' });
      }
    } catch (e) { file = null; }
    try {
      if (file && navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        await navigator.share({ files: [file], text }); return;
      }
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    await this.copyWeeklyText();
  },
  async weeklyDownload(){
    const T = (s, v) => this._T(s, v);
    const canvas = this._weeklyCanvas();
    this.drawWeeklyCard(canvas);
    if (!canvas || !canvas.toBlob) { toast(T('Image download is not available here. Text copied instead.')); await this.copyWeeklyText(); return; }
    try {
      const blob = await new Promise(ok => canvas.toBlob(ok, 'image/png'));
      if (!blob) throw new Error('no image');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'abhyas-weekly.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 2000);
      toast(T('Progress card downloaded.'));
    } catch (e) {
      toast(T('Image download is not available here. Text copied instead.'));
      await this.copyWeeklyText();
    }
  }
};

window.DAILY_LOOP = (function () {
  function todayISO() {
    if (typeof localISODate === 'function') return localISODate(new Date());
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function hasTodaySessionForChapter(chapterName) {
    if (!chapterName) return false;
    try {
      const td = todayISO();
      const sessions = (typeof S !== 'undefined' && S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
      return sessions.some(s => {
        if (!s || !s.at) return false;
        const d = new Date(s.at), p = n => String(n).padStart(2, '0');
        const iso = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
        if (iso !== td) return false;
        const lbl = String(s.chapter || s.ch || '');
        return s.chapterKey === chapterName || lbl === chapterName || lbl.indexOf(chapterName + ' \u2014 ') === 0;
      });
    } catch (e) { return false; }
  }

  function steps() {
    const td = todayISO();
    const dailyDone = !!(
      (typeof DAILY10 !== 'undefined' && DAILY10.isDone && DAILY10.isDone()) ||
      (typeof QOTD_DAILY !== 'undefined' && QOTD_DAILY.doneToday && QOTD_DAILY.doneToday())
    );
    const hasOpened = typeof DAILY10 !== 'undefined' && DAILY10._openedFids && DAILY10._openedFids().length > 0;
    const step1 = {
      id: 'warmup',
      title: 'Warm up with 10 questions',
      meta: dailyDone ? 'Completed today' : (hasOpened ? '10 mixed questions from opened chapters' : '5-question cross-subject check'),
      done: dailyDone,
      cta: dailyDone ? 'Done' : (hasOpened ? 'Start 10' : 'Quick 5'),
      go: hasOpened ? 'DAILY10.start()' : 'TODAY_PLAN.quick5()'
    };

    let due = 0, misc = 0;
    try { if (typeof REV !== 'undefined' && REV.dueCount) due = REV.dueCount() || 0; } catch (e) { /* noop */ }
    try { if (typeof MISCONCEPTIONS !== 'undefined' && MISCONCEPTIONS.list) misc = MISCONCEPTIONS.list().length || 0; } catch (e) { /* noop */ }
    const revDone = due === 0 && misc === 0;
    const step2 = {
      id: 'reviews',
      title: 'Clear due reviews',
      meta: revDone
        ? 'Review queue is clear'
        : (misc > 0 ? misc + ' misconception' + (misc === 1 ? '' : 's') + ' \u00b7 ' + due + ' due' : due + ' question' + (due === 1 ? '' : 's') + ' due today'),
      done: revDone,
      cta: revDone ? 'Done' : (misc > 0 ? 'Fix now' : 'Review'),
      go: misc > 0 ? 'MISCONCEPTIONS.start()' : (due > 10 && typeof WRONGBY !== 'undefined' ? 'WRONGBY.smartStart()' : "REV.start('wr','flashcard',true)")
    };

    let best = null;
    try { if (typeof MARKS_MAP !== 'undefined' && MARKS_MAP.best) best = MARKS_MAP.best(); } catch (e) { /* noop */ }
    const weakPracticed = best ? hasTodaySessionForChapter(best.name) : false;
    const step3 = {
      id: 'weak',
      title: best ? ('Target ' + best.name) : 'Pick a focus chapter',
      meta: best
        ? (weakPracticed ? 'Practiced today \u00b7 ' : '') + Math.round((best.accuracy || 0) * 100) + '% acc \u00b7 ' + best.marks + ' exam marks at stake'
        : 'Open a chapter to rank high-yield weak spots',
      done: weakPracticed,
      cta: weakPracticed ? 'Done' : (best ? 'Drill 20' : 'Browse'),
      go: best ? ("MARKS_MAP.start('" + escAttrJs(best.lv) + "','" + escAttrJs(best.ch) + "')") : "UI.go('online')"
    };

    let paperDone = false, qotdDone = false;
    try {
      if (typeof DAILY_REPORT !== 'undefined' && DAILY_REPORT.papers) {
        paperDone = DAILY_REPORT.papers().some(s => s && s.paperDate === td);
      }
    } catch (e) { /* noop */ }
    try {
      const st = (typeof SUBJ !== 'undefined' && SUBJ._qotdPublicState) ? SUBJ._qotdPublicState() : null;
      qotdDone = !!(st && (st.phase === 'submitted' || st.phase === 'graded'));
    } catch (e) { /* noop */ }
    const step4Done = paperDone || qotdDone;
    const step4 = {
      id: 'paper',
      title: "Paper & writing",
      meta: paperDone
        ? "Today's 100-mark paper logged"
        : (qotdDone ? "Today's written answer submitted" : "Today's 100-mark paper or written question"),
      done: step4Done,
      cta: step4Done ? 'Done' : 'Open paper',
      go: (typeof SYLLABUS_MOCK !== 'undefined' && SYLLABUS_MOCK.start) ? 'SYLLABUS_MOCK.start()' : "UI.go('subj-qotd')"
    };

    return [step1, step2, step3, step4];
  }

  function render() {
    const box = $('daily-loop-slot');
    if (!box) return;
    const list = steps();
    const doneCount = list.filter(s => s.done).length;
    const pct = Math.round((doneCount / list.length) * 100);
    const nextIdx = list.findIndex(s => !s.done);
    const nextStep = nextIdx >= 0 ? list[nextIdx] : null;
    const allDone = doneCount === list.length;

    box.innerHTML =
      '<section class="card dloop-card' + (allDone ? ' is-done' : '') + '" aria-labelledby="dloop-h">' +
        '<div class="dloop-hd">' +
          '<div>' +
            '<h2 id="dloop-h"><i class="ph ph-path" aria-hidden="true"></i> <span>Daily study loop</span></h2>' +
            (allDone ? '' : '<p class="t-foot dloop-sub">Today\u2019s four targets</p>') +
          '</div>' +
          '<span class="dloop-count">' + doneCount + ' / ' + list.length + ' done</span>' +
        '</div>' +
        '<div class="dloop-bar" role="progressbar" aria-label="Daily study loop completion" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + pct + '%"></i></div>' +
        '<ol class="dloop-list">' +
          list.map((s, idx) => {
            const isNext = idx === nextIdx;
            return '<li class="dloop-row' + (s.done ? ' is-done' : isNext ? ' is-next' : '') + '">' +
              '<span class="dloop-num" aria-hidden="true">' +
                (s.done ? '<i class="ph ph-check" aria-hidden="true"></i>' : String(idx + 1)) +
              '</span>' +
              '<div class="dloop-info">' +
                '<div class="dloop-title">' + esc(s.title) + '</div>' +
                '<div class="dloop-meta">' + esc(s.meta) + '</div>' +
              '</div>' +
              (s.done
                ? '<span class="dloop-done-lbl"><i class="ph ph-check" aria-hidden="true"></i> Done</span>'
                : '<button type="button" class="btn btn-sm ' + (isNext ? 'dloop-cta' : 'btn-quiet') + '" data-on-click="' + s.go + '">' + esc(s.cta) + '</button>') +
            '</li>';
          }).join('') +
        '</ol>' +
        (allDone ? '<p class="dloop-done">All four targets complete for today. <a class="quiet-btn" href="#progress/accuracy">See progress</a></p>' : '') +
        '</section>';
  }

  document.addEventListener('abhyas:progress', render);
  document.addEventListener('abhyas:lang', render);

  return { steps, render };
})();