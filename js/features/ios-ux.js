// js/features/ios-ux.js — iOS-native micro-interactions:
//   • Haptics & subtle tactile tap feedback (with Settings toggle)
//   • Collapsing inline navbar title synced with active screen
//   • Interactive swipe-down bottom sheets (#mbg .mbox & #bn-sheet)
//   • Elastic pull-to-refresh spinner (.ios-ptr)
//   • Horizontal card swipe in Exam Focus mode (#ex-wrap.is-exam-focus)

(function () {
  'use strict';

  const HAPTICS_KEY = 'abhyas_haptics';
  const T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);
  const reduced = () => {
    try {
      return document.documentElement.classList.contains('reduce-motion') ||
        (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { return false; }
  };

  /* ── Subtle Haptics + Micro-Click Audio ─────────────────────────────────── */
  let _audioCtx = null;
  function _microTick(freq, dur, gainVal) {
    if (document.hidden) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!_audioCtx) _audioCtx = new AC();
      if (_audioCtx.state === 'suspended' && _audioCtx.resume) {
        _audioCtx.resume().catch(() => {});
      }
      if (_audioCtx.state !== 'running') return;
      const now = _audioCtx.currentTime;
      const osc = _audioCtx.createOscillator();
      const gain = _audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.55), now + dur);
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(gain);
      gain.connect(_audioCtx.destination);
      osc.start(now);
      osc.stop(now + dur + 0.005);
    } catch (e) { /* audio context restricted or unsupported */ }
  }

  const HAPTICS = {
    enabled() {
      try { return localStorage.getItem(HAPTICS_KEY) !== '0'; } catch (e) { return true; }
    },
    toggle() {
      const next = !this.enabled();
      try { localStorage.setItem(HAPTICS_KEY, next ? '1' : '0'); } catch (e) { window.warnCaught && window.warnCaught('js/features/ios-ux.js', e); }
      if (next) this.tap();
      return next;
    },
    tap() {
      if (!this.enabled()) return;
      try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* ignore */ }
      _microTick(540, 0.014, 0.018);
    },
    soft() {
      if (!this.enabled()) return;
      try { if (navigator.vibrate) navigator.vibrate(5); } catch (e) { /* ignore */ }
    },
    success() {
      if (!this.enabled()) return;
      try { if (navigator.vibrate) navigator.vibrate([10, 36, 14]); } catch (e) { /* ignore */ }
      _microTick(760, 0.022, 0.022);
    }
  };
  window.HAPTICS = HAPTICS;

  /* ── Collapsing Inline Nav Title ──────────────────────────────────────── */
  const VIEW_LABELS = {
    home: 'Today',
    sprint: 'Your plan',
    weekly: 'Weekly test',
    'subj-qotd': 'Daily and hourly',
    hourly: 'Daily and hourly',
    online: 'Study',
    psycho: 'Mixed practice',
    'subj-exam': 'Full paper',
    'subj-list': 'Browse questions',
    'subj-mine': 'My submissions',
    library: 'Library',
    progress: 'Progress',
    wrong: 'Weak spots',
    offline: 'Offline and storage',
    data: 'Settings'
  };
  let _lastView = '';

  function syncNavTitle(view) {
    const el = document.getElementById('tb-inline-title');
    if (el) {
      const label = VIEW_LABELS[view] || (typeof UI !== 'undefined' && UI._VIEW_TITLES && UI._VIEW_TITLES[view]) || 'Abhyas';
      el.textContent = T(label);
    }
    const tb = document.getElementById('tb');
    const main = document.getElementById('main');
    if (tb) {
      const y = window.scrollY || (main && main.scrollTop) || 0;
      tb.classList.toggle('scrolled', y > 6);
    }
    if (_lastView && _lastView !== view) HAPTICS.soft();
    _lastView = view || _lastView;
  }

  /* ── Swipe-Down Bottom Pull Sheets (#mbg .mbox & #bn-sheet) ───────────── */
  function attachSheetDrag(opts) {
    const el = document.getElementById(opts.id);
    if (!el || el.dataset.iosDragBound) return;
    el.dataset.iosDragBound = '1';

    let sy = 0, dy = 0, t0 = 0, dragging = false;
    const isActive = opts.isActive;
    const getBox = opts.getBox;
    const onClose = opts.onClose;
    const threshold = opts.threshold || 96;

    const onStart = e => {
      if (reduced() || !isActive()) return;
      if (opts.mobileOnly && window.innerWidth > 768) return;
      if (e.button && e.button !== 0) return;
      const box = getBox(el);
      if (!box) return;
      const target = e.target;
      if (target && target.closest && target.closest('button,input,select,textarea,a,[contenteditable]')) return;
      if (opts.scrollEl) {
        const sc = opts.scrollEl(box);
        const onHandle = target && target.closest && target.closest('.mhd, .bn-handle, .bn-sheet-title');
        if (!onHandle && sc && sc.scrollTop > 2) return;
      }
      dragging = true;
      sy = e.clientY;
      dy = 0;
      t0 = Date.now();
      box.style.transition = 'none';
    };

    const onMove = e => {
      if (!dragging) return;
      const box = getBox(el);
      if (!box) { dragging = false; return; }
      const raw = e.clientY - sy;
      dy = raw > 0 ? raw : Math.max(-18, raw * 0.18);
      box.style.transform = 'translate3d(0,' + dy.toFixed(1) + 'px,0)';
    };

    const onEnd = e => {
      if (!dragging) return;
      dragging = false;
      const box = getBox(el);
      if (box) {
        box.style.transition = '';
        box.style.transform = '';
      }
      const endY = typeof e.clientY === 'number' ? e.clientY : (sy + dy);
      const finalDy = endY - sy;
      const dt = Math.max(1, Date.now() - t0);
      const velocity = finalDy / dt;
      if (finalDy > threshold || (finalDy > 42 && velocity > 0.65)) {
        HAPTICS.soft();
        onClose();
      }
    };

    el.addEventListener('pointerdown', onStart);
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', onEnd, { passive: true });
    window.addEventListener('pointercancel', onEnd, { passive: true });
  }

  function initPullSheets() {
    attachSheetDrag({
      id: 'bn-sheet',
      mobileOnly: false,
      threshold: 80,
      isActive: () => {
        const s = document.getElementById('bn-sheet');
        return !!(s && s.classList.contains('show'));
      },
      getBox: el => el,
      onClose: () => { if (typeof BN !== 'undefined' && BN.close) BN.close(); }
    });

    attachSheetDrag({
      id: 'mbg',
      mobileOnly: true,
      threshold: 105,
      isActive: () => {
        const bg = document.getElementById('mbg');
        return !!(bg && bg.classList.contains('show'));
      },
      getBox: bg => bg.querySelector('.mbox'),
      scrollEl: box => box.querySelector('.mbody'),
      onClose: () => { if (typeof closeMod === 'function') closeMod(); }
    });
  }

  /* ── Elastic Pull-to-Refresh Spinner ──────────────────────────────────── */
  function initPullToRefresh() {
    if (document.body.dataset.iosPtrBound) return;
    document.body.dataset.iosPtrBound = '1';

    let chip = null;
    function getChip() {
      if (chip && document.body.contains(chip)) return chip;
      chip = document.getElementById('ios-ptr');
      if (!chip) {
        chip = document.createElement('div');
        chip.id = 'ios-ptr';
        chip.className = 'ios-ptr';
        chip.setAttribute('role', 'status');
        chip.setAttribute('aria-live', 'polite');
        chip.innerHTML = '<i class="ph ph-arrow-clockwise" aria-hidden="true"></i><span class="ios-ptr-txt"></span>';
        document.body.appendChild(chip);
      }
      return chip;
    }

    const ALLOWED = new Set(['home', 'online', 'library', 'progress']);
    let py = 0, pulling = false, armed = false;

    document.addEventListener('touchstart', e => {
      if (reduced() || !e.touches || e.touches.length !== 1) { pulling = false; return; }
      const cur = (typeof UI !== 'undefined') ? UI.cur : '';
      if (!ALLOWED.has(cur)) { pulling = false; return; }
      if (typeof S !== 'undefined' && S.quiz && S.quiz.active) { pulling = false; return; }
      if (typeof _anyModalOpen === 'function' && _anyModalOpen()) { pulling = false; return; }
      const sheet = document.getElementById('bn-sheet');
      if (sheet && sheet.classList.contains('show')) { pulling = false; return; }
      const main = document.getElementById('main');
      const y = window.scrollY || (main && main.scrollTop) || 0;
      pulling = y <= 0;
      armed = false;
      py = e.touches[0].clientY;
    }, { passive: true });

    document.addEventListener('touchmove', e => {
      if (!pulling || !e.touches || !e.touches.length) return;
      const dy = e.touches[0].clientY - py;
      if (dy < 16) {
        if (chip) chip.classList.remove('show');
        return;
      }
      const el = getChip();
      const ready = dy > 74;
      if (ready && !armed) {
        armed = true;
        HAPTICS.soft();
      } else if (!ready) {
        armed = false;
      }
      el.classList.remove('is-spin');
      el.classList.add('show');
      const txt = el.querySelector('.ios-ptr-txt');
      if (txt) txt.textContent = ready ? T('Release to refresh') : T('Pull to refresh');
      const ic = el.querySelector('i');
      if (ic) ic.style.transform = 'rotate(' + Math.min(260, Math.round(dy * 2.4)) + 'deg)';
    }, { passive: true });

    document.addEventListener('touchend', e => {
      if (!pulling) return;
      pulling = false;
      const dy = (e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientY : py) - py;
      const el = chip;
      if (dy > 74 && typeof REFRESH !== 'undefined' && REFRESH.run) {
        HAPTICS.tap();
        if (el) {
          el.classList.add('show', 'is-spin');
          const txt = el.querySelector('.ios-ptr-txt');
          if (txt) txt.textContent = T('Refreshing…');
          setTimeout(() => { if (el) el.classList.remove('show', 'is-spin'); }, 1200);
        }
        try { REFRESH.run(); } catch (err) { window.warnCaught && window.warnCaught('js/features/ios-ux.js', err); }
      } else if (el) {
        el.classList.remove('show', 'is-spin');
      }
    }, { passive: true });
  }

  /* ── Horizontal Swipe in Exam Focus Mode ──────────────────────────────── */
  function initExamFocusSwipe() {
    if (document.body.dataset.iosExSwipeBound) return;
    document.body.dataset.iosExSwipeBound = '1';

    let sx = 0, sy = 0, active = false;
    document.addEventListener('touchstart', e => {
      if (typeof S === 'undefined' || !S.quiz || !S.quiz.active || S.quiz.mode !== 'exam') { active = false; return; }
      const wrap = document.getElementById('ex-wrap');
      if (!wrap || !wrap.classList.contains('is-exam-focus')) { active = false; return; }
      if (!e.touches || e.touches.length !== 1) { active = false; return; }
      const t = e.target;
      const card = t && t.closest ? t.closest('#ex-qs .eqc') : null;
      if (!card || (t.closest && t.closest('button,input,textarea,select,a,canvas,.rough-wrap'))) {
        active = false;
        return;
      }
      sx = e.touches[0].clientX;
      sy = e.touches[0].clientY;
      active = true;
    }, { passive: true });

    document.addEventListener('touchend', e => {
      if (!active) return;
      active = false;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t || typeof QUIZ === 'undefined' || !QUIZ._exStep) return;
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      if (Math.abs(dx) >= 60 && Math.abs(dx) > Math.abs(dy) * 1.45) {
        HAPTICS.soft();
        QUIZ._exStep(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  }

  /* ── Global Delegated Haptics for Primary Controls ────────────────────── */
  function initTapHaptics() {
    if (document.body.dataset.iosTapBound) return;
    document.body.dataset.iosTapBound = '1';
    document.addEventListener('click', e => {
      const hit = e.target && e.target.closest && e.target.closest(
        '.opt,.eo,[role="switch"],.bn-item,.tabbar button,.seg-opt,.hh-cta,.list-row'
      );
      if (hit && !hit.disabled) HAPTICS.tap();
    }, { passive: true });
  }

  function init() {
    if (typeof UI !== 'undefined' && UI.onEnterAny) {
      UI.onEnterAny(syncNavTitle);
      syncNavTitle(UI.cur || 'home');
    }
    document.addEventListener('abhyas:lang', () => {
      if (typeof UI !== 'undefined') syncNavTitle(UI.cur || 'home');
    });
    initPullSheets();
    initPullToRefresh();
    initExamFocusSwipe();
    initTapHaptics();
  }

  window.IOS_UX = { init, syncNavTitle, HAPTICS };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
