// js/features/backup-select.js — choose what goes into a backup file, or into a
// copy on Google Drive. A student who only wants their notes never has to carry
// the whole app in the file.
//
// MUST load AFTER: core/state.js (S), core/storage.js (QDB), core/modal.js
// (openMod, closeMod), core/toast.js (toast), core/text.js (esc), core/format.js
// (today), features/data.js (DATA), features/cloud-drive.js (CLOUD_UI) — the
// last two are read at click time only.

const BP_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

window.BACKUP_PICK = {
  _sel: null,
  _preset: 'all',

  PARTS: [
    { id: 'progress',  label: 'Progress and chapter stats' },
    { id: 'saved',     label: 'Saved questions' },
    { id: 'flags',     label: 'Flags' },
    { id: 'notes',     label: 'Notes (with their full question)' },
    { id: 'missed',    label: 'Missed questions' },
    { id: 'plan',      label: 'Study plan and reminders' },
    { id: 'exams',     label: 'Exam and weekly-test history' },
    { id: 'downloads', label: 'Downloaded question files' },
    { id: 'settings',  label: 'Settings and preferences' }
  ],

  PRESETS: {
    notes:    { label: 'Notes only',    parts: ['notes'] },
    missed:   { label: 'Missed only',   parts: ['missed'] },
    progress: { label: 'Progress only', parts: ['progress'] },
    all:      { label: 'Everything',    parts: ['progress', 'saved', 'flags', 'notes', 'missed', 'plan', 'exams', 'downloads', 'settings'] }
  },

  /* Settings that belong to this device and are worth carrying to a new one.
     Nothing here is progress, so a settings-only file can never touch work. */
  SETTING_KEYS: [
    'abhyas_theme', 'abhyas_lang', 'abhyas_qmeta', 'abhyas_autosync', 'abhyas_online_only',
    'abhyas_dl_groups', 'abhyas_drive_auto_daily', 'abhyas_drive_include_cache'
  ],

  _saved(){
    try {
      const raw = localStorage.getItem('abhyas_qnotes') || '{}';
      const o = JSON.parse(raw);
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    } catch (e) { return {}; }
  },
  _savedMeta(){
    try {
      const raw = localStorage.getItem('abhyas_qnote_meta') || '{}';
      const o = JSON.parse(raw);
      return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    } catch (e) { return {}; }
  },
  _settings(){
    const out = {};
    this.SETTING_KEYS.forEach(k => {
      try { const v = localStorage.getItem(k); if (v !== null) out[k] = v; } catch (e) { /* skip */ }
    });
    return out;
  },

  /* Counts shown beside each choice, so the size is known before saving. */
  counts(){
    const S0 = (typeof S !== 'undefined' && S) ? S : {};
    const prog = (S0.prog && Array.isArray(S0.prog.sessions)) ? S0.prog.sessions : [];
    const notes = Object.keys(this._saved()).length;
    return {
      progress: prog.length + ' sessions',
      saved: (Array.isArray(S0.bk) ? S0.bk.length : 0) + ' saved',
      flags: (Array.isArray(S0.fl) ? S0.fl.length : 0) + ' flags',
      notes: notes + ' notes',
      missed: (Array.isArray(S0.wr) ? S0.wr.length : 0) + ' missed',
      plan: (S0.tt && Array.isArray(S0.tt.sessions) && S0.tt.sessions.length) ? S0.tt.sessions.length + ' plan items' : 'none yet',
      exams: prog.filter(s => s && s.mode === 'exam').length + ' exams',
      downloads: 'read on save',
      settings: Object.keys(this._settings()).length + ' saved'
    };
  },

  open(preset){
    this._preset = this.PRESETS[preset] ? preset : 'all';
    this._sel = new Set(this.PRESETS[this._preset].parts);
    this._paint();
  },

  _paint(){
    const counts = this.counts();
    const rows = this.PARTS.map(p =>
      '<label class="u-toggle-row" for="bp-' + p.id + '">' +
        '<span class="t-callout u-flex-1"><b>' + esc(p.label) + '</b>' +
          '<span class="t-cap" style="display:block">' + esc(String(counts[p.id] || '')) + '</span></span>' +
        '<input type="checkbox" id="bp-' + p.id + '"' + (this._sel.has(p.id) ? ' checked' : '') +
          ' data-on-change="BACKUP_PICK.toggle(\'' + p.id + '\', this.checked)">' +
      '</label>').join('');
    const quick = Object.keys(this.PRESETS).map(k =>
      '<button class="btn btn-quiet btn-sm" type="button" data-on-click="BACKUP_PICK.open(\'' + k + '\')">' +
        esc(this.PRESETS[k].label) + '</button>').join('');
    const canDrive = !!(typeof CLOUD_UI !== 'undefined' && CLOUD_UI._accessToken);

    openMod('Choose what to back up',
      '<p class="t-callout mb3">Tick only what you need. A notes-only file holds the full question, its options and the answer with each note.</p>' +
      '<div class="bg" style="margin-bottom:var(--sp-3)">' + quick + '</div>' +
      '<div class="pr-list" role="group" aria-label="What to include">' + rows + '</div>' +
      '<div id="bp-summary" class="t-foot" aria-live="polite" style="margin-top:var(--sp-3)"></div>' +
      '<div class="bg" style="margin-top:var(--sp-2)">' +
        '<button class="btn btn-p" type="button" data-on-click="BACKUP_PICK.saveFile()"><i class="ph ph-download-simple"></i> Save file</button>' +
        (canDrive ? '<button class="btn btn-a" type="button" data-on-click="BACKUP_PICK.sendToDrive()"><i class="ph ph-cloud-arrow-up"></i> Send to Drive</button>' : '') +
        '<button class="btn btn-quiet" type="button" data-on-click="closeMod()">Cancel</button>' +
      '</div>' +
      (canDrive ? '' : '<p class="t-foot u-mt-2">Connect Google Drive in Backup to send a chosen copy there.</p>'));
    this._summary();
  },

  toggle(id, on){
    if (on) this._sel.add(id); else this._sel.delete(id);
    this._preset = this._nameOfSelection();
    this._summary();
  },

  _nameOfSelection(){
    const sel = [...this._sel].sort();
    for (const k of Object.keys(this.PRESETS)) {
      const parts = this.PRESETS[k].parts.slice().sort();
      if (parts.length === sel.length && parts.every((p, i) => p === sel[i])) return k;
    }
    return 'chosen';
  },

  _summary(){
    const el = document.getElementById('bp-summary');
    if (!el) return;
    const n = this._sel.size;
    el.textContent = n
      ? n + (n === 1 ? ' part' : ' parts') + ' will be saved: ' + [...this._sel].map(id => (this.PARTS.find(p => p.id === id) || {}).label || id).join(', ') + '.'
      : 'Nothing is ticked, so there is nothing to save.';
  },

  /* Build the file: only the chosen parts, plus a list that says which parts it
     holds. The importer reads that list, so an old or partial file can never
     act like a complete one. */
  async build(){
    const sel = new Set(this._sel);
    const full = (typeof PSYNC !== 'undefined' && PSYNC._fullLocal) ? PSYNC._fullLocal() : {};
    const S0 = (typeof S !== 'undefined' && S) ? S : {};
    const out = {
      exportedAt: new Date().toISOString(),
      version: (typeof APP_VERSION !== 'undefined' ? APP_VERSION : '1.0'),
      kind: 'abhyas_backup',
      parts: [...sel],
      counts: {}
    };

    if (sel.has('progress')) {
      out.prog = full.prog || S0.prog || { total: 0, correct: 0, sessions: [] };
      out.chapStats = full.chapStats || {};
      out.cov = full.cov || {};
      out.stk = full.stk || {};
      out.sprint = full.sprint || '';
      out.sprintLog = full.sprintLog;
      out.resets = full.resets || {};
      out.counts.sessions = (out.prog.sessions || []).length;
    }
    if (sel.has('saved')) out.bk = Array.isArray(S0.bk) ? S0.bk : [];
    if (sel.has('flags')) out.fl = Array.isArray(S0.fl) ? S0.fl : [];
    if (sel.has('notes')) {
      out.qnotes = full.qnotes || this._saved();
      out.qnoteMeta = full.qnoteMeta || this._savedMeta();
      out.counts.notes = Object.keys(out.qnotes).length;
    }
    if (sel.has('missed')) {
      out.wr = full.wr || (Array.isArray(S0.wr) ? S0.wr : []);
      out.counts.missed = out.wr.length;
    }
    if (sel.has('plan')) {
      out.tt = S0.tt;
      out.sprint = out.sprint || full.sprint || '';
      out.sprintLog = out.sprintLog || full.sprintLog;
    }
    if (sel.has('exams')) {
      out.weeklyAttempts = S0.weeklyAttempts && typeof S0.weeklyAttempts === 'object' ? S0.weeklyAttempts : {};
      const sessions = ((full.prog && full.prog.sessions) || []).filter(s => s && s.mode === 'exam');
      out.prog = Object.assign({ total: 0, correct: 0, sessions }, out.prog || {});
      out.prog.sessions = sessions;
      out.counts.exams = sessions.length;
    }
    if (sel.has('settings')) out.settings = this._settings();

    if (sel.has('downloads') && typeof QDB !== 'undefined' && QDB.keys) {
      const entries = {};
      try {
        const keys = await QDB.keys();
        for (const k of keys) {
          if (typeof k !== 'string' || /^(subj_|studydoc:)/.test(k)) continue;
          const v = await QDB.get(k);
          if (v != null) entries[k] = v;
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/features/backup-select.js', e); }
      out.cache = { entries };
      out.counts.cachedSets = Object.keys(entries).length;
    }
    return out;
  },

  _fileName(){
    const preset = this._nameOfSelection();
    return 'abhyas_backup_' + today() + '_' + preset + '.json';
  },

  async saveFile(){
    if (!this._sel.size) { if (typeof toast === 'function') toast(BP_T('Tick at least one item first.')); return; }
    try {
      const payload = await this.build();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = this._fileName();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      if (typeof toast === 'function') toast(BP_T('📥 Backup saved') + ': ' + this._fileName(), 5000);
      if (typeof closeMod === 'function') closeMod();
    } catch (e) {
      if (typeof toast === 'function') toast(BP_T('Could not make the backup file.'), 5000);
    }
  },

  async sendToDrive(){
    if (!this._sel.size) { if (typeof toast === 'function') toast(BP_T('Tick at least one item first.')); return; }
    if (typeof CLOUD_UI === 'undefined' || !CLOUD_UI._accessToken) {
      if (typeof toast === 'function') toast(BP_T('Connect Google Drive in Backup first.'));
      return;
    }
    try {
      const payload = await this.build();
      payload.parts = [...this._sel];
      const res = await CLOUD_UI.uploadSelected(payload);
      if (res && res.ok) {
        if (typeof toast === 'function') toast(BP_T('✅ Chosen parts sent to Google Drive.'), 5000);
        if (typeof closeMod === 'function') closeMod();
      } else {
        if (typeof toast === 'function') toast(BP_T('❌ Could not send the copy to Drive.'), 5000);
      }
    } catch (e) {
      if (typeof toast === 'function') toast(BP_T('❌ Could not send the copy to Drive.'), 5000);
    }
  }
};

window.BACKUP_PICK = BACKUP_PICK;
