// js/admin/features/users.js — the student table + edit / view / bulk actions.
// MUST load AFTER: core.js (ADMIN, $, $$, esc, escAttrJs, badge, initials,
// relTime, fullTime, plural, statusLabel, copyText, MODAL, CONFIRM, BUSY,
// TOAST, FSTATE).
// MUST load AFTER: features/logs.js (paintSort, PAGINATION).

const USERS = {
  selected: new Set(), _lastIdx: null, _rows: [], _t: null,
  _sortKey: 'createdAt', _sortDir: -1,
  _overview: {}, _viewUser: '',

  debouncedFilter(){ clearTimeout(this._t); this._t = setTimeout(() => this.filter(), 250); },

  filterBy(status){
    const sel = $('u-filter');
    if (sel) sel.value = status;
    FSTATE.set('u-filter', status);
    /* Reset pagination — otherwise a metric click from page 3 leaves the
       student staring at an empty list. */
    ADMIN.state.uPage = 1;
    UI.nav('users');
    this.filter();
  },

  sort(key){
    if (this._sortKey === key) this._sortDir *= -1;
    else { this._sortKey = key; this._sortDir = key === 'createdAt' ? -1 : 1; }
    this.filter();
  },

  _visibleRows(){
    const searchEl = $('u-search');
    const filterEl = $('u-filter');
    const q = (searchEl && searchEl.value || '').toLowerCase();
    const f = (filterEl && filterEl.value) || 'all';
    const rows = (ADMIN.data.users || []).filter(u => {
      if (!u || !u.username) return false;
      const match = !q || (u.username || '').toLowerCase().includes(q) ||
                          (u.name || '').toLowerCase().includes(q) ||
                          (u.email || '').toLowerCase().includes(q) ||
                          String(u.mobile || '').includes(q);
      return match && (f === 'all' || u.status === f);
    });
    const k = this._sortKey, d = this._sortDir;
    return rows.sort((a, b) => {
      let av = a[k], bv = b[k];
      if (k === 'name') { av = a.name || a.username; bv = b.name || b.username; }
      if (k === 'createdAt') {
        av = new Date(av || 0).getTime();
        bv = new Date(bv || 0).getTime();
        return (av - bv) * d;
      }
      return String(av || '').localeCompare(String(bv || '')) * d;
    });
  },

  filter(){
    this.selected.clear();
    const all = $('u-chk-all'); if (all) { all.checked = false; all.indeterminate = false; }
    const filterEl = $('u-filter'), searchEl = $('u-search');
    FSTATE.set('u-filter', (filterEl && filterEl.value) || 'all');
    FSTATE.set('u-search', (searchEl && searchEl.value) || '');
    this._lastIdx = null;
    ADMIN.state.uPage = 1;
    this._rows = this._visibleRows();
    this.renderPage(this._rows);
    this.updateBulkBar();
  },
  clearFilters(){
    const searchEl = $('u-search'), filterEl = $('u-filter');
    if (searchEl) searchEl.value = '';
    if (filterEl) filterEl.value = 'all';
    FSTATE.set('u-search', '');
    FSTATE.set('u-filter', 'all');
    this.filter();
  },
  render(){
    const filterEl = $('u-filter'), searchEl = $('u-search');
    if (filterEl) filterEl.value = FSTATE.get('u-filter', 'all');
    if (searchEl) searchEl.value = FSTATE.get('u-search', '');
    this._rows = this._visibleRows();
    this.renderPage(this._rows);
    this.updateBulkBar();
  },

  renderPage(rows){
    paintSort('users-tbl', this._sortKey, this._sortDir);
    const trunc = $('u-trunc');
    if (trunc) trunc.innerHTML = ADMIN.data.usersTruncated
      ? '<div class="banner banner-warning"><i class="ph ph-warning"></i><span>Showing ' + ADMIN.data.users.length + ' of ' + ADMIN.data.usersTotalCount + ' students. Narrow the search to see the rest.</span></div>' : '';
    const count = $('u-result-count');
    if (count) count.textContent = rows.length === (ADMIN.data.users || []).length ? plural(rows.length, 'student') : plural(rows.length, 'match', 'matches');

    const per = ADMIN.state.uPerPage;
    const total = Math.ceil(rows.length / per) || 1;
    if (ADMIN.state.uPage > total) ADMIN.state.uPage = total;
    const page = rows.slice((ADMIN.state.uPage - 1) * per, ADMIN.state.uPage * per);
    const tb = $('users-body');
    if (!tb) return;

    if (!page.length) {
      tb.innerHTML = '<tr><td colspan="7">' + ((ADMIN.data.users || []).length
        ? '<div class="empty"><i class="ph ph-magnifying-glass"></i><div class="t">No students match</div><div class="d">Try a shorter search, or reset the status filter.</div>' +
          '<div class="a"><button type="button" class="btn btn-quiet" data-on-click="USERS.clearFilters()">Reset filters</button></div></div>'
        : '<div class="empty"><i class="ph ph-users-three"></i><div class="t">No students yet</div><div class="d">Accounts appear here as soon as someone signs up in the app.</div></div>')
        + '</td></tr>';
      const pg = $('u-pg'); if (pg) pg.innerHTML = '';
      return;
    }

    const canManage = ADMIN.can('users_manage');
    tb.innerHTML = page.map(u => {
      const st = u.status || 'trial';
      const un = escAttrJs(u.username);
      const canQuickVerify = canManage && (st === 'trial' || st === 'expired' || st === 'payment_pending') && !u.permanentAccess;
      return '<tr class="' + (this.selected.has(u.username) ? 'selected' : '') + '">' +
        '<td class="td-check"><input type="checkbox"' + (this.selected.has(u.username) ? ' checked' : '') +
          ' data-on-click="USERS.toggle(\'' + un + '\', event)" aria-label="Select ' + esc(u.username) + '"></td>' +
        '<td class="td-user"><button type="button" class="cell-user" data-on-click="USERS.view(\'' + un + '\')" style="text-align:left">' +
          '<span class="avatar">' + esc(initials(u.name || u.username)) + '</span>' +
          '<span style="min-width:0"><span class="nm truncate" style="display:block">' + esc(u.name || u.username) + '</span>' +
          '<span class="un truncate" style="display:block">' + esc(u.username) + '</span></span></button></td>' +
        '<td data-label="Contact"><div class="t-foot" style="color:var(--ink)">' + (esc(u.email) || '—') + '</div>' +
          '<div class="t-cap">' + (esc(u.mobile) || '—') + '</div></td>' +
        '<td data-label="Status">' + badge(st) + '</td>' +
        '<td data-label="Joined"><span title="' + esc(fullTime(u.createdAt)) + '">' + relTime(u.createdAt) + '</span></td>' +
        '<td data-label="Access" class="t-foot">' + esc(this.accessLabel(u)) + '</td>' +
        '<td class="td-actions"><div class="row-actions">' +
          (canQuickVerify ? '<button type="button" class="icon-btn sm verify-paid-btn" data-on-click="USERS.quickVerify(\'' + un + '\')" aria-label="Verify paid access for ' + esc(u.username) + '" title="Verify Paid"><i class="ph ph-check-circle"></i></button>' : '') +
          '<button type="button" class="icon-btn sm" data-on-click="USERS.view(\'' + un + '\')" aria-label="Open ' + esc(u.username) + '" title="Open"><i class="ph ph-arrow-right"></i></button>' +
          (canManage ? '<button type="button" class="icon-btn sm" data-on-click="USERS.edit(\'' + un + '\')" aria-label="Edit ' + esc(u.username) + '" title="Edit"><i class="ph ph-pencil-simple"></i></button>' : ADMIN.lockedBtn('users_manage', 'Edit')) +
          (canManage ? '<button type="button" class="icon-btn sm danger" data-on-click="USERS.del(\'' + un + '\')" aria-label="Delete ' + esc(u.username) + '" title="Delete"><i class="ph ph-trash"></i></button>' : ADMIN.lockedBtn('users_manage', 'Delete')) +
        '</div></td></tr>';
    }).join('');
    PAGINATION.render('u-pg', ADMIN.state.uPage, total, 'USERS.goPage', rows.length);
  },
  goPage(p){ ADMIN.state.uPage = p; this.renderPage(this._rows); UI.scrollTop(); },

  /* The bug: the old version short-circuited on `!permanentAccess` before
     checking `accessType === 'yearly'`, so an active yearly user showed
     "None". Order matters — check accessType first, then permanentAccess,
     then status. */
  accessLabel(u){
    if (!u) return 'None';
    if (u.accessType === 'yearly') {
      if (!u.accessExpiresAt) return 'One year';
      const exp = new Date(u.accessExpiresAt).getTime();
      const when = new Date(u.accessExpiresAt).toLocaleDateString();
      return exp < Date.now() ? 'Until ' + when + ' (expired)' : 'Until ' + when;
    }
    if (u.permanentAccess) return 'Permanent';
    if (u.status === 'trial') return 'Free trial';
    if (u.status === 'active') return 'Active';
    if (u.status === 'payment_pending') return 'Awaiting payment';
    return 'None';
  },

  toggle(username, event){
    if (event && event.shiftKey && this._lastIdx !== null) {
      const idx = this._rows.findIndex(r => r.username === username);
      if (idx !== -1) {
        const [lo, hi] = [Math.min(idx, this._lastIdx), Math.max(idx, this._lastIdx)];
        const adding = !this.selected.has(username);
        for (let i = lo; i <= hi; i++) adding ? this.selected.add(this._rows[i].username) : this.selected.delete(this._rows[i].username);
      }
    } else {
      if (this.selected.has(username)) this.selected.delete(username);
      else this.selected.add(username);
    }
    this._lastIdx = this._rows.findIndex(r => r.username === username);
    this.renderPage(this._rows);
    this.updateBulkBar();
  },
  toggleAll(){
    const cb = $('u-chk-all');
    const on = cb && cb.checked;
    this._rows.forEach(u => on ? this.selected.add(u.username) : this.selected.delete(u.username));
    this.renderPage(this._rows);
    this.updateBulkBar();
  },
  updateBulkBar(){
    const n = this.selected.size;
    const cnt = $('u-bulk-count'); if (cnt) cnt.textContent = plural(n, 'student') + ' selected';
    const bar = $('u-bulk'); if (bar) bar.classList.toggle('show', n > 0);
    const all = $('u-chk-all');
    if (all) { all.checked = n > 0 && n === this._rows.length; all.indeterminate = n > 0 && n < this._rows.length; }
  },
  clearSelection(){
    this.selected.clear();
    this.renderPage(this._rows);
    this.updateBulkBar();
  },

  async bulkGrantAccess(duration){
    if (!this.selected.size) return;
    const ok = await CONFIRM.ask({
      title:'Grant access',
      body:'Give <b>' + (duration === 'year' ? 'one year' : 'permanent') + '</b> access to <b>' + plural(this.selected.size, 'student') + '</b>?',
      confirmText:'Grant access'
    });
    if (!ok) return;
    const usernames = [...this.selected];
    BUSY.start();
    try {
      const res = await ADMIN.post('adminGrantAccessBatch', { usernames: JSON.stringify(usernames), duration });
      if (!res.success) throw new Error(res.error || 'That did not work.');
      const results = Array.isArray(res.results) ? res.results : [];
      const good = results.filter(r => r && r.success).length;
      const bad  = results.length - good;
      TOAST.show(good + ' granted' + (bad ? ', ' + bad + ' failed' : ''), bad ? 'warning' : 'success');
    } catch(e){ TOAST.show(e.message, 'error'); }
    BUSY.stop();
    this.selected.clear();
    ADMIN.refresh(['stats','users']);
  },
  async bulkVerifyPaid(duration){
    if (!this.selected.size) return;
    const dur = duration === 'year' ? 'year' : 'permanent';
    const usernames = [...this.selected];
    const pendingSet = new Set(
      (ADMIN.data.payments || []).filter(p => p && p.status === 'pending').map(p => p.username)
    );
    const withPay = usernames.filter(u => pendingSet.has(u));
    const withoutPay = usernames.filter(u => !pendingSet.has(u));
    const ok = await CONFIRM.ask({
      title: 'Verify Paid access',
      body: 'Grant <b>' + (dur === 'year' ? '1-year' : 'permanent') + ' Paid Verified (Unlimited)</b> access to <b>' +
        plural(usernames.length, 'student') + '</b>' +
        (withPay.length ? ' (verifies ' + plural(withPay.length, 'pending transfer') + ')' : '') + '?',
      confirmText: 'Verify Paid'
    });
    if (!ok) return;
    BUSY.start();
    let good = 0, bad = 0;
    try {
      if (withPay.length) {
        const payRes = await ADMIN.post('adminReviewPaymentsBatch', {
          usernames: JSON.stringify(withPay),
          status: 'verified',
          rejectionReason: ''
        });
        if (payRes && payRes.success && Array.isArray(payRes.results)) {
          good += payRes.results.filter(r => r && r.success).length;
          bad += payRes.results.filter(r => !r || !r.success).length;
        } else if (payRes && payRes.success) {
          good += withPay.length;
        } else {
          bad += withPay.length;
        }
        if (dur === 'year') {
          await ADMIN.post('adminGrantAccessBatch', { usernames: JSON.stringify(withPay), duration: 'year' }).catch(() => null);
        }
      }
      if (withoutPay.length) {
        const grRes = await ADMIN.post('adminGrantAccessBatch', { usernames: JSON.stringify(withoutPay), duration: dur });
        if (grRes && grRes.success && Array.isArray(grRes.results)) {
          good += grRes.results.filter(r => r && r.success).length;
          bad += grRes.results.filter(r => !r || !r.success).length;
        } else if (grRes && grRes.success) {
          good += withoutPay.length;
        } else {
          bad += withoutPay.length;
        }
      }
      TOAST.show(good + ' verified paid' + (bad ? ', ' + bad + ' failed' : ''), bad ? 'warning' : 'success');
    } catch (e) { TOAST.show(e.message || 'Bulk verification failed.', 'error'); }
    BUSY.stop();
    this.selected.clear();
    this.updateBulkBar();
    ADMIN.refresh(['stats', 'users', 'payments']);
  },
  async bulkExtendTrial(days){
    if (!this.selected.size) return;
    const addDays = Math.max(1, Math.round(Number(days) || 7));
    const usernames = [...this.selected];
    const ok = await CONFIRM.ask({
      title: 'Extend trial (+' + addDays + 'd)',
      body: 'Extend free trial access by <b>+' + addDays + ' days</b> for <b>' + plural(usernames.length, 'student') + '</b>?',
      confirmText: 'Extend +' + addDays + 'd'
    });
    if (!ok) return;
    BUSY.start();
    const now = Date.now();
    let good = 0, bad = 0;
    try {
      for (let i = 0; i < usernames.length; i += 5) {
        const chunk = usernames.slice(i, i + 5);
        await Promise.all(chunk.map(async un => {
          const u = (ADMIN.data.users || []).find(x => x.username === un) || { username: un };
          const curExp = u.trialExpiresAt ? new Date(u.trialExpiresAt).getTime() : 0;
          const base = Math.max(now, isFinite(curExp) ? curExp : 0);
          const nextIso = new Date(base + addDays * 86400000).toISOString();
          const res = await ADMIN.post('adminUpdateUser', {
            username: un,
            name: u.name || '',
            email: u.email || '',
            mobile: u.mobile || '',
            status: 'trial',
            permanentAccess: false,
            trialExpiresAt: nextIso,
            extendTrialDays: addDays
          });
          if (res && res.success) {
            good++;
            u.status = 'trial';
            u.permanentAccess = false;
            u.trialExpiresAt = nextIso;
          } else {
            bad++;
          }
        }));
      }
      TOAST.show('Trial extended +' + addDays + 'd for ' + good + (bad ? ', ' + bad + ' failed' : ''), bad ? 'warning' : 'success');
    } catch (e) { TOAST.show(e.message || 'Could not extend trials.', 'error'); }
    BUSY.stop();
    this.selected.clear();
    this.updateBulkBar();
    ADMIN.refresh(['stats', 'users']);
  },
  async bulkDelete(){
    if (!this.selected.size) return;
    const ok = await CONFIRM.ask({
      title:'Delete students',
      body:'Permanently delete <b>' + plural(this.selected.size, 'account') + '</b>. This removes their progress, payments, weekly attempts, written submissions and backups. There is no undo.',
      confirmText:'Delete ' + this.selected.size, tone:'danger', requireType:'DELETE'
    });
    if (!ok) return;
    const usernames = [...this.selected];
    BUSY.start();
    try {
      const res = await ADMIN.post('adminDeleteUsersBatch', { usernames: JSON.stringify(usernames) });
      if (!res.success) throw new Error(res.error || 'That did not work.');
      const results = Array.isArray(res.results) ? res.results : [];
      const good = results.filter(r => r && r.success).length;
      const bad  = results.length - good;
      TOAST.show(plural(good, 'account') + ' deleted' + (bad ? ', ' + bad + ' failed' : ''), bad ? 'warning' : 'success');
    } catch(e){ TOAST.show(e.message, 'error'); }
    BUSY.stop();
    this.selected.clear();
    ADMIN.refresh(['stats','users','payments']);
  },

  exportCohortCSV(){
    const rows = this._visibleRows();
    if (!rows.length) return TOAST.show('No students match the current filter', 'warning');
    const data = rows.map(u => [
      u.username, u.name || '', u.email || '', u.mobile || '',
      u.status || '', this.accessLabel(u),
      u.createdAt ? new Date(u.createdAt).toISOString() : '',
      u.trialExpiresAt ? new Date(u.trialExpiresAt).toISOString() : '',
      u.permanentAccess ? 'yes' : 'no'
    ]);
    const tag = (($('u-filter') || {}).value || 'all').replace(/[^a-z0-9_-]/gi, '');
    ADMIN.downloadCSV(ADMIN.toCSV(
      ['Username','Name','Email','Mobile','Status','Access','Joined','Trial ends','Permanent'],
      data
    ), 'students_cohort_' + tag + '_' + localISODate(new Date()) + '.csv');
    TOAST.show('Exported ' + plural(rows.length, 'student'), 'success');
  },

  view(username){
    const u = (ADMIN.data.users || []).find(x => x.username === username);
    if (!u) return;
    const bd = $('bd-user'), tt = $('tt-user');
    if (!bd || !tt) return;
    const un = escAttrJs(u.username);
    const pay = (ADMIN.data.payments || []).find(p => p.username === username);
    const canManage = ADMIN.can('users_manage');
    const isAdmin = (ADMIN.data.admins || []).some(a => a.username.toLowerCase() === username.toLowerCase());

    const isPaid = !!(u.permanentAccess || u.status === 'active');
    const scopeBanner = isPaid
      ? '<div class="banner banner-success mb4"><i class="ph ph-check-circle"></i><span><b>Paid Verified (Unlimited)</b> — Full access to all chapters, weekly &amp; 100-mark written exams, solved Q&amp;As, offline packs, and full 60-day sprint.</span></div>'
      : (u.status === 'trial'
          ? '<div class="banner banner-warning mb4"><i class="ph ph-hourglass-medium"></i><span><b>Trial (Limited)</b> — 30 MCQs/day · 2 sets per chapter · 2 study PDFs · Sprint Days 1–3 · Mock cap 10Q · No weekly/written exams. Verify payment or grant access below to unlock unlimited access.</span></div>'
          : '<div class="banner banner-danger mb4"><i class="ph ph-lock-simple"></i><span><b>Access locked (' + esc(statusLabel(u.status || 'expired')) + ')</b> — Verify payment or grant permanent/1-year access below to restore full study access.</span></div>');

    tt.textContent = u.name || u.username;
    bd.innerHTML =
      '<div class="flex center g3 mb4">' +
        '<span class="avatar lg">' + esc(initials(u.name || u.username)) + '</span>' +
        '<div><div class="t-t3">' + esc(u.name || u.username) + '</div>' +
        '<div class="t-cap mono">' + esc(u.username) +
        '<button type="button" class="copy-btn" data-on-click="copyText(\'' + un + '\',\'Username copied\')" aria-label="Copy username"><i class="ph ph-copy"></i></button></div></div>' +
        '<span style="margin-left:auto">' + badge(u.status || 'trial') + '</span>' +
      '</div>' +
      scopeBanner +
      (isAdmin ? '<div class="banner banner-info"><i class="ph ph-shield-check"></i><span>This person is also an admin.</span></div>' : '') +
      '<dl class="dl mb4">' +
        '<div><dt>Email</dt><dd>' + (esc(u.email) || '—') + '</dd></div>' +
        '<div><dt>Mobile</dt><dd>' + (esc(u.mobile) || '—') + '</dd></div>' +
        '<div><dt>Access</dt><dd>' + esc(this.accessLabel(u)) + '</dd></div>' +
        '<div><dt>Email confirmed</dt><dd>' + (u.emailVerified ? 'Yes' : 'Not yet') + '</dd></div>' +
        '<div><dt>Joined</dt><dd>' + esc(fullTime(u.createdAt)) + '</dd></div>' +
        '<div><dt>Trial ends</dt><dd>' + esc(fullTime(u.trialExpiresAt)) + '</dd></div>' +
      '</dl>' +
      '<div id="user360" class="mb4"><div class="skeleton sk-80"></div><div class="skeleton sk-60"></div></div>' +
      (pay
        ? '<h4 class="t-cap mb2">Payment</h4><div class="panel" style="margin:0 0 var(--sp-4);background:var(--bg-grouped);border:none">' +
          '<dl class="dl"><div><dt>Transaction ID</dt><dd class="mono">' + esc(pay.txId || '') + '</dd></div>' +
          '<div><dt>Status</dt><dd>' + badge(pay.status) + '</dd></div>' +
          (pay.remarks ? '<div><dt>Remarks</dt><dd>' + esc(pay.remarks) + '</dd></div>' : '') + '</dl>' +
          (pay.screenshotUrl && pay.screenshotUrl.startsWith('http')
            ? '<button type="button" class="btn btn-secondary btn-sm mt3" data-on-click="ADMIN.downloadScreenshot(\'' + escAttrJs(pay.screenshotUrl) + '\',\'' + un + '_payment.png\')"><i class="ph ph-download-simple"></i> Download screenshot</button>' : '') +
          '</div>'
        : '<p class="t-foot mb4">No payment on record.</p>') +
      (canManage
        ? '<h4 class="t-cap mb2">Grant access</h4><div class="flex g2 mb4 wrap">' +
          '<button type="button" class="btn btn-primary grow" data-on-click="USERS.grantAccess(\'' + un + '\',\'permanent\')"><i class="ph ph-infinity"></i> Permanent</button>' +
          '<button type="button" class="btn btn-secondary grow" data-on-click="USERS.grantAccess(\'' + un + '\',\'year\')"><i class="ph ph-calendar"></i> One year</button></div>'
        : '') +
      '<div class="flex g2 wrap">' +
        (canManage ? '<button type="button" class="btn btn-secondary" data-on-click="USERS.edit(\'' + un + '\')"><i class="ph ph-pencil-simple"></i> Edit details</button>' : ADMIN.lockedBtn('users_manage', 'Edit details', 'btn')) +
        (canManage ? '<button type="button" class="btn btn-danger" data-on-click="USERS.del(\'' + un + '\')"><i class="ph ph-trash"></i> Delete student</button>' : ADMIN.lockedBtn('users_manage', 'Delete student', 'btn')) +
        '<button type="button" class="btn btn-quiet" style="margin-left:auto" data-on-click="MODAL.close(\'user\')">Close</button>' +
      '</div>';
    MODAL.open('user');
    this._viewUser = username;
    if (this._overview[username] && this._overview[username].data) this._paintOverview(username);
    else this.loadOverview(username);
  },

  /* ── Student 360 ─────────────────────────────────────────────────────
     The drawer already has account and payment data. This adds the missing
     study context (last active, accuracy, weak chapters, reports, written
     submissions) and turns it into an at-risk signal. It is optional: if the
     backend does not have adminGetStudentOverview yet, the account drawer
     still works and says so. */
  async loadOverview(username) {
    if (!username) return;
    const hit = this._overview[username];
    if (hit && (hit.pending || Date.now() - hit.at < 120000)) return;
    this._overview[username] = { at: Date.now(), pending: true };
    try {
      const res = await ADMIN.post('adminGetStudentOverview', { targetUsername: username });
      let data;
      if (res && res.success) {
        data = res;
      } else {
        const msg = String((res && res.error) || '');
        data = { error: /unknown action|unsupported|not implemented|invalid action/i.test(msg)
          ? 'Study activity is not available on this backend yet.'
          : (msg || 'Study activity could not be loaded.') };
      }
      this._overview[username] = { at: Date.now(), data: data };
    } catch (e) {
      this._overview[username] = { at: Date.now(), data: { error: e.message || 'Study activity could not be loaded.' } };
    }
    if (this._viewUser === username) this._paintOverview(username);
  },

  _daysAgo(ts) {
    const n = Number(new Date(ts).getTime());
    if (!n || !isFinite(n)) return null;
    return Math.max(0, Math.floor((Date.now() - n) / 86400000));
  },

  _atRisk(u, data) {
    const s = (data && data.study) || {};
    const reasons = [];
    let level = 'ok';
    const add = (text, high) => { reasons.push(text); if (high) level = 'high'; else if (level !== 'high') level = 'watch'; };
    const lastDays = this._daysAgo(s.lastActiveAt);
    if (lastDays != null && lastDays >= 14) add('No practice for ' + lastDays + ' days', true);
    else if (lastDays != null && lastDays >= 7) add('No practice for ' + lastDays + ' days', false);
    if (u && u.status === 'expired') add('Trial expired without payment', true);
    if (u && u.status === 'payment_pending') add('Payment is still waiting', false);
    if (u && u.status === 'trial' && u.trialExpiresAt) {
      const left = new Date(u.trialExpiresAt).getTime() - Date.now();
      if (left > 0 && left < 3 * 86400000) add('Trial ends in ' + Math.max(1, Math.ceil(left / 86400000)) + ' day(s)', false);
    }
    if (s.questionsAnswered === 0) add('Has not answered a question yet', true);
    if (Number(s.questionsAnswered) >= 20 && Number(s.accuracy) < 40) add('Accuracy is below 40%', false);
    if (data && data.risk && Array.isArray(data.risk.reasons)) {
      data.risk.reasons.forEach(r => { if (r && !reasons.includes(String(r))) add(String(r), data.risk.level === 'high'); });
    }
    return { level: reasons.length ? level : 'ok', reasons: reasons };
  },

  _overviewHtml(u, data) {
    if (!data || data.error) {
      return '<div class="banner banner-info"><i class="ph ph-info"></i><span>' +
        esc((data && data.error) || 'Study activity is not available yet.') +
        ' Account and payment details below are current.</span></div>';
    }
    const s = data.study || {};
    const r = data.reports || {};
    const sub = data.submissions || {};
    const risk = this._atRisk(u, data);
    const tone = risk.level === 'high' ? 'danger' : risk.level === 'watch' ? 'warning' : 'accent';
    const icon = risk.level === 'high' ? 'ph-warning-circle' : risk.level === 'watch' ? 'ph-warning' : 'ph-check-circle';
    const num = v => (v == null || v === '' ? '—' : v);
    const pct = v => (v == null || v === '' ? '—' : v + '%');
    const last = s.lastActiveAt ? relTime(s.lastActiveAt) : 'Never';
    const weak = Array.isArray(s.weakChapters) ? s.weakChapters.slice(0, 4) : [];
    const recentReports = Array.isArray(r.recent) ? r.recent.slice(0, 3) : [];
    const metric = (v, l) => '<div class="metric"><div class="v">' + esc(String(v)) + '</div><div class="l">' + esc(l) + '</div></div>';
    return (
      '<div class="banner banner-' + tone + '" style="align-items:flex-start">' +
        '<i class="ph ' + icon + '"></i>' +
        '<div style="flex:1;min-width:0"><b>' +
          (risk.level === 'ok' ? 'Looks healthy' : risk.level === 'high' ? 'At risk — needs follow-up' : 'Watch this student') +
        '</b>' +
        (risk.reasons.length ? '<div class="t-foot" style="margin-top:2px;color:var(--ink-2)">' + esc(risk.reasons.join(' \u00b7 ')) + '</div>' : '') +
        '</div>' +
        '<button class="btn btn-sm btn-quiet" type="button" data-on-click="USERS.copyOverview(\'' + escAttrJs(u.username) + '\')">' +
          '<i class="ph ph-copy"></i> Copy summary</button>' +
      '</div>' +
      '<div class="metrics mb4" style="margin-top:var(--sp-3)">' +
        metric(num(s.questionsAnswered), 'Questions answered') +
        metric(pct(s.accuracy), 'Accuracy') +
        metric(num(s.streakDays), 'Day streak') +
        metric(last, 'Last active') +
      '</div>' +
      '<div class="t-foot mb4" style="color:var(--ink-2);display:flex;flex-wrap:wrap;gap:var(--sp-3)">' +
        '<span><i class="ph ph-clock"></i> ' + esc(num(s.minutes ? s.minutes + ' min studied' : 'No study time recorded')) + '</span>' +
        '<span><i class="ph ph-note-pencil"></i> ' + esc(num(s.mockPapers) + ' mock paper' + (Number(s.mockPapers) === 1 ? '' : 's')) + '</span>' +
        '<span><i class="ph ph-flag"></i> ' + esc(String(r.open || 0)) + ' open report' + (Number(r.open) === 1 ? '' : 's') + '</span>' +
        '<span><i class="ph ph-file-text"></i> ' + esc(String(sub.pending || 0)) + ' written answer' + (Number(sub.pending) === 1 ? '' : 's') + ' to grade</span>' +
      '</div>' +
      (weak.length
        ? '<h4 class="t-cap mb2">Weakest chapters</h4><div class="panel" style="margin:0 0 var(--sp-4);background:var(--bg-grouped);border:none">' +
            weak.map(c => '<div class="row" style="padding:var(--sp-2) 0;border-top:1px solid var(--sep)">' +
              '<div class="row-main"><div class="t-foot" style="color:var(--ink);font-weight:600">' + esc(c.name || c.chapter || 'Chapter') + '</div>' +
              '<div class="t-cap">' + esc(String(c.attempted || c.answered || 0)) + ' answered</div></div>' +
              '<span class="ctag ' + (Number(c.accuracy) < 50 ? 'tr' : 'ta') + '">' + esc(pct(c.accuracy)) + '</span></div>').join('') +
          '</div>'
        : '') +
      (recentReports.length
        ? '<h4 class="t-cap mb2">Recent reports</h4><div class="panel" style="margin:0 0 var(--sp-4);background:var(--bg-grouped);border:none">' +
            recentReports.map(x => '<div class="row" style="padding:var(--sp-2) 0;border-top:1px solid var(--sep)">' +
              '<div class="row-main"><div class="t-foot" style="color:var(--ink);line-height:1.45">' + esc(String(x.questionSnapshot || x.note || 'Reported question').slice(0, 120)) + '</div>' +
              '<div class="t-cap">' + esc(String(x.reason || 'reported')) + ' \u00b7 ' + esc(relTime(x.reportedAt || Date.now())) + '</div></div>' +
              '<span class="badge st-' + esc(x.status || 'open') + '">' + esc(statusLabel(x.status || 'open')) + '</span></div>').join('') +
          '</div>'
        : '')
    );
  },

  _paintOverview(username) {
    const box = document.getElementById('user360');
    if (!box) return;
    const u = (ADMIN.data.users || []).find(x => x.username === username);
    const data = (this._overview[username] || {}).data;
    box.innerHTML = this._overviewHtml(u, data);
  },

  copyOverview(username) {
    const u = (ADMIN.data.users || []).find(x => x.username === username);
    const data = (this._overview[username] || {}).data || {};
    const s = data.study || {};
    const risk = this._atRisk(u, data);
    const lines = [
      (u && (u.name || u.username)) || username,
      'Status: ' + ((u && u.status) || 'unknown'),
      'Access: ' + (u ? this.accessLabel(u) : '—'),
      'Questions answered: ' + (s.questionsAnswered == null ? '—' : s.questionsAnswered),
      'Accuracy: ' + (s.accuracy == null ? '—' : s.accuracy + '%'),
      'Last active: ' + (s.lastActiveAt ? relTime(s.lastActiveAt) : 'not recorded'),
      'Risk: ' + (risk.reasons.length ? risk.reasons.join('; ') : 'none')
    ];
    if (typeof copyText === 'function') copyText(lines.join('\n'), 'Student summary copied');
  },

  edit(username){
    const u = (ADMIN.data.users || []).find(x => x.username === username);
    if (!u) return;
    const bd = $('bd-user'), tt = $('tt-user');
    if (!bd || !tt) return;
    const un = escAttrJs(username);
    tt.textContent = 'Edit ' + username;
    bd.innerHTML =
      '<div class="field-row">' +
        '<div class="field"><label for="edit-name">Full name</label><input class="input" type="text" id="edit-name" value="' + esc(u.name || '') + '"></div>' +
        '<div class="field"><label for="edit-mobile">Mobile</label><input class="input" type="tel" inputmode="tel" id="edit-mobile" value="' + esc(u.mobile || '') + '" placeholder="98XXXXXXXX"></div>' +
      '</div>' +
      '<div class="field"><label for="edit-email">Email</label><input class="input" type="email" inputmode="email" id="edit-email" value="' + esc(u.email || '') + '" placeholder="student@example.com"></div>' +
      '<div class="field"><label for="edit-status">Status</label><select class="select" id="edit-status">' +
        ['trial','active','expired','payment_pending','rejected'].map(s =>
          '<option value="' + s + '"' + (u.status === s ? ' selected' : '') + '>' + statusLabel(s) + '</option>').join('') +
      '</select></div>' +
      '<label class="perm-row mb4" style="min-height:36px"><input type="checkbox" id="edit-permanent"' + (u.permanentAccess ? ' checked' : '') + '><span>Permanent access</span></label>' +
      '<div class="field"><label for="edit-password">Reset password</label>' +
        '<input class="input" type="text" id="edit-password" placeholder="Leave blank to keep the current one" autocomplete="off">' +
        '<span class="field-hint">Share the new password with them yourself — they are not notified.</span></div>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="USERS.view(\'' + un + '\')">Cancel</button>' +
      '<button type="button" class="btn btn-primary" style="flex:1" id="edit-save" data-on-click="USERS.saveEdit(\'' + un + '\')">Save changes</button></div>';
    MODAL.open('user');
  },

  async saveEdit(username){
    const btn = $('edit-save');
    if (btn) btn.classList.add('loading');
    /* Omit the password field entirely when blank — sending `''` invites the
       backend to hash empty and lock the student out. */
    const pw = (($('edit-password') || {}).value || '');
    const payload = {
      username,
      name: (($('edit-name') || {}).value || '').trim(),
      email: (($('edit-email') || {}).value || '').trim(),
      mobile: (($('edit-mobile') || {}).value || '').trim(),
      status: (($('edit-status') || {}).value) || 'trial',
      permanentAccess: !!($('edit-permanent') && $('edit-permanent').checked)
    };
    if (pw) payload.password = pw;
    try {
      const res = await ADMIN.post('adminUpdateUser', payload);
      if (!res.success) throw new Error(res.error);
      TOAST.show('Changes saved', 'success');
      MODAL.close('user');
      ADMIN.refresh(['stats','users']);
    } catch(e){ TOAST.show(e.message, 'error'); }
    if (btn) btn.classList.remove('loading');
  },

  quickVerify(username){
    const u = (ADMIN.data.users || []).find(x => x.username === username);
    if (!u) return;
    const un = escAttrJs(username);
    const pay = (ADMIN.data.payments || []).find(p => p.username === username);
    const st = u.status || 'trial';
    MODAL.sheet('Verify Paid Access — ' + (u.name || u.username),
      '<div class="flex center g3 mb4">' +
        '<span class="avatar lg">' + esc(initials(u.name || u.username)) + '</span>' +
        '<div><div class="t-t3">' + esc(u.name || u.username) + '</div>' +
        '<div class="t-cap mono">' + esc(u.username) + '</div></div>' +
        '<span style="margin-left:auto">' + badge(st) + '</span>' +
      '</div>' +
      '<div class="banner banner-info mb3"><i class="ph ph-sparkle"></i><span>Upgrades <b>' + esc(statusLabel(st)) + '</b> to <b>Paid Verified (Unlimited)</b> — unlocks every chapter, weekly &amp; 100-mark written exams, solved Q&amp;As, offline packs, and full 60-day sprint.</span></div>' +
      (pay
        ? '<div class="panel" style="margin:0 0 var(--sp-4);background:var(--bg-grouped);border:none">' +
            '<dl class="dl">' +
              '<div><dt>Payment TX</dt><dd class="mono">' + (esc(pay.txId) || '—') + '</dd></div>' +
              '<div><dt>Payment status</dt><dd>' + badge(pay.status || 'pending') + '</dd></div>' +
              (pay.remarks ? '<div><dt>Remarks</dt><dd>' + esc(pay.remarks) + '</dd></div>' : '') +
            '</dl>' +
            (pay.screenshotUrl && pay.screenshotUrl.startsWith('http')
              ? '<button type="button" class="btn btn-secondary btn-sm mt3" data-on-click="ADMIN.downloadScreenshot(\'' + escAttrJs(pay.screenshotUrl) + '\',\'' + un + '_payment.png\')"><i class="ph ph-download-simple"></i> Download screenshot</button>'
              : '') +
          '</div>'
        : '<p class="t-foot mb4">No payment transfer on record — verifying now grants Paid Verified (Unlimited) access directly.</p>') +
      '<div class="flex g2 wrap mt4">' +
        '<button type="button" class="btn btn-quiet" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
        '<button type="button" class="btn btn-secondary" id="qv-year" style="flex:1" data-on-click="USERS._confirmQuickVerify(\'' + un + '\',\'year\')"><i class="ph ph-calendar"></i> One Year (Paid)</button>' +
        '<button type="button" class="btn btn-primary" id="qv-perm" style="flex:1" data-on-click="USERS._confirmQuickVerify(\'' + un + '\',\'permanent\')"><i class="ph ph-infinity"></i> Permanent (Paid)</button>' +
      '</div>');
  },

  async _confirmQuickVerify(username, duration){
    const dur = duration === 'year' ? 'year' : 'permanent';
    const bPerm = $('qv-perm'), bYear = $('qv-year');
    if (bPerm) bPerm.disabled = true;
    if (bYear) bYear.disabled = true;
    const pendingPay = (ADMIN.data.payments || []).find(p => p.username === username && p.status === 'pending');
    BUSY.start();
    try {
      if (pendingPay) {
        const rev = await ADMIN.post('adminReviewPayment', { username, status: 'verified', rejectionReason: '' });
        if (!rev || !rev.success) throw new Error((rev && rev.error) || 'Could not verify payment.');
        if (dur === 'year') {
          const gr = await ADMIN.post('adminGrantAccess', { username, duration: 'year' });
          if (!gr || !gr.success) throw new Error((gr && gr.error) || 'Payment verified, but one-year access could not be granted.');
        }
      } else {
        const gr = await ADMIN.post('adminGrantAccess', { username, duration: dur });
        if (!gr || !gr.success) throw new Error((gr && gr.error) || 'Could not grant paid access.');
      }
      MODAL.close('sheet');
      MODAL.close('user');
      TOAST.show(username + ' verified — ' + (dur === 'year' ? '1-year' : 'permanent') + ' paid access active', 'success');
      ADMIN.refresh(['stats', 'users', 'payments']);
    } catch (e) {
      if (bPerm) bPerm.disabled = false;
      if (bYear) bYear.disabled = false;
      TOAST.show(e.message, 'error');
    }
    BUSY.stop();
  },

  async grantAccess(username, duration){
    const ok = await CONFIRM.ask({
      title:'Grant access',
      body:'Give <b>' + (duration === 'year' ? 'one year' : 'permanent') + '</b> access to <b>' + esc(username) + '</b>?',
      confirmText:'Grant access'
    });
    if (!ok) return;
    BUSY.start();
    try {
      const res = await ADMIN.post('adminGrantAccess', { username, duration });
      if (!res.success) throw new Error(res.error);
      TOAST.show('Access granted to ' + username, 'success');
      MODAL.close('user');
      ADMIN.refresh(['stats','users']);
    } catch(e){ TOAST.show(e.message, 'error'); }
    BUSY.stop();
  },

  async del(username){
    const ok = await CONFIRM.ask({
      title:'Delete student',
      body:'Delete <b>' + esc(username) + '</b> and everything attached to the account — progress, payment record, weekly attempts and written submissions. There is no undo.',
      confirmText:'Delete student', tone:'danger', requireType:'DELETE'
    });
    if (!ok) return;
    BUSY.start();
    try {
      const res = await ADMIN.post('adminDeleteUser', { username });
      if (!res.success) throw new Error(res.error);
      TOAST.show(username + ' deleted', 'success');
      MODAL.close('user');
      ADMIN.refresh(['stats','users','payments']);
    } catch(e){ TOAST.show(e.message, 'error'); }
    BUSY.stop();
  }
};

window.USERS = USERS;