/* js/core/psync.js — PSYNC (progress sync), live event ring buffer & cross-tab listener. */

const PSYNC_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

window.SYNC_LOG = {
  KEY: 'abhyas_sync_log',
  MAX: 60,
  list(){
    try {
      const raw = localStorage.getItem(this.KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  },
  record(kind, msg, meta){
    try {
      const list = this.list();
      list.unshift({
        at: Date.now(),
        kind: String(kind || 'info'),
        msg: String(msg || ''),
        meta: (meta && typeof meta === 'object') ? meta : null
      });
      localStorage.setItem(this.KEY, JSON.stringify(list.slice(0, this.MAX)));
      if (typeof window.SYNC_DIAG !== 'undefined' && window.SYNC_DIAG.isOpen()) {
        window.SYNC_DIAG.render();
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
  },
  clear(){
    try { localStorage.removeItem(this.KEY); } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    if (typeof window.SYNC_DIAG !== 'undefined' && window.SYNC_DIAG.isOpen()) {
      window.SYNC_DIAG.render();
    }
  }
};

const PSYNC = {
  _timer: null,
  _state: 'idle',
  LAST_KEY: 'abhyas_last_sync',
  /* How many saved changes have not reached the server yet. Counted when a
     synced key is saved, cleared when a backup succeeds, kept across reloads so
     a student who closes the app offline still sees the truth next time. */
  PEND_KEY: 'abhyas_unsynced_n',
  pendingCount(){
    try { return Math.max(0, Number(localStorage.getItem(this.PEND_KEY)) || 0); } catch (e) { return 0; }
  },
  _setPending(n){
    try { if (n > 0) localStorage.setItem(this.PEND_KEY, String(Math.min(n, 9999))); else localStorage.removeItem(this.PEND_KEY); } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
  },
  noteChange(){ this._setPending(this.pendingCount() + 1); },

  /* One plain sentence for the student, with the number of changes waiting. */
  describe(){
    const n = this.pendingCount();
    const offline = (typeof S !== 'undefined') && (S.online === false || S.forcedOffline);
    const waiting = n ? n + (n === 1 ? ' change' : ' changes') : 'Your latest work';
    if (!(typeof S !== 'undefined' && S.user && S.user.token)) return { state: 'local', text: 'Saved on this device.' };
    if (offline && n) return { state: 'offline', text: 'Saved on this device. ' + waiting + ' will upload when you are back online.' };
    if (this._state === 'error') return { state: 'error', text: 'Saved on this device. The upload failed and will retry. ' + waiting + ' waiting.' };
    if (this._state === 'syncing') return { state: 'syncing', text: 'Uploading\u2026' };
    if (this._state === 'pending' || n) return { state: 'pending', text: 'Saved on this device. Uploading shortly.' };
    if (this._state === 'idle' && !this.lastSync()) return { state: 'pending', text: 'Saved on this device. Not backed up yet.' };
    return { state: 'synced', text: 'Backed up. Your progress is safe.' };
  },
  /* The small status line on the results screen. It repaints itself when the
     sync state changes, so it never keeps saying "uploading" after it finished. */
  renderResultBadge(){
    const wrap = document.getElementById('res-wrap');
    if (!wrap) return;
    let el = document.getElementById('res-sync');
    if (!el) {
      el = document.createElement('div');
      el.id = 'res-sync';
      el.setAttribute('role', 'status');
      el.style.cssText = 'display:flex;align-items:center;gap:.45rem;flex-wrap:wrap;font-size:.75rem;color:var(--ink-3,#555);margin:.25rem 0 .75rem';
      const ic = document.createElement('i'); ic.className = 'ph'; ic.setAttribute('aria-hidden', 'true');
      const tx = document.createElement('span'); tx.className = 'res-sync-txt';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-xs btn-quiet res-sync-diag-btn';
      btn.setAttribute('data-on-click', 'SYNC_DIAG.open()');
      btn.innerHTML = '<i class="ph ph-pulse" aria-hidden="true"></i> ' + esc(PSYNC_T('Sync diagnostics'));
      el.append(ic, tx, btn);
      wrap.insertBefore(el, wrap.firstChild);
    }
    const d = this.describe();
    el.dataset.state = d.state;
    const txEl = el.querySelector('.res-sync-txt') || el.children[1];
    if (txEl) txEl.textContent = d.text;
    el.firstChild.className = 'ph ' + ({ synced: 'ph-cloud-check', syncing: 'ph-cloud-arrow-up', pending: 'ph-cloud-arrow-up',
      offline: 'ph-cloud-slash', error: 'ph-cloud-warning', local: 'ph-device-mobile' }[d.state] || 'ph-cloud');
  },

  _setStatus(msg){
    const el = document.getElementById('psync-status');
    if(el) el.textContent = msg;
  },
  _markSynced(){
    const at = Date.now();
    let who;
    try { who = (S.user && S.user.username) || ''; } catch (e) { who = ''; }
    try { localStorage.setItem(this.LAST_KEY, JSON.stringify({ u: who, at: at })); } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    this._setStatus('Last backed up: ' + fmtDateTime(at));
    this._setPending(0);
    this._setState('synced');
  },
  lastSync(){
    try {
      const o = JSON.parse(localStorage.getItem(this.LAST_KEY) || 'null');
      if(!o || !o.at) return 0;
      let who;
      try { who = (S.user && S.user.username) || ''; } catch (e) { who = ''; }
      if(o.u && who && o.u !== who) return 0;
      return Number(o.at) || 0;
    } catch (e) { return 0; }
  },
  /* Put the persisted backup time back on the Data page after a reload. */
  renderHealth(){
    const el = document.getElementById('psync-status');
    if(!el) return;
    const at = this.lastSync();
    if(!at){ el.textContent = 'Not backed up yet on this device.'; return; }
    const mins = Math.floor((Date.now() - at) / 60000);
    const when = mins < 1 ? 'just now' : mins < 60 ? mins + ' min ago' : Math.round(mins / 60) + (Math.round(mins / 60) === 1 ? ' hour ago' : ' hours ago');
    el.textContent = 'Last backed up ' + when + ' \u00b7 ' + fmtDateTime(at);
  },
  _setState(state){
    this._state = state;
    try { window.dispatchEvent(new CustomEvent('abhyas:sync-state', { detail: { state } })); } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    try { if (document.getElementById('res-sync')) this.renderResultBadge(); } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    const dot = document.getElementById('tb-sync-dot');
    const btn = document.getElementById('tb-sync-btn');
    if(!dot || !btn) return;
    const cfg = {
      idle:    {color:'var(--t3)', title:'Not synced yet this session', anim:false},
      pending: {color:'var(--amb)', title:'Sync pending…',              anim:false},
      syncing: {color:'var(--sky)', title:'Syncing…',                   anim:true},
      synced:  {color:'var(--grn)', title:'Progress backed up',         anim:false},
      error:   {color:'var(--ros)', title:'Sync failed — will retry',   anim:false}
    }[state] || {color:'var(--t3)', title:'', anim:false};
    dot.style.background = cfg.color;
    dot.style.animation = cfg.anim ? 'pulse 1s ease-in-out infinite' : 'none';
    /* The colour alone is not enough (colour-blind users, glare): say it in words too. */
    btn.title = 'Sync status \u2014 ' + (state === 'pending' || state === 'error' ? this.describe().text : cfg.title);
    btn.dataset.state = state;
    btn.setAttribute('aria-label', btn.title);
  },
  scheduleSync(){
    if(!S.user || !S.user.token) return;
    this.noteChange();
    this._setState('pending');
    clearTimeout(this._timer);
    this._timer = setTimeout(()=>this.pushNow(), 8000);
  },
  _retryTimer: null,
  _scheduleRetry(){
    if(this._retryTimer) return;
    this._retryTimer = setTimeout(()=>{
      this._retryTimer = null;
      if(S.online && !S.forcedOffline && S.user && S.user.token) this.pushNow();
    }, 30000);
  },
  _beaconSync(){
    if(!S.online || S.forcedOffline || !S.user || !S.user.token) return;
    try{
      const json = JSON.stringify(this._syncPayloadForServer({ noLog: true }));      // keep the last-chance send small
      if(json.length > this._SYNC_PAYLOAD_CEILING) return;
      const body = JSON.stringify({ action:'saveProgress', username: S.user.username, token: S.user.token, data: json, baseUpdatedAt: this._rev() });
      const rawUrl = (typeof ABHYAS_CONFIG !== 'undefined' && ABHYAS_CONFIG && ABHYAS_CONFIG.SUPABASE_URL)
        ? ABHYAS_CONFIG.SUPABASE_URL
        : APPS;
      const url = (typeof abhyasProxyUrl === 'function') ? abhyasProxyUrl(rawUrl) : rawUrl;
      if(navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([body], {type:'text/plain'}));
      }
    }catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
  },
  flushOnHide(){
    if(this._retryTimer){ clearTimeout(this._retryTimer); this._retryTimer = null; }
    if(!this._timer) { this._beaconSync(); return; }
    clearTimeout(this._timer);
    this._timer = null;
    this._beaconSync();
  },
  _SYNC_PAYLOAD_CEILING: 44000,
  _SNAP_KEY: 'abhyas_presync_backup',

  _fullLocal(){
    let qnotes, qnoteMeta;
    try { const raw = localStorage.getItem('abhyas_qnotes'); qnotes = raw ? JSON.parse(raw) : {}; } catch(e){ qnotes = {}; }
    if (!qnotes || typeof qnotes !== 'object' || Array.isArray(qnotes)) qnotes = {};
    try { const raw = localStorage.getItem('abhyas_qnote_meta'); qnoteMeta = raw ? JSON.parse(raw) : {}; } catch(e){ qnoteMeta = {}; }
    if (!qnoteMeta || typeof qnoteMeta !== 'object' || Array.isArray(qnoteMeta)) qnoteMeta = {};
    let sprint = '';
    try { sprint = localStorage.getItem('abhyas_sprint_start') || ''; } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    return {
      prog: S.prog || {total:0,correct:0,sessions:[]}, chapStats: S.chapStats || {}, cov: S.cov || {},
      bk: S.bk || [], fl: S.fl || [], wr: S.wr || [], stk: S.stk || {days:[],last:''}, qnotes, qnoteMeta, sprint,
      sprintLog: (typeof SPRINT_LOG !== 'undefined') ? SPRINT_LOG.exportForSync() : undefined,
      resets: (typeof PROGRESS_RESET !== 'undefined') ? PROGRESS_RESET.load() : {}
    };
  },
  _counts(d){
    d = d || {};
    return { wr:(d.wr||[]).length, bk:(d.bk||[]).length, fl:(d.fl||[]).length, sessions:((d.prog&&d.prog.sessions)||[]).length, notes:Object.keys(d.qnotes||{}).length };
  },

  _mergeKeepsEverything(local, merged){
    const a = this._counts(local), b = this._counts(merged);
    return b.wr >= a.wr && b.bk >= a.bk && b.fl >= a.fl && b.notes >= a.notes && b.sessions >= Math.min(a.sessions, 50)
      && (Number(merged.prog.total)||0) >= (Number((local.prog||{}).total)||0)
      && (Number(merged.prog.correct)||0) >= (Number((local.prog||{}).correct)||0);
  },

  _snapshot(reason){
    try {
      const full = this._fullLocal();
      const c = this._counts(full);
      if(!c.wr && !c.bk && !c.fl && !c.sessions && !c.notes) return false;
      const user = (S.user && S.user.username) ? String(S.user.username).toLowerCase() : '';
      let list = []; try { list = JSON.parse(localStorage.getItem(this._SNAP_KEY) || '[]'); } catch(e){ list = []; }
      if(!Array.isArray(list)) list = [];
      const json = JSON.stringify(full);
      if(list[0] && list[0].user === user && JSON.stringify(list[0].data) === json) return true;
      list.unshift({ at: Date.now(), reason: String(reason||'sync'), user, counts: c, data: full });
      for(let keep = Math.min(list.length, 3); keep >= 1; keep--){
        try {
          localStorage.setItem(this._SNAP_KEY, JSON.stringify(list.slice(0, keep)));
          SYNC_LOG.record('snap', 'Saved local safety copy (' + String(reason || 'sync') + ')', c);
          return true;
        } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    return false;
  },
  listSnapshots(){
    const user = (S.user && S.user.username) ? String(S.user.username).toLowerCase() : '';
    try { return (JSON.parse(localStorage.getItem(this._SNAP_KEY) || '[]') || []).filter(x => x && x.user === user); } catch(e){ return []; }
  },

  _applyMergedObject(m){
    S.prog = m.prog; if(typeof migrateSessionScopes === 'function') migrateSessionScopes(); _save(LS.PROG, S.prog);
    S.chapStats = m.chapStats; _save(LS.CHAPSTATS, S.chapStats);
    S.cov = m.cov; _save(LS.COV, S.cov);
    S.bk = m.bk; _save(LS.BK, S.bk);
    S.fl = m.fl; _save(LS.FL, S.fl);
    S.wr = m.wr; _save(LS.WR, S.wr);
    S.stk = m.stk; _save(LS.STK, S.stk);
    try {
      localStorage.setItem('abhyas_qnotes', JSON.stringify(m.qnotes));
      if(typeof QNOTE !== 'undefined') { QNOTE._cache = m.qnotes; QNOTE._metaCache = null; }
      if (m.qnoteMeta && typeof m.qnoteMeta === 'object') localStorage.setItem('abhyas_qnote_meta', JSON.stringify(m.qnoteMeta));
      if(m.sprint) localStorage.setItem('abhyas_sprint_start', m.sprint);
      if(m.sprintLog && typeof SPRINT_LOG !== 'undefined') SPRINT_LOG.mergeIn(m.sprintLog);
    } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    /* The library and the miss cards hold copies built before the merge. */
    try {
      if (typeof LIBRARY !== 'undefined') { LIBRARY._entries = null; LIBRARY._pool = null; }
    } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    if(typeof PROGRESS_RESET !== 'undefined') PROGRESS_RESET.save(m.resets || {});
    try { if(typeof WRONGBY !== 'undefined') WRONGBY._missCache = null; if(typeof QHIST !== 'undefined') QHIST._cache = null; } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    if(typeof HOME!=='undefined') HOME.render();
    if(typeof PROG!=='undefined') PROG.render();
    if(typeof HOME!=='undefined' && HOME.updateBadges) HOME.updateBadges();
  },

  async mergeIn(remote, reason){
    let r = remote;
    try { if(typeof r === 'string') r = await syncDecode(r); } catch(e){ return { ok:false, error:'That copy could not be read.' }; }
    if(!r || typeof r !== 'object') return { ok:false, error:'That copy is empty.' };
    
    const local = this._fullLocal();
    let merged;
    try {
      merged = mergeSyncData(local, r);
    } catch(e) {
      console.error('[PSYNC.mergeIn] merge failed:', e);
      return { ok:false, error:'The cloud data is corrupted and could not be merged.' };
    }
    
    const resetsChanged = JSON.stringify(merged.resets || {}) !== JSON.stringify(local.resets || {});
    if(!resetsChanged && !this._mergeKeepsEverything(local, merged)) {
      return { ok:false, error:'The merge was cancelled because it would have removed data. Nothing was changed.' };
    }
    
    this._snapshot(reason || 'before-merge');
    const before = this._counts(local);
    this._applyMergedObject(merged);
    this._applyRemoteSnap(r.snap);
    const after = this._counts(merged);
    return { ok:true, added:{ wr:after.wr-before.wr, bk:after.bk-before.bk, fl:after.fl-before.fl, sessions:after.sessions-before.sessions, notes:after.notes-before.notes } };
  },

  _REV_KEY: 'abhyas_progress_rev',
  _rev(){ try { return localStorage.getItem(this._REV_KEY) || ''; } catch(e){ return ''; } },
  _setRev(v){ try { if(v) localStorage.setItem(this._REV_KEY, String(v)); } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); } },

  /* opts.noLog: leave the sprint log out. It is nice-to-have; core progress must never be blocked by its size. */
  _syncPayloadForServer(opts){
    const p = S.prog || {};
    let sprint = '';
    try { sprint = localStorage.getItem('abhyas_sprint_start') || ''; } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    
    const cutoff = Date.now() - 60 * 24 * 60 * 60 * 1000;
    const recentSessions = (Array.isArray(p.sessions) ? p.sessions : [])
      .filter(s => s && Number(s.at) >= cutoff)
      .sort((a, b) => Number(b.at) - Number(a.at))
      .slice(0, 100);
    
    return {
      prog: { total: Number(p.total) || 0, correct: Number(p.correct) || 0, sessions: recentSessions },
      chapStats: S.chapStats || {},
      cov: S.cov || {},
      stk: S.stk || { days: [], last: '' },
      sprint,
      sprintLog: (opts && opts.noLog) || typeof SPRINT_LOG === 'undefined' ? undefined : SPRINT_LOG.exportForSync(),
      resets: (typeof PROGRESS_RESET !== 'undefined') ? PROGRESS_RESET.load() : {},
      snap: this._snapForSync(),
      wr: [], bk: [], fl: [], qnotes: {}
    };
  },

  /* An unfinished practice run, minus the pictures, so it can travel with the
     rest of the progress: starting on the phone and opening the site on a
     laptop should continue the same question. */
  _snapForSync(){
    try {
      if (typeof PRACTICE_RESUME === 'undefined' || !PRACTICE_RESUME.get) return undefined;
      const s = PRACTICE_RESUME.get();
      if (!s || !Array.isArray(s.qs) || !s.qs.length) return undefined;
      if (!Array.isArray(s.ans) || !s.ans.some(a => a !== null && a !== undefined)) return undefined;
      const user = (S.user && S.user.username) ? String(S.user.username) : '';
      if (!user || String(s.username || '') !== user) return undefined;
      return Object.assign({}, s, {
        qs: s.qs.map(q => {
          if (!q || typeof q !== 'object') return q;
          const c = Object.assign({}, q);
          delete c.img; delete c.imgCaption;
          return c;
        }),
        shown: [], conf: {}
      });
    } catch (e) { return undefined; }
  },

  /* The newest moment this device recorded finished practice. A run saved
     before that was abandoned here on purpose (or finished since), so it must
     not come back from the cloud. */
  _localActivity(){
    let at = 0;
    try {
      const sessions = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
      sessions.forEach(s => { const t = Number(s && s.at) || 0; if (t > at) at = t; });
    } catch (e) { /* no progress yet */ }
    return at;
  },

  /* Adopt a run from another device only when it is newer than this one, newer
     than anything done on this device, and belongs to the signed-in student.
     Returns true when the run on this device changed, so the caller knows
     whether to say so and the surfaces can be repainted from the new state. */
  _applyRemoteSnap(snap){
    try {
      if (!snap || typeof snap !== 'object' || typeof PRACTICE_RESUME === 'undefined') return false;
      const user = (S.user && S.user.username) ? String(S.user.username) : '';
      if (!user || String(snap.username || '') !== user) return false;
      if (!Array.isArray(snap.qs) || !snap.qs.length || !Array.isArray(snap.ans)) return false;
      if (!snap.ans.some(a => a !== null && a !== undefined)) return false;
      const local = PRACTICE_RESUME.get();
      if (local && (Number(local.savedAt) || 0) >= (Number(snap.savedAt) || 0)) return false;
      /* A run from a phone is only the truth while it is the newest thing the
         student has; practice finished after it was saved wins. */
      const activity = this._localActivity();
      if (activity && (Number(snap.savedAt) || 0) < activity) return false;
      const json = JSON.stringify(snap);
      if (json.length > (PRACTICE_RESUME.SIZE_CEILING || 500 * 1024)) return false;
      localStorage.setItem(PRACTICE_RESUME.KEY, json);
      /* The hero, the Practice banner and the tab dot all read NEXTUP, so they
         are repainted together: none of them may still promise the old step. */
      if (typeof HOME_HERO !== 'undefined' && HOME_HERO.refreshNext) HOME_HERO.refreshNext();
      if (typeof RESUME_UI !== 'undefined' && RESUME_UI.render) RESUME_UI.render();
      else if (typeof PRACTICE_RESUME._dot === 'function') PRACTICE_RESUME._dot();
      return true;
    } catch (e) {
      window.warnCaught && window.warnCaught('js/core/psync.js', e);
      return false;
    }
  },

  async pushNow(_isRetry){
    if(!S.online || S.forcedOffline || !S.user || !S.user.token) return;
    clearTimeout(this._timer);
    this._timer = null;
    this._setState('syncing');
    
    let payload = null;
    try {
      payload = await syncEncode(JSON.stringify(this._syncPayloadForServer()), this._SYNC_PAYLOAD_CEILING);
      if(payload === null) {          // too big with the sprint log: send the core progress without it
        payload = await syncEncode(JSON.stringify(this._syncPayloadForServer({ noLog: true })), this._SYNC_PAYLOAD_CEILING);
      }
    } catch(e) {
      console.warn('[PSYNC.pushNow] encode failed', e);
    }
    
    if(payload === null){
      this._setStatus('Cloud copy failed. Your data is safe on this device. Download a backup file from Data.');
      this._setState('error');
      return;
    }
  
    try{
      const r = await netFetch(APPS, {
        method:'POST',
        headers:{'Content-Type':'text/plain'},
        body: JSON.stringify({action:'saveProgress', username:S.user.username, token:S.user.token, data:payload, baseUpdatedAt:this._rev()})
      }, 15000);
      const res = await r.json();
      if(res && res.success){
        this._setRev(res.updatedAt);
        this._markSynced();
        SYNC_LOG.record('ok', 'Account backup synced', { rev: res.updatedAt || '' });
      } else if(res && res.conflict && !_isRetry){
        const out = await this.mergeIn(res.data, 'before-sync');
        if(!out.ok){
          this._setStatus('Sync paused: ' + out.error);
          this._setState('error');
          SYNC_LOG.record('err', 'Conflict merge paused: ' + out.error);
          return;
        }
        this._setRev(res.updatedAt);
        SYNC_LOG.record('merge', 'Merged remote changes before push', out.added || null);
        toast(PSYNC_T('\ud83d\udd04 Combined with your other device. Nothing was removed.'));
        return this.pushNow(true);
      } else if(res && res.sessionInvalid){
        this._setStatus('Session expired — please log in again.');
        this._setState('error');
        SYNC_LOG.record('err', 'Sync stopped — session expired');
      } else { 
        this._setStatus('Backup failed \u2014 will retry automatically.'); 
        this._setState('error'); 
        SYNC_LOG.record('err', 'Account backup rejected — retry scheduled', { error: (res && res.error) || 'unknown' });
        this._scheduleRetry();
      }
    }catch(e){ 
      this._setStatus('Backup failed (offline?) \u2014 will retry automatically.'); 
      this._setState('error'); 
      SYNC_LOG.record('err', 'Account backup failed (network/offline)', { error: (e && e.message) || 'fetch' });
      this._scheduleRetry();
    }
  },
  async pullIfEmpty(){
    if(!S.online || !S.user || !S.user.token) return;
    const looksEmpty = (!S.prog || !S.prog.sessions || !S.prog.sessions.length)
      && (!S.bk || !S.bk.length) && (!S.fl || !S.fl.length) && (!S.wr || !S.wr.length);
    if(!looksEmpty) return;
    await this._pull(false);
  },

  /* An unfinished run is not progress, so "this device already has progress"
     is not a reason to keep a stale one. Once per launch, unless a run here was
     saved in the last ten minutes (that student is practising on this device
     right now), ask the cloud for a newer run and adopt it. */
  async pullRun(){
    if(!S.online || S.forcedOffline || !S.user || !S.user.token) return;
    if(this._runAsked) return;
    this._runAsked = true;
    try {
      const s = (typeof PRACTICE_RESUME !== 'undefined' && PRACTICE_RESUME.valid) ? PRACTICE_RESUME.valid() : null;
      if (s && Date.now() - (Number(s.savedAt) || 0) < 10 * 60 * 1000) return;
    } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); }
    await this._pull(false, { snapOnly: true });
  },
  async forceRestore(){
    if(!S.online || !S.user || !S.user.token){ toast(PSYNC_T('Need internet to check your cloud backup')); return; }
    await this._pull(true);
  },
  async _pull(force, opts){
    const snapOnly = !!(opts && opts.snapOnly);
    try{
      const r = await netFetch(APPS, {
        method:'POST', headers:{'Content-Type':'text/plain'},
        body: JSON.stringify({action:'getProgress', username:S.user.username, token:S.user.token})
      }, 15000);
      const res = await r.json();
      if(!res || !res.success || !res.data){
        if(force) toast(PSYNC_T('No cloud backup found for this account yet.'));
        SYNC_LOG.record('info', 'Cloud pull checked — no remote backup found');
        return;
      }
      /* A quiet check for a run started elsewhere: adopted, never merged, and
         it leaves the cloud revision and every other list alone. */
      if (snapOnly) {
        let d = res.data;
        try { if (typeof d === 'string') d = await syncDecode(d); } catch (e) { return; }
        if (this._applyRemoteSnap(d && d.snap)) {
          SYNC_LOG.record('merge', 'Adopted in-progress practice run from another device');
          toast(PSYNC_T('\ud83d\udcf1 Picked up where you left off on another device.'), 4500);
        }
        return;
      }
      const out = await this.mergeIn(res.data, 'before-restore');
      if(!out.ok){
        if(force) toast(out.error, 6000);
        SYNC_LOG.record('err', 'Cloud pull merge failed: ' + out.error);
        return;
      }
      this._setRev(res.updatedAt);
      const a = out.added, n = a.wr + a.bk + a.fl + a.sessions + a.notes;
      SYNC_LOG.record('merge', n > 0 ? ('Pulled +' + n + ' items from cloud backup') : 'Pulled cloud backup — already up to date', a);
      toast(PSYNC_T(n > 0 ? '\u2705 Added your saved progress from the cloud. Nothing on this device was removed.' : '\u2705 Already up to date. Nothing was removed.'), 5000);
      this._setStatus('Checked cloud backup: ' + fmtDateTime(new Date()));
      if(n >= 0) this.scheduleSync(); 
    }catch(e){
      SYNC_LOG.record('err', 'Cloud pull failed (network)', { error: (e && e.message) || 'fetch' });
      if(force) toast(PSYNC_T('Could not reach your cloud backup. Check your connection and try again.'));
    }
  },

  async listCloudHistory(){
    const r = await netFetch(APPS, { method:'POST', headers:{'Content-Type':'text/plain'},
      body: JSON.stringify({action:'getProgressHistory', username:S.user.username, token:S.user.token}) }, 15000);
    const res = await r.json();
    if(!res || !res.success) throw new Error((res && res.error) || 'Could not load earlier cloud copies.');
    return res.entries || [];
  },
  async recoverCloud(slot){
    const r = await netFetch(APPS, { method:'POST', headers:{'Content-Type':'text/plain'},
      body: JSON.stringify({action:'getProgressHistory', username:S.user.username, token:S.user.token, slot}) }, 15000);
    const res = await r.json();
    if(!res || !res.success || !res.data) return { ok:false, error:(res && res.error) || 'That copy is not available.' };
    const out = await this.mergeIn(res.data, 'before-recover');
    if(out.ok){
      SYNC_LOG.record('recover', 'Merged cloud history slot #' + slot, out.added || null);
      this.scheduleSync();
    }
    return out;
  },
  async recoverSnapshot(i){
    const snap = this.listSnapshots()[i];
    if(!snap) return { ok:false, error:'That copy is no longer on this device.' };
    const out = await this.mergeIn(snap.data, 'before-recover');
    if(out.ok){
      SYNC_LOG.record('recover', 'Restored local safety snapshot (' + (snap.reason || 'sync') + ')', out.added || null);
      this.scheduleSync();
    }
    return out;
  }
};

document.addEventListener('visibilitychange', ()=>{ if(document.visibilityState==='hidden') PSYNC.flushOnHide(); });
window.addEventListener('pagehide', ()=>PSYNC.flushOnHide());

(function crossTabSync(){
  const WATCH = new Set([LS.PROG, LS.BK, LS.FL, LS.WR, LS.COV, LS.STK, LS.CHAPSTATS, LS.USER]);
  let pending = null;

  window.addEventListener('storage', e => {
    if (!e.key || !WATCH.has(e.key)) return;
    if (e.newValue === e.oldValue) return;

    if (e.key === LS.USER){
      const before = e.oldValue ? (() => { try { return JSON.parse(e.oldValue).username; } catch(x){ return null; } })() : null;
      const after  = e.newValue ? (() => { try { return JSON.parse(e.newValue).username; } catch(x){ return null; } })() : null;
      if (!after || before !== after){ location.reload(); }
      return;
    }

    if (pending) return;
    pending = setTimeout(() => {
      pending = null;
      try {
        if (e.key === LS.PROG){ S.prog = _load(LS.PROG, S.prog); HOME.render(); }
        if (e.key === LS.BK)  { S.bk = _load(LS.BK, []); HOME.updateBadges(); }
        if (e.key === LS.FL)  { S.fl = _load(LS.FL, []); HOME.updateBadges(); }
        if (e.key === LS.WR)  { S.wr = _load(LS.WR, []); HOME.updateBadges(); }
        if (e.key === LS.COV) { S.cov = _load(LS.COV, {}); }
        if (e.key === LS.STK) { S.stk = _load(LS.STK, S.stk); HOME.render(); }
        if (e.key === LS.CHAPSTATS){ S.chapStats = _load(LS.CHAPSTATS, {}); }
      } catch (err){ console.warn('[cross-tab] refresh failed:', err); }
    }, 300);
  });
})();

window.PSYNC = PSYNC;

window.SYNC_DIAG = {
  _box: null,
  isOpen(){
    return !!(this._box && !this._box.hidden);
  },
  _ensureBox(){
    if (this._box) return this._box;
    const bg = document.createElement('div');
    bg.id = 'sync-diag-drawer';
    bg.className = 'fd-bg';
    bg.hidden = true;
    bg.setAttribute('role', 'dialog');
    bg.setAttribute('aria-modal', 'true');
    bg.setAttribute('aria-label', PSYNC_T('Sync diagnostics'));
    bg.innerHTML =
      '<div class="fd-sheet rp-sheet" data-on-click="event.stopPropagation()">' +
        '<div class="fd-hd">' +
          '<div class="fd-title-wrap"><i class="ph ph-pulse"></i><h3>' + esc(PSYNC_T('Sync diagnostics')) + '</h3></div>' +
          '<button type="button" class="mcl" data-on-click="SYNC_DIAG.close()" aria-label="Close"><i class="ph ph-x"></i></button>' +
        '</div>' +
        '<div class="sd-body" id="sd-body"></div>' +
      '</div>';
    bg.addEventListener('click', e => { if (e.target === bg) this.close(); });
    document.body.appendChild(bg);
    this._box = bg;
    return bg;
  },
  open(){
    const bg = this._ensureBox();
    bg.hidden = false;
    this.render();
    requestAnimationFrame(() => bg.classList.add('show'));
    if (typeof DIALOG !== 'undefined') DIALOG.open(bg, { onEscape: () => SYNC_DIAG.close() });
  },
  close(){
    if (!this._box || this._box.hidden) return;
    this._box.classList.remove('show');
    this._box.hidden = true;
    if (typeof DIALOG !== 'undefined') DIALOG.release(this._box);
  },
  async syncNow(){
    if (typeof DATA !== 'undefined' && DATA.syncNow) await DATA.syncNow();
    else await PSYNC.pushNow();
    this.render();
    toast(PSYNC_T('Sync check complete'), 1600);
  },
  async pullMerge(){
    await PSYNC.forceRestore();
    this.render();
  },
  async restoreSnap(i){
    const out = await PSYNC.recoverSnapshot(i);
    if (out && out.ok) toast(PSYNC_T('✅ Your data has been restored.'), 3200);
    else toast((out && out.error) || PSYNC_T('Could not restore — the snapshot may have expired.'), 3500);
    this.render();
  },
  openRecover(){
    this.close();
    if (typeof UI !== 'undefined' && UI.go) UI.go('data');
    setTimeout(() => { if (typeof BACKUP_TABS !== 'undefined' && BACKUP_TABS.show) BACKUP_TABS.show('recover'); }, 60);
  },
  exportJson(){
    const report = {
      exportedAt: new Date().toISOString(),
      online: !!(typeof S !== 'undefined' && S.online && !S.forcedOffline),
      forcedOffline: !!(typeof S !== 'undefined' && S.forcedOffline),
      state: PSYNC.describe(),
      pendingCount: PSYNC.pendingCount(),
      lastAccountSyncAt: PSYNC.lastSync() ? new Date(PSYNC.lastSync()).toISOString() : null,
      driveMeta: (typeof CLOUD_UI !== 'undefined' && CLOUD_UI.lastBackupMeta) ? CLOUD_UI.lastBackupMeta() : null,
      snapshots: PSYNC.listSnapshots().map(s => ({ at: s.at, reason: s.reason, counts: s.counts })),
      events: SYNC_LOG.list()
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'abhyas_sync_diagnostics_' + (typeof today === 'function' ? today() : Date.now()) + '.json';
    a.click();
    URL.revokeObjectURL(url);
    toast(PSYNC_T('Diagnostics log downloaded'), 1800);
  },
  render(){
    const body = document.getElementById('sd-body');
    if (!body) return;
    const desc = PSYNC.describe();
    const pend = PSYNC.pendingCount();
    const lastAt = PSYNC.lastSync();
    const lastStr = lastAt && typeof fmtDateTime === 'function' ? fmtDateTime(lastAt) : 'Not synced yet';
    const dMeta = (typeof CLOUD_UI !== 'undefined' && CLOUD_UI.lastBackupMeta) ? CLOUD_UI.lastBackupMeta() : null;
    const dStr = (dMeta && dMeta.day) ? (dMeta.day + (dMeta.at && typeof fmtTime === 'function' ? ' · ' + fmtTime(dMeta.at) : '')) : 'Not backed up';
    const snaps = PSYNC.listSnapshots();
    const events = SYNC_LOG.list();
    const kindLabel = k => ({ ok: 'OK', err: 'ERR', merge: 'MERGE', drive: 'DRIVE', snap: 'SNAP', recover: 'RECOVER', info: 'INFO' }[k] || 'EVENT');

    body.innerHTML =
      '<div class="sd-summary">' +
        '<div class="sd-tile"><div class="t-cap">Account sync</div><div class="sd-val">' + esc(desc.state.toUpperCase()) + (pend ? ' · ' + pend + ' queued' : '') + '</div><div class="t-cap">' + esc(desc.text) + '</div></div>' +
        '<div class="sd-tile"><div class="t-cap">Last account backup</div><div class="sd-val num">' + esc(lastStr) + '</div><div class="t-cap">Drive: ' + esc(dStr) + '</div></div>' +
      '</div>' +
      '<div class="bg sd-actions">' +
        '<button type="button" class="btn btn-sm btn-solid" data-on-click="SYNC_DIAG.syncNow()"><i class="ph ph-cloud-arrow-up"></i> ' + esc(PSYNC_T('Sync now')) + '</button>' +
        '<button type="button" class="btn btn-sm btn-quiet" data-on-click="SYNC_DIAG.pullMerge()"><i class="ph ph-cloud-arrow-down"></i> ' + esc(PSYNC_T('Pull & merge')) + '</button>' +
        '<button type="button" class="btn btn-sm btn-quiet" data-on-click="SYNC_DIAG.exportJson()"><i class="ph ph-export"></i> ' + esc(PSYNC_T('Export log')) + '</button>' +
        '<button type="button" class="btn btn-sm btn-quiet" data-on-click="SYNC_DIAG.openRecover()"><i class="ph ph-lifebuoy"></i> ' + esc(PSYNC_T('Open Backup & Recover')) + '</button>' +
      '</div>' +
      '<div class="sd-sec">' +
        '<div class="sd-sec-hd"><span>' + esc(PSYNC_T('Local safety copies')) + ' (' + snaps.length + ')</span></div>' +
        (snaps.length
          ? snaps.map((s, i) => {
              const c = s.counts || {};
              const when = typeof fmtDateTime === 'function' ? fmtDateTime(s.at) : String(s.at);
              return '<div class="sd-row">' +
                '<div class="sd-row-main"><div class="sd-row-title">' + esc(s.reason || 'sync') + ' <span class="t-cap num">' + esc(when) + '</span></div>' +
                '<div class="t-cap num">' + (c.sessions || 0) + ' sessions · ' + (c.wr || 0) + ' missed · ' + (c.notes || 0) + ' notes</div></div>' +
                '<button type="button" class="btn btn-xs btn-quiet" data-on-click="SYNC_DIAG.restoreSnap(' + i + ')"><i class="ph ph-arrow-counter-clockwise"></i> Restore</button>' +
              '</div>';
            }).join('')
          : '<div class="t-foot">Safety snapshots appear automatically before merges and resets.</div>') +
      '</div>' +
      '<div class="sd-sec">' +
        '<div class="sd-sec-hd"><span>' + esc(PSYNC_T('Recent sync events')) + ' (' + events.length + ')</span>' +
          (events.length ? '<button type="button" class="btn btn-xs btn-quiet" data-on-click="SYNC_LOG.clear()">' + esc(PSYNC_T('Clear')) + '</button>' : '') +
        '</div>' +
        (events.length
          ? '<div class="sd-events">' + events.map(ev => {
              const when = typeof fmtDateTime === 'function' ? fmtDateTime(ev.at) : '';
              return '<div class="sd-ev">' +
                '<span class="sd-badge is-' + esc(ev.kind) + '">' + esc(kindLabel(ev.kind)) + '</span>' +
                '<div class="sd-ev-body"><div class="sd-ev-msg">' + esc(ev.msg) + '</div>' +
                (when ? '<div class="t-cap num">' + esc(when) + '</div>' : '') + '</div>' +
              '</div>';
            }).join('') + '</div>'
          : '<div class="t-foot">' + esc(PSYNC_T('No sync events recorded yet.')) + '</div>') +
      '</div>';
  }
};

/* Going offline or coming back changes what the status line should say. */
window.addEventListener('online',  () => { try { if (document.getElementById('res-sync')) PSYNC.renderResultBadge(); } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); } });
window.addEventListener('offline', () => { try { if (document.getElementById('res-sync')) PSYNC.renderResultBadge(); } catch (e) { window.warnCaught && window.warnCaught('js/core/psync.js', e); } });
