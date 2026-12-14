// js/core/access.js — the ONE place a login response becomes an access level.

function computeAccessLevel(res, user) {
  user = user || res.user || {};
  return {
    level: res.permanentAccess || user.status === 'active' ? 'permanent'
         : res.isTrial ? 'trial'
         : res.needsPayment && user.status === 'payment_pending' ? 'pending_review'
         : res.needsPayment ? 'expired'
         : 'unknown',
    trialExpiresAt: res.trialExpiresAt || user.trialExpiresAt,
    permanent: !!(res.permanentAccess || user.status === 'active'),
    accessType: res.accessType || user.accessType || 'permanent',
    accessExpiresAt: res.accessExpiresAt || user.accessExpiresAt || ''
  };
}

/* Trial vs Paid enforcement gate.
   Only restricts users explicitly on the free trial (`access.level === 'trial'`,
   or missing access level with `user.status === 'trial'`). Admin-verified paid
   users (`permanent` / `active`) get unlimited access. */
window.ACCESS_GATE = {
  DAILY_MCQ_LIMIT: 30,
  FREE_SETS_PER_CHAPTER: 2,
  FREE_STUDY_PDFS: 2,
  FULL_PAPER_Q_CAP: 10,
  SPRINT_MAX_DAY: 3,
  LS_USAGE: 'abhyas_trial_usage_v1',

  _today(){
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  },

  _user(){
    try { return (typeof S !== 'undefined' && S && S.user) ? S.user : null; } catch (e) { return null; }
  },

  status(){
    const u = this._user();
    if (!u) return 'unknown';
    const lvl = u.access && u.access.level;
    if (lvl) return String(lvl);
    if (u.permanentAccess || u.status === 'active') return 'permanent';
    if (u.status === 'trial') return 'trial';
    if (u.status === 'payment_pending') return 'pending_review';
    if (u.status === 'expired') return 'expired';
    return 'unknown';
  },

  isTrial(){
    return this.status() === 'trial';
  },

  isPaid(){
    return this.status() === 'permanent';
  },

  usage(){
    const today = this._today();
    const blank = { date: today, mcqCount: 0, studyDocIds: [] };
    try {
      const raw = localStorage.getItem(this.LS_USAGE);
      if (!raw) return blank;
      const d = JSON.parse(raw);
      if (!d || typeof d !== 'object') return blank;
      const docs = Array.isArray(d.studyDocIds) ? d.studyDocIds.slice(0, 50) : [];
      if (d.date !== today) return { date: today, mcqCount: 0, studyDocIds: docs };
      return { date: today, mcqCount: Math.max(0, Number(d.mcqCount) || 0), studyDocIds: docs };
    } catch (e) {
      return blank;
    }
  },

  _saveUsage(u){
    try { localStorage.setItem(this.LS_USAGE, JSON.stringify(u)); } catch (e) { /* storage optional */ }
  },

  remainingMcq(){
    if (!this.isTrial()) return Infinity;
    return Math.max(0, this.DAILY_MCQ_LIMIT - this.usage().mcqCount);
  },

  recordMcq(n){
    const add = Math.max(0, Number(n) || 0);
    if (!add || !this.isTrial()) return;
    const u = this.usage();
    u.mcqCount += add;
    this._saveUsage(u);
    try { if (typeof HOME !== 'undefined' && HOME.renderQuotaBar) HOME.renderQuotaBar(); } catch (e) { /* ignore */ }
  },

  canOpenChapterSet(lv, idx){
    if (!this.isTrial()) return true;
    return Number(idx) < this.FREE_SETS_PER_CHAPTER;
  },

  canOpenStudyDoc(id){
    if (!this.isTrial()) return true;
    const docs = this.usage().studyDocIds;
    if (id && docs.indexOf(String(id)) !== -1) return true;
    return docs.length < this.FREE_STUDY_PDFS;
  },

  recordStudyOpen(id){
    if (!id || !this.isTrial()) return;
    const sid = String(id);
    const u = this.usage();
    if (u.studyDocIds.indexOf(sid) === -1) {
      u.studyDocIds.push(sid);
      this._saveUsage(u);
      try { if (typeof HOME !== 'undefined' && HOME.renderQuotaBar) HOME.renderQuotaBar(); } catch (e) { /* ignore */ }
    }
  },

  canDownloadOffline(){
    return !this.isTrial();
  },

  canUseSprintDay(dayNum){
    if (!this.isTrial()) return true;
    return (Number(dayNum) || 1) <= this.SPRINT_MAX_DAY;
  },

  async promptUpgrade(reason){
    const T = (s) => (typeof I18N !== 'undefined' && I18N.t) ? I18N.t(s) : s;
    const msg = reason || T('Your trial plan has limited access. Complete payment and wait for admin verification to unlock everything.');
    if (typeof ASK !== 'undefined' && ASK.confirm) {
      const goPay = await ASK.confirm({
        title: T('Unlock Unlimited Paid Access'),
        body: msg,
        ok: T('Upgrade now'),
        cancel: T('Stay on trial')
      });
      if (goPay && typeof location !== 'undefined') location.href = 'index.html?pay=1';
      return false;
    }
    if (typeof toast === 'function') toast(msg, 5000);
    return false;
  }
};