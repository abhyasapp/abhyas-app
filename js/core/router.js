// js/core/router.js — the ONE view dispatcher. Every feature registers
// itself with UI.onEnter / UI.onEnterAny instead of wrapping _goRaw.

const UI = {
  cur: 'home',
  ALIAS: {     'subjective': 'subj-qotd', 'hourly': 'subj-qotd', 'daily': 'subj-qotd', 'heatmap': 'progress', 'server-progress': 'progress', 'local': 'offline', 'timetable': 'sprint', 'studydocs': 'library', 'qna': 'library', 'pdfs': 'library', 'obj-qna': 'library', 'objective-qna': 'library', 'settings': 'data' },
  /* Slice 3: these screens are panes of Today. Their logical view names stay
     the same so links, hooks, tests and saved state keep working; the DOM
     host is always #view-home. */
  TODAY_PANES: { home: 'today-pane-home', sprint: 'view-sprint', weekly: 'view-weekly', 'subj-qotd': 'view-subj-qotd' },
  /* Slice 4: Study tabs (Chapters, Mixed practice, Full paper, Written) share
     the #view-online host. Logical view names stay the same. */
  STUDY_PANES: { online: 'study-pane-online', psycho: 'view-psycho', 'subj-exam': 'view-subj-exam', 'subj-list': 'study-pane-written', 'subj-mine': 'study-pane-written' },
  STUDY_SUBPANES: { 'subj-list': 'view-subj-list', 'subj-mine': 'view-subj-mine' },
  /* The tab a deep link such as #progress/coverage asked for. */
  hashTab: '',
  _enter: {},
  _leave: {},
  _enterAny: [],
  
  onEnter(view, fn) { 
    (UI._enter[view] = UI._enter[view] || []).push(fn); 
  },
  onLeave(view, fn) {
    (UI._leave[view] = UI._leave[view] || []).push(fn);
  },
  onEnterAny(fn) { 
    UI._enterAny.push(fn); 
  },
  
  /* ── History: Back returns to the screen you came from ───────────────
     Every in-app move pushes one entry with the view id and mirrors it in the
     URL hash, so Back (browser or Android) behaves and a link like
     user.html#offline opens that screen. Scroll position per screen is kept
     in memory, so coming back does not dump you at the top. */
  _scroll: {},
  _histTouched: false,
  _replaying: false,

  _viewForHash(h) {
    const full = String(h || '').replace(/^#/, '').trim().toLowerCase();
    if (!full) return '';
    /* #progress/heatmap opens Progress on one tab; other views ignore the tail. */
    const parts = full.split('/');
    const k = parts[0];
    const v = UI.HASH_ALIAS[k] || k;
    const canon = UI.ALIAS[v] || v;
    const view = document.getElementById('view-' + canon) ? canon : '';
    /* A view with a tab strip can be opened on one tab: #progress/heatmap,
       #backup/storage, #daily/hourly, or legacy #hourly. */
    UI.hashTab = ((view === 'progress' || view === 'data' || view === 'offline' || view === 'subj-qotd' || view === 'sprint' || view === 'library' || view === 'subj-exam') && parts[1]) ? parts[1] : '';
    if (view === 'subj-qotd' && !UI.hashTab && (k === 'hourly' || v === 'hourly')) UI.hashTab = 'hourly';
    if (view === 'offline' && !UI.hashTab && (k === 'local' || v === 'local')) UI.hashTab = 'local';
    if (view === 'sprint' && !UI.hashTab && (k === 'timetable' || v === 'timetable')) UI.hashTab = 'timetable';
    if (view === 'library') {
      if (!UI.hashTab) {
        if (k === 'studydocs' || k === 'pdfs') UI.hashTab = 'pdfs';
        else if (k === 'obj-qna' || k === 'objective-qna') UI.hashTab = 'obj-qna';
        else if (k === 'qna' || k === 'worked') UI.hashTab = 'qna';
        else if (k === 'bookmarks' || k === 'saved' || k === 'favourites' || k === 'notes') UI.hashTab = 'personal';
      } else if (UI.hashTab === 'saved' || UI.hashTab === 'notes') {
        if (typeof LIBRARY !== 'undefined') LIBRARY.TAB = UI.hashTab;
        UI.hashTab = 'personal';
      }
    }
    return view;
  },

  _initHistory() {
    if (UI._histTouched) return;
    UI._histTouched = true;
    const start = UI._viewForHash(location.hash);
    UI._enteredFromHash = start;

    /* No history write on load, not even replaceState: a same-document history
       call counts as a navigation to the browser, which made a version-mismatch
       reload look like a reload loop. */
    window.addEventListener('popstate', e => {
      const v = (e.state && e.state.view) || UI._viewForHash(location.hash) || 'home';
      if (!v) return;
      UI._replaying = true;
      try { UI.go(v); } catch (err) { window.warnCaught && window.warnCaught('js/core/router.js', err); }
      UI._replaying = false;
    });

    /* A hash typed or pasted by hand (not one of our pushState moves). */
    window.addEventListener('hashchange', () => {
      if (UI._replaying) return;
      const v = UI._viewForHash(location.hash);
      if (v && v !== UI.cur) UI.go(v);
      /* Already on Progress: a second link may just name another tab. */
      else if (v === 'progress' && UI.hashTab && typeof PROG_TABS !== 'undefined') {
        try { PROG_TABS.show(UI.hashTab); } catch (err) { window.warnCaught && window.warnCaught('js/core/router.js', err); }
      }
      else if (v === 'data' && UI.hashTab && typeof BACKUP_TABS !== 'undefined') {
        try { BACKUP_TABS.show(UI.hashTab); } catch (err) { window.warnCaught && window.warnCaught('js/core/router.js', err); }
      }
      else if (v === 'offline' && UI.hashTab && typeof OFFLINE_TABS !== 'undefined') {
        try { OFFLINE_TABS.show(UI.hashTab); } catch (err) { window.warnCaught && window.warnCaught('js/core/router.js', err); }
      }
      else if (v === 'subj-qotd' && UI.hashTab && typeof DAILY_TABS !== 'undefined') {
        try { DAILY_TABS.show(UI.hashTab); } catch (err) { window.warnCaught && window.warnCaught('js/core/router.js', err); }
      }
      else if (v === 'sprint' && UI.hashTab && typeof SPRINT_TABS !== 'undefined') {
        try { SPRINT_TABS.show(UI.hashTab); } catch (err) { window.warnCaught && window.warnCaught('js/core/router.js', err); }
      }
      else if (v === 'library' && UI.hashTab && typeof LIB_HUB_TABS !== 'undefined') {
        try { LIB_HUB_TABS.show(UI.hashTab); } catch (err) { window.warnCaught && window.warnCaught('js/core/router.js', err); }
      }
      else if (v === 'subj-exam' && UI.hashTab && typeof FULLPAPER_TABS !== 'undefined') {
        try { FULLPAPER_TABS.show(UI.hashTab); } catch (err) { window.warnCaught && window.warnCaught('js/core/router.js', err); }
      }
    });

    if (start && start !== UI.cur) {
      let tries = 0;
      (function wait() {
        const app = document.getElementById('app');
        if (app && app.classList.contains('on')) { if (start !== UI.cur) UI.go(start); return; }
        if (++tries < 80) setTimeout(wait, 250);
      })();
    }
  },

  _goRaw(v, opts) {
    v = UI.ALIAS[v] || v;
    const prev = UI.cur;
    if (!UI._histTouched) UI._initHistory();

    // 1. Fire cleanup hooks for the view we are leaving
    if (prev && prev !== v) {
      (UI._leave[prev] || []).forEach(fn => { 
        try { fn(prev, v); } catch (e) { console.error('leave hook failed for', prev, e); } 
      });
    }

    // 2. Hide all views and show the new one. Today's four logical screens
    //    (home, sprint, weekly, subj-qotd) share #view-home and switch panes.
    const qw = document.getElementById('quiz-wrap');
    if (qw) qw.style.display = 'none';
    const todayPane = UI.TODAY_PANES[v] || '';
    const studyPane = UI.STUDY_PANES[v] || '';
    const host = todayPane ? 'home' : (studyPane ? 'online' : v);
    document.querySelectorAll('.view').forEach(e => e.classList.remove('on'));
    const el = document.getElementById('view-' + host);
    if (el) el.classList.add('on');
    document.querySelectorAll('.today-pane').forEach(p => p.classList.remove('on'));
    if (todayPane) {
      const pane = document.getElementById(todayPane);
      if (pane) pane.classList.add('on');
    }
    document.querySelectorAll('.study-pane').forEach(p => p.classList.remove('on'));
    document.querySelectorAll('.written-pane').forEach(p => p.classList.remove('on'));
    if (studyPane) {
      const pane = document.getElementById(studyPane);
      if (pane) pane.classList.add('on');
      const subId = UI.STUDY_SUBPANES[v];
      const sub = subId ? document.getElementById(subId) : null;
      if (sub) sub.classList.add('on');
    }
    
    // 3. Update sidebar active state. aria-current is what a screen reader
    // announces; the colour alone is not enough.
    document.querySelectorAll('.sb-item').forEach(e => {
      e.classList.remove('active');
      e.removeAttribute('aria-current');
    });
    const ni = document.getElementById('nav-' + v);
    if (ni) { ni.classList.add('active'); ni.setAttribute('aria-current', 'page'); }
    if (typeof NAV !== 'undefined' && NAV.reveal) NAV.reveal(v);

    // 4. Cleanup specific global timers
    if (UI.cur === 'home' && v !== 'home' && typeof HOME !== 'undefined' && HOME._clockTimer) { 
      clearInterval(HOME._clockTimer); HOME._clockTimer = null; 
    }
    if (UI.cur === 'sprint' && v !== 'sprint' && typeof TT !== 'undefined' && TT._clockTimer) { 
      clearInterval(TT._clockTimer); TT._clockTimer = null; 
    }

    UI.cur = v;
    if (!opts || opts.hash !== false) {
      try {
        const want = '#' + v;
        /* Only a real move creates an entry. Boot, a re-render of the current
           screen, a hash that already names this screen, and a Back replay all
           leave history untouched — no duplicate Back steps, and no extra
           "navigation" that a reload test could mistake for a loop. */
        if (!UI._replaying && prev !== v && v !== UI._enteredFromHash && location.hash !== want) {
          history.pushState({ view: v }, '', want);
        }
        UI._enteredFromHash = '';
      } catch (e) { window.warnCaught && window.warnCaught('js/core/router.js', e); }
    }
    UI._syncViewTitle(v, el);
    UI.sidebarClose();
    
    const mainEl = document.getElementById('main');
    if (mainEl) {
      const back = Number(UI._scroll[v]) || 0;
      mainEl.scrollTop = back > 0 ? back : 0;
      /* A route change should move the reading position too, not leave a
         keyboard or screen-reader user on the old screen's controls. */
      if (prev !== v) requestAnimationFrame(() => {
        try { mainEl.focus({ preventScroll: true }); }
        catch (e) { window.warnCaught && window.warnCaught('js/core/router.js', e); }
      });
    }
    window.scrollTo(0, 0);

    // 5. Trigger render functions for the new view
    try {
      ({
        home:       () => typeof HOME !== 'undefined' && HOME.render(),
        progress:   () => { 
                      if (typeof PROG !== 'undefined') PROG.render(); 
                      if (typeof PUSH !== 'undefined') PUSH.refreshButtonUI(); 
                    },
        qna:        () => typeof QNA !== 'undefined' && QNA.load(),
        online:     () => typeof ONPROG !== 'undefined' && ONPROG.render(),
        library:    () => typeof LIBRARY !== 'undefined' && LIBRARY.render(),
        offline:    () => typeof CACHE !== 'undefined' && CACHE.render(),
        wrong:      () => typeof REV !== 'undefined' && REV.renderList('wr'),
        timetable:  () => typeof TT !== 'undefined' && TT.render(),
        psycho:     () => typeof PSY !== 'undefined' && PSY.init()
      })[v]?.();
    } catch (err) {
      console.error('[router] render failed for', v, err);
    }

    // 6. Fire enter hooks
    (UI._enter[v] || []).forEach(fn => { 
      try { fn(v); } catch (e) { console.error('enter hook failed for', v, e); } 
    });
    UI._enterAny.forEach(fn => { 
      try { fn(v); } catch (e) { console.error('enter-any hook failed', e); } 
    });
  },

  /* One <h1> per screen: Home has its own greeting; every other screen gets a visually-hidden title. */
  /* Hash names people may already have bookmarked, plus the short words the
     old hash router used. */
  HASH_ALIAS: {
    chapters: 'online', downloads: 'offline', written: 'subjective',
    subjective: 'subj-qotd', hourly: 'subj-qotd', daily: 'subj-qotd',
    weak: 'wrong', favourites: 'library', saved: 'library', notes: 'library', bookmarks: 'library',
    studydocs: 'library', pdfs: 'library', qna: 'library', worked: 'library', 'obj-qna': 'library', 'objective-qna': 'library',
    /* Old links keep working: #backup/storage and #settings/storage open the
       same Settings section; #offline and #downloads open Offline and storage. */
    backup: 'data', settings: 'data', appearance: 'data',
    today: 'home', plan: 'sprint'
  },

  _VIEW_TITLES: {
    home: 'Today', sprint: 'Your plan', weekly: 'Weekly test', hourly: 'Daily and hourly', 'subj-qotd': 'Daily and hourly',
    'subj-mine': 'My submissions', studydocs: 'Model answers and notes', qna: 'Subjective Q&As', 'obj-qna': 'Objective notes', 'subj-exam': 'Full paper', 'subj-list': 'Browse questions',
    online: 'Study', local: 'Local files', psycho: 'Mixed practice', bookmarks: 'Saved questions', wrong: 'Weak spots',
    library: 'Library',
    progress: 'Progress', offline: 'Offline and storage', data: 'Settings', timetable: 'Study plan',
  },
  _syncViewTitle(v, el) {
    const h = document.getElementById('view-title');
    if (!h) return;
    const own = el && el.querySelector('h1');
    h.textContent = UI._VIEW_TITLES[v] || 'Abhyas';
    h.hidden = !!own;
  },

  go(v) {
    /* Remember where this screen was scrolled to before we replace it. */
    try {
      const mainEl = document.getElementById('main');
      if (mainEl && UI.cur) UI._scroll[UI.cur] = mainEl.scrollTop || 0;
    } catch (e) { window.warnCaught && window.warnCaught('js/core/router.js', e); }
    /* Support programmatic 'view/tab' navigation (e.g. 'subj-exam/subjective'). */
    if (typeof v === 'string' && v.includes('/')) {
      const idx = v.indexOf('/');
      const tail = v.slice(idx + 1).trim().toLowerCase();
      v = v.slice(0, idx).trim().toLowerCase();
      if (tail) UI.hashTab = tail;
    }
    /* Model PDFs, Worked Q&As, Notes and Saved questions live in the unified Study library. */
    if (v === 'bookmarks') {
      UI.hashTab = 'personal';
      v = 'library';
      if (typeof LIBRARY !== 'undefined') LIBRARY.TAB = 'saved';
    } else if (v === 'studydocs' || v === 'pdfs') {
      UI.hashTab = 'pdfs';
      v = 'library';
    } else if (v === 'obj-qna' || v === 'objective-qna') {
      UI.hashTab = 'obj-qna';
      v = 'library';
    } else if (v === 'qna' || v === 'worked') {
      UI.hashTab = 'qna';
      v = 'library';
    } else if (v === 'hourly') {
      UI.hashTab = 'hourly';
      v = 'subj-qotd';
    } else if (v === 'local') {
      UI.hashTab = 'local';
      v = 'offline';
    } else if (v === 'timetable') {
      UI.hashTab = 'timetable';
      v = 'sprint';
    } else if (v === 'library' && (UI.hashTab === 'saved' || UI.hashTab === 'notes')) {
      if (typeof LIBRARY !== 'undefined') LIBRARY.TAB = UI.hashTab;
      UI.hashTab = 'personal';
    }
    const qw = document.getElementById('quiz-wrap');
    if (S.quiz.active && qw && qw.style.display !== 'none') {
      QUIZ._exitGuard(() => UI._goRaw(v));
      return;
    }
    /* View Transitions give tab and page changes a native cross-fade where
       the browser supports it. Skipped for reduced motion, tests and
       browsers without the API; the screen still changes at once. */
    let vt;
    try {
      vt = typeof document.startViewTransition === 'function' &&
        !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) &&
        !(window.matchMedia && window.matchMedia('(prefers-reduced-transparency: reduce)').matches);
    } catch (e) { vt = false; }
    if (vt) {
      try { document.startViewTransition(() => UI._goRaw(v)); return; } catch (e) { /* fall back */ }
    }
    UI._goRaw(v);
  },
  
  sidebarToggle() {
    const sb = document.getElementById('sb');
    const ov = document.getElementById('ov');
    if (!sb) return;
    if (sb.classList.contains('open')) { this.sidebarClose(); return; }
    sb.classList.add('open');
    if (ov) ov.classList.add('show');
    const menu = document.getElementById('tb-menu');
    if (menu) {
      menu.setAttribute('aria-expanded', 'true');
      menu.setAttribute('aria-label', 'Close menu');
    }
    const first = sb.querySelector('.sb-item');
    if (first) first.focus();
  },
  
  sidebarClose() {
    const sb = document.getElementById('sb');
    const ov = document.getElementById('ov');
    if (!sb) return;
    const wasOpen = sb.classList.contains('open');
    sb.classList.remove('open');
    if (ov) ov.classList.remove('show');
    const menu = document.getElementById('tb-menu');
    if (menu) {
      menu.setAttribute('aria-expanded', 'false');
      menu.setAttribute('aria-label', 'Open menu');
      if (wasOpen && sb.contains(document.activeElement)) menu.focus();
    }
  },
  
  sidebarCollapse(force) {
    const next = typeof force === 'boolean' ? force : !document.body.classList.contains('sb-compact');
    document.body.classList.toggle('sb-compact', next);
    try { localStorage.setItem('abhyas_sb_compact', next ? '1' : '0'); } catch (e) { window.warnCaught && window.warnCaught('js/core/router.js', e); }
    const btn = document.getElementById('sb-collapse-btn');
    if (btn) {
      btn.setAttribute('aria-pressed', next ? 'true' : 'false');
      btn.setAttribute('aria-label', next ? 'Expand sidebar' : 'Collapse sidebar');
      btn.title = next ? 'Expand sidebar' : 'Collapse sidebar';
    }
    return next;
  },

  theme() {
    document.body.classList.toggle('dark');
    _save('abhyas_theme', document.body.classList.contains('dark') ? 'dark' : 'light');
  }
};

window.UI = UI;

(function _restoreCompactSidebar() {
  try {
    if (localStorage.getItem('abhyas_sb_compact') === '1') UI.sidebarCollapse(true);
  } catch (e) { /* storage blocked */ }
})();

/* Deep links and the Back button are wired before the first navigation, so a
   URL like user.html#offline opens straight onto Downloads. */
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => UI._initHistory(), { once: true });
else UI._initHistory();