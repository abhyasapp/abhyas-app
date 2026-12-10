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

  /* Loading a backup file ADDS it to what is on this device. It never replaces or removes anything:
     an older file loaded by mistake can no longer wipe newer progress. */
  async _applyImport(data){
    /* a backup loaded on purpose must not be thrown away by an earlier reset */
    const lifted = (typeof PROGRESS_RESET !== 'undefined') ? PROGRESS_RESET.liftAll() : false;
    const out = await PSYNC.mergeIn(data, 'before-import');
    if(!out.ok){ toast(out.error, 6000); return; }
    /* the study plan is not part of cloud sync, so a file only fills it in when this device has none */
    if(data.tt && (!S.tt || !(S.tt.sessions || []).length)){
      S.tt = data.tt; if(!S.tt.reminders) S.tt.reminders = {enabled:false,leadMinutes:5}; _save(LS.TT, S.tt);
    }
    if(data.weeklyAttempts && typeof data.weeklyAttempts === 'object'){
      Object.entries(data.weeklyAttempts).forEach(([wid, a])=>{
        if(!S.weeklyAttempts[wid]) S.weeklyAttempts[wid] = a;
      });
      if(typeof WEEKLY !== 'undefined') WEEKLY.attempts = S.weeklyAttempts;
      _save(LS.WK_ATTEMPTS, S.weeklyAttempts);
    }
    const a = out.added, n = a.wr + a.bk + a.fl + a.sessions + a.notes;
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

  async reset(){
    if(!(await ASK.confirm({title:'Reset this device?', body:'This deletes ALL progress, bookmarks, flags, wrong answers and study plan on this device. Your cloud backup is not touched.', ok:'Continue', danger:true}))) return;
    if(!(await ASK.confirm({title:'Are you absolutely sure?', body:'This cannot be undone.', ok:'Yes, reset', danger:true}))) return;
    RESET_SNAPSHOT.save('reset');
    /* Keep the just-made recovery copy, but clear every user-scoped key —
       notes, sprint history, weekly attempts, queued reports and sync state
       were previously left behind even though this dialog promises all data. */
    let recovery = null;
    try { recovery = localStorage.getItem('abhyas_pre_reset_snapshot'); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    if (typeof AUTH !== 'undefined' && AUTH._clearUserScopedData) AUTH._clearUserScopedData();
    else [LS.PROG,LS.BK,LS.FL,LS.WR,LS.TT,LS.STK,LS.CHAPSTATS,LS.EXAM_SNAP,LS.TT_NOTIFIED,LS.FCOUNT,LS.COV,'abhyas_practice_snap'].forEach(k=>localStorage.removeItem(k));
    if (recovery) { try { localStorage.setItem('abhyas_pre_reset_snapshot', recovery); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); } }
    S.fcount = {};
    try { localStorage.removeItem(LS.FCOUNT); } catch (e) { window.warnCaught && window.warnCaught('js/features/data.js', e); }
    toast(DATA_T('All data reset'));
    location.reload();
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