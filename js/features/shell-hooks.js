// js/features/shell-hooks.js — the wiring at the bottom of user-page.js:
// screen hooks, touch/keyboard/hash listeners, DOM observers, perf coalesce.

(function shellHooks() {
  if (typeof UI === 'undefined') return;

  /* ── Small helpers used by the hooks ── */
  function _updateBottomNav(v) {
    document.querySelectorAll('.bn-item').forEach(e => {
      e.classList.remove('active');
      e.removeAttribute('aria-current');
    });
    const b = document.getElementById(NAV.tabForView(v));
    if (b) { b.classList.add('active'); b.setAttribute('aria-current', 'page'); }
    /* Inner tab bars follow the active pane. */
    syncInnerTabs('#today-tabs', { home: 'today', sprint: 'plan', 'subj-qotd': 'daily', weekly: 'weekly' }[v]);
    syncInnerTabs('#study-tabs', { online: 'online', psycho: 'psycho', 'subj-exam': 'subj-exam', 'subj-list': 'written', 'subj-mine': 'written' }[v]);
    syncInnerTabs('#written-tabs', { 'subj-list': 'list', 'subj-mine': 'mine' }[v]);
  }
  function syncInnerTabs(sel, key) {
    document.querySelectorAll(sel + ' button').forEach(btn => {
      const on = btn.dataset.tab === key;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
  }
  
  function _setAdminVisible(v) {
    ['tb-admin-btn', 'sb-admin-promo', 'bn-admin', 'set-admin-btn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.hidden = !v;
    });
  }
  window._setAdminVisible = _setAdminVisible;
  
  function _populateChapterFilter() {
    const sel = document.getElementById('subj-list-chapter');
    if (!sel || sel.options.length > 1) return;
    const refs = (window.SUBJECTIVE_FILE_REFS || []).filter(r => r.fileId && !/^REPLACE_WITH/.test(r.fileId));
    refs.forEach(r => {
      const o = document.createElement('option');
      o.value = r.chapterId;
      o.textContent = r.name;
      sel.appendChild(o);
    });
  }

  /* ── Global hooks ── */
  UI.onEnterAny(v => { 
    _updateBottomNav(v); 
    if (typeof BN !== 'undefined') BN.close(); 
    setTimeout(() => { try { _refreshHints(); } catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); } }, 50); 
  });
  
  UI.onEnter('online',   () => {
    if (typeof RESUME_UI !== 'undefined') RESUME_UI.render();
    if (typeof CH_GRID !== 'undefined') CH_GRID.render();
    if (typeof QUICK_JUMP !== 'undefined') QUICK_JUMP.init();
  });
  
  UI.onEnter('weekly',   () => {
    if (typeof WEEKLY === 'undefined') return;
    if (typeof WEEKLY._renderHomeCard === 'function') WEEKLY._renderHomeCard();
    const outer = document.getElementById('weekly-sets-outer'), empty = document.getElementById('weekly-empty');
    if (outer && empty) empty.style.display = (outer.style.display === 'none') ? '' : 'none';
  });
  
  UI.onEnter('subj-mine', () => { if (typeof MY_SUBJ !== 'undefined') MY_SUBJ.load(false); });
  
  ['subj-qotd', 'subj-exam', 'subj-list'].forEach(view => UI.onEnter(view, () => {
    if (typeof SUBJ !== 'undefined') {
      if (typeof SUBJ.ready === 'function' && SUBJ.ready()) {
        if (typeof SUBJ._renderQotd === 'function') SUBJ._renderQotd();
        if (typeof SUBJ._renderExam === 'function') SUBJ._renderExam();
        if (typeof SUBJ._renderList === 'function') SUBJ._renderList();
      } else if (typeof SUBJ.init === 'function') SUBJ.init();
    }
    if (view === 'subj-exam') setTimeout(() => { if (typeof SUBJ_BUILDER !== 'undefined') { SUBJ_BUILDER._populate(); SUBJ_BUILDER._updateCooldownUI(); } }, 80);
    if (view === 'subj-list') setTimeout(_populateChapterFilter, 80);
  }));
  
  UI.onEnter('progress', () => { if (typeof CLOUD_UI !== 'undefined' && CLOUD_UI.render) setTimeout(() => CLOUD_UI.render(), 0); });
  
  ['home', 'progress'].forEach(view => UI.onEnter(view, () => { if (typeof APP_SWITCH !== 'undefined') APP_SWITCH.refresh(); }));
  
  UI.onEnter('studydocs', () => STUDYDOCS.load(false));
  UI.onEnterAny(v => { if (v !== 'library' && v !== 'studydocs' && typeof STUDYDOCS !== 'undefined') STUDYDOCS.chapter = ''; });
  UI.onEnter('data', () => { if (typeof RECOVER !== 'undefined') RECOVER.render(); });
  
  UI.onLeave('subj-qotd', () => { try { if (typeof HOURLY !== 'undefined') HOURLY.unmount(); } catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); } });
  UI.onLeave('sprint', () => { try { if (typeof TT !== 'undefined' && TT._clockTimer) { clearInterval(TT._clockTimer); TT._clockTimer = null; } } catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); } });

  /* ── Inner tab bars: arrow keys move between their panes ── */
  function wireBarKeys(barId) {
    const bar = document.getElementById(barId);
    if (!bar) return;
    bar.addEventListener('keydown', e => {
      const btns = [...bar.querySelectorAll('button[role=tab]')];
      const i = btns.indexOf(document.activeElement);
      if (i < 0) return;
      let next = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % btns.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + btns.length) % btns.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = btns.length - 1;
      if (next < 0) return;
      e.preventDefault();
      btns[next].click();
      /* The router moves focus to <main> after a screen change; put the tab
         stop back on the tab the keyboard user just chose. */
      setTimeout(() => { try { if (document.contains(btns[next])) btns[next].focus(); } catch (err) { /* ignore */ } }, 120);
    });
  }
  ['today-tabs', 'study-tabs', 'written-tabs'].forEach(wireBarKeys);

  /* ── Touch swipe to open the sidebar ── */
  let _tx = 0, _ty = 0;
  document.addEventListener('touchstart', e => { _tx = e.touches[0].clientX; _ty = e.touches[0].clientY; }, { passive: true });
  document.addEventListener('touchend', e => {
    const dx = e.changedTouches[0].clientX - _tx;
    const dy = Math.abs(e.changedTouches[0].clientY - _ty);
    if (_tx < 22 && dx > 60 && dy < 70) UI.sidebarToggle();
  }, { passive: true });

  /* ── Keyboard: `/` and `?` and Escape ── */
  document.addEventListener('keydown', e => {
    try {
      if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'k') {
        e.preventDefault();
        if (typeof QUICK !== 'undefined') { QUICK.isOpen() ? QUICK.close() : QUICK.open(); }
        return;
      }
      const tag = (e.target && e.target.tagName) || '';
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;
      const modOpen = document.querySelector('.mbg.show');
      if (!typing && !modOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '/') { e.preventDefault(); if (typeof QSEARCH !== 'undefined') QSEARCH.open(); return; }
        if (e.key === '?') {
          e.preventDefault();
          if (typeof S !== 'undefined' && S.quiz && S.quiz.active && typeof QUIZ !== 'undefined' && QUIZ.shortcuts) QUIZ.shortcuts();
          else if (typeof KEYSHEET !== 'undefined') KEYSHEET.open();
          return;
        }
      }
    } catch (err) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', err); }
    if (e.key === 'Escape') {
      if (typeof BN !== 'undefined' && BN._activeKey) { BN.close(); return; }
      const mb = document.getElementById('mbg');
      if (mb && mb.classList.contains('show')) { closeMod(); return; }
      if (document.getElementById('sb') && document.getElementById('sb').classList.contains('open')) { UI.sidebarClose(); return; }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key === 'f' && S.quiz?.active && S.quiz?.mode !== 'exam') {
      e.preventDefault();
      if (typeof SRCH !== 'undefined' && SRCH.quickSearch) SRCH.quickSearch();
    }
  });

  /* Hash routing and the Back button live in js/core/router.js (UI._initHistory),
     next to the only place that changes screens. Keeping a second listener here
     would navigate twice for one hash change. */

  /* ── Image zoom (question figures) ── */
  document.addEventListener('click', function (e) {
    const img = e.target.closest && e.target.closest('.qcard img, #fc-img-wrap img, #ex-qs img, #res-review img');
    if (!img) return;
    if (img.classList.contains('avatar') || img.closest('.bd-mark') || img.closest('.img-fullscreen')) return;
    if ((img.naturalWidth || 0) < 200) return;
    e.preventDefault();
    IMGZOOM.open(img.src, img.alt);
  });

  function _decorateFigures() {
    document.querySelectorAll('.qcard img, #fc-img-wrap img, #ex-qs img, #res-review img').forEach(img => {
      if (!img.classList.contains('question-figure') && !img.classList.contains('avatar')) {
        img.classList.add('question-figure');
      }
    });
  }

  /* ── Copy-explanation button ── */
  function _decorateExplanations() {
    document.querySelectorAll('.expl.show').forEach(el => {
      if (el.querySelector('.expl-copy')) return;
      const text = el.textContent.trim();
      if (!text) return;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'expl-copy ib';
      btn.style.cssText = 'width:26px;height:26px;border-radius:6px;background:var(--surface);color:var(--ink-3);border:1px solid var(--sep)';
      btn.title = 'Copy this explanation';
      btn.setAttribute('aria-label', 'Copy this explanation');
      btn.innerHTML = '<i class="ph ph-copy"></i>';
      btn.addEventListener('click', e => { e.stopPropagation(); COPY_EXPL.copy(text, btn); });
      el.insertBefore(btn, el.firstChild);
    });
  }

  /* One coalesced pass per frame instead of two observers scanning the whole
     document for every mutation during practice and results rendering. */
  let _shellDecorateQueued = false;
  function _decorateShell(){
    _shellDecorateQueued = false;
    try { _decorateFigures(); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); }
    try { _decorateExplanations(); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); }
  }
  function _queueShellDecorate(){
    if (_shellDecorateQueued) return;
    _shellDecorateQueued = true;
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(_decorateShell);
    else setTimeout(_decorateShell, 16);
  }
  new MutationObserver(_queueShellDecorate)
    .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'src'] });
  _queueShellDecorate();

  /* ── Tab strips ──────────────────────────────────────────────────────────
     Progress and Backup are the same control, so they are built here once: a
     row of tabs, one visible panel, one stop in the page's tab order with the
     arrow keys (and Home/End) inside it, the chosen tab remembered per device,
     and the address bar naming it (#progress/coverage, #backup/storage) so a
     link opens that tab and pressing back does not walk through every tab that
     was opened. Only an explicit choice rewrites the URL. */
  function tabStrip(cfg) {
    const TABS = cfg.tabs;
    const bar = document.getElementById(cfg.bar);
    if (!bar || !TABS.length) return null;
    const KEY = cfg.key;
    const recall = () => {
      try { const v = localStorage.getItem(KEY); return TABS.indexOf(v) !== -1 ? v : ''; } catch (e) { return ''; }
    };
    const current = () => { const a = bar.querySelector('button.active'); return a ? a.dataset.tab : TABS[0]; };
    /* Where a visit lands: the tab a link named, else the one used last. */
    function wanted() {
      const h = (typeof UI !== 'undefined' && UI.hashTab) ? UI.hashTab : '';
      if (TABS.indexOf(h) !== -1) {
        if (typeof UI !== 'undefined') UI.hashTab = '';
        return h;
      }
      return recall() || TABS[0];
    }
    function show(name, opts) {
      if (TABS.indexOf(name) === -1) name = TABS[0];
      try { localStorage.setItem(KEY, name); } catch (e) { /* storage blocked */ }
      try {
        if (opts && opts.write && typeof UI !== 'undefined' && UI.cur === cfg.view && history.replaceState) {
          history.replaceState(history.state, '', '#' + (cfg.hash || cfg.view) + '/' + name);
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); }
      /* Roving tabindex: the strip is one stop in the page's tab order. */
      bar.querySelectorAll('button').forEach(b => {
        const on = b.dataset.tab === name;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
      TABS.forEach(t => {
        const el = document.getElementById(cfg.panel + t);
        if (el) el.hidden = (t !== name);
      });
      try { if (cfg.onShow) cfg.onShow(name); } catch (e) { console.warn('[' + cfg.bar + '] render failed:', e); }
    }
    bar.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', () => setTimeout(() => show(btn.dataset.tab, { write: true }), 0));
    });
    /* Arrow keys, Home and End are what a tablist promises; without them the
       strip is reachable but its other tabs are not. */
    bar.addEventListener('keydown', (e) => {
      const at = Math.max(0, TABS.indexOf(current()));
      let next = '';
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = TABS[(at + 1) % TABS.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = TABS[(at - 1 + TABS.length) % TABS.length];
      else if (e.key === 'Home') next = TABS[0];
      else if (e.key === 'End') next = TABS[TABS.length - 1];
      if (!next) return;
      e.preventDefault();
      show(next, { write: true });
      const btn = [...bar.querySelectorAll('button')].find(b => b.dataset.tab === next);
      if (btn) btn.focus();
    });
    if (typeof UI !== 'undefined' && UI.onEnter) UI.onEnter(cfg.view, () => {
      const fromHash = !!(UI.hashTab && TABS.indexOf(UI.hashTab) !== -1);
      if (fromHash) show(wanted());
      else setTimeout(() => show(wanted()), 80);
      if (fromHash && cfg.view === 'data' && typeof SETTINGS !== 'undefined' && SETTINGS.openLayout) {
        setTimeout(() => { try { SETTINGS.openLayout(current()); } catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); } }, 0);
      }
    });
    return { show, current, wanted };
  }

  /* ── Progress tabs ── */
  (function progressTabs() {
    const P = tabStrip({
      bar: 'prog-tabs', panel: 'prog-tab-', tabs: ['accuracy', 'heatmap', 'coverage'],
      key: 'abhyas_prog_tab', view: 'progress',
      onShow(name) {
        if (name === 'heatmap') {
          if (typeof HEATMAP !== 'undefined') HEATMAP.render();
          /* The marks ranking and the pace card live on this tab; they were
             only ever drawn on Home, which no longer has the room. */
          if (typeof MARKS_MAP !== 'undefined' && MARKS_MAP.render) MARKS_MAP.render();
          if (typeof PACE !== 'undefined' && PACE.render) PACE.render();
        }
        if (name === 'coverage' && typeof SERVER_PROG !== 'undefined') SERVER_PROG.load(false);
        if (name === 'coverage' && typeof SYLLABUS_PROGRESS !== 'undefined') SYLLABUS_PROGRESS.render();
        if (name === 'accuracy') {
          if (typeof PROG !== 'undefined' && typeof PROG.render === 'function') PROG.render();
          if (typeof INSIGHTS !== 'undefined') INSIGHTS.render();
          /* Opening Progress straight from a link never renders Home, so the
             streak card is painted here too. */
          if (typeof STREAK !== 'undefined' && STREAK.renderBar) STREAK.renderBar();
        }
      }
    });
    if (!P) return;
    try {
      if (typeof PROG !== 'undefined' && typeof PROG.tab === 'function' && !PROG.tab.__wired) {
        const orig = PROG.tab.bind(PROG);
        PROG.tab = function (name) {
          const r = orig(name);
          try { setTimeout(() => P.show(name, { write: true }), 0); } catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); }
          return r;
        };
        PROG.tab.__wired = true;
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); }
    /* Other code can open a tab the same way a link does. */
    window.PROG_TABS = {
      show: (name) => P.show(name, { write: true }),
      current: P.current
    };
    let tries = 0;
    (function settle() {
      const ready = typeof HEATMAP !== 'undefined' && typeof SERVER_PROG !== 'undefined';
      if (!ready && ++tries < 20) return setTimeout(settle, 250);
      P.show(P.wanted());
    })();
  })();

  /* ── Backup tabs (the same control, for the page that used to be four
         accordions nobody could compare) ── */
  (function backupTabs() {
    const P = tabStrip({
      bar: 'data-tabs', panel: 'data-tab-', tabs: ['account', 'display', 'plan', 'storage', 'backup', 'security', 'recover', 'help'],
      key: 'abhyas_data_tab', view: 'data', hash: 'backup',
      onShow(name) {
        if (name === 'account' && typeof SETTINGS !== 'undefined' && SETTINGS.renderAccount) SETTINGS.renderAccount();
        if (name === 'backup') {
          if (typeof BACKUP_OVERVIEW !== 'undefined' && BACKUP_OVERVIEW.render) BACKUP_OVERVIEW.render();
          if (typeof CLOUD_UI !== 'undefined' && CLOUD_UI.render) CLOUD_UI.render();
        }
        if (name === 'display' && typeof SETTINGS !== 'undefined' && SETTINGS.renderDisplay) SETTINGS.renderDisplay();
        if (name === 'plan' && typeof SETTINGS !== 'undefined' && SETTINGS.renderPlan) SETTINGS.renderPlan();
        if (name === 'storage' && typeof SETTINGS !== 'undefined' && SETTINGS.renderStorage) SETTINGS.renderStorage();
        if (name === 'recover' && typeof RECOVER !== 'undefined' && RECOVER.render) RECOVER.render();
        if (name === 'security' && typeof APPLOCK !== 'undefined' && APPLOCK.renderSettings) APPLOCK.renderSettings();
        if (name === 'help') {
          if (typeof WHATS_NEW !== 'undefined' && WHATS_NEW.render) WHATS_NEW.render();
          if (typeof PUSH !== 'undefined' && PUSH.refreshButtonUI) PUSH.refreshButtonUI();
          if (typeof ChapterDataStatus !== 'undefined' && ChapterDataStatus.render) ChapterDataStatus.render();
        }
      }
    });
    if (!P) return;
    const LEGACY = { appearance: 'display', offline: 'storage', sync: 'backup', data: 'backup', privacy: 'security', reset: 'recover', about: 'help', notifications: 'plan' };
    window.BACKUP_TABS = {
      show: (name) => P.show(LEGACY[name] || name, { write: true }),
      current: P.current
    };
    P.show(P.wanted());
  })();

  /* ── Sprint tabs (Today | Coverage & pace | Timetable | Reports & setup) ── */
  (function sprintTabs() {
    const P = tabStrip({
      bar: 'sprint-tabs', panel: 'sprint-tab-', tabs: ['today', 'coverage', 'timetable', 'reports'],
      key: 'abhyas_sprint_tab', view: 'sprint', hash: 'sprint',
      onShow(name) {
        if (name === 'timetable') {
          if (typeof TT !== 'undefined' && TT.render) TT.render();
        } else {
          if (typeof TT !== 'undefined' && TT._clockTimer) { clearInterval(TT._clockTimer); TT._clockTimer = null; }
          if (typeof SPRINT_PAGE !== 'undefined' && SPRINT_PAGE.renderPage) SPRINT_PAGE.renderPage();
        }
      }
    });
    if (!P) return;
    window.SPRINT_TABS = {
      show: (name) => P.show(name, { write: true }),
      current: P.current
    };
    P.show(P.wanted());
  })();

  /* ── Offline tabs (Chapters | By level | Saved on device | Local files) ── */
  (function offlineTabs() {
    const P = tabStrip({
      bar: 'offline-tabs', panel: 'offline-tab-', tabs: ['chapters', 'levels', 'saved', 'local'],
      key: 'abhyas_offline_tab', view: 'offline', hash: 'offline',
      onShow(name) {
        if (name === 'chapters' && typeof PACKS !== 'undefined' && PACKS.render) PACKS.render();
        if (name === 'levels' && typeof CACHE !== 'undefined' && CACHE.renderLevelGrid) CACHE.renderLevelGrid();
        if (name === 'saved' && typeof CACHE !== 'undefined' && CACHE.renderSavedList) CACHE.renderSavedList();
      }
    });
    if (!P) return;
    window.OFFLINE_TABS = {
      show: (name) => P.show(name, { write: true }),
      current: P.current
    };
    P.show(P.wanted());
  })();

  /* ── Daily & Hourly tabs (Today's daily | Hourly sprint & written) ── */
  (function dailyTabs() {
    const P = tabStrip({
      bar: 'daily-tabs', panel: 'daily-tab-', tabs: ['daily', 'hourly'],
      key: 'abhyas_daily_tab', view: 'subj-qotd', hash: 'daily',
      onShow(name) {
        if (name === 'hourly') {
          if (typeof HOURLY !== 'undefined' && HOURLY.mount) HOURLY.mount();
        } else {
          if (typeof HOURLY !== 'undefined' && HOURLY.unmount) HOURLY.unmount();
          if (typeof QOTD_DAILY !== 'undefined' && QOTD_DAILY.render) QOTD_DAILY.render();
          if (typeof SUBJ !== 'undefined' && SUBJ._renderQotd) SUBJ._renderQotd();
          if (typeof SYLLABUS_MOCK !== 'undefined' && SYLLABUS_MOCK.render) SYLLABUS_MOCK.render();
        }
      }
    });
    if (!P) return;
    window.DAILY_TABS = {
      show: (name) => P.show(name, { write: true }),
      current: P.current
    };
    P.show(P.wanted());
  })();

  /* ── Study library hub tabs (My Notes & Saved | Model PDFs | Objective Q&As | Subjective Q&As) ── */
  (function libraryHubTabs() {
    const P = tabStrip({
      bar: 'lib-hub-tabs', panel: 'lib-hub-panel-', tabs: ['personal', 'pdfs', 'obj-qna', 'qna'],
      key: 'abhyas_lib_hub_tab', view: 'library', hash: 'library',
      onShow(name) {
        if (name === 'pdfs' && typeof STUDYDOCS !== 'undefined' && STUDYDOCS.load) STUDYDOCS.load(false);
        else if (name === 'obj-qna' && typeof OBJ_QNA !== 'undefined' && OBJ_QNA.load) OBJ_QNA.load(false);
        else if (name === 'qna' && typeof QNA !== 'undefined' && QNA.load) QNA.load(false);
        else if (name === 'personal' && typeof LIBRARY !== 'undefined' && LIBRARY.render) LIBRARY.render();
      }
    });
    if (!P) return;
    window.LIB_HUB_TABS = {
      show: (name) => P.show(name, { write: true }),
      current: P.current
    };
    P.show(P.wanted());
  })();

  /* ── Full paper tabs (Objective mock builder | Subjective written exam) ── */
  (function fullPaperTabs() {
    const P = tabStrip({
      bar: 'fp-tabs', panel: 'fp-panel-', tabs: ['objective', 'subjective'],
      key: 'abhyas_fullpaper_tab', view: 'subj-exam', hash: 'subj-exam',
      onShow(name) {
        if (name === 'objective' && typeof MOCK_BUILDER !== 'undefined' && MOCK_BUILDER.render) MOCK_BUILDER.render();
        if (name === 'subjective') {
          if (typeof SUBJ !== 'undefined' && SUBJ._renderExam) SUBJ._renderExam();
          if (typeof SUBJ_BUILDER !== 'undefined' && SUBJ_BUILDER._populate) {
            SUBJ_BUILDER._populate();
            if (SUBJ_BUILDER._updateCooldownUI) SUBJ_BUILDER._updateCooldownUI();
          }
        }
      }
    });
    if (!P) return;
    window.FULLPAPER_TABS = {
      show: (name) => P.show(name, { write: true }),
      current: P.current
    };
    P.show(P.wanted());
  })();

  /* ── Search reset: every view search gets one tap back to the full list ── */
  (function enhanceViewSearches() {
    function enhance() {
      document.querySelectorAll('.toolbar input[type="search"]').forEach(inp => {
        if (inp.dataset.uxSearch || inp.closest('.search-wrap')) return;
        inp.dataset.uxSearch = '1';
        const wrap = document.createElement('span');
        wrap.className = 'search-wrap';
        inp.parentNode.insertBefore(wrap, inp);
        wrap.appendChild(inp);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'search-clear';
        btn.hidden = true;
        btn.setAttribute('aria-label', 'Clear search');
        btn.innerHTML = '<i class="ph ph-x"></i>';
        wrap.appendChild(btn);
        const sync = () => { btn.hidden = !inp.value; };
        const clear = () => {
          if (!inp.value) return;
          inp.value = '';
          sync();
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.focus();
        };
        inp.addEventListener('input', sync);
        inp.addEventListener('search', sync);
        inp.addEventListener('keydown', e => {
          if (e.key === 'Escape' && inp.value) {
            e.preventDefault();
            e.stopPropagation();
            clear();
          }
        });
        btn.addEventListener('click', clear);
        sync();
      });
    }
    enhance();
    UI.onEnterAny(() => setTimeout(enhance, 0));
  })();

  /* ── Perf coalesce: HOME.render and HOME.updateBadges ── */
  (function coalesceHomeRenders() {
    try {
      if (typeof HOME === 'undefined' || typeof frameThrottle !== 'function') return;
      ['render', 'updateBadges'].forEach(k => {
        if (typeof HOME[k] === 'function' && !HOME[k].__throttled) {
          const t = frameThrottle(HOME[k].bind(HOME));
          t.__throttled = true;
          HOME[k] = t;
        }
      });
    } catch (e) { console.error('perf coalescing skipped:', e); }
  })();

  /* ── First paint — _refreshHints lives in home-ui.js ── */
  /* The timed refresh used to repaint Home's forecast, weekly and digest cards
     every 30 seconds even in the middle of a quiz. It only matters while Home
     is the visible screen. */
  const _homeOnScreen = () => document.visibilityState === 'visible' &&
    (typeof UI === 'undefined' || !UI.cur || UI.cur === 'home');
  setInterval(() => {
    if (!_homeOnScreen()) return;
    try { _refreshHints(); } catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); }
  }, 30000);
  let _lastHintAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const now = Date.now();
      if (now - _lastHintAt > 3000) { _lastHintAt = now; _refreshHints(); }
      if (UI.cur === 'subj-mine' && typeof MY_SUBJ !== 'undefined' && MY_SUBJ._loaded) MY_SUBJ.load(true);
    }
  });
  setTimeout(() => { try { _refreshHints(); } catch (e) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', e); } }, 800);

  /* ── Shell polish (Slice 2): scroll-edge hairline, pull to refresh, sheet drag ── */
  (function shellPolish() {
    /* Top bar gets a hairline once the page scrolls under it. */
    let sTick = false;
    function paintScroll() {
      sTick = false;
      const tb = document.getElementById('tb');
      if (!tb) return;
      const y = window.scrollY || (document.getElementById('main') && document.getElementById('main').scrollTop) || 0;
      tb.classList.toggle('scrolled', y > 6);
    }
    function onScroll() { if (!sTick) { sTick = true; requestAnimationFrame(paintScroll); } }
    window.addEventListener('scroll', onScroll, { passive: true });
    const mainScroll = document.getElementById('main');
    if (mainScroll) mainScroll.addEventListener('scroll', onScroll, { passive: true });
    paintScroll();

    /* Pull to refresh on Today and Progress (phone touch only). */
    let py = 0, pulling = false;
    const reduced = () => { try { return document.documentElement.classList.contains('reduce-motion') || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
    function ptrChip(show, txt) {
      let el = document.getElementById('ptr-chip');
      if (!el && show) {
        el = document.createElement('div'); el.id = 'ptr-chip'; el.className = 'ptr-chip'; el.setAttribute('role', 'status');
        document.body.appendChild(el);
      }
      if (!el) return;
      if (!show) { el.remove(); return; }
      el.textContent = txt;
    }
    document.addEventListener('touchstart', e => {
      if (reduced() || !e.touches || e.touches.length !== 1) { pulling = false; return; }
      const cur = (typeof UI !== 'undefined') ? UI.cur : '';
      const y = window.scrollY || (mainScroll && mainScroll.scrollTop) || 0;
      pulling = (cur === 'home' || cur === 'progress') && y <= 0;
      py = e.touches[0].clientY;
    }, { passive: true });
    document.addEventListener('touchmove', e => {
      if (!pulling || !e.touches) return;
      const dy = e.touches[0].clientY - py;
      if (dy > 12) ptrChip(true, dy > 64 ? 'Release to refresh' : 'Pull to refresh');
    }, { passive: true });
    document.addEventListener('touchend', e => {
      if (!pulling) return;
      pulling = false;
      const dy = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientY : py) - py;
      ptrChip(false);
      if (dy > 64 && typeof REFRESH !== 'undefined' && REFRESH.run) {
        try { REFRESH.run(); } catch (err) { window.warnCaught && window.warnCaught('js/features/shell-hooks.js', err); }
      }
    }, { passive: true });

    /* Drag the bottom sheet down to close (handled by pointer events, mouse works too). */
    const sheet = document.getElementById('bn-sheet');
    if (sheet) {
      let sy = 0, drag = false;
      const start = e => {
        if (!sheet.classList.contains('show') || reduced()) return;
        if (e.target && e.target.closest && e.target.closest('button,input,select,a')) return;
        drag = true; sy = e.clientY; sheet.style.transition = 'none';
      };
      const move = e => {
        if (!drag) return;
        const dy = Math.max(0, e.clientY - sy);
        sheet.style.transform = 'translateY(' + dy + 'px)';
      };
      const end = e => {
        if (!drag) return;
        drag = false;
        const dy = Math.max(0, (e.clientY || sy) - sy);
        sheet.style.transition = '';
        sheet.style.transform = '';
        if (dy > 80 && typeof BN !== 'undefined' && BN.close) BN.close();
      };
      sheet.addEventListener('pointerdown', start);
      sheet.addEventListener('pointermove', move);
      sheet.addEventListener('pointerup', end);
      sheet.addEventListener('pointercancel', end);
    }
  })();
})();