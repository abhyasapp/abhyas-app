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
        if (!tokenResponse || tokenResponse.error !== undefined) {
          if (typeof toast === 'function') toast(DRIVE_T('Google Drive connection failed.'), 4000);
          return;
        }
        this._accessToken = tokenResponse.access_token;
        this.render();
        try { localStorage.setItem('abhyas_drive_autoconnected', '1'); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
        if (typeof toast === 'function') toast(DRIVE_T('Connected to Google Drive.'));
        setTimeout(() => { this.maybeAutoBackup().catch(() => {}); }, 800);
      }
    });
    this.render();
    try {
      if (localStorage.getItem('abhyas_drive_autoconnect_pending') === '1') {
        localStorage.removeItem('abhyas_drive_autoconnect_pending');
        setTimeout(() => { try { this.signIn(); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); } }, 1200);
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
  },

  signIn() {
    if (!this._tokenClient) {
      if (typeof toast === 'function') toast(DRIVE_T('Google sign-in is still loading — try again in a moment.'), 3500);
      return;
    }
    this._tokenClient.requestAccessToken();
  },

  signOut() {
    this._accessToken = null;
    this.render();
    if (typeof toast === 'function') toast(DRIVE_T('Disconnected from Google Drive.'));
  },

  _readQNotes() {
    try {
      const raw = localStorage.getItem('abhyas_qnotes');
      const obj = raw ? JSON.parse(raw) : {};
      return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
    } catch (e) { return {}; }
  },

  _mergeQNotes(remote) {
    if (!remote || typeof remote !== 'object' || Array.isArray(remote)) return 0;
    const local = this._readQNotes();
    let added = 0;
    Object.keys(remote).forEach((k) => {
      const val = remote[k];
      if (!val || typeof val !== 'string') return;
      if (!local[k] || !String(local[k]).trim()) {
        local[k] = val;
        added++;
      }
    });
    try { localStorage.setItem('abhyas_qnotes', JSON.stringify(local)); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
    return added;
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

  async _uploadFile(fileName, payload) {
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
          const m = /^abhyas_backup_(\d{4}-\d{2}-\d{2})\.json$/.exec(String(f.name || ''));
          return m ? { id: f.id, name: f.name, day: m[1], size: Number(f.size) || 0, modifiedTime: f.modifiedTime || '' } : null;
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
        qnotes
      };
      const copyName = this.PREFIX + this.localDayKey(new Date()) + '.json';
      await this._uploadFile(copyName, payload);
      let pruned = 0;
      try { pruned = await this._pruneCopies(); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }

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
        cachedSets,
        copy: copyName,
        pruned
      };
      try { localStorage.setItem(this.META_KEY, JSON.stringify(meta)); } catch (e) { window.warnCaught && window.warnCaught('js/features/cloud-drive.js', e); }
      this.render();
      if (!silent && typeof toast === 'function') toast(DRIVE_T('✅ Backup saved to Google Drive.'));
      this.loadCopies();
      return { ok: true, notes: meta.notes, cachedSets, copy: copyName, pruned };
    } catch (e) {
      console.error(e);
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

      if (typeof HOME !== 'undefined' && HOME.render) HOME.render();
      if (typeof PROG !== 'undefined' && PROG.render) PROG.render();
      if (typeof CACHE !== 'undefined' && CACHE.render) CACHE.render();
      if (typeof toast === 'function') toast(DRIVE_T(usedDay ? '✅ Restored the copy from {day}.' : '✅ Restored from Drive.', { day: usedDay }));
      return { ok: true, cacheRestored };
    } catch (e) {
      console.error(e);
      if (typeof toast === 'function') toast(DRIVE_T('❌ Could not restore from Drive.'), 5000);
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
        const so = document.getElementById('cloud-signout-btn'); if (so) so.style.display = '';
      } else {
        status.textContent = 'Sign in with Google to turn this on.';
        const si = document.getElementById('cloud-signin-btn'); if (si) si.style.display = '';
        const bk = document.getElementById('cloud-backup-btn'); if (bk) bk.style.display = 'none';
        const rs = document.getElementById('cloud-restore-btn'); if (rs) rs.style.display = 'none';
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