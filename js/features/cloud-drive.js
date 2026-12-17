// js/features/cloud-drive.js — daily automatic Google Drive backup (progress,
// notes, wrong bank, bookmarks + cached QDB question sets) and manual restore.

/* One place for this screen's messages, so they follow the app's language.
   I18N falls back to the English key, so an untranslated string still reads. */
const DRIVE_T = (s, v) => (typeof I18N !== 'undefined'
  ? I18N.t(s, v)
  : String(s).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m)));

window.CLOUD_UI = {
  _tokenClient: null,
  _accessToken: null,
  _backingUp: false,
  _initTries: 0,
  _userInitiated: false,

  META_KEY: 'abhyas_drive_last_backup_v1',
  AUTO_KEY: 'abhyas_drive_auto_daily',
  CACHE_KEY: 'abhyas_drive_include_cache',
  /* One small dated file per day, seven kept, instead of one file that is
     overwritten. A bad state saved today no longer replaces yesterday's good
     copy: the copies list lets a student go back to an older one. The saved
     question sets stay in one file (they are large and change far less often). */
  PREFIX: 'abhyas_backup_',
  KEEP: 7,
  FILE_NAME: 'abhyas_backup.json',        /* copies made before 3.04, read as a fallback */
  CACHE_FILE_NAME: 'abhyas_cache_backup.json',
  /* A small file with only notes (and their questions) and the miss list. It
     makes "Get notes + missed only" a short read: no chapter set is downloaded. */
  SMALL_FILE_NAME: 'abhyas_notes_missed.json',
  PULL_FILE_NAME: 'abhyas_notes_missed_pull',  /* last small pull, kept on this device */

  localDayKey(d) {
    const dt = d instanceof Date ? d : new Date(d || Date.now());
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const day = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  },

  autoEnabled() {
    try { return localStorage.getItem(this.AUTO_KEY) !== '0'; }
    catch (e) { return true; }
  },
  setAutoEnabled(on) {
    try { localStorage.setItem(this.AUTO_KEY, on ? '1' : '0'); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    this.render();
  },

  includeCache() {
    try { return localStorage.getItem(this.CACHE_KEY) !== '0'; }
    catch (e) { return true; }
  },
  setIncludeCache(on) {
    try { localStorage.setItem(this.CACHE_KEY, on ? '1' : '0'); }
    catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    this.render();
  },

  lastBackupMeta() {
    try {
      const raw = localStorage.getItem(this.META_KEY);
      if (!raw) return null;
      const obj = JSON.parse(raw);
      return (obj && typeof obj === 'object') ? obj : null;
    } catch (e) { return null; }
  },

  shouldAutoBackup(now) {
    if (!this.autoEnabled() || !this._accessToken || this._backingUp) return false;
    if (typeof S === 'undefined' || !S || !S.user || !S.user.username) return false;
    if (S.online === false || S.forcedOffline) return false;
    const today = this.localDayKey(now || new Date());
    const meta = this.lastBackupMeta();
    if (meta && meta.day === today && (!meta.user || meta.user === S.user.username)) return false;
    return true;
  },

  init() {
    if (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) {
      if (this._initTries++ < 15) setTimeout(() => this.init(), 1000);
      return;
    }
    this._tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: (typeof ABHYAS_CONFIG !== 'undefined' && ABHYAS_CONFIG.GOOGLE_CLIENT_ID) || '',
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: (tokenResponse) => {
        const userInitiated = !!this._userInitiated;
        this._userInitiated = false;
        if (!tokenResponse || tokenResponse.error !== undefined) {
          if (userInitiated && typeof toast === 'function') toast(DRIVE_T('Google Drive connection failed.'), 4000);
          this.render();
          return;
        }
        this._accessToken = tokenResponse.access_token;
        this.render();
        try { localStorage.setItem('abhyas_drive_autoconnected', '1'); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
        if (userInitiated && typeof toast === 'function') toast(DRIVE_T('Connected to Google Drive.'));
        setTimeout(() => { this.maybeAutoBackup().catch(() => {}); }, 800);
      },
      error_callback: () => {
        const userInitiated = !!this._userInitiated;
        this._userInitiated = false;
        if (userInitiated && typeof toast === 'function') toast(DRIVE_T('Google Drive connection failed.'), 4000);
        this.render();
      }
    });
    this.render();
    try {
      const pending = localStorage.getItem('abhyas_drive_autoconnect_pending') === '1';
      if (pending) localStorage.removeItem('abhyas_drive_autoconnect_pending');
      setTimeout(() => { this._tryBackgroundConnect(); }, pending ? 1200 : 1800);
    } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
  },

  /* Try to connect to Google Drive without user action. prompt: 'none' asks
     Google for a token with no UI; if the user must choose an account or
     grant access, it fails quietly and the Sign in button stays available. */
  _tryBackgroundConnect() {
    if (this._accessToken || this._silentTried || !this._tokenClient) return false;
    if (!this.autoEnabled()) return false;
    if (typeof S === 'undefined' || !S || !S.user || !S.user.username) return false;
    if (S.online === false || S.forcedOffline) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    this._silentTried = true;
    this._userInitiated = false;
    try { this._tokenClient.requestAccessToken({ prompt: 'none' }); return true; }
    catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); return false; }
  },

  signIn() {
    if (!this._tokenClient) {
      if (typeof toast === 'function') toast(DRIVE_T('Google sign-in is still loading — try again in a moment.'), 3500);
      return;
    }
    this._userInitiated = true;
    this._tokenClient.requestAccessToken();
  },

  signOut() {
    this._accessToken = null;
    this.render();
    if (typeof toast === 'function') toast(DRIVE_T('Disconnected from Google Drive.'));
  },

  _readQNotes(){
    try {
      const raw = localStorage.getItem('abhyas_qnotes');
      const obj = raw ? JSON.parse(raw) : {};
      return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
    } catch (e) { return {}; }
  },

  _readQMeta(){
    try {
      const raw = localStorage.getItem('abhyas_qnote_meta');
      const obj = raw ? JSON.parse(raw) : {};
      return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
    } catch (e) { return {}; }
  },

  /* The question copy of a note. The newer save wins; with no time on either
     side the local copy is kept, so a pull can never shrink a note. */
  _mergeQMeta(remote){
    if (!remote || typeof remote !== 'object' || Array.isArray(remote)) return 0;
    const local = this._readQMeta();
    let added = 0;
    Object.keys(remote).forEach((k) => {
      const val = remote[k];
      if (!val || typeof val !== 'object') return;
      const prev = local[k] && typeof local[k] === 'object' ? local[k] : null;
      if (!prev || (Number(val.at) || 0) > (Number(prev.at) || 0)) { local[k] = val; added++; }
    });
    try { localStorage.setItem('abhyas_qnote_meta', JSON.stringify(local)); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    return added;
  },

  /* Merge notes. A remote note lands when this device has none, or when the
     remote save is newer. Without a time on both sides the old safe rule still
     holds: a note already written here is never overwritten. */
  _mergeQNotes(remote, remoteMeta){
    if (!remote || typeof remote !== 'object' || Array.isArray(remote)) return 0;
    const local = this._readQNotes();
    const lmeta = this._readQMeta();
    const rmeta = (remoteMeta && typeof remoteMeta === 'object' && !Array.isArray(remoteMeta)) ? remoteMeta : {};
    let added = 0, changed = 0;
    Object.keys(remote).forEach((k) => {
      const val = remote[k];
      if (!val || typeof val !== 'string') return;
      const has = !!String(local[k] || '').trim();
      if (!has) { local[k] = val; added++; return; }
      const lt = Number((lmeta[k] && lmeta[k].at) || 0);
      const rt = Number((rmeta[k] && rmeta[k].at) || 0);
      if (rt && lt && rt > lt && String(local[k]) !== val) { local[k] = val; changed++; }
    });
    try { localStorage.setItem('abhyas_qnotes', JSON.stringify(local)); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    return added + changed;
  },

  async _collectCacheEntries() {
    const entries = {};
    if (typeof QDB === 'undefined' || !QDB.keys || !QDB.get) return { entries, count: 0 };
    const keys = await QDB.keys();
    for (const k of keys) {
      if (typeof k !== 'string' || /^studydoc:/i.test(k)) continue;
      try {
        const val = await QDB.get(k);
        if (val != null) entries[k] = val;
      } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    }
    return { entries, count: Object.keys(entries).length };
  },

    /* The part of a miss row that makes it readable and reviewable elsewhere:
     the question, its options, the answer and the misses. Pictures are left out
     to keep the small file small. */
  _trimWr(rows){
    if (!Array.isArray(rows)) return [];
    return rows.filter(q => q && typeof q === 'object').map(q => ({
      uid: q.uid, qid: q.qid, nid: q.nid, pqn: q.pqn,
      q: String(q.q || q.question || ''),
      options: Array.isArray(q.options) ? q.options.map(String) : [],
      correct: q.correct,
      explanation: String(q.explanation || ''),
      fileId: q.fileId, misses: q.misses, wrongCount: q.wrongCount,
      _addedAt: q._addedAt, _nextDue: q._nextDue, _withdrawn: q._withdrawn || false,
      _note: q._note, _reason: q._reason
    }));
  },

  async _uploadFile(fileName, payload){
    const metadata = { name: fileName, parents: ['appDataFolder'] };
    const form = new FormData();
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
    form.append('file', new Blob([JSON.stringify(payload)], { type: 'application/json' }));

    const searchUrl = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent("name='" + fileName + "'")}`;
    const searchRes = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${this._accessToken}` }
    });
    if (!searchRes.ok) throw new Error('Drive search failed');
    const searchData = await searchRes.json();

    let url = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
    let method = 'POST';
        if (searchData && searchData.files && searchData.files.length > 0) {
      url = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(searchData.files[0].id)}?uploadType=multipart`;
      method = 'PATCH';
    }

    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${this._accessToken}` },
      body: form
    });
    if (!res.ok) throw new Error('Upload failed');
    return res.json();
  },

  /* Every dated copy on Drive, newest first. The daily name sorts by date, so
     the list needs no timestamp sort. */
  async listCopies() {
    if (!this._accessToken) return [];
    const q = encodeURIComponent("name contains '" + this.PREFIX + "' and trashed = false");
    const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}` +
      '&orderBy=name desc&pageSize=50&fields=files(id,name,size,modifiedTime)';
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${this._accessToken}` } });
      if (!res.ok) return [];
      const data = await res.json();
      const files = (data && Array.isArray(data.files)) ? data.files : [];
      return files
        .map(f => {
          const m = /^abhyas_backup_(\d{4}-\d{2}-\d{2})(-parts)?\.json$/.exec(String(f.name || ''));
          return m ? { id: f.id, name: f.name, day: m[1], parts: !!m[2], size: Number(f.size) || 0, modifiedTime: f.modifiedTime || '' } : null;
        })
        .filter(Boolean)
        .sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
    } catch (e) {
      window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e);
      return [];
    }
  },

  async _deleteFile(id) {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this._accessToken}` }
    });
    return res.ok || res.status === 404;
  },

  /* Keep the newest KEEP dated copies and remove the rest. */
  async _pruneCopies(copies) {
    const list = Array.isArray(copies) ? copies : await this.listCopies();
    const extra = list.slice(this.KEEP);
    for (const f of extra) {
      try { await this._deleteFile(f.id); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    }
    return extra.length;
  },

  async _downloadById(id) {
    const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, {
      headers: { Authorization: `Bearer ${this._accessToken}` }
    });
    if (!res.ok) return null;
    return res.json();
  },

  async _downloadFile(fileName) {
    const searchUrl = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent("name='" + fileName + "'")}`;
    const searchRes = await fetch(searchUrl, {
      headers: { Authorization: `Bearer ${this._accessToken}` }
    });
    if (!searchRes.ok) return null;
    const searchData = await searchRes.json();
    if (!searchData || !searchData.files || !searchData.files.length) return null;
    const fileId = searchData.files[0].id;
    const dlRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: { Authorization: `Bearer ${this._accessToken}` }
    });
    if (!dlRes.ok) return null;
    return dlRes.json();
  },

  async backup(opts) {
    const silent = !!(opts && opts.silent);
    if (!this._accessToken) {
      if (!silent) this.signIn();
      return { ok: false, skipped: true };
    }
    if (typeof S === 'undefined' || !S || !S.user) return { ok: false, skipped: true };
    if (this._backingUp) return { ok: false, busy: true };

    this._backingUp = true;
    try {
      if (!silent && typeof toast === 'function') toast(DRIVE_T('Backing up to Drive…'), 3000);
      const qnotes = this._readQNotes();
      const qnoteMeta = this._readQMeta();
      const payload = {
        exportedAt: new Date().toISOString(),
        version: (typeof APP_VERSION !== 'undefined' ? APP_VERSION : '1.0'),
        prog: S.prog,
        chapStats: S.chapStats,
        cov: S.cov,
        bk: S.bk,
        fl: S.fl,
        wr: S.wr,
        stk: S.stk,
        tt: S.tt,
        qnotes,
        qnoteMeta
      };
      const copyName = this.PREFIX + this.localDayKey(new Date()) + '.json';
      await this._uploadFile(copyName, payload);
      let pruned = 0;
      try { pruned = await this._pruneCopies(); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }

      /* The small notes + miss file. Written when notes or missed items exist, so
         "Get notes + missed only" has a short file to read without creating an empty
         extra file in Drive. */
      if (Object.keys(qnotes).length > 0 || (Array.isArray(S.wr) && S.wr.length > 0)) {
        try {
          await this._uploadFile(this.SMALL_FILE_NAME, {
            exportedAt: payload.exportedAt,
            version: payload.version,
            notes: qnotes,
            qnoteMeta,
            wr: this._trimWr(S.wr)
          });
        } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
      }

      let cachedSets = 0;
      if (this.includeCache() && typeof QDB !== 'undefined') {
        const collected = await this._collectCacheEntries();
        cachedSets = collected.count;
        if (cachedSets > 0) {
          await this._uploadFile(this.CACHE_FILE_NAME, {
            exportedAt: payload.exportedAt,
            entries: collected.entries
          });
        }
      }

      const meta = {
        user: S.user.username || '',
        day: this.localDayKey(new Date()),
        at: Date.now(),
        notes: Object.keys(qnotes).length,
        missed: Array.isArray(S.wr) ? S.wr.length : 0,
        cachedSets,
        copy: copyName,
        pruned
      };
      this._lastPushedAt = meta.at;
      clearTimeout(this._autoTimer); this._autoTimer = null;
      try { localStorage.setItem(this.META_KEY, JSON.stringify(meta)); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
      this.render();
      if (typeof SYNC_LOG !== 'undefined') SYNC_LOG.record('drive', 'Drive backup saved (' + meta.notes + ' notes, ' + cachedSets + ' sets)', { copy: copyName });
      if (!silent && typeof toast === 'function') toast(DRIVE_T('✅ Backup saved to Google Drive.'));
      this.loadCopies();
      return { ok: true, notes: meta.notes, cachedSets, copy: copyName, pruned };
    } catch (e) {
      console.error(e);
      if (typeof SYNC_LOG !== 'undefined') SYNC_LOG.record('err', 'Drive backup failed: ' + ((e && e.message) || 'error'));
      if (!silent && typeof toast === 'function') toast(DRIVE_T('❌ Drive backup failed.'), 5000);
      return { ok: false, error: e && e.message };
    } finally {
      this._backingUp = false;
    }
  },

  async maybeAutoBackup(now) {
    if (!this.shouldAutoBackup(now)) return { skipped: true };
    return this.backup({ silent: true });
  },

  /* After the day's paper: make today's copy without asking, but only when the
     newest copy on Drive is from an earlier day. So the seven copies appear on
     their own, and a second paper on the same day costs no upload. */
  async afterPaper() {
    if (!this._accessToken || !this.autoEnabled() || this._backingUp || this._paperBackup) return { skipped: 'setup' };
    if (typeof S !== 'undefined' && S && (S.online === false || S.forcedOffline)) return { skipped: 'offline' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { skipped: 'offline' };
    const today = this.localDayKey(new Date());
    let newest = null;
    try {
      const copies = await this.listCopies();
      newest = copies.length ? copies[0].day : null;
    } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    if (newest && newest >= today) return { skipped: 'fresh', newest };
    this._paperBackup = true;
    try { return await this.backup({ silent: true }); }
    finally { this._paperBackup = false; }
  },

  /* which: a copy id from listCopies(), or nothing for the newest. An older copy
     can be restored, which is the point of keeping seven of them. */
  async restore(which) {
    if (!this._accessToken) {
      this.signIn();
      return { ok: false, skipped: true };
    }
    if (typeof S === 'undefined' || !S || !S.user) return { ok: false };

    try {
      if (typeof toast === 'function') toast(DRIVE_T('Searching Drive…'), 3000);
      let useId = (which && typeof which === 'object') ? which.id : (typeof which === 'string' ? which : '');
      let usedDay = (which && typeof which === 'object' && which.day) ? which.day : '';
      if (!useId) {
        const copies = await this.listCopies();
        if (copies.length) { useId = copies[0].id; usedDay = copies[0].day; }
      }
      /* No dated copy yet (a backup from before 3.04): read the old file. */
      const data = useId ? await this._downloadById(useId) : await this._downloadFile(this.FILE_NAME);
      if (!data) {
        if (typeof toast === 'function') toast(DRIVE_T('No backup found in Drive.'));
        return { ok: false, notFound: true };
      }

      if (data.qnotes) this._mergeQNotes(data.qnotes);

      let mergedOk = true;
      let mergeErr = '';
      if (typeof PSYNC !== 'undefined' && PSYNC.mergeIn) {
        const out = await PSYNC.mergeIn(data, 'before-restore');
        mergedOk = !!(out && out.ok);
        mergeErr = (out && out.error) || '';
      }
      if (!mergedOk) {
        if (typeof toast === 'function') toast(DRIVE_T('Restore failed: {why}', { why: mergeErr }));
        return { ok: false, error: mergeErr };
      }

      let cacheRestored = 0;
      if (typeof QDB !== 'undefined' && QDB.get && QDB.set) {
        try {
          const cacheData = await this._downloadFile(this.CACHE_FILE_NAME);
          const entries = (cacheData && cacheData.entries && typeof cacheData.entries === 'object') ? cacheData.entries : null;
          if (entries) {
            for (const k of Object.keys(entries)) {
              if (typeof k !== 'string' || /^studydoc:/i.test(k)) continue;
              const existing = await QDB.get(k);
              if (existing == null) {
                const saved = await QDB.set(k, entries[k]);
                if (saved !== false) cacheRestored++;
              }
            }
          }
        } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
      }

      this._refreshLocal();
      if (typeof CACHE !== 'undefined' && CACHE.render) CACHE.render();
      if (typeof SYNC_LOG !== 'undefined') SYNC_LOG.record('drive', 'Restored Drive copy' + (usedDay ? ' (' + usedDay + ')' : ''), { cacheRestored });
      if (typeof toast === 'function') toast(DRIVE_T(usedDay ? '✅ Restored the copy from {day}.' : '✅ Restored from Drive.', { day: usedDay }));
      return { ok: true, cacheRestored };
    } catch (e) {
      console.error(e);
      if (typeof SYNC_LOG !== 'undefined') SYNC_LOG.record('err', 'Drive restore failed: ' + ((e && e.message) || 'error'));
      if (typeof toast === 'function') toast(DRIVE_T('❌ Could not restore from Drive.'), 5000);
      return { ok: false, error: e && e.message };
    }
  },

  /* Pull ONLY notes (with their question) and missed questions. One small file,
     no chapter sets are fetched or written, so this is quick on a phone.
     Falls back to the newest daily copy when the small file does not exist yet. */
  async pullNotesOnly(){
    if (!this._accessToken) { this.signIn(); return { ok: false, skipped: true }; }
    if (typeof S === 'undefined' || !S || !S.user) return { ok: false };
    try {
      if (typeof toast === 'function') toast(DRIVE_T('Reading your notes from Drive…'), 3000);
      let small = await this._downloadFile(this.SMALL_FILE_NAME);
      if (small && small.notes) {
        /* keep the pulled copy on this device so it opens instantly next time */
        try { localStorage.setItem(this.PULL_FILE_NAME, JSON.stringify(small)); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
      }
      let source = small;
      if (!source || !source.notes) {
        const copies = await this.listCopies();
        const newest = copies.length ? copies[0] : null;
        const data = newest ? await this._downloadById(newest.id) : await this._downloadFile(this.FILE_NAME);
        if (!data) {
          if (typeof toast === 'function') toast(DRIVE_T('No backup found in Drive.'));
          return { ok: false, notFound: true };
        }
        source = { notes: data.qnotes || {}, qnoteMeta: data.qnoteMeta || {}, wr: data.wr || [] };
      }

      const addedNotes = this._mergeQNotes(source.notes, source.qnoteMeta);
      this._mergeQMeta(source.qnoteMeta);
      const addedMissed = this._mergeWr(source.wr);
      this._refreshLocal();
      if (typeof SYNC_LOG !== 'undefined') SYNC_LOG.record('drive', 'Pulled notes from Drive (+' + addedNotes + ' notes, +' + addedMissed + ' missed)');
      if (typeof toast === 'function') {
        toast(DRIVE_T('✅ Got {n} notes and {m} missed questions. Nothing was removed.',
          { n: addedNotes, m: addedMissed }), 5000);
      }
      return { ok: true, notes: addedNotes, missed: addedMissed };
    } catch (e) {
      console.error(e);
      if (typeof SYNC_LOG !== 'undefined') SYNC_LOG.record('err', 'Drive notes pull failed: ' + ((e && e.message) || 'error'));
      if (typeof toast === 'function') toast(DRIVE_T('❌ Could not read the notes from Drive.'), 5000);
      return { ok: false, error: e && e.message };
    }
  },

  /* The miss list is a union: a question missed on either device is kept once. */
  _mergeWr(remote){
    const rows = Array.isArray(remote) ? remote : [];
    if (!rows.length) return 0;
    if (typeof S === 'undefined' || !S) return 0;
    const before = (Array.isArray(S.wr) ? S.wr : []).length;
    try {
      if (typeof QKEY !== 'undefined' && QKEY.mergeLists) S.wr = QKEY.mergeLists(S.wr || [], rows);
      else {
        const seen = new Set((S.wr || []).map(q => String((q && (q.qid || q.uid)) || '')));
        (S.wr || []).slice();
        rows.forEach(q => {
          const id = String((q && (q.qid || q.uid)) || '');
          if (id && !seen.has(id)) { S.wr.push(q); seen.add(id); }
        });
      }
      if (typeof _save === 'function') _save((typeof LS !== 'undefined' ? LS.WR : 'abhyas_wr'), S.wr);
      if (typeof PSYNC !== 'undefined' && PSYNC.scheduleSync) PSYNC.scheduleSync();
    } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    return Math.max(0, (Array.isArray(S.wr) ? S.wr.length : 0) - before);
  },

  /* After a pull or restore, drop stale in-memory copies and repaint what is
     open. Without this a restored note shows only after a reload. */
  _refreshLocal(){
    try { if (typeof QNOTE !== 'undefined') { QNOTE._cache = null; QNOTE._metaCache = null; } } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    try { if (typeof WRONGBY !== 'undefined') WRONGBY._missCache = null; } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    try { if (typeof QHIST !== 'undefined') QHIST._cache = null; } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    try { if (typeof LIBRARY !== 'undefined') { LIBRARY._entries = null; LIBRARY._pool = null; } } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    try { if (typeof HOME !== 'undefined' && HOME.render) HOME.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    try { if (typeof PROG !== 'undefined' && PROG.render) PROG.render(); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    try { if (typeof REV !== 'undefined' && REV.renderList) REV.renderList('wr'); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    try {
      if (typeof UI !== 'undefined' && UI.cur === 'library' && typeof LIBRARY !== 'undefined' && LIBRARY.render) LIBRARY.render();
      if (typeof UI !== 'undefined' && UI.cur === 'wrong' && typeof WRONGBY !== 'undefined' && WRONGBY.render) WRONGBY.render();
    } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    this.render();
  },

  /* A note or miss was written: update the day's Drive copy soon, not at the
     next launch. Quiet, and skipped when not connected or auto is off. */
  scheduleBackup(){
    if (!this._accessToken || !this.autoEnabled() || this._backingUp) return;
    if (typeof S === 'undefined' || !S || !S.user || S.online === false || S.forcedOffline) return;
    clearTimeout(this._autoTimer);
    this._autoTimer = setTimeout(() => {
      this._autoTimer = null;
      this.backup({ silent: true }).catch(() => {});
    }, 20000);
  },

  /* Send a chosen set of parts to Drive, as its own copy (name ends -parts).
     Used by the backup picker, so a student can keep, say, only their notes. */
  async uploadSelected(payload){
    if (!this._accessToken) { this.signIn(); return { ok: false, skipped: true }; }
    try {
      const name = this.PREFIX + this.localDayKey(new Date()) + '-parts.json';
      await this._uploadFile(name, payload);
      this.loadCopies();
      return { ok: true, name };
    } catch (e) {
      console.error(e);
      return { ok: false, error: e && e.message };
    }
  },

  /* Delete every backup this app made, including the small files. Other Drive
     files are never touched. */
  async deleteAllBackups(){
    if (!this._accessToken) { this.signIn(); return { ok: false, skipped: true }; }
    const q = encodeURIComponent("name contains 'abhyas_' and trashed = false");
    const url = `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&pageSize=200&fields=files(id,name)`;
    try {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${this._accessToken}` } });
      if (!res.ok) throw new Error('Drive list failed');
      const data = await res.json();
      const files = (data && Array.isArray(data.files)) ? data.files : [];
      let deleted = 0;
      for (const f of files) {
        if (!/^abhyas_(backup|cache_backup|notes_missed)/.test(String(f.name || ''))) continue;
        try { if (await this._deleteFile(f.id)) deleted++; } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
      }
      try { localStorage.removeItem(this.META_KEY); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
      this.render();
      return { ok: true, deleted };
    } catch (e) {
      console.error(e);
      return { ok: false, error: e && e.message };
    }
  },

  /* The copies list under the buttons: the last seven days, newest first, each
     with a Restore button. It is read from Drive when the panel paints. */
  async loadCopies() {
    const box = document.getElementById('cloud-copies');
    if (!box) return [];
    if (!this._accessToken) { box.innerHTML = ''; return []; }
    box.innerHTML = '<div class="t-foot">' + esc(DRIVE_T('Reading the copies on Drive…')) + '</div>';
    const copies = await this.listCopies();
    if (!copies.length) {
      box.innerHTML = '<div class="t-foot">' + esc(DRIVE_T('No dated copies yet. The next backup makes one.')) + '</div>';
      return [];
    }
    const kb = n => (n >= 1024 * 1024 ? (n / (1024 * 1024)).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
    box.innerHTML =
      '<div class="t-foot" style="margin-bottom:.25rem"><b>' + esc(DRIVE_T('Daily copies on Drive')) + '</b> · ' + copies.length + ' / ' + this.KEEP + '</div>' +
      copies.map((c, i) =>
        '<div class="u-toggle-row" style="justify-content:space-between;gap:.5rem">' +
          '<span class="mono">' + esc(c.day) + (i === 0 ? ' <span class="ctag ta">' + esc(DRIVE_T('Newest')) + '</span>' : '') +
            (c.parts ? ' <span class="ctag tp">' + esc(DRIVE_T('Chosen parts')) + '</span>' : '') +
            ' <span class="t-cap">' + esc(kb(c.size)) + '</span></span>' +
          '<button class="btn btn-sm btn-quiet" type="button" data-on-click="CLOUD_UI.restore({ id: \'' + escAttrJs(c.id) + '\', day: \'' + escAttrJs(c.day) + '\' })">' +
            '<i class="ph ph-cloud-arrow-down"></i> ' + esc(DRIVE_T('Restore')) + '</button>' +
        '</div>').join('');
    return copies;
  },

  render() {
    const status = document.getElementById('cloud-status');
    const row = document.getElementById('cloud-btn-row');
    if (status && row) {
      if (this._accessToken) {
        status.innerHTML = 'Connected to Google Drive as <b>your account</b>.';
        const si = document.getElementById('cloud-signin-btn'); if (si) si.style.display = 'none';
        const bk = document.getElementById('cloud-backup-btn'); if (bk) bk.style.display = '';
        const rs = document.getElementById('cloud-restore-btn'); if (rs) rs.style.display = '';
        const pn = document.getElementById('cloud-pull-notes-btn'); if (pn) pn.style.display = '';
        const so = document.getElementById('cloud-signout-btn'); if (so) so.style.display = '';
      } else {
        status.textContent = 'Sign in with Google to turn this on.';
        const si = document.getElementById('cloud-signin-btn'); if (si) si.style.display = '';
        const bk = document.getElementById('cloud-backup-btn'); if (bk) bk.style.display = 'none';
        const rs = document.getElementById('cloud-restore-btn'); if (rs) rs.style.display = 'none';
        const pn = document.getElementById('cloud-pull-notes-btn'); if (pn) pn.style.display = 'none';
        const so = document.getElementById('cloud-signout-btn'); if (so) so.style.display = 'none';
      }
    }

    const autoEl = document.getElementById('cloud-auto-toggle');
    if (autoEl) autoEl.checked = this.autoEnabled();
    const cacheEl = document.getElementById('cloud-cache-toggle');
    if (cacheEl) cacheEl.checked = this.includeCache();
    if (this._accessToken) this.loadCopies();

    const metaEl = document.getElementById('cloud-last-meta');
    if (metaEl) {
      const m = this.lastBackupMeta();
      if (m && m.day) {
        const when = (typeof fmtTime === 'function' && m.at) ? `${m.day} · ${fmtTime(m.at)}` : m.day;
        const bits = [];
        if (m.notes != null) bits.push(`${m.notes} notes`);
        if (m.missed != null) bits.push(`${m.missed} missed`);
        if (m.cachedSets != null) bits.push(`${m.cachedSets} cached sets`);
        metaEl.textContent = DRIVE_T('Last Drive sync: {when}', { when }) + (bits.length ? ' (' + bits.join(', ') + ')' : '');
      } else {
        metaEl.textContent = DRIVE_T('No daily Drive backup recorded yet.');
      }
    }
  }
};

// Auto-initialize once Google Identity Services loads
setTimeout(() => window.CLOUD_UI.init(), 2000);
// Try again when the device comes back online.
try {
  window.addEventListener('online', () => {
    window.CLOUD_UI._silentTried = false;
    window.CLOUD_UI._tryBackgroundConnect();
  });
} catch (e) { /* no window (tests) */ }