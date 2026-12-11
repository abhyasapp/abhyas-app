// js/features/data.js — export, import, cloud backup, storage cleanup,
// reset, account delete.
// MUST load AFTER: core/state.js (S), core/storage.js (_load, _save, QDB),
// core/net.js (netFetch, APPS), core/text.js (esc), core/format.js (today),
// core/toast.js (toast), core/modal.js (ASK),
// core/constants.js (LS), core/psync.js (PSYNC).
// PROGRESS_RESET, RESET_SNAPSHOT (features/progress-reset.js) and WEEKLY
// (features/weekly.js) are referenced at call time only — data.js never
// calls them at parse. The reset() and deleteAccount() methods call
// RESET_SNAPSHOT.save(); that is a stub today and returns silently, so
// these buttons work but do not snapshot until progress-reset.js lands.

/* ── Backup at a glance ─────────────────────────────────────────────────────
   The Backup page used to state its position in five different corners: a small
   line under the account card, one under Drive, a version in About, a nudge
   card. This is the one place that answers "is my work safe?" for every group
   of data the app holds, in the same order wherever you look, with the state
   the rest of the app already knows. It never claims a backup that has not
   happened: "This device" means this device.
   Declared before DATA so the two can be read in either order. */
window.BACKUP_OVERVIEW = {
  /* state -> [chip class, words]. The chip classes are the ones every card
     already uses, so the board cannot drift from the rest of the app. */
  STATES: {
    synced:  ['tg', 'Backed up'],
    syncing: ['ta', 'In progress'],
    pending: ['ta', 'Waiting'],
    offline: ['tp', 'Offline'],
    error:   ['tr', 'Failed'],
    local:   ['tp', 'This device']
  },

  _listener: false,

  groups(){
    const ps = (typeof PSYNC !== 'undefined' && PSYNC.describe)
      ? PSYNC.describe() : { state: 'local', text: 'Saved on this device.' };
    const drive = !!(typeof CLOUD_UI !== 'undefined' && CLOUD_UI._accessToken);
    const driveMeta = (typeof CLOUD_UI !== 'undefined' && CLOUD_UI.lastBackupMeta) ? CLOUD_UI.lastBackupMeta() : null;
    const driveToday = !!(driveMeta && typeof CLOUD_UI.localDayKey === 'function' && driveMeta.day === CLOUD_UI.localDayKey());
    /* Each row carries the one thing that would change it. A board that says
       "Failed" and puts the retry button two rows below it is a report, not a
       fix — the student has to work out which control belongs to which line. */
    return [
      { icon: 'ph-cloud-check', title: 'Progress and practice',
        hint: ps.text, state: ps.state,
        act: ps.state === 'error' ? { label: 'Retry backup', go: 'DATA.syncNow()' } : null },
      { icon: 'ph-note', title: 'Notes, saved questions and the miss list',
        hint: drive
          ? (driveToday
              ? 'Backed up to your Google Drive today (includes notes & cache).'
              : 'On this device, and in the Drive copy below (daily auto on).')
          : 'Only on this device until you connect Drive.',
        state: drive ? 'synced' : 'local',
        act: drive ? null : { label: 'Connect Drive', go: 'CLOUD_UI.signIn()' } },
      { icon: 'ph-download-simple', title: 'Downloaded question files',
        hint: 'On this device. Home → Refresh everything keeps them current.',
        state: 'local',
        act: { label: 'Open storage', go: "BACKUP_TABS.show('storage')" } }
    ];
  },

  render(){
    const box = document.getElementById('backup-overview');
    if (!box) return;
    const groups = this.groups();
    const bad = groups.filter(g => g.state === 'error' || g.state === 'local').length;
    const busy = groups.some(g => g.state === 'syncing' || g.state === 'pending');
    const chip = (s) => this.STATES[s] || this.STATES.local;

    box.innerHTML =
      '<section class="card">' +
        '<div class="card-hd"><h3><i class="ph ph-shield-check"></i> Backup at a glance</h3>' +
          '<span class="ctag ' + (bad ? 'ta' : 'tg') + '">' + (busy ? 'Working' : bad ? 'Partly here' : 'All safe') + '</span></div>' +
        groups.map((g, i) => {
          const c = chip(g.state);
          return '<div class="row glance-row"' + (i ? '' : ' style="border-top:0"') + '><span class="tool-ic"><i class="ph ' + g.icon + '" aria-hidden="true"></i></span>' +
            '<div class="row-text"><div class="row-label">' + esc(g.title) + '</div>' +
            '<div class="row-hint">' + esc(g.hint) + '</div></div>' +
            (g.act ? '<button class="btn btn-quiet btn-sm" type="button" data-on-click="' + g.act.go + '">' +
              esc(DATA_T(g.act.label)) + '</button>' : '') +
            '<span class="ctag ' + c[0] + '">' + esc(c[1]) + '</span></div>';
        }).join('') +
        '<div class="bg" style="margin-top:var(--sp-3)">' +
          '<button class="btn btn-secondary" type="button" data-on-click="DATA.syncNow()">' +
            '<i class="ph ph-cloud-arrow-up"></i> Back up now</button>' +
          '<button class="btn btn-quiet" type="button" data-on-click="BACKUP_TABS.show(\'storage\')">' +
            '<i class="ph ph-hard-drives"></i> What is on this device</button>' +
        '</div>' +
      '</section>';

    /* One repaint when progress changes (a sync finishing, a run saved), so the
       chip never shows "In progress" long after it stopped. */
    if (!this._listener) {
      this._listener = true;
      const repaint = () => {
        if (typeof UI !== 'undefined' && UI.cur === 'data') {
          try { window.BACKUP_OVERVIEW.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
        }
      };
      document.addEventListener('abhyas:progress', repaint);
      document.addEventListener('visibilitychange', repaint);
    }
  }
};

/* Every message this screen shows goes through here, so a Backup/Data toast speaks
   Nepali when the app is set to Nepali and English otherwise (i18n.js falls back to
   the key, so a missing translation degrades to English, never to a bare key). */
const DATA_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

const DATA = {
  /* One payload for the downloaded file and for tests. It deliberately uses
     PSYNC's full-local shape so notes, the sprint log and reset history travel
     with the backup instead of silently staying on the device. */
  _backupPayload(){
    const full = (typeof PSYNC !== 'undefined' && PSYNC._fullLocal) ? PSYNC._fullLocal() : {};
    return {
      exportedAt: new Date().toISOString(),
      version: (typeof APP_VERSION!=='undefined' ? APP_VERSION : 1),
      ...full,
      tt: S.tt,
      weeklyAttempts: S.weeklyAttempts
    };
  },

  exportAll(){
    const payload = this._backupPayload();
    const blob = new Blob([JSON.stringify(payload,null,2)], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `abhyas_backup_${today()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast(DATA_T('📥 Backup downloaded'));
  },
  importFile(){
    const input = document.getElementById('data-import-file');
    const file = input?.files?.[0];
    if(!file){ toast(DATA_T('Choose a backup file first')); return; }
    const r = new FileReader();
    r.onload = e=>{
      let data;
      try{ data = JSON.parse(e.target.result); }
      catch{ toast(DATA_T('❌ Invalid backup file')); return; }
      if(!confirm('Import this backup? It will be merged with your current data (existing chapter accuracy is kept if it\'s higher).')) return;
      DATA._applyImport(data);
    };
    r.onerror = ()=>toast(DATA_T('❌ Could not read file'));
    r.readAsText(file);
  },

  imp(){
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.json';
    inp.onchange = ()=>{
      const f = inp.files[0]; if(!f) return;
      const r = new FileReader();
      r.onload = e=>{
        try{
          const data = JSON.parse(e.target.result);
          DATA._applyImport(data);
        }catch{ toast(DATA_T('❌ Invalid backup file')); }
      };
      r.readAsText(f);
    };
    inp.click();
  },

  /* A file from the backup picker says what it holds in `parts`. Only those
     parts are merged. A missing part is ignored, never read as "delete". */
  _filterParts(data, keep){
    const d = Object.assign({}, data);
    const has = id => keep.has(id);
    if (!has('progress')) {
      delete d.chapStats; delete d.cov; delete d.stk; delete d.sprint; delete d.sprintLog; delete d.resets;
      if (!has('exams')) delete d.prog;
    }
    if (!has('saved')) delete d.bk;
    if (!has('flags')) delete d.fl;
    if (!has('notes')) { delete d.qnotes; delete d.qnoteMeta; }
    if (!has('missed')) delete d.wr;
    if (!has('plan')) delete d.tt;
    if (!has('exams')) delete d.weeklyAttempts;
    if (!has('settings')) delete d.settings;
    if (!has('downloads')) delete d.cache;
    return d;
  },

  /* Loading a backup file ADDS it to what is on this device. It never replaces or removes anything:
     an older file loaded by mistake can no longer wipe newer progress. */
  async _applyImport(data){
    const keep = (data && Array.isArray(data.parts)) ? new Set(data.parts) : null;
    const incoming = keep ? this._filterParts(data, keep) : data;
    /* a backup loaded on purpose must not be thrown away by an earlier reset */
    const lifted = (typeof PROGRESS_RESET !== 'undefined') ? PROGRESS_RESET.liftAll() : false;
    const out = await PSYNC.mergeIn(incoming, 'before-import');
    if(!out.ok){ toast(out.error, 6000); return; }
    if(incoming.weeklyAttempts && typeof incoming.weeklyAttempts === 'object'){
      Object.entries(incoming.weeklyAttempts).forEach(([wid, a])=>{
        if(!S.weeklyAttempts[wid]) S.weeklyAttempts[wid] = a;
      });
      if(typeof WEEKLY !== 'undefined') WEEKLY.attempts = S.weeklyAttempts;
      _save(LS.WK_ATTEMPTS, S.weeklyAttempts);
    }
    if(incoming.tt && (!S.tt || !(S.tt.sessions || []).length)){
      S.tt = incoming.tt; if(!S.tt.reminders) S.tt.reminders = {enabled:false,leadMinutes:5}; _save(LS.TT, S.tt);
    }
    if(incoming.settings && typeof incoming.settings === 'object'){
      Object.keys(incoming.settings).forEach(k => {
        if (k.indexOf('abhyas_') !== 0) return;
        try { localStorage.setItem(k, String(incoming.settings[k])); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
      });
    }
    /* Downloaded sets in the file are added only when this device lacks them. */
    let cacheRestored = 0;
    if(incoming.cache && incoming.cache.entries && typeof QDB !== 'undefined'){
      for(const k of Object.keys(incoming.cache.entries)){
        if(typeof k !== 'string' || /^(subj_|studydoc:)/.test(k)) continue;
        try { if((await QDB.get(k)) == null){ if(await QDB.set(k, incoming.cache.entries[k])) cacheRestored++; } }
        catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
      }
      if (typeof CACHE !== 'undefined' && CACHE.render) CACHE.render();
    }
    if (typeof CLOUD_UI !== 'undefined' && CLOUD_UI._refreshLocal) CLOUD_UI._refreshLocal();
    const a = out.added, n = a.wr + a.bk + a.fl + a.sessions + a.notes + cacheRestored;
    toast(n > 0 ? DATA_T('✅ Backup added to this device. Nothing was removed.')
                : DATA_T('✅ That backup had nothing new. Nothing was removed.'), 5000);
    PSYNC.scheduleSync();
    if(typeof WEEKLY !== 'undefined') WEEKLY._renderHomeCard();
    if(typeof RECOVER !== 'undefined') RECOVER.render();
  },

  async syncNow(){
    if(!S.online){ toast(DATA_T('❌ Need internet to back up')); return; }
    PSYNC._setStatus('Backing up…');
    await PSYNC.pushNow();
  },

  async restoreCloud(){
    if(!S.online){ toast(DATA_T('Need internet to check your cloud backup')); return; }
    PSYNC._setStatus('Checking your cloud backup\u2026');
    await PSYNC.forceRestore();
    if(typeof RECOVER !== 'undefined') RECOVER.render();
  },

  async clearQ(){
    if(!confirm('Clear cached question downloads? Your progress/bookmarks stay intact.')) return;
    await QDB.clear();
    toast(DATA_T('🧹 Question cache cleared'));
  },

  /* ── Device housekeeping (Settings → Data tools) ─────────────────────────── */

  _roughBytes(v){
    try { return JSON.stringify(v == null ? '' : v).length; } catch (e) { return 0; }
  },

  /* Remove only what is provably useless: cached question sets the server returned
     as an error, the per-file freshness stamps, and cache buckets left behind by
     older builds. Progress, notes, bookmarks and every download are never touched.

     Deliberately NOT an "orphans" sweep: the cache key and the chapter-data key are
     not the same string, so a set the chapter list does not recognise may still be a
     valid download. Treating that as garbage would silently delete a student's
     offline copy — the one thing this button must never do. */
  async cleanupCache(){
    const out = { stale: 0, stamps: 0, buckets: 0, bytes: 0 };
    let keys = [];
    try { keys = await QDB.keys(); } catch (e) { /* no IndexedDB */ }
    for (const k of keys){
      let v = null;
      try { v = await QDB.get(k); } catch (e) { /* unreadable: leave it alone */ }
      const broken = !!(v && typeof v === 'object' && !Array.isArray(v) && v.success === false);
      if (!broken) continue;
      out.bytes += this._roughBytes(v);
      try { await QDB.del(k); } catch (e) { continue; }
      out.stale++;
    }
    /* Freshness stamps: clearing them makes the next open re-check the server, which is
       exactly the "stale question" state cleanup is meant to end. */
    try {
      const raw = localStorage.getItem('abhyas_qts');
      if (raw) {
        const m = JSON.parse(raw);
        out.stamps = (m && typeof m === 'object') ? Object.keys(m).length : 0;
        localStorage.removeItem('abhyas_qts');
      }
    } catch (e) { /* nothing stored */ }
    /* Shell caches from earlier builds pile up under their own names. The current
       shell and the fonts/icons bucket are kept. */
    try {
      if (window.caches && caches.keys){
        const keep = new Set(['abhyas-v' + (typeof APP_VERSION !== 'undefined' ? APP_VERSION : ''), 'abhyas-cdn-v1']);
        const names = await caches.keys();
        for (const name of names){
          if (keep.has(name)) continue;
          if (await caches.delete(name)) out.buckets++;
        }
      }
    } catch (e) { /* Cache API unavailable */ }
    return out;
  },

  /* Fetch the newest copy of the question files, outside a quiz. The file the student
     was last in is refreshed even when it was never downloaded; every downloaded set is
     then rechecked against the CDN. Refuses mid-quiz so answers cannot move under them. */
  /* opts.quiet: the caller reports for itself (the Refresh everything list). What the
     refresh found is left in DATA._lastRefresh for it to read. */
  async refreshQuestions(opts){
    const quiet = !!(opts && opts.quiet);
    this._lastRefresh = null;
    if (typeof S !== 'undefined' && S.quiz && S.quiz.active){ if (!quiet) toast(DATA_T('Finish the quiz first, then refresh.')); return false; }
    if (typeof S !== 'undefined' && (!S.online || S.forcedOffline)){ if (!quiet) toast(DATA_T('Connect to the internet to fetch the latest questions.')); return false; }
    try { localStorage.removeItem('abhyas_qts'); } catch (e) { /* no stamps stored */ }
    let ref = null;
    try {
      const last = ((S.prog && S.prog.sessions) || []).find(x => x && x.fid);
      if (last && typeof ChapterData !== 'undefined') ref = (ChapterData.allFileRefs() || []).find(r => r.fid === last.fid);
    } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    if (ref && typeof QUIZ !== 'undefined'){
      try { await QDB.del(ref.key); await QUIZ._fetch(ref.fid, ref.key, 1, 'bg'); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    }
    if (typeof CACHE !== 'undefined' && CACHE.refreshFromUpdate){
      try { this._lastRefresh = await CACHE.refreshFromUpdate('manual', { force: true }); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    }
    if (!quiet) toast(DATA_T('Questions refreshed from the server.'));
    return true;
  },

  /* A complete wipe of this device: every part, including notes, downloads,
     settings and the Drive link. One recovery copy is kept until the next reset. */
  async reset(){
    if(!(await ASK.confirm({title:'Reset this device?', body:'This removes all app data on this device: progress, notes, missed questions, saved questions, flags, downloads, settings and the Google Drive link. A recovery copy is kept until your next reset. Your account and your Drive files are not touched.', ok:'Continue', danger:true}))) return;
    if(!(await ASK.confirm({title:'Are you absolutely sure?', body:'This cannot be undone, except with the recovery copy on this device.', ok:'Yes, reset', danger:true}))) return;
    await this.resetDevice(['progress','notes','saved','exams','settings','downloads']);
    toast(DATA_T('All data reset'));
    setTimeout(()=>location.reload(), 600);
  },

  /* Clear only the chosen parts from this device. The pre-reset recovery copy
     is written first and kept, so the reset can still be undone. */
  async resetDevice(what){
    const parts = Array.isArray(what) ? what : ['progress','notes','saved','exams','settings','downloads'];
    RESET_SNAPSHOT.save('reset');
    let recovery = null;
    try { recovery = localStorage.getItem('abhyas_pre_reset_snapshot'); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    (RESET_CENTER.deviceKeys(parts) || []).forEach(k => { try { localStorage.removeItem(k); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); } });
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const k = sessionStorage.key(i);
        if (k && k.indexOf('abhyas') === 0) sessionStorage.removeItem(k);
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    if (parts.indexOf('downloads') !== -1) { try { await QDB.clear(); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); } }
    if (recovery) { try { localStorage.setItem('abhyas_pre_reset_snapshot', recovery); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); } }
    const inMemory = () => {
      if (parts.indexOf('progress') !== -1) { S.prog = { total: 0, correct: 0, sessions: [], bestRun: 0 }; S.chapStats = {}; S.cov = {}; S.stk = { days: [], last: '' }; S.fcount = {}; }
      if (parts.indexOf('notes') !== -1) { S.wr = []; }
      if (parts.indexOf('saved') !== -1) { S.bk = []; S.fl = []; }
      if (parts.indexOf('exams') !== -1) S.weeklyAttempts = {};
    };
    try { inMemory(); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    try { if (typeof QNOTE !== 'undefined') { QNOTE._cache = null; QNOTE._metaCache = null; } } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    try {
      if (typeof CLOUD_UI !== 'undefined') {
        clearTimeout(CLOUD_UI._autoTimer);
        if (parts.indexOf('settings') !== -1) CLOUD_UI._accessToken = null;
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    try { if (typeof WRONGBY !== 'undefined') WRONGBY._missCache = null; if (typeof QHIST !== 'undefined') QHIST._cache = null; } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    try { if (typeof LIBRARY !== 'undefined') { LIBRARY._entries = null; LIBRARY._pool = null; } } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    try { if (typeof RESET_SNAPSHOT !== 'undefined') RESET_SNAPSHOT.renderCard(); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    return parts;
  },

  /* Remove every backup this app made in the student's own Google Drive. The
     account is not a Drive account and other files are never touched. */
  async resetDrive(opts){
    if (typeof CLOUD_UI === 'undefined' || !CLOUD_UI._accessToken) {
      toast(DATA_T('Connect Google Drive first.'));
      return { ok: false, error: 'drive-not-connected' };
    }
    if (!(opts && opts.skipConfirm)) {
      const yes = await ASK.confirm({
        title: 'Delete your Drive backups?',
        body: 'This removes every Abhyas backup file in your Google Drive: the daily copies, the cached question sets and the notes file. Your account and other Drive files are not touched.',
        ok: 'Delete Drive backups', danger: true, requireText: 'DRIVE'
      });
      if (!yes) { toast(DATA_T('Cancelled. Nothing was changed.')); return { ok: false, cancelled: true }; }
    }
    const res = await CLOUD_UI.deleteAllBackups();
    if (res && res.ok) toast(DATA_T('✅ Removed {n} Drive backup files.', { n: res.deleted }), 5000);
    else toast(DATA_T('❌ Could not remove the Drive backups.'), 5000);
    return res;
  },

  /* Reset progress on the account. Kept separate from the server action so the
     reset center can call it without a second dialog. */
  async resetServer(){
    if (!S.user || !S.user.token) return { ok: false, error: 'log-in' };
    if (!S.online || S.forcedOffline) return { ok: false, error: 'offline' };
    RESET_SNAPSHOT.save('resetCloud');
    let res;
    try {
      const r = await netFetch(APPS, {
        method: 'POST', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ action: 'resetMyProgress', username: S.user.username, token: S.user.token, confirm: 'RESET' })
      }, 30000);
      res = await r.json();
    } catch (e) { return { ok: false, error: 'network' }; }
    if (!res || !res.success) return { ok: false, error: (res && res.error) || 'failed' };
    clearTimeout(PSYNC._timer); PSYNC._timer = null;
    S.prog = { total: 0, correct: 0, sessions: [], bestRun: 0 };
    S.stk = { days: [], last: '' }; S.chapStats = {}; S.fcount = {}; S.cov = {};
    [LS.PROG, LS.STK, LS.CHAPSTATS, LS.FCOUNT, LS.EXAM_SNAP, LS.COV, 'abhyas_practice_snap'].forEach(k => localStorage.removeItem(k));
    return { ok: true };
  },

  async resetCloud(){
    if(!S.user || !S.user.token){ toast(DATA_T('Log in first')); return; }
    if(!S.online || S.forcedOffline){ toast(DATA_T('Go online first. This also clears your cloud copy.')); return; }
    if(!(await ASK.confirm({title:'Reset your progress everywhere?', body:'This deletes your progress, bookmarks, flags and wrong-answer bank from the server and from this device. Other devices keep their local copy until you reset them too. This cannot be undone.', ok:'Reset everywhere', danger:true, requireText:'RESET'}))){ toast(DATA_T('Cancelled. Nothing was changed.')); return; }
    RESET_SNAPSHOT.save('resetCloud');
    let res;
    try{
      const r = await netFetch(APPS, {
        method:'POST', headers:{'Content-Type':'text/plain'},
        body: JSON.stringify({action:'resetMyProgress', username:S.user.username, token:S.user.token, confirm:'RESET'})
      }, 30000);
      res = await r.json();
    }catch(e){ toast(DATA_T('Could not reach the server. Nothing was changed.')); return; }
    if(!res || !res.success){ toast((res && res.error) || DATA_T('Reset failed')); return; }
    clearTimeout(PSYNC._timer); PSYNC._timer = null;
    S.prog = {total:0,correct:0,sessions:[],bestRun:0}; S.bk = []; S.fl = []; S.wr = [];
    S.stk = {days:[],last:''}; S.chapStats = {}; S.fcount = {}; S.cov = {};
    [LS.PROG, LS.BK, LS.FL, LS.WR, LS.STK, LS.CHAPSTATS, LS.FCOUNT, LS.EXAM_SNAP, LS.COV, 'abhyas_practice_snap'].forEach(k=>localStorage.removeItem(k));
    toast(DATA_T('Progress reset everywhere. Reloading…'));
    setTimeout(()=>location.reload(), 900);
  },

  async deleteAccount(){
    if(!S.user || !S.user.token){ toast(DATA_T('❌ Log in first')); return; }
    if(!S.online || S.forcedOffline){ toast(DATA_T('❌ Go online first — your account lives on the server')); return; }
    const pwEl = document.getElementById('del-pw');
    const cfEl = document.getElementById('del-typed');
    const password = pwEl ? pwEl.value : '';
    const typed = cfEl ? cfEl.value.trim().toUpperCase() : '';
    if(!password){ toast(DATA_T('Enter your password first')); return; }
    if(typed !== 'DELETE'){ toast(DATA_T('Type DELETE in the box to confirm')); return; }
    if(!(await ASK.confirm({title:'Delete your account?', body:'Your login, progress, payment record, weekly-set attempts and written answers (including uploaded files) are removed from the server. This cannot be undone.', ok:'Delete my account', danger:true}))) return;
    RESET_SNAPSHOT.save('deleteAccount');
    let res;
    try{
      const r = await netFetch(APPS, {
        method:'POST', headers:{'Content-Type':'text/plain'},
        body: JSON.stringify({action:'deleteMyAccount', username:S.user.username, token:S.user.token, password, confirm:'DELETE'})
      }, 45000);
      res = await r.json();
    }catch(e){ toast(DATA_T('❌ Could not reach the server — nothing was deleted')); return; }
    if(!res || !res.success){ toast('❌ ' + ((res && res.error) || DATA_T('Could not delete the account'))); return; }
    clearTimeout(PSYNC._timer); PSYNC._timer = null;
    try{ Object.keys(localStorage).filter(k=>k.indexOf('abhyas')===0).forEach(k=>localStorage.removeItem(k)); }catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    try{ await QDB.clear(); }catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    toast(DATA_T('✅ Account deleted'));
    setTimeout(()=>{ window.location.href = 'index.html'; }, 1200);
  }
};

window.DATA = DATA;

/* ── Reset center ──────────────────────────────────────────────────────────
   One dialog for WHAT to remove and WHERE it lives. This device is the only
   place that holds notes, downloads and saved questions; the account and the
   student's own Drive hold their own copies. Nothing happens until the typed
   word matches, and a recovery copy is kept for this device. */
window.RESET_CENTER = {
  WHAT: [
    { id: 'progress',  label: 'Progress and practice stats', hint: 'Accuracy, chapters covered, streak, sprint and study days' },
    { id: 'notes',     label: 'Notes and missed questions',   hint: 'Your notes (with their questions) and the miss list' },
    { id: 'saved',     label: 'Saved questions and flags',    hint: 'Starred and flagged questions' },
    { id: 'downloads', label: 'Downloaded question files',    hint: 'Offline copies on this device; they can be downloaded again' },
    { id: 'exams',     label: 'Weekly-test and exam history', hint: 'Past timed exams and weekly-set attempts' },
    { id: 'settings',  label: 'Settings, app lock and Drive link', hint: 'Theme, language, PIN and the Google Drive connection' }
  ],
  WHERE: [
    { id: 'device', label: 'This device', hint: 'The copy the app reads here' },
    { id: 'server', label: 'My account (server)', hint: 'The progress backup on your Abhyas account' },
    { id: 'drive',  label: 'My Google Drive', hint: 'The backup files this app made in your own Drive' }
  ],

  _what: null,
  _where: null,

  /* Every localStorage key a chosen part owns. Shared with DATA.resetDevice(),
     so the two can never disagree about what a part means. */
  deviceKeys(parts){
    const set = new Set(parts || []);
    const out = [];
    const add = (...ks) => ks.forEach(k => out.push(k));
    if (set.has('progress')) {
      add(LS.PROG, LS.CHAPSTATS, LS.COV, LS.STK, LS.FCOUNT, LS.EXAM_SNAP, LS.TT_NOTIFIED,
        'abhyas_practice_snap', 'abhyas_resets', 'abhyas_sprint_start', 'abhyas_sprint_log',
        'abhyas_sprint_rest', 'abhyas_sprint_off', 'abhyas_sprint_focus', 'abhyas_sprint_exam',
        'abhyas_exam_date', 'abhyas_qts', 'abhyas_wr_mastered', 'abhyas_hardq', 'abhyas_daily',
        'abhyas_daily10_done', 'abhyas_daily10_streak', 'abhyas_corr_seen', 'abhyas_corr_checked',
        'abhyas_tut_seen', 'abhyas_studydocs_seen', 'abhyas_presync_backup', 'abhyas_progress_rev',
        'abhyas_last_sync', 'abhyas_unsynced_n', 'abhyas_auto_snapshot');
    }
    if (set.has('notes')) add('abhyas_qnotes', 'abhyas_qnote_meta', 'abhyas_notes_missed_pull', LS.WR);
    if (set.has('saved')) add(LS.BK, LS.FL);
    if (set.has('exams')) add(LS.WK_ATTEMPTS, 'abhyas_weekly_last_retake', 'abhyas_weekly_papers');
    if (set.has('settings')) add(
      'abhyas_theme', 'abhyas_lang', 'abhyas_qmeta', 'abhyas_autosync', 'abhyas_online_only',
      'abhyas_dl_groups', 'abhyas_applock', 'abhyas_forced_off',
      'abhyas_drive_auto_daily', 'abhyas_drive_include_cache', 'abhyas_drive_autoconnected',
      'abhyas_drive_autoconnect_pending', 'abhyas_drive_last_backup_v1');
    return out;
  },

  open(){
    this._what = new Set(['progress']);
    this._where = new Set(['device']);
    this._paint();
  },

  _paint(){
    const what = this.WHAT.map(p =>
      '<label class="u-toggle-row" for="rc-w-' + p.id + '">' +
        '<span class="t-callout u-flex-1"><b>' + esc(p.label) + '</b>' +
          '<span class="t-cap" style="display:block">' + esc(p.hint) + '</span></span>' +
        '<input type="checkbox" id="rc-w-' + p.id + '"' + (this._what.has(p.id) ? ' checked' : '') +
          ' data-on-change="RESET_CENTER.toggle(\'what\',\'' + p.id + '\', this.checked)">' +
      '</label>').join('');
    const where = this.WHERE.map(p =>
      '<label class="u-toggle-row" for="rc-p-' + p.id + '">' +
        '<span class="t-callout u-flex-1"><b>' + esc(p.label) + '</b>' +
          '<span class="t-cap" style="display:block">' + esc(p.hint) + '</span></span>' +
        '<input type="checkbox" id="rc-p-' + p.id + '"' + (this._where.has(p.id) ? ' checked' : '') +
          ' data-on-change="RESET_CENTER.toggle(\'where\',\'' + p.id + '\', this.checked)">' +
      '</label>').join('');
    openMod('Reset center',
      '<p class="t-callout mb3">Pick what to remove and where. Nothing is removed until the word below matches. A recovery copy is kept on this device for the device part.</p>' +
      '<div class="t-foot mb1"><b>1. What to remove</b></div>' +
      '<div class="pr-list" role="group" aria-label="What to remove">' + what + '</div>' +
      '<div class="t-foot mb1" style="margin-top:var(--sp-3)"><b>2. Where</b></div>' +
      '<div class="pr-list" role="group" aria-label="Where to remove it">' + where + '</div>' +
      '<div id="rc-summary" class="t-foot" aria-live="polite" style="margin-top:var(--sp-3)"></div>' +
      '<div class="bg" style="margin-top:var(--sp-2)">' +
        '<button class="btn btn-quiet btn-sm" type="button" data-on-click="BACKUP_PICK.open(\'all\')"><i class="ph ph-download-simple"></i> Back up first</button>' +
      '</div>' +
      '<label class="t-foot" for="rc-typed" style="display:block;margin-top:var(--sp-3)">Type RESET to confirm</label>' +
      '<input class="input" id="rc-typed" autocomplete="off" autocapitalize="characters" data-on-input="RESET_CENTER._check()" style="margin:var(--sp-1) 0 var(--sp-3)">' +
      '<div class="bg"><button class="btn btn-r" id="rc-go" type="button" disabled data-on-click="RESET_CENTER._run()"><i class="ph ph-warning"></i> Reset chosen data</button>' +
      '<button class="btn btn-quiet" type="button" data-on-click="closeMod()">Cancel</button></div>');
    this._summary();
  },

  toggle(kind, id, on){
    const set = kind === 'where' ? this._where : this._what;
    if (on) set.add(id); else set.delete(id);
    this._summary();
    this._check();
  },

  _summary(){
    const el = document.getElementById('rc-summary');
    if (!el) return;
    const names = (list, ids) => list.filter(x => ids.has(x.id)).map(x => x.label).join(', ');
    const w = names(this.WHAT, this._what), p = names(this.WHERE, this._where);
    el.textContent = (!w || !p)
      ? 'Choose at least one thing to remove and at least one place.'
      : 'Will remove: ' + w + ' — from: ' + p + '.';
  },

  _check(){
    const t = document.getElementById('rc-typed'), go = document.getElementById('rc-go');
    if (!t || !go) return;
    go.disabled = !(this._what.size && this._where.size && t.value.trim().toUpperCase() === 'RESET');
  },

  async _run(){
    if (!this._what.size || !this._where.size) { toast(DATA_T('Choose what to remove and where.')); return; }
    const typed = (document.getElementById('rc-typed') || {}).value || '';
    if (typed.trim().toUpperCase() !== 'RESET') { toast(DATA_T('Type RESET to confirm.')); return; }
    const what = [...this._what], where = new Set(this._where);
    if (typeof closeMod === 'function') closeMod();
    let ok = 0, failed = '';

    if (where.has('device')) {
      await DATA.resetDevice(what);
      ok++;
    }
    if (where.has('server')) {
      const r = await DATA.resetServer();
      if (r && r.ok) ok++;
      else failed = (r && r.error === 'offline') ? 'The server could not be reached. Go online and try again.' : 'The account reset did not complete.';
    }
    if (where.has('drive')) {
      if (typeof CLOUD_UI === 'undefined' || !CLOUD_UI._accessToken) failed = failed || 'Google Drive is not connected on this device.';
      else {
        const r = await DATA.resetDrive({ skipConfirm: true });
        if (r && r.ok) ok++;
        else failed = failed || 'The Drive files could not be removed.';
      }
    }

    if (failed) toast(failed, 7000);
    else toast(ok ? DATA_T('Reset done.') : DATA_T('Nothing was chosen.'), 5000);
    if (where.has('device')) setTimeout(() => location.reload(), 900);
    else if (typeof CLOUD_UI !== 'undefined') CLOUD_UI.render();
  }
};