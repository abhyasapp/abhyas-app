/* ═══════════════════════════════════════════════════════════════════════
   js/core/nav.js — the ONE definition of the student app's navigation.

   Adapted for the v1.46 split:
     • data-on-click= instead of onclick= (dispatched by js/core/actions.js)
     • esc / escAttrJs come from js/core/text.js — no local copies

   LOAD ORDER:
     AFTER  js/core/text.js   (esc, escAttrJs)
     AFTER  js/core/router.js (UI, only at click time)
     AFTER  the #sb-nav and .pg-head[data-head] elements exist in the DOM
     BEFORE js/features/shell-ui.js   (BN.open reads NAV.sheet)
     BEFORE js/features/shell-hooks.js (reads NAV.tabForView)
     BEFORE js/features/boot.js / app.js

   Classic script, no modules. Requires an IIFE for closure.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* i18n.js may load after this file on a cold cache. Translate at render
     time (not at definition time) so switching language re-renders cleanly. */
  const T = s => (typeof I18N !== 'undefined' ? I18N.t(s) : s);

  /* ───────────────────────── Page headers ──────────────────────────── */
  /* One entry per view: sidebar + phone-sheet + page header all read this. */
  const HEADS = {
    studydocs:  { icon: 'ph-file-pdf',        label: 'Model answers and notes', text: 'PDFs your teacher added: model answers for written questions, notes and past papers. Opened ones work offline.' },
    qna:        { icon: 'ph-text-columns',     label: 'Subjective Q&As',         text: 'One PDF per question: the question, its worked solution and the mistake to avoid.' },
    weekly:     { icon: 'ph-calendar-check',  label: 'Weekly test',             text: 'A new set unlocks on schedule and stays open for a limited window. One attempt; then review your answers.' },
    hourly:     { icon: 'ph-sun-horizon',     label: 'Daily and hourly',        text: 'One daily MCQ, daily written question and hourly challenges.' },
    'subj-qotd':{ icon: 'ph-sun-horizon',     label: 'Daily and hourly',        text: 'One daily MCQ, daily written question, Gandaki Paper I rehearsal, plus hourly written & 50-question challenges.' },
    'subj-mine':{ icon: 'ph-file-text',       label: 'My submissions',           text: "Everything you've sent for marking — with the PDF you uploaded, the score once it's marked, and any note from the marker." },
    'subj-exam':{ icon: 'ph-note-pencil',     label: 'Full paper',               text: 'Build an objective timed mock paper or sit a 100-mark written subjective exam.' },
    'subj-list':{ icon: 'ph-list-dashes',     label: 'Browse questions',         text: 'Every written question in the bank, grouped by chapter and topic.' },
    online:     { icon: 'ph-books',           label: 'Study',                    text: 'Chapters, mixed practice, full papers and written questions in one place.' },
    sprint:     { icon: 'ph-rocket',          label: 'Your plan',                text: 'Your 60-day plan: daily targets, coverage, timetable and pace.' },
    local:      { icon: 'ph-folder-open',     label: 'Local files',              text: 'Open .json question files from this computer. Works with no connection at all once loaded.' },
    psycho:     { icon: 'ph-lightning',       label: 'Mixed practice',           text: 'Draw from several chapters at once — closer to what the real paper feels like.' },
    library:    { icon: 'ph-books',           label: 'Library',                  text: 'Model answers and notes, objective notes, subjective Q&As, your notes and saved questions in one searchable place.' },
    wrong:      { icon: 'ph-target',          label: 'Weak spots',               text: 'Your missed questions, grouped four ways. Due now is the default — nothing else needs your attention today.' },
    progress:   { icon: 'ph-chart-bar',       label: 'Progress',                 text: 'Accuracy, trends and chapter coverage in one place.' },
    offline:    { icon: 'ph-download-simple', label: 'Offline and storage',      text: 'Save question sets and PDFs to this device so they open during load-shedding or with no signal.' },
    data:       { icon: 'ph-gear',            label: 'Settings',                 text: 'Account, appearance, study plan, storage, backup, security and help.' },
    timetable:  { icon: 'ph-calendar-blank',  label: 'Study plan',               text: "Block out when you'll study, and get a nudge just before each session." }
  };

  /* ───────────────────────────── Groups ────────────────────────────── */
  /* kind:'count' → numeric badge (id kept so HOME.updateBadges() can fill it)
     kind:'hint'  → second line under the label (filled by SB_HINTS / WEEKLY) */
  const GROUPS = [
    { key: 'today', label: 'Today', tab: 'today', items: [
      { view: 'sprint', sub: 'Your 60-day plan and timetable' },
      { view: 'subj-qotd', sub: 'Daily MCQ, paper and hourly', hint: { id: 'subj-qotd-hint', text: 'Tap to begin' }, badge: { id: 'subj-qotd-badge', cls: 'amb', text: 'New', hidden: true } },
      { view: 'weekly', sub: 'One graded attempt', hint: { id: 'weekly-hint', text: 'No sets yet' }, badge: { id: 'weekly-badge', cls: 'amb', text: 'Live', hidden: true } }
    ]},
    { key: 'study', label: 'Study', tab: 'study', items: [
      { view: 'online', label: 'Chapters', sub: 'Pick a chapter and subtopic' },
      { view: 'psycho', sub: 'Several chapters at once' },
      { view: 'subj-exam', sub: 'Objective or subjective paper' },
      { view: 'subj-list', sub: 'The whole written bank' },
      { view: 'subj-mine', sub: 'What you sent, and your score', hint: { id: 'subj-mine-hint', text: 'Nothing submitted yet' }, badge: { id: 'subj-mine-badge', cls: '', text: '0', hidden: true } }
    ]},
    { key: 'library', label: 'Library', tab: 'library', items: [
      { view: 'library', sub: 'PDFs, Q&As, notes and saved', count: { id: 'bkc', cls: 'ok' } }
    ]},
    { key: 'progress', label: 'Progress', tab: 'progress', items: [
      { view: 'progress', sub: 'Overview, trends and chapters' },
      { view: 'wrong', sub: 'What to work on next', count: { id: 'wrc', cls: '' } }
    ]},
    { key: 'settings', label: 'Settings', tab: 'settings', items: [
      { view: 'data', sub: 'Account, appearance, plan, storage' },
      { view: 'offline', label: 'Offline and storage', sub: 'Downloads and local files' },
      { view: 'tutorial', label: 'Help and about', icon: 'ph-question', sub: 'App tour and help', special: 'tutorial' }
    ]}
  ];

  /* Phone bottom bar: 5 tabs — Today, Study, Library, Progress, Settings. */
  const TABS = {
    today:    { title: 'Today',    icon: 'ph-house' },
    study:    { title: 'Study',    icon: 'ph-target' },
    library:  { title: 'Library',  icon: 'ph-books' },
    progress: { title: 'Progress', icon: 'ph-chart-bar' },
    settings: { title: 'Settings', icon: 'ph-gear' }
  };

  const HOME = { view: 'home', label: 'Today', icon: 'ph-house' };

  /* esc and escAttrJs are globals from js/core/text.js.
     Do NOT redeclare them here. */

  /* Fill label/icon from HEADS so each screen's words live in one place. */
  GROUPS.forEach(g => g.items.forEach(it => {
    const h = HEADS[it.view] || {};
    it.label = it.label || h.label || it.view;
    it.icon  = it.icon  || h.icon  || 'ph-circle';
  }));

  const ALL = GROUPS.reduce(
    (a, g) => a.concat(g.items.map(it => Object.assign({ group: g.key, tab: it.tab || g.tab }, it))),
    []
  );

  /* ───────────────── Work in progress leads its group ─────────────────
     A run left half-done is the one thing a student comes back to the Practice
     group for, so that item moves to the top of its group and says so. The rest
     keep the order they are designed in; nothing is hidden or renamed. */
  let _busy = '';
  function busyView() {
    try {
      const kind = (typeof RESUME_UI !== 'undefined' && RESUME_UI.pending) ? RESUME_UI.pending() : '';
      /* A timed paper is resumed from Mixed practice, a chapter run from
         Chapters; those are the screens the dot and the banner lead to. */
      if (kind === 'Exam') return 'psycho';
      if (kind === 'Practice') return 'online';
    } catch (e) { window.warnCaught && window.warnCaught('js/core/nav.js', e); }
    return '';
  }

  /* ─────────────────────── Sidebar item markup ─────────────────────── */
  function itemHtml(it) {
    const go = it.special === 'tutorial'
      ? 'TUTORIAL.open()'
      : 'UI.go(\'' + escAttrJs(it.view) + '\')';
    const lbl = T(it.label);
    const ic = '<span class="sb-ic"><i class="ph ' + esc(it.icon) + '"></i></span>';
    const open = '<button type="button" class="sb-item" id="nav-' + esc(it.view) + '" title="' + esc(lbl) + '" data-on-click="' + go + '">';

    const live = (_busy && it.view === _busy)
      ? '<span class="sb-badge busy" id="sb-progress-badge">' + esc(T('In progress')) + '</span>'
      : '';

    if (it.hint) {
      const b = it.badge
        ? '<span class="sb-badge ' + esc(it.badge.cls) + '" id="' + esc(it.badge.id) + '"' + (it.badge.hidden ? ' hidden' : '') + '>' + esc(it.badge.text) + '</span>'
        : '';
      return open + ic + '<span class="grow"><span class="sb-title-row"><span class="sb-txt">' + esc(lbl) + '</span>' + b + live +
        '</span><span class="sb-sub" id="' + esc(it.hint.id) + '">' + esc(it.hint.text) + '</span></span></button>';
    }

    const c = it.count
      ? '<span class="sb-badge ' + esc(it.count.cls) + '" id="' + esc(it.count.id) + '"' + (it.count.hidden ? ' hidden' : '') + '>0</span>'
      : '';
    return open + ic + '<span class="sb-txt">' + esc(lbl) + '</span>' + live + c + '</button>';
  }

  /* ─────────────────── Collapsed groups (per device) ───────────────── */
  const COLLAPSE_KEY = 'abhyas_sb_collapsed';
  function loadCollapsed() {
    try {
      const raw = localStorage.getItem(COLLAPSE_KEY);
      if (raw) { const o = JSON.parse(raw); if (o && typeof o === 'object') return o; }
    } catch (e) { window.warnCaught && window.warnCaught('js/core/nav.js', e); }
    return { tools: true };
  }
  function saveCollapsed(o) {
    try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(o)); } catch (e) { window.warnCaught && window.warnCaught('js/core/nav.js', e); }
  }

  /* ─────────────────────── Render the sidebar ──────────────────────── */
  function renderSidebar() {
    const box = document.getElementById('sb-nav');
    if (!box) return;
    const collapsed = loadCollapsed();
    const homeLbl = T(HOME.label);
    const homeBtn =
      '<div class="sb-sec"><button type="button" class="sb-item active" id="nav-home" aria-current="page" title="' + esc(homeLbl) + '" data-on-click="UI.go(\'home\')">' +
        '<span class="sb-ic"><i class="ph ' + HOME.icon + '"></i></span><span class="sb-txt">' + esc(homeLbl) + '</span>' +
      '</button></div>';

    _busy = busyView();
    box.innerHTML = homeBtn + GROUPS.map(g => {
      const shut = !!collapsed[g.key];
      const items = (_busy && g.items.some(it => it.view === _busy))
        ? g.items.slice().sort((a, b) => (b.view === _busy) - (a.view === _busy))
        : g.items;
      return '<div class="sb-sec' + (shut ? ' shut' : '') + '" data-group="' + esc(g.key) + '">' +
        '<button type="button" class="sb-lbl sb-lbl-btn" aria-expanded="' + (!shut) + '" data-on-click="NAV.toggle(\'' + escAttrJs(g.key) + '\')">' +
          '<span>' + esc(T(g.label)) + '</span><i class="ph ph-caret-down sb-caret" aria-hidden="true"></i>' +
        '</button>' +
        '<div class="sb-items">' + items.map(itemHtml).join('') + '</div>' +
      '</div>';
    }).join('');
  }

  /* Repaint only when the in-progress item changed, and put the current
     screen's highlight back afterwards: this runs after a run starts, resumes
     or finishes, not on every repaint of the page. */
  function syncBusy() {
    const now = busyView();
    if (now === _busy) return;
    const active = (typeof UI !== 'undefined' && UI.cur) || '';
    renderSidebar();
    const btn = active ? document.getElementById('nav-' + active) : null;
    if (btn) { btn.classList.add('active'); btn.setAttribute('aria-current', 'page'); }
  }

  function toggle(key) {
    const sec = document.querySelector('#sb-nav .sb-sec[data-group="' + key + '"]');
    if (!sec) return;
    const shut = !sec.classList.contains('shut');
    sec.classList.toggle('shut', shut);
    const b = sec.querySelector('.sb-lbl-btn');
    if (b) b.setAttribute('aria-expanded', String(!shut));
    const c = loadCollapsed(); c[key] = shut; saveCollapsed(c);
  }

  /* Called by UI.go: make sure the group that owns this screen is open. */
  function reveal(view) {
    const it = ALL.find(x => x.view === view);
    if (!it) return;
    const sec = document.querySelector('#sb-nav .sb-sec[data-group="' + it.group + '"]');
    if (sec && sec.classList.contains('shut')) toggle(it.group);
  }

  /* ─────────────────── Render the page headers ─────────────────────── */
  function renderHeads(root) {
    (root || document).querySelectorAll('.pg-head[data-head]').forEach(el => {
      const h = HEADS[el.getAttribute('data-head')];
      if (!h) return;
      /* HEADS is trusted, repo-authored text. */
      const key = el.getAttribute('data-head');
      const action = key === 'online'
        ? '<button type="button" class="btn btn-quiet btn-sm pg-head-action" data-on-click="DATA.refreshQuestions()"><i class="ph ph-arrows-clockwise" aria-hidden="true"></i> ' + esc(T('Refresh questions')) + '</button>'
        : '';
      el.innerHTML = '<div class="pg-head-row"><div class="pg-head-text"><h2>' + esc(T(h.label)) + '</h2><p>' + h.text + '</p></div>' + action + '</div>';
    });
  }

  /* ─────────────────── Phone bottom-nav sheet ─────────────────────── */
  /* Shape matches what shell-ui.js BN.open() reads:
       { title, icon, sections: [{ label, items: [...] }] } */
  function sheet(tab) {
    const t = TABS[tab];
    if (!t) return null;
    const sections = GROUPS.map(g => ({
      label: T(g.label),
      items: g.items.filter(it => (it.tab || g.tab) === tab)
    })).filter(s => s.items.length > 0);
    return {
      title: T(t.title),
      icon: t.icon,
      sections: sections.length === 1 ? [{ label: '', items: sections[0].items }] : sections
    };
  }

  /* ─────────────────── View → bottom-nav tab mapping ───────────────── */
  const TAB_ID = { today: 'bn-home', study: 'bn-study', library: 'bn-library', progress: 'bn-progress', settings: 'bn-settings' };
  const VIEW_TAB = {
    home: 'bn-home', sprint: 'bn-home', weekly: 'bn-home', 'subj-qotd': 'bn-home', hourly: 'bn-home',
    online: 'bn-study', psycho: 'bn-study', 'subj-exam': 'bn-study', 'subj-list': 'bn-study', 'subj-mine': 'bn-study',
    library: 'bn-library', studydocs: 'bn-library', qna: 'bn-library', 'obj-qna': 'bn-library', 'objective-qna': 'bn-library', pdfs: 'bn-library', bookmarks: 'bn-library',
    progress: 'bn-progress', wrong: 'bn-progress',
    data: 'bn-settings', offline: 'bn-settings', local: 'bn-settings', timetable: 'bn-settings'
  };
  ALL.forEach(it => {
    if (it.view !== 'tutorial') VIEW_TAB[it.view] = TAB_ID[it.tab] || 'bn-study';
  });

  /* ─────────────────────── Public API ─────────────────────────────── */
  window.NAV = {
    HEADS, GROUPS, TABS, ALL, VIEW_TAB,
    renderSidebar, renderHeads, sheet, itemHtml, toggle, reveal, syncBusy,
    tabForView: v => VIEW_TAB[v] || ''
  };

  /* ─────────────────────── Boot at parse ──────────────────────────── */
  function _boot() {
    renderSidebar();
    renderHeads();
  }
  if (document.readyState === 'loading') {
    /* Loaded in <head>: run once the DOM exists (only safe if nav.js is in head). */
    document.addEventListener('DOMContentLoaded', _boot, { once: true });
  } else {
    /* Loaded in <body> after #sb-nav and .pg-head exist: run immediately
       so HOME.updateBadges() finds #wrc / #bkc / #weekly-hint elements. */
    _boot();
  }
})();