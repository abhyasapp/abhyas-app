// js/core/auth.js — login session, offline fallback, logout, periodic recheck.

const AUTH = {
  async restore() {
    const u = _load(LS.USER, null);
    if (!u || u.type !== 'user' || !u.username) { AUTH._bounce(); return; }

    if (S.forcedOffline || !S.online) {
      if (AUTH._isValidOffline(u)) AUTH._enter(u); else AUTH._bounce();
      return;
    }

    if (!u.token) {
      try { localStorage.setItem('abhyas_notice',
        'Please sign in again — we needed to refresh your session.'); } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
      localStorage.removeItem(LS.USER);
      AUTH._bounce();
      return;
    }

    const age = Date.now() - (Number(u.lastVerified) || 0);
    if (age >= 0 && age < 30 * 1000 && AUTH._isValidOffline(u)) { AUTH._enter(u); return; }

    /* Don't make the student stare at a blank screen while the server wakes up
       (an Apps Script cold start can take several seconds). A session that is
       still inside its trial / licence window opens the app at once and is
       verified in the background. The server stays the authority: every data
       call carries the token, and a session the server rejects signs the
       student out as soon as the check returns. */
    if (AUTH._isValidOffline(u)) {
      AUTH._enter(u);
      AUTH._verifyInBackground(u);
      return;
    }

    try {
      const { res } = await AUTH._checkSessionOnce(u);
      if (!res.success) {
        if (res.sessionInvalid) {
          try { localStorage.setItem('abhyas_notice',
            'Your session expired. Please sign in again.'); } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
          localStorage.removeItem(LS.USER);
          AUTH._bounce();
          return;
        }
        if (AUTH._isValidOffline(u)) AUTH._enter(u); else AUTH._bounce();
        return;
      }
      const updated = AUTH._buildSession(u, res);
      _save(LS.USER, updated);
      AUTH._enter(updated);
    } catch {
      if (AUTH._isValidOffline(u)) AUTH._enter(u); else AUTH._bounce();
    }
  },

  async _verifyInBackground(u) {
    try {
      const { res } = await AUTH._checkSessionOnce(u);
      if (res && res.success) {
        const updated = AUTH._buildSession(S.user || u, res);
        _save(LS.USER, updated);
        S.user = updated;
        AUTH._updateSidebarCard(updated);
        if (updated.needsPayment) AUTH._notifyPaymentNeeded();
      } else if (res && res.sessionInvalid) {
        try { localStorage.setItem('abhyas_notice', 'Your session expired. Please sign in again.'); } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
        localStorage.removeItem(LS.USER);
        AUTH._bounce();
      }
    } catch (e) { /* offline or slow: stay signed in, the periodic recheck retries */ }
  },

  async _checkSessionOnce(u) {
    const r = await netFetch(APPS, {
      method: 'POST', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ action: 'checkSession', token: u.token, username: u.username })
    }, 15000);
    const res = await r.json();
    return { res };
  },

  _isValidOffline(u) {
    const a = u.access || {};
    if (a.level === 'permanent') {
      /* Yearly licences are stored as level 'permanent' + accessType 'yearly'
         + accessExpiresAt. Returning true unconditionally let a licence that
         expired months ago keep full offline access until the next online
         check. Honour the expiry, with the same 2-day skew allowance as trials. */
      if (a.accessType === 'yearly' && a.accessExpiresAt) {
        const exp = new Date(a.accessExpiresAt).getTime();
        if (isFinite(exp)) return exp > (Date.now() - 2 * 24 * 60 * 60 * 1000);
      }
      return true;
    }
    if (a.level === 'trial' && a.trialExpiresAt) {
      const exp = new Date(a.trialExpiresAt).getTime();
      // Allow up to 2 days of clock skew backwards to prevent lockouts on bad device clocks
      return exp > (Date.now() - 2 * 24 * 60 * 60 * 1000); 
    }
    return false;
  },

  _buildSession(prevSession, res) {
    const user = res.user || {};
    const access = computeAccessLevel(res, user);
    return {
      ...prevSession,
      username: user.username || prevSession.username,
      name: user.name || prevSession.name,
      email: user.email || prevSession.email,
      mobile: user.mobile || prevSession.mobile,
      token: res.token || prevSession.token,
      access,
      needsPayment: !!res.needsPayment,
      adminCapable: prevSession.adminCapable || !!res.adminCapable,
      lastVerified: Date.now()
    };
  },

  _bounce() {
    const onScreen = () => { const w = document.getElementById('quiz-wrap'); return !!(w && w.style.display !== 'none'); };
    if (onScreen()) {
      if (AUTH._bounceWaiting) return;
      AUTH._bounceWaiting = true;
      toast('Session expired. Please sign in again after finishing this quiz.', 6000);
      const t = setInterval(() => { if (!onScreen()) { clearInterval(t); window.location.href = 'index.html'; } }, 1500);
      return;
    }
    window.location.href = 'index.html';
  },

  _notifyPaymentNeeded() {
    if (AUTH._paywallNotifiedAt && Date.now() - AUTH._paywallNotifiedAt < 30 * 1000) return;
    AUTH._paywallNotifiedAt = Date.now();
    try {
      if (typeof toast === 'function') toast('Your access has ended. Complete payment to continue.', 8000);
    } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
  },

  _clearUserScopedData() {
    /* Every localStorage key that belongs to the signed-in student. Display and
       download preferences (theme, language, downloaded groups) are deliberately
       absent: those follow the device, not the account. Built inside the method
       so this file can still be loaded alone by unit tests. */
    const keys = [
      LS.PROG, LS.BK, LS.FL, LS.WR, LS.STK, LS.CHAPSTATS, LS.TT, LS.COV,
      LS.WK_ATTEMPTS, LS.EXAM_SNAP, LS.TT_NOTIFIED, LS.PROFILE, LS.CLOUD,
      'abhyas_last_active', 'abhyas_practice_snap', 'abhyas_qnotes', 'abhyas_applock',
      'abhyas_sprint_start', 'abhyas_sprint_log', 'abhyas_sprint_rest',
      'abhyas_sprint_off', 'abhyas_sprint_focus', 'abhyas_sprint_exam',
      'abhyas_exam_date', 'abhyas_resets', 'abhyas_pre_reset_snapshot',
      'abhyas_presync_backup', 'abhyas_progress_rev', 'abhyas_last_sync',
      'abhyas_report_queue', 'abhyas_subj_exam_v', 'abhyas_subj_qotd_v',
      'abhyas_subj_attempted_v1',
      'abhyas_weekly_last_retake', 'abhyas_weekly_papers',
      'abhyas_corr_seen', 'abhyas_corr_checked', 'abhyas_daily',
      'abhyas_daily10_done', 'abhyas_daily10_streak', 'abhyas_wr_mastered',
      'abhyas_hardq', 'abhyas_qts', 'abhyas_tut_seen', 'abhyas_studydocs_seen'
    ];
    const prefixes = ['abhyas_notes_', 'abhyas_subj_custom_last_', 'abhyas_backup_'];
    const drop = (k) => { try { localStorage.removeItem(k); } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); } };
    keys.forEach(drop);
    prefixes.forEach((prefix) => {
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k && k.indexOf(prefix) === 0) drop(k);
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
    });

    /* Reset the in-memory copies too. A full page reload would do this, but an
       account switch can also happen inside an already-open app. */
    try {
      if (S.quiz && S.quiz.timer) clearInterval(S.quiz.timer);
    } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
    S.prog = { total: 0, correct: 0, sessions: [], bestRun: 0 };
    S.bk = []; S.fl = []; S.wr = [];
    S.stk = { days: [], last: '' };
    S.cov = {};
    S.chapStats = {};
    S.tt = { sessions: [], reminders: { enabled: false, leadMinutes: 5 } };
    S.weeklyAttempts = {};
    S.cloud = { fid: '' };
    S.profile = { ver: 1, id: '' };
    S.quiz = { qs: [], ans: [], mode: '', idx: 0, timer: null, elapsed: 0, left: 0, active: false, ch: '', scope: null };

    try { if (typeof QNOTE !== 'undefined') QNOTE._cache = null; } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
    try { if (typeof SPRINT_LOG !== 'undefined') SPRINT_LOG.clear(); } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
    try { if (typeof MY_SUBJ !== 'undefined') { MY_SUBJ._loaded = false; MY_SUBJ._items = []; } } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
    try { if (typeof WEEKLY !== 'undefined') WEEKLY.attempts = S.weeklyAttempts; } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
    try {
      if (typeof PSYNC !== 'undefined') {
        if (PSYNC._timer) clearTimeout(PSYNC._timer);
        PSYNC._timer = null;
        PSYNC._state = 'idle';
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
  },

  _resetUserScopedLocalDataIfDifferentUser(username) {
    try { if (typeof CONTENT_CRYPTO !== 'undefined') CONTENT_CRYPTO.clear(); } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
    const lastUser = _load(LS.LAST_USER, '');
    const norm = v => String(v || '').trim().toLowerCase();
    if (lastUser && norm(lastUser) !== norm(username)) {
      try { const keepUser = S.user; S.user = { username: lastUser }; PSYNC._snapshot('before-account-switch'); S.user = keepUser; } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
      this._clearUserScopedData();
    }
    _save(LS.LAST_USER, username);
  },

  _enter(user) {
    if (!user || !user.username) { AUTH._bounce(); return; }
    S.user = user;
    AUTH._resetUserScopedLocalDataIfDifferentUser(user.username);
    
    const sg = document.getElementById('sg');
    if (sg) sg.style.display = 'none';
    const app = document.getElementById('app');
    if (app) app.classList.add('on');
    
    const uchip = document.getElementById('uchip');
    if (uchip) uchip.textContent = '👤 ' + (user?.name || user?.username || 'Student');
    
    AUTH._updateSidebarCard(user);
    
    const offbar = document.getElementById('offbar');
    if (!S.online && offbar) offbar.classList.add('show');
    
    if (typeof APP !== 'undefined' && APP.init) APP.init();
    if (typeof TUTORIAL !== 'undefined' && TUTORIAL.maybeAutoOpen) TUTORIAL.maybeAutoOpen(user);
    if (typeof PSYNC !== 'undefined' && PSYNC.pullIfEmpty) PSYNC.pullIfEmpty();
    if (typeof PSYNC !== 'undefined' && PSYNC.pullRun) PSYNC.pullRun();
    if (typeof TT !== 'undefined' && TT._startReminderChecker) TT._startReminderChecker();
    if (typeof PUSH !== 'undefined' && PUSH.silentRefresh) PUSH.silentRefresh();
    if (typeof WEEKLY !== 'undefined' && WEEKLY.init) WEEKLY.init();
    if (typeof SB_HINTS !== 'undefined') setTimeout(() => SB_HINTS.refresh(), 200);
    
    if (user.needsPayment) AUTH._notifyPaymentNeeded();
  },

  _updateSidebarCard(user) {
    const nameEl = document.getElementById('sb-uname');
    const statusEl = document.getElementById('sb-ustatus');
    const avatarEl = document.getElementById('sb-avatar');
    const displayName = user?.name || user?.username || 'Student';
    if (nameEl) nameEl.textContent = displayName;
    if (avatarEl) {
      const initial = Array.from(String(displayName).trim())[0] || 'S';
      avatarEl.textContent = initial.toUpperCase();
    }
    if (statusEl) {
      const a = user?.access || {};
      if (a.level === 'permanent' && a.accessType === 'yearly') {
        statusEl.textContent = a.accessExpiresAt ? `📅 Access until ${new Date(a.accessExpiresAt).toLocaleDateString()}` : '📅 Yearly access';
      } else if (a.level === 'permanent') {
        statusEl.textContent = '✅ Permanent access';
      } else if (a.level === 'trial') {
        statusEl.textContent = a.trialExpiresAt ? `⏳ Trial until ${new Date(a.trialExpiresAt).toLocaleString()}` : '⏳ Trial access';
      } else if (user?.needsPayment) {
        statusEl.textContent = '⚠️ Access expired';
      } else {
        statusEl.textContent = '—';
      }
    }
  },

  async logout() {
    try { if (typeof CONTENT_CRYPTO !== 'undefined') CONTENT_CRYPTO.clear(); } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
    if (!(await ASK.confirm({ title: 'Log out?', body: 'Your progress is saved to your account.', ok: 'Log out' }))) return;
    if (S.user && S.user.token && S.online && !S.forcedOffline && PSYNC._timer) {
      let confirmed = false;
      try {
        await Promise.race([
          PSYNC.pushNow().then(() => { confirmed = true; }),
          new Promise((_, rej) => setTimeout(() => rej(new Error('logout-push-timeout')), 1500))
        ]);
      } catch (e) {
        console.warn('[AUTH.logout] pushNow did not complete in 1.5s — falling back to beacon:', e && e.message);
      }
      if (!confirmed) PSYNC._beaconSync();
    }
    localStorage.removeItem(LS.USER);
    localStorage.removeItem('abhyas_applock');     // a PIN belongs to the signed-in student
    window.location.href = 'index.html';
  },

  async logoutOtherDevices() {
    if (!(await ASK.confirm({
      title: 'Log out other devices?',
      body: 'This will sign you out of Abhyas on all other devices and browsers. You will remain logged in here.',
      ok: 'Log out others'
    }))) return;

    if (!S.user || !S.user.token) {
      if (typeof toast === 'function') toast('You are not signed in.', 4000);
      return;
    }

    try {
      const r = await netFetch(APPS, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({
          action: 'logoutotherdevices',
          username: S.user.username,
          token: S.user.token
        })
      }, 10000);
      const res = await r.json();
      if (!res || !res.success) {
        throw new Error((res && res.error) || 'Failed to log out other devices.');
      }
      if (res.token) {
        S.user = { ...S.user, token: res.token };
        _save(LS.USER, S.user);
      }
      if (typeof toast === 'function') toast('Successfully logged out of all other devices.', 4000);
    } catch (err) {
      console.error('[AUTH.logoutOtherDevices]', err);
      if (typeof toast === 'function') toast('Failed to log out other devices. Please try again.', 5000);
    }
  },

  _revalidateTimer: null,
  _visibilityBound: false,
  RECHECK_MS: 10 * 60 * 1000,

  startPeriodicRecheck() {
    if (AUTH._revalidateTimer) clearInterval(AUTH._revalidateTimer);
    AUTH._revalidateTimer = setInterval(() => AUTH._periodicRecheckTick(), AUTH.RECHECK_MS);
    if (!AUTH._visibilityBound) {
      AUTH._visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && S.user) {
          const last = S.user.lastVerified || 0;
          if (Date.now() - last > AUTH.RECHECK_MS) AUTH._periodicRecheckTick();
        }
      });
    }
  },

  async _periodicRecheckTick() {
    if (document.visibilityState === 'hidden') return;
    if (!S.online || S.forcedOffline || !S.user) return;

    if (!S.user.token) {
      try { localStorage.setItem('abhyas_notice',
        'Please sign in again — we needed to refresh your session.'); } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
      localStorage.removeItem(LS.USER);
      AUTH._bounce();
      return;
    }

    try {
      const { res } = await AUTH._checkSessionOnce(S.user);
      if (res.success) {
        const updated = AUTH._buildSession(S.user, res);
        _save(LS.USER, updated);
        S.user = updated;
        AUTH._updateSidebarCard(updated);
        if (updated.needsPayment) AUTH._notifyPaymentNeeded();
      } else if (res.sessionInvalid) {
        try { localStorage.setItem('abhyas_notice', 'You were signed out because this account was used on another device, or the session expired. Please sign in again.'); } catch (e) { window.warnCaught && window.warnCaught('js/core/auth.js', e); }
        localStorage.removeItem(LS.USER);
        AUTH._bounce();
      }
    } catch (e) { console.warn('[AUTH] periodic session recheck failed, will retry next interval:', e); }
  }
};