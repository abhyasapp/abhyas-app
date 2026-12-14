// js/admin/router.js — the view dispatcher + keyboard handlers + periodic refresh.
// MUST load AFTER: core.js (ADMIN, $, $$, esc, MODAL, CONFIRM, TOAST, BUSY,
// LS_USER, LS_ADMIN, FALLBACK_BANNER), core/admin-nav.js (ADMIN_NAV),
// features/today.js / users.js / payments.js / logs.js / expiring.js /
// admins.js / palette.js / weeklysets.js / studydocs.js / subjective-*.js /
// dashboard.js / settings.js / data.js — all deferred to call time.
// PDFVIEW, PALETTE, EXPIRING, TRENDS, MISSED, SUBJ_TABS, SUBJ_STORE,
// STUDYDOCS are referenced at call time via typeof where possible.

const UI = {
  current: 'today',
  TITLES: ADMIN_NAV.TITLES,
  FEATURES: ADMIN_NAV.FEATURES,
  _scroll: {},
  _railPrevFocus: null,

  nav(id, opts = {}){
    const tabMap = { 'subj-qotd':'qotd', 'subj-hourly':'hourly', 'subj-exam':'exam', 'subj-add':'add' };
    let tab = null;
    if (tabMap[id]) { tab = tabMap[id]; id = 'subjective'; }

    const feat = this.FEATURES[id];
    const allowed = !feat || (Array.isArray(feat) ? feat.some(f => ADMIN.can(f)) : ADMIN.can(feat));
    if (!allowed) return TOAST.show('You do not have access to that section', 'warning');

    if (this.current) this._scroll[this.current] = window.scrollY;

    $$('.view').forEach(v => { v.classList.remove('on', 'animate'); });
    const view = $('view-' + id);
    if (view) { view.classList.add('on'); if (id !== this.current) view.classList.add('animate'); }

    $$('.rail-item').forEach(i => { i.classList.remove('active'); i.removeAttribute('aria-current'); });
    const navBtn = $('nav-' + id);
    if (navBtn) { navBtn.classList.add('active'); navBtn.setAttribute('aria-current', 'page'); }

    const crumb = $('crumb');
    if (crumb) crumb.textContent = this.TITLES[id] || 'Abhyas';
    document.title = (this.TITLES[id] || 'Admin') + ' · Abhyas Admin';

    const prev = this.current;
    this.current = id;

    /* Paint the screen we just switched to. Without this, Students/Payments/
       Activity/Settings stay blank on first visit until the 30s paintSync tick
       (the data is already in ADMIN.data — only the render was missing). */
    try {
      if (id === 'today') { TODAY.render(); EXPIRING.load(); }
      if (id === 'users') USERS.render();
      if (id === 'payments') PAYMENTS.render();
      if (id === 'logs') LOGS.render();
      if (id === 'weeklysets') WEEKLYSETS.render(ADMIN.data.weeklysets);
      if (id === 'settings') SETTINGS.load();
      if (id === 'dashboard') {
        if (typeof DASH_TABS !== 'undefined') DASH_TABS.init();
        else { TRENDS.load(); if (!MISSED.lastResults.length) MISSED.load(); }
      }
      if (id === 'content-health' && typeof HEALTH !== 'undefined') HEALTH.load();
      if (id === 'subjective') {
        /* SUBJ_TABS lives in subjective-store.js. If that module failed to
           load, the outer catch would swallow the ReferenceError and leave
           an empty panel. Show a visible error instead. */
        if (typeof SUBJ_TABS !== 'undefined') {
          SUBJ_TABS.go(tab || SUBJ_TABS.current);
        } else {
          const v = $('view-subjective');
          if (v) v.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>Grading module failed to load. Reload the page.</span></div>';
        }
      }
      if (id === 'admins') ADMIN._paintCurrentView('admins');
      if (id === 'studydocs') STUDYDOCS.load();
      if (id === 'qna' && typeof QNA_ADMIN !== 'undefined') QNA_ADMIN.load();
      if (id === 'qreports' && typeof QREPORTS !== 'undefined') QREPORTS.load();
    } catch (e) {
      console.warn('[router] paint for', id, 'failed:', e && e.message);
    }

    this.railClose();
    if (opts.keepScroll && prev === id) window.scrollTo(0, this._scroll[id] || 0);
    else window.scrollTo({ top: 0, behavior: 'auto' });
    const content = $('content'); if (content) content.focus({ preventScroll:true });
  },

  scrollTop(){ window.scrollTo({ top: 0, behavior:'smooth' }); },

  railOpen(){
    this._railPrevFocus = document.activeElement;
    $('rail').classList.add('open');
    $('rail-scrim').classList.add('show');
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('rail').querySelector('.rail-item')?.focus(), 60);
  },
  railClose(restoreFocus){
    const rail = $('rail'), scrim = $('rail-scrim');
    if (!rail) return;
    rail.classList.remove('open');
    if (scrim) scrim.classList.remove('show');
    if (!document.querySelector('.overlay.show') && !(window.PDFVIEW && PDFVIEW.isOpen())) document.body.style.overflow = '';
    if (restoreFocus && this._railPrevFocus && document.contains(this._railPrevFocus)) {
      const prev = this._railPrevFocus;
      setTimeout(() => prev.focus(), 0);
    }
    this._railPrevFocus = null;
  },
  railCollapse(force){
    const next = typeof force === 'boolean' ? force : !document.body.classList.contains('rail-compact');
    document.body.classList.toggle('rail-compact', next);
    try { localStorage.setItem('abhyas_admin_rail_compact', next ? '1' : '0'); } catch (e) { window.warnCaught && window.warnCaught('js/admin/router.js', e); }
    const btn = $('rail-collapse-btn');
    if (btn) {
      btn.setAttribute('aria-pressed', next ? 'true' : 'false');
      btn.setAttribute('aria-label', next ? 'Expand sidebar' : 'Collapse sidebar');
      btn.title = next ? 'Expand sidebar' : 'Collapse sidebar';
    }
    return next;
  },

  toggleMenu(e){
    e.stopPropagation();
    const m = $('account-menu');
    const open = m.classList.toggle('show');
    $('account-btn').setAttribute('aria-expanded', open ? 'true' : 'false');
  },
  closeMenu(){
    $('account-menu').classList.remove('show');
    $('account-btn').setAttribute('aria-expanded', 'false');
  },

  shortcuts(){
    const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
    const mod = mac ? '\u2318' : 'Ctrl';
    const row = (keys, what) => '<div class="row"><span class="row-main"><span class="row-title">' + esc(what) + '</span></span><span class="t-cap">' + keys + '</span></div>';
    MODAL.sheet('Keyboard shortcuts',
      '<p class="t-callout mb4">These work anywhere in the console except while you are typing in a field.</p>' +
      '<div class="rows">' +
        row('<kbd>' + mod + '</kbd> <kbd>K</kbd>', 'Search students, payments and sections') +
        row('<kbd>/</kbd>', 'Open search') +
        row('<kbd>' + mod + '</kbd> <kbd>R</kbd>', 'Refresh the current data') +
        row('<kbd>' + mod + '</kbd> <kbd>1</kbd>\u2013<kbd>9</kbd>', 'Jump to a section') +
        row('<kbd>?</kbd>', 'Show this list') +
        row('<kbd>J</kbd> / <kbd>K</kbd>', 'Next or previous grading card or payment row') +
        row('<kbd>1</kbd>\u2013<kbd>5</kbd>', 'Quick score preset in Speed Grade (0 / 40% / 60% / 80% / 100%)') +
        row('<kbd>Ctrl</kbd>+<kbd>↵</kbd>', 'Save grade from score/feedback field') +
        row('<kbd>Esc</kbd>', 'Close a dialog or menu') +
      '</div>', { wide:false });
  }
};

/* ═══════════════ Runtime bindings that must not depend on admin.html ═══════
   Small, self-contained fixes that keep the console working even when the
   markup is not updated at the same time as the JS. Each is idempotent.
   ──────────────────────────────────────────────────────────────────────── */

/* 1. The rail's "Student app" button is bound in admin.html to
      ADMIN._leaveAdminMode() — which reloads the console. The right action is
      ADMIN.goToStudentApp(), which actually leaves for the student app. We
      rebind at runtime so the fix ships with this file. */
(function fixRailSwitch(){
  const btn = document.getElementById('rail-switch');
  if (!btn) return;
  btn.setAttribute('data-on-click', 'ADMIN.goToStudentApp()');
})();

/* 2. Ensure the "Using backup system" banner element exists. core.js dispatches
      a window 'abhyas:fallback' event when a request falls back to the other
      backend; FALLBACK_BANNER listens and shows this element. If admin.html
      does not declare it, we create it now, between the topbar and the
      content column. */
(function ensureFallbackBanner(){
  if (document.getElementById('fallback-banner')) return;
  const host = document.getElementById('main-col') || document.body;
  const topbar = document.getElementById('topbar');
  const bar = document.createElement('div');
  bar.id = 'fallback-banner';
  bar.hidden = true;
  bar.setAttribute('role', 'status');
  bar.setAttribute('aria-live', 'polite');
  bar.style.cssText =
    'display:flex;align-items:center;gap:10px;padding:8px 16px;' +
    'background:var(--warning-soft,#FAEFE0);color:var(--warning,#9A5A0B);' +
    'font-size:12px;font-weight:600;line-height:1.4;' +
    'border-bottom:1px solid var(--sep,#E4E6E4);';
  bar.innerHTML =
    '<i class="ph ph-wifi-slash" style="flex-shrink:0;font-size:1rem"></i>' +
    '<span style="flex:1">Using backup system — recent changes may not be reflected.</span>' +
    '<button type="button" class="icon-btn sm" aria-label="Dismiss" ' +
      'data-on-click="FALLBACK_BANNER.hide()">' +
      '<i class="ph ph-x"></i></button>';
  if (topbar && topbar.parentNode) topbar.parentNode.insertBefore(bar, topbar.nextSibling);
  else host.insertBefore(bar, host.firstChild);
})();

/* 3. Install the FALLBACK_BANNER listener (idempotent). */
if (typeof FALLBACK_BANNER !== 'undefined') FALLBACK_BANNER.installListener();

/* ═══════════════ Gate form ═══════════════════════════════════════════════ */
const _gateForm = $('gate-form');
if (_gateForm) _gateForm.addEventListener('submit', e => { e.preventDefault(); ADMIN.login(); });
['ad-user','ad-pass'].forEach(id => { const el = $(id); if (el) el.addEventListener('input', () => ADMIN.hideErr()); });

if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) {
  const kh = $('kbd-hint'); if (kh) kh.textContent = '⌘K';
  $$('.menu-item .kb').forEach(k => k.textContent = '⌘K');
}

document.addEventListener('click', e => {
  if (!e.target.closest || !e.target.closest('.menu-wrap')) UI.closeMenu();
  const picker = $('promote-results');
  if (picker && picker.classList.contains('show') && !e.target.closest('.picker')) picker.classList.remove('show');
});

/* ═══════════════ Keyboard ═══════════════════════════════════════════════ */
document.addEventListener('keydown', e => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement && document.activeElement.tagName) || '');

  if (window.PDFVIEW && PDFVIEW.isOpen()) return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    const app = $('app'); if (app && app.classList.contains('on')) PALETTE.open();
    return;
  }
  if (e.key === '/' && !typing) {
    const app = $('app'); if (app && app.classList.contains('on')) { e.preventDefault(); PALETTE.open(); return; }
  }
  if (e.key === '?' && !typing) {
    e.preventDefault();
    const app = $('app'); if (app && app.classList.contains('on')) UI.shortcuts();
    return;
  }
  if (e.key === 'Escape') {
    const confirmOv = $('ov-confirm');
    if (confirmOv && confirmOv.classList.contains('show')) { CONFIRM._no(); return; }
    const palette = $('palette');
    if (palette && palette.classList.contains('show')) { PALETTE.close(); return; }
    UI.closeMenu();
    MODAL.closeAll();
    UI.railClose(true);
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
    if (e.key === 'r') { e.preventDefault(); ADMIN.refresh(); return; }
    const order = ['today','dashboard','users','payments','admins','weeklysets','subjective','qreports','logs'];
    const n = parseInt(e.key, 10);
    if (n >= 1 && n <= order.length) { e.preventDefault(); UI.nav(order[n - 1]); return; }
  }
  if (!typing && !e.ctrlKey && !e.metaKey && !e.altKey && $('app')?.classList.contains('on')) {
    const kl = e.key.toLowerCase();
    if (kl === 'j' || kl === 'k') {
      const sel = UI.current === 'subjective'
        ? '#view-subjective [role="tabpanel"]:not([hidden]) .sub-card'
        : UI.current === 'payments'
        ? '#payments-body tr'
        : '';
      if (sel) {
        const items = $$(sel);
        if (items.length) {
          e.preventDefault();
          const curIdx = items.findIndex(el => el.classList.contains('kbd-focus'));
          const nextIdx = kl === 'j'
            ? (curIdx < 0 ? 0 : Math.min(items.length - 1, curIdx + 1))
            : (curIdx < 0 ? 0 : Math.max(0, curIdx - 1));
          items.forEach(el => el.classList.remove('kbd-focus'));
          const target = items[nextIdx];
          target.classList.add('kbd-focus');
          target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          const focusEl = target.querySelector('.grade-input, .row-actions button, button');
          if (focusEl && UI.current !== 'subjective') focusEl.focus({ preventScroll: true });
          else if (target.focus) target.focus({ preventScroll: true });
        }
      }
      return;
    }
    if (e.key === 'Enter' && UI.current === 'payments') {
      const focused = document.querySelector('#payments-body tr.kbd-focus .cell-user, #payments-body tr.kbd-focus .row-actions button');
      if (focused) { e.preventDefault(); focused.click(); }
      return;
    }
    if (UI.current === 'payments' && ['1', '2', '3'].includes(kl) && !document.querySelector('.overlay.show, #palette.show')) {
      const statuses = { '1': 'pending', '2': 'verified', '3': 'all' };
      if (typeof PAYMENTS !== 'undefined') { PAYMENTS.filterBy(statuses[kl]); }
      return;
    }
    if (UI.current === 'subjective' && ['1', '2', '3', '4', '5'].includes(kl) && !document.querySelector('.overlay.show, #palette.show')) {
      const inp = document.querySelector('#view-subjective [role="tabpanel"]:not([hidden]) .sg-deck .grade-input');
      if (inp && typeof SPEED_GRADE !== 'undefined' && SPEED_GRADE.setPreset) {
        const m = String(inp.id || '').match(/^(SUBJ_[A-Z]+)-score-(.+)$/);
        if (m) {
          const ratios = { '1': 0, '2': 0.4, '3': 0.6, '4': 0.8, '5': 1 };
          const max = parseFloat(inp.getAttribute('max') || '10') || 10;
          e.preventDefault();
          SPEED_GRADE.setPreset(m[1], m[2], max, ratios[kl]);
        }
      }
    }
  }
});

window.addEventListener('beforeunload', e => {
  if (!window.PDFVIEW || typeof PDFVIEW.isOpen !== 'function' || !PDFVIEW.isOpen()) return;
  const hasUnsaved = (typeof PDFVIEW.hasUnsavedMarks === 'function')
    ? PDFVIEW.hasUnsavedMarks()
    : (typeof PDFVIEW.isAnnotating === 'function' ? PDFVIEW.isAnnotating() : false);
  if (!hasUnsaved) return;
  e.preventDefault();
  e.returnValue = '';
});

/* ═══════════════ Silent background refresh ═══════════════════════════════
   Rather than calling ADMIN.refresh() — which pops a warning toast for every
   failure — we drive _refreshOne directly. A dead backend produces no
   notification noise; the fallback banner already says "something's off",
   and the next foreground action will surface a real error if it matters.
   ─────────────────────────────────────────────────────────────────────── */
setInterval(async () => {
  if (document.hidden || !ADMIN.creds) return;
  if (document.querySelector('.overlay.show, #palette.show') || (window.PDFVIEW && PDFVIEW.isOpen())) return;
  const scope = ({
    today:['stats'], dashboard:['stats'], users:['users'], payments:['payments'],
    admins:['admins'], weeklysets:['weeklysets'], qreports:['qreports'],
    logs:['logs'], settings:['settings']
  })[UI.current];
  if (!scope) return;
  for (const s of scope) {
    try { await ADMIN._refreshOne(s); } catch (e) { /* silent */ }
  }
  ADMIN.markSynced();
  try { if (typeof ADMIN._paintCurrentView === 'function') ADMIN._paintCurrentView(UI.current); } catch (e) { window.warnCaught && window.warnCaught('js/admin/router.js', e); }
}, 60000);

setInterval(() => ADMIN.paintSync(), 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) ADMIN.paintSync(); });

(function restoreCompactRail(){
  try {
    if (localStorage.getItem('abhyas_admin_rail_compact') === '1') UI.railCollapse(true);
  } catch (e) { /* storage blocked */ }
})();

/* ═══════════════ Static boot-time tweaks ═════════════════════════════════ */
(function updateRailLabel(){
  try {
    const s = JSON.parse(localStorage.getItem(LS_USER) || 'null');
    const admin = (JSON.parse(localStorage.getItem(LS_ADMIN) || '{}').user || '').toLowerCase();
    if (s && s.type === 'user' && s.username && admin && s.username.toLowerCase() === admin) {
      const lbl = $('rail-switch-label');
      if (lbl) lbl.textContent = 'Switch to student app';
    }
  } catch (e) { window.warnCaught && window.warnCaught('js/admin/router.js', e); }
})();

(function paintVersion(){
  try {
    const el = $('rail-version');
    if (el) el.textContent = (typeof APP_NAME !== 'undefined' ? APP_NAME : 'Abhyas') + (typeof APP_VERSION !== 'undefined' ? ' · v' + APP_VERSION : '');
  } catch (e) { window.warnCaught && window.warnCaught('js/admin/router.js', e); }
})();

(function offlinePill(){
  const pill = $('offline-pill');
  let wasOffline = !navigator.onLine;
  function paint(){
    const off = !navigator.onLine;
    if (pill) pill.classList.toggle('show', off);
    if (off && !wasOffline) {
      TOAST.show('You\u2019re offline \u2014 showing the last synced data', 'warning', 4000);
    } else if (!off && wasOffline) {
      TOAST.show('Back online \u2014 refreshing', 'success');
      ADMIN.refresh(({
        today:['stats'], dashboard:['stats'], users:['users'], payments:['payments'],
        admins:['admins'], weeklysets:['weeklysets'], qreports:['qreports'],
        logs:['logs'], settings:['settings']
      })[UI.current]);
    }
    wasOffline = off;
  }
  window.addEventListener('online', paint);
  window.addEventListener('offline', paint);
  if (pill) pill.classList.toggle('show', !navigator.onLine);
})();

/* ═══════════════ Small, cross-view usability bindings ═══════════════════
   These are deliberately DOM-only and idempotent: the console has many
   independently-rendered lists, and every one of them benefits from the same
   search reset and keyboard-sort affordances. No module has to opt in.
   ─────────────────────────────────────────────────────────────────────── */
(function enhanceAdminUI(){
  function enhanceSearches(){
    document.querySelectorAll('input.search').forEach(inp => {
      if (inp.dataset.uxSearch) return;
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

  function enhanceTables(){
    document.querySelectorAll('th').forEach(th => {
      if (!th.scope) th.scope = 'col';
    });
    document.querySelectorAll('th.sortable').forEach(th => {
      if (th.dataset.uxSort) return;
      th.dataset.uxSort = '1';
      th.tabIndex = 0;
      th.setAttribute('aria-label', 'Sort by ' + th.textContent.trim());
      th.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          th.click();
        }
      });
    });
  }

  function run(){
    enhanceSearches();
    enhanceTables();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once:true });
  else run();
})();

ADMIN.init();
/* Chapter names come from ChapterData, which can still be downloading on a first
   visit. Sign-in must not wait for it, but the lists must not stay labelled
   "Weekly set or unknown" either: repaint the open screen once it arrives. */
if (window.ChapterDataReady && typeof window.ChapterDataReady.then === 'function') {
  window.ChapterDataReady.then(function () {
    try {
      if (typeof UI !== 'undefined' && UI.current && ADMIN._paintCurrentView) ADMIN._paintCurrentView(UI.current);
    } catch (e) { window.warnCaught && window.warnCaught('js/admin/router.js', e); }
  });
}

window.UI = UI;