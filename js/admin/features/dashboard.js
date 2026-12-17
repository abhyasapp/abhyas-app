// js/admin/features/dashboard.js — Overview tab: trends, most-missed, upkeep.
// MUST load AFTER: core.js (ADMIN, $, $$, esc, escAttrJs, plural, BUSY, TOAST, CONFIRM).
// Uses ChapterData at call time only.

const MAINTENANCE = {
  async _run(label, action, params, toastFn){
    BUSY.start();
    try {
      const res = await ADMIN.post(action, params || {});
      if (!res.success) throw new Error(res.error || (label + ' failed.'));
      TOAST.show(toastFn(res), 'success', 5000);
      ADMIN.refresh(['logs']);
    } catch(e){ TOAST.show(e.message, 'error', 6000); }
    BUSY.stop();
  },
  async pruneOldBackups(){
    const days = parseInt(($('maint-backup-days') || {}).value, 10);
    if (!days || days < 1) return TOAST.show('Enter a number of days to keep', 'error');
    const ok = await CONFIRM.ask({
      title:'Prune old backups',
      body:'Delete progress backups older than <b>' + days + '</b> day(s)? Anything newer stays.',
      confirmText:'Prune', tone:'danger'
    });
    if (ok) this._run('Prune', 'adminPruneOldBackups', { daysToKeep: days },
      r => 'Pruned ' + plural(r.deleted, 'backup row') + ', kept the last ' + r.daysToKeep + ' days');
  },
  async clearAllBackups(){
    const ok = await CONFIRM.ask({
      title:'Delete all progress backups',
      body:'This permanently deletes <b>every</b> progress backup. There is no undo.',
      confirmText:'Delete all', tone:'danger', requireType:'DELETE'
    });
    if (ok) this._run('Delete', 'adminClearProgressBackups', {}, r => 'Deleted ' + plural(r.deleted, 'backup row'));
  },
  async trimLogs(){
    const keep = parseInt(($('maint-logs-keep') || {}).value, 10);
    if (!keep || keep < 100) return TOAST.show('Keep at least 100 rows', 'error');
    const ok = await CONFIRM.ask({
      title:'Trim the activity log',
      body:'Keep only the most recent <b>' + keep + '</b> rows and delete everything older?',
      confirmText:'Trim', tone:'danger'
    });
    if (ok) this._run('Trim', 'adminTrimLogs', { keepLast: keep },
      r => 'Trimmed ' + plural(r.deleted, 'row') + ', kept ' + r.kept);
  },
  async revokeScreenshotSharing(){
    const ok = await CONFIRM.ask({
      title:'Make screenshots private',
      body:'Remove the public Drive link from every payment screenshot. This console can still open them.',
      confirmText:'Make private', tone:'danger'
    });
    if (ok) this._run('Revoke', 'adminRevokeScreenshotSharing', {}, r => {
      const parts = [r.revoked + ' made private', r.alreadyPrivate + ' already private'];
      if (r.failed) parts.push(r.failed + ' failed');
      return parts.join(', ');
    });
  }
};

const CHAPTERS = {
  _map: null, _levels: null,
  _build(){
    if (this._map) return;
    if (typeof ChapterData === 'undefined' || typeof ChapterData.allFileRefs !== 'function') return;
    try {
      const refs = ChapterData.allFileRefs();
      /* The chapters loader is asynchronous on a cold cache. Do not freeze an
         empty map before it arrives; the next caller will build the real one. */
      if (!refs || !refs.length) return;
      const map = new Map(), levels = new Set();
      refs.forEach(ref => {
        const level = ChapterData.levelLabel(ref.lv);
        const chapter = ChapterData.chapterName(ref.lv, ref.ch);
        map.set(ref.fid, { level, chapter, label: level + ' — ' + chapter });
        levels.add(level);
      });
      this._map = map;
      this._levels = levels;
    } catch (e) { window.warnCaught && window.warnCaught('js/admin/features/dashboard.js', e); }
  },
  metaFor(fileId){
    this._build();
    return (this._map && this._map.get(fileId)) || null;
  },
  labelFor(fileId){
    const meta = this.metaFor(fileId);
    return (meta && meta.label)
      || (fileId === 'local' ? 'Local file' : 'Weekly set or unknown');
  },
  allLevels(){ this._build(); return this._levels ? [...this._levels].sort() : []; },
  allChapters(){ this._build(); return this._map ? [...new Set([...this._map.values()].map(v => v.chapter))].sort() : []; }
};

/* At most 4 file requests at once: 100 parallel getFile calls exceeded the
   Apps Script concurrency limit and the global rate limit. */
const TRENDS = {
  last: null,
  async load(){
    const box = $('trend-panel');
    if (!box) return;
    try {
      const r = await ADMIN.post('adminTrends', { days: 30 });
      if (!r.success) throw new Error(r.error || 'Could not load.');
      this.last = r;
      const t = r.totals || {};
      const series = Array.isArray(r.series) ? r.series : [];
      const max = Math.max(1, ...series.map(d => Math.max(d.signups || 0, d.paid || 0)));
      const bars = key => series.map(d =>
        '<span title="' + esc(d.date || '') + ': ' + (d[key] || 0) + '" ' +
        'style="flex:1;min-width:3px;height:' + Math.max(2, Math.round((d[key] || 0) / max * 56)) +
        'px;background:' + (key === 'paid' ? 'var(--accent)' : 'var(--info)') + ';border-radius:2px 2px 0 0"></span>').join('');
      const chart = (label, key, sum) =>
        '<div class="mb3"><div class="flex between center mb2"><span class="t-callout" style="color:var(--ink);font-weight:600">' + label + '</span>' +
        '<span class="t-cap mono">' + sum + ' in 30 days</span></div>' +
        '<div style="display:flex;align-items:flex-end;gap:2px;height:60px">' + bars(key) + '</div></div>';
      box.innerHTML =
        '<div class="metrics mb4">' +
          '<div class="metric"><div class="v">' + (t.paidRate || 0) + '%</div><div class="l">Of all students have paid</div></div>' +
          '<div class="metric"><div class="v">' + (t.awaiting || 0) + '</div><div class="l">Payments waiting for you</div></div>' +
          '<div class="metric"><div class="v">' + (t.notPaid || 0) + '</div><div class="l">Expired, not paid</div></div>' +
          '<div class="metric"><div class="v">Rs ' + Number(t.revenueEstimate || 0).toLocaleString() + '</div><div class="l">Estimated at Rs ' + (t.amount || 0) + ' each</div></div>' +
        '</div>' +
        chart('New students per day', 'signups', t.periodSignups || 0) +
        chart('Payments approved per day', 'paid', t.periodPaid || 0) +
        (t.notPaid ? '<div class="flex g2 wrap center"><span class="t-foot">' + plural(t.notPaid, 'student') + ' finished the trial without paying. A short message can win some back.</span>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-on-click="USERS.filterBy(\'expired\')">See them</button></div>' : '');
    } catch(e){
      box.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' + esc(e.message) +
        ' <button type="button" class="btn btn-sm btn-quiet" style="margin-left:.5rem" data-on-click="TRENDS.load()">Try again</button></span></div>';
    }
  },

  /* A single file an owner can hand to a buyer or adviser. It contains the
     figures already shown on this screen, with the export time and version. */
  async exportReport(){
    if (!this.last) await this.load();
    if (!this.last) return TOAST.show('Load the growth figures first', 'warning');
    const t = this.last.totals || {};
    const num = id => Number(($(id) || {}).textContent) || 0;
    const rows = [
      ['Generated at', new Date().toISOString()],
      ['App version', (typeof APP_VERSION !== 'undefined' ? APP_VERSION : '')],
      ['All students', num('st-users')],
      ['On trial', num('st-trial')],
      ['Paid students', num('st-active')],
      ['Expired students', num('st-expired')],
      ['Payments waiting', t.awaiting || 0],
      ['Paid rate (%)', t.paidRate || 0],
      ['Revenue estimate (NPR)', t.revenueEstimate || 0],
      ['Price per student (NPR)', t.amount || 0],
      ['Signups in last 30 days', t.periodSignups || 0],
      ['Payments approved in last 30 days', t.periodPaid || 0]
    ];
    const series = Array.isArray(this.last.series) ? this.last.series : [];
    if (series.length) {
      rows.push(['', '', '']);
      rows.push(['Date (NPT)', 'New students', 'Payments approved']);
      series.forEach(d => rows.push([d.date || '', Number(d.signups) || 0, Number(d.paid) || 0]));
    }
    ADMIN.downloadCSV(ADMIN.toCSV(['Metric / Date', 'Value / New students', 'Payments approved'], rows), 'abhyas_business_report.csv');
    TOAST.show('Business report downloaded', 'success');
  }
};

const _gate = (() => {
  let active = 0;
  const q = [];
  const MAX = 4;
  const next = () => {
    if (active >= MAX || !q.length) return;
    active++;
    const job = q.shift();
    Promise.resolve().then(job.fn).then(job.res, job.rej).finally(() => { active--; next(); });
  };
  return fn => new Promise((res, rej) => { q.push({ fn, res, rej }); next(); });
})();

/* getFile normalization: ADMIN.post already unwraps Supabase's
   { success:true, content:"<json>" } into res.result. This helper reads
   whichever shape actually came back so this file keeps working even if
   the caller sends getFile through a path that bypasses normalization. */
function _unwrapGetFileResponse(res) {
  if (!res || !res.success) return null;
  if (res.result !== undefined && res.result !== null) return res.result;
  if (typeof res.content === 'string') {
    try { return JSON.parse(res.content); } catch (e) { return null; }
  }
  return null;
}

const MISSED = {
  lastResults: [], _built: false,
  _buildFilters(){
    if (this._built) return;
    const lv = $('miss-level'), ch = $('miss-chapter');
    if (!lv || !ch) return;
    this._built = true;
    CHAPTERS.allLevels().forEach(l => lv.insertAdjacentHTML('beforeend', '<option value="' + escAttrJs(l) + '">' + esc(l) + '</option>'));
    CHAPTERS.allChapters().forEach(c => ch.insertAdjacentHTML('beforeend', '<option value="' + escAttrJs(c) + '">' + esc(c) + '</option>'));
  },
  clearFilters(){
    ['miss-level','miss-chapter','miss-from','miss-to'].forEach(id => { const el = $(id); if (el) el.value = ''; });
    if ($('miss-min')) $('miss-min').value = '3';
    if ($('miss-limit')) $('miss-limit').value = '20';
    this.load();
  },
  async load(){
    this._buildFilters();
    const box = $('missed-list');
    if (!box) return;
    box.innerHTML = '<div class="sk-block"><div class="skeleton sk-80"></div><div class="skeleton sk-40"></div></div>' +
                    '<div class="sk-block"><div class="skeleton sk-60"></div><div class="skeleton sk-40"></div></div>';
    const params = {
      level: ($('miss-level') || {}).value || '',
      chapter: ($('miss-chapter') || {}).value || '',
      dateFrom: ($('miss-from') || {}).value || '',
      dateTo: ($('miss-to') || {}).value || '',
      minAttempts: ($('miss-min') || {}).value || 3,
      limit: ($('miss-limit') || {}).value || 20
    };
    try {
      const res = await ADMIN.post('adminMostMissedQuestions', params);
      if (!res.success) throw new Error(res.error || 'Could not load.');
      this.lastResults = res.results || [];
      const trunc = res.truncated
        ? '<div class="banner banner-warning"><i class="ph ph-warning"></i><span>Partial results — scanned ' + res.totalRowsScanned + ' of ' + res.totalRowsAvailable + ' progress rows.</span></div>'
        : '';
      if (!this.lastResults.length) {
        box.innerHTML = trunc + '<div class="empty"><i class="ph ph-target"></i><div class="t">Nothing matches yet</div>' +
          '<div class="d">Widen the date range or lower the minimum attempts.</div>' +
          '<div class="a"><button type="button" class="btn btn-quiet" data-on-click="MISSED.clearFilters()">Reset filters</button></div></div>';
        return;
      }
      const cache = {};
      const fids = [...new Set(this.lastResults.map(r => r.fileId).filter(Boolean))];
      /* getFiles returns up to 8 ids per request as { files: { id: { success, content: "<json>" } } },
         so ask in chunks of 8 and unwrap `content`. Anything the batch could not resolve (unsupported
         action, error, deferred, bad JSON) falls through to the gated per-file getFile path, so the
         panel can never silently lose question text. */
      const asList = raw => Array.isArray(raw)
        ? raw
        : (raw && (raw.questions || raw.data || raw.quiz || raw.items)) || null;
      const readEntry = v => {
        if (v == null) return null;
        if (typeof v === 'string') { try { return asList(JSON.parse(v)); } catch (e) { return null; } }
        if (Array.isArray(v)) return v;
        if (v && v.success === false) return null;
        if (v && typeof v.content === 'string') { try { return asList(JSON.parse(v.content)); } catch (e) { return null; } }
        return asList(v);
      };
      const BATCH = 8;
      /* A content read refused for want of a valid session is refused the same way
         for every other file. Asking anyway costs one gateway round trip per chunk
         and then one per file, so the panel sat on skeletons for half a minute. The
         first such refusal stops the remaining reads and the rows render with ids. */
      let contentBlocked = '';
      const fatalContent = e => /session|sign in|unauthori[sz]ed/i.test(String(e || ''));
      if (fids.length > 1) {
        for (let i = 0; i < fids.length; i += BATCH) {
          if (contentBlocked) break;
          const part = fids.slice(i, i + BATCH);
          try {
            const b = await ADMIN.post('getFiles', { fileIds: part.join(',') });
            if (b && b.success === false && fatalContent(b.error)) { contentBlocked = b.error; break; }
            const map = (b && b.success) ? (b.files || b.data || b.results) : null;
            if (map && typeof map === 'object') {
              part.forEach(fid => { const list = readEntry(map[fid]); if (list) cache[fid] = list; });
            }
          } catch (e) { /* the remaining ids use the per-file path below */ }
        }
      }

      const rest = fids.filter(fid => !cache[fid]);
      if (rest.length && !contentBlocked) {
        await Promise.all(rest.map(async fid => {
          if (contentBlocked) { cache[fid] = []; return; }
          try {
            const f = await _gate(() => ADMIN.post('getFile', { fileId: fid }));
            if (f && f.success === false && fatalContent(f.error)) {
              contentBlocked = f.error; cache[fid] = []; return;
            }
            const raw = _unwrapGetFileResponse(f);
            if (raw == null) { cache[fid] = []; return; }
            cache[fid] = Array.isArray(raw) ? raw : (raw.questions || raw.data || raw.quiz || raw.items || []);
          } catch(e){ cache[fid] = []; }
        }));
      }
      box.innerHTML = (contentBlocked
        ? '<div class="banner banner-warn"><i class="ph ph-info"></i><span>Question text is unavailable right now, so this list shows question ids only. The counts, rates and students below are unaffected.</span></div>'
        : '') + trunc + this.lastResults.map(r => {
        const qs = cache[r.fileId];
        const q = (qs && r.index != null) ? qs[r.index] : null;
        const text = q ? (q.q || q.question || q.Question || q.stem || q.ques || q.text) : null;
        const chapter = r.chapter || CHAPTERS.labelFor(r.fileId);
        const wrongRate = r.wrongRate != null ? r.wrongRate : '—';
        const accuracy = r.accuracy != null ? r.accuracy : (r.wrongRate != null ? 100 - r.wrongRate : '—');
        return '<div class="miss">' +
          '<div class="miss-top">' +
            /* Without question text the row still has to name the question. The stable
               public id is what a student would quote; a Drive id must not be on screen,
               so it is kept in the tooltip where an admin can copy it. */
            '<div class="miss-q" title="' + esc(String(r.uid || '')) + '">' + (text
              ? esc(String(text).slice(0, 240))
              : '<span class="dim">' + (r.qid ? 'QN ' + esc(String(r.qid)) : 'Question #' + (r.index != null ? Number(r.index) + 1 : '—')) + '</span>') + '</div>' +
            '<div class="miss-rate"><div class="v">' + wrongRate + '%</div><div class="l">' + (r.wrong || 0) + ' of ' + (r.total || 0) + ' wrong</div></div>' +
          '</div>' +
          '<div class="miss-tags">' +
            (r.level ? '<span class="badge flat">' + esc(r.level) + '</span>' : '') +
            (chapter ? '<span class="badge flat">' + esc(chapter) + '</span>' : '') +
          '</div>' +
          '<div class="miss-meta"><span>' + plural(r.uniqueStudents || 0, 'student') + '</span>' +
          '<span>' + accuracy + '% accuracy</span></div>' +
        '</div>';
      }).join('');
      if (typeof COHORT_HM !== 'undefined') COHORT_HM.render();
    } catch(e){
      box.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' + esc(e.message) + '</span></div>';
    }
  },
  exportCSV(){
    if (!this.lastResults || !this.lastResults.length) return TOAST.show('Load the list first', 'warning');
    ADMIN.downloadCSV(ADMIN.toCSV(
      ['UID','Level','Chapter','Wrong','Total','Wrong %','Accuracy %','Students'],
      this.lastResults.map(r => [
        r.uid || '', r.level || '', r.chapter || '',
        r.wrong || 0, r.total || 0,
        r.wrongRate != null ? r.wrongRate : '',
        r.accuracy != null ? r.accuracy : '',
        r.uniqueStudents || 0
      ])
    ), 'most_missed_questions.csv');
  }
};

const COHORT_HM = {
  _rows(){
    const list = MISSED.lastResults || [];
    const byChap = new Map();
    list.forEach(r => {
      const meta = r.fileId ? CHAPTERS.metaFor(r.fileId) : null;
      const lv = r.level || (meta && meta.level) || 'Other';
      const ch = r.chapter || (meta && meta.chapter) || CHAPTERS.labelFor(r.fileId);
      const key = lv + '||' + ch;
      const cur = byChap.get(key) || { level: lv, chapter: ch, wrong: 0, total: 0, questions: 0, students: 0 };
      cur.wrong += Number(r.wrong) || 0;
      cur.total += Number(r.total) || 0;
      cur.questions += 1;
      cur.students = Math.max(cur.students, Number(r.uniqueStudents) || 0);
      byChap.set(key, cur);
    });
    return [...byChap.values()]
      .map(x => ({ ...x, wrongRate: x.total ? Math.round((x.wrong / x.total) * 100) : 0 }))
      .sort((a, b) => b.wrongRate - a.wrongRate || b.wrong - a.wrong);
  },
  render(){
    const box = $('cohort-heatmap');
    if (!box) return;
    const lvSel = $('cohort-level');
    const qInput = $('cohort-search');
    const rowsAll = this._rows();
    if (lvSel && lvSel.options.length <= 1) {
      [...new Set(rowsAll.map(r => r.level))].sort().forEach(l => {
        lvSel.insertAdjacentHTML('beforeend', '<option value="' + escAttrJs(l) + '">' + esc(l) + '</option>');
      });
    }
    const lv = (lvSel && lvSel.value) || '';
    const q = ((qInput && qInput.value) || '').trim().toLowerCase();
    const rows = rowsAll.filter(r => (!lv || r.level === lv) && (!q || r.chapter.toLowerCase().includes(q) || r.level.toLowerCase().includes(q)));
    if (!rows.length) {
      box.innerHTML = '<div class="empty"><i class="ph ph-squares-four"></i><div class="t">No chapter data yet</div>' +
        '<div class="d">Cohort chapter error rates appear automatically once missed-question figures load.</div></div>';
      return;
    }
    box.innerHTML = rows.slice(0, 18).map(r => {
      const tone = r.wrongRate >= 65 ? 'bad' : r.wrongRate >= 45 ? 'mid' : 'ok';
      return '<div class="cohort-hm-row">' +
        '<div class="cohort-hm-info">' +
          '<div class="cohort-hm-name">' + esc(r.chapter) + '</div>' +
          '<div class="cohort-hm-sub">' + esc(r.level) + ' · ' + plural(r.questions, 'flagged question') + ' · ' + r.wrong + '/' + r.total + ' wrong</div>' +
        '</div>' +
        '<div class="cohort-hm-bar"><div class="cohort-hm-fill ' + tone + '" style="width:' + Math.min(100, r.wrongRate) + '%"></div></div>' +
        '<div class="cohort-hm-val mono">' + r.wrongRate + '%</div>' +
      '</div>';
    }).join('');
  },
  exportCSV(){
    const rows = this._rows();
    if (!rows.length) return TOAST.show('Load the missed-question list first', 'warning');
    ADMIN.downloadCSV(ADMIN.toCSV(
      ['Level', 'Chapter', 'Flagged Questions', 'Wrong', 'Total', 'Error Rate %', 'Max Students'],
      rows.map(r => [r.level, r.chapter, r.questions, r.wrong, r.total, r.wrongRate, r.students])
    ), 'cohort_weak_topics.csv');
    TOAST.show('Cohort heatmap CSV downloaded', 'success');
  }
};

const DASH_TABS = {
  KEY: 'abhyas_admin_dash_tab',
  TABS: ['trends', 'heatmap', 'missed'],
  _bound: false,
  current(){
    try {
      const v = localStorage.getItem(this.KEY);
      return this.TABS.indexOf(v) !== -1 ? v : this.TABS[0];
    } catch (e) { return this.TABS[0]; }
  },
  _bind(){
    if (this._bound) return;
    const bar = $('dash-tabs');
    if (!bar) return;
    this._bound = true;
    bar.addEventListener('keydown', (e) => {
      const at = Math.max(0, this.TABS.indexOf(this.current()));
      let next = '';
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = this.TABS[(at + 1) % this.TABS.length];
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = this.TABS[(at - 1 + this.TABS.length) % this.TABS.length];
      else if (e.key === 'Home') next = this.TABS[0];
      else if (e.key === 'End') next = this.TABS[this.TABS.length - 1];
      if (!next) return;
      e.preventDefault();
      this.show(next);
      const btn = [...bar.querySelectorAll('button')].find(b => b.dataset.tab === next);
      if (btn) btn.focus();
    });
  },
  show(name){
    this._bind();
    if (this.TABS.indexOf(name) === -1) name = this.TABS[0];
    try { localStorage.setItem(this.KEY, name); } catch (e) { /* ignore */ }
    const bar = $('dash-tabs');
    if (bar) {
      bar.querySelectorAll('button[role="tab"]').forEach(b => {
        const on = b.dataset.tab === name;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
        b.tabIndex = on ? 0 : -1;
      });
    }
    this.TABS.forEach(t => {
      const p = $('dash-tab-' + t);
      if (p) p.hidden = (t !== name);
    });
    if (name === 'trends') TRENDS.load();
    if (name === 'heatmap') {
      if (!MISSED.lastResults.length) MISSED.load();
      else COHORT_HM.render();
    }
    if (name === 'missed' && !MISSED.lastResults.length) MISSED.load();
  },
  init(){
    this.show(this.current());
  }
};

window.MAINTENANCE = MAINTENANCE;
window.CHAPTERS    = CHAPTERS;
window.TRENDS      = TRENDS;
window.MISSED      = MISSED;
window.COHORT_HM   = COHORT_HM;
window.DASH_TABS   = DASH_TABS;