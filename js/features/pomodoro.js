// js/features/pomodoro.js — built-in Pomodoro focus timer for Practice sessions.
// Strictly hidden and paused during timed exams.

(function () {
  'use strict';

  const POMO_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

  function chime() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.44);
    } catch (e) { /* audio optional */ }
  }

  window.POMODORO = {
    _preset: '25/5',   // '25/5' | '50/10'
    _phase: 'focus',   // 'focus' | 'break'
    _secs: 25 * 60,
    _running: false,
    _cycles: 0,
    _open: false,
    _iv: null,

    _durations() {
      return this._preset === '50/10' ? { focus: 50 * 60, break: 10 * 60 } : { focus: 25 * 60, break: 5 * 60 };
    },

    _fmt(sec) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    },

    setPreset(p) {
      this._preset = p === '50/10' ? '50/10' : '25/5';
      this.pause();
      this._phase = 'focus';
      this._secs = this._durations().focus;
      this.render();
    },

    toggleRun() {
      if (typeof S !== 'undefined' && S.quiz && S.quiz.active && S.quiz.mode === 'exam') {
        this.pauseIfExam();
        return;
      }
      if (this._running) this.pause();
      else this.start();
    },

    start() {
      if (this._running) return;
      if (typeof S !== 'undefined' && S.quiz && S.quiz.active && S.quiz.mode === 'exam') return;
      this._running = true;
      clearInterval(this._iv);
      this._iv = setInterval(() => this._tick(), 1000);
      this.render();
    },

    pause() {
      this._running = false;
      clearInterval(this._iv);
      this._iv = null;
      this.render();
    },

    pauseIfExam() {
      if (this._running) this.pause();
      this._open = false;
      const slot = document.getElementById('fc-pomo-slot');
      if (slot) slot.hidden = true;
    },

    reset() {
      this.pause();
      this._phase = 'focus';
      this._secs = this._durations().focus;
      this.render();
    },

    togglePopover() {
      if (typeof S !== 'undefined' && S.quiz && S.quiz.active && S.quiz.mode === 'exam') return;
      this._open = !this._open;
      this.render();
    },

    _tick() {
      if (typeof S !== 'undefined' && S.quiz && S.quiz.active && S.quiz.mode === 'exam') {
        this.pauseIfExam();
        return;
      }
      if (this._secs > 0) {
        this._secs--;
        this._updateClock();
        return;
      }
      const d = this._durations();
      chime();
      if (this._phase === 'focus') {
        this._cycles++;
        this._phase = 'break';
        this._secs = d.break;
        if (typeof toast === 'function') toast(POMO_T('Focus block complete — take a short break.'));
      } else {
        this._phase = 'focus';
        this._secs = d.focus;
        if (typeof toast === 'function') toast(POMO_T('Break finished — ready for next focus block.'));
      }
      this.render();
    },

    _updateClock() {
      const lbl = document.getElementById('fc-pomo-lbl');
      if (lbl) lbl.textContent = this._running || this._secs !== this._durations()[this._phase] ? this._fmt(this._secs) : POMO_T('Focus');
      const tm = document.getElementById('pomo-time');
      if (tm) tm.textContent = this._fmt(this._secs);
    },

    render() {
      this._updateClock();
      const btn = document.getElementById('fc-pomo-btn');
      if (btn) btn.classList.toggle('is-active', this._running || this._open);

      const slot = document.getElementById('fc-pomo-slot');
      if (!slot) return;
      const inExam = typeof S !== 'undefined' && S.quiz && S.quiz.active && S.quiz.mode === 'exam';
      if (!this._open || inExam) {
        slot.hidden = true;
        return;
      }
      slot.hidden = false;
      slot.innerHTML =
        '<div class="pomo-bar" role="region" aria-label="Pomodoro focus timer">' +
          '<div class="pomo-left">' +
            '<span class="pomo-phase ' + (this._phase === 'break' ? 'is-break' : '') + '">' + esc(this._phase === 'focus' ? POMO_T('Focus') : POMO_T('Break')) + '</span>' +
            '<span class="pomo-time mono" id="pomo-time">' + this._fmt(this._secs) + '</span>' +
            '<span class="t-cap">' + esc(POMO_T('Cycle')) + ' #' + (this._cycles + 1) + '</span>' +
          '</div>' +
          '<div class="pomo-actions">' +
            '<button type="button" class="btn btn-sm ' + (this._running ? 'btn-quiet' : 'btn-solid') + '" data-on-click="POMODORO.toggleRun()">' +
              '<i class="ph ' + (this._running ? 'ph-pause' : 'ph-play') + '"></i> ' + esc(this._running ? POMO_T('Pause') : POMO_T('Start')) +
            '</button>' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="POMODORO.reset()" aria-label="' + esc(POMO_T('Reset timer')) + '"><i class="ph ph-arrow-counter-clockwise"></i></button>' +
            '<div class="seg pomo-seg" role="group" aria-label="Pomodoro preset">' +
              '<button type="button" class="seg-opt" aria-pressed="' + (this._preset === '25/5') + '" data-on-click="POMODORO.setPreset(\'25/5\')">25/5</button>' +
              '<button type="button" class="seg-opt" aria-pressed="' + (this._preset === '50/10') + '" data-on-click="POMODORO.setPreset(\'50/10\')">50/10</button>' +
            '</div>' +
            '<button type="button" class="ib" data-on-click="POMODORO.togglePopover()" aria-label="' + esc(POMO_T('Close focus bar')) + '"><i class="ph ph-x"></i></button>' +
          '</div>' +
        '</div>';
    }
  };
})();
