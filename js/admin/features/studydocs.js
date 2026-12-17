// js/admin/features/studydocs.js — upload / edit / delete study PDFs.
// MUST load AFTER: core.js (ADMIN, $, esc, escAttrJs, badge, fullTime,
// MODAL, CONFIRM, TOAST), core/study-docs.js (STUDYDOC_LABELS,
// subjChapterName, formatBytes). PDFVIEW is used at call time only.

const STUDYDOCS = {
  list: [], loaded: false, MAX_BYTES: 9 * 1024 * 1024, tab: 'subjective',
  _q: '', _type: 'all', _level: 'all', _vis: 'all', _t: null,

  debouncedFilter(){
    const inp = $('sd-search');
    this._q = (inp && inp.value) || '';
    clearTimeout(this._t);
    this._t = setTimeout(() => this.render(), 180);
  },

  setFilter(key, val){
    if (key === 'type') this._type = val || 'all';
    else if (key === 'level') this._level = val || 'all';
    else if (key === 'vis') this._vis = val || 'all';
    else if (key === 'q') this._q = String(val || '');
    this.render();
  },

  clearFilters(){
    this._q = '';
    this._type = 'all';
    this._level = 'all';
    this._vis = 'all';
    this._syncToolbarControls();
    this.render();
  },

  _syncToolbarControls(){
    const qEl = $('sd-search'), tEl = $('sd-type'), lEl = $('sd-level'), vEl = $('sd-vis');
    if (qEl && qEl.value !== this._q) qEl.value = this._q;
    if (tEl && tEl.value !== this._type) tEl.value = this._type;
    if (lEl && lEl.value !== this._level) lEl.value = this._level;
    if (vEl && vEl.value !== this._vis) vEl.value = this._vis;
  },

  _hasActiveFilter(){
    return !!(String(this._q || '').trim() || this._type !== 'all' || this._level !== 'all' || this._vis !== 'all');
  },

  _updateCount(shown, total){
    const el = $('sd-result-count');
    if (!el) return;
    if (!total) { el.textContent = ''; return; }
    el.textContent = shown === total ? plural(total, 'item') : (shown + ' of ' + total);
  },

  _matchesSubj(d){
    if (!d) return false;
    const isHidden = d.status === 'hidden';
    if (this._vis === 'hidden' && !isHidden) return false;
    if (this._vis === 'published' && isHidden) return false;
    if (this._type !== 'all' && d.category !== this._type) return false;
    if (this._level !== 'all' && this._level !== 'subjective') return false;
    const words = String(this._q || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const chapName = d.chapterId ? (subjChapterName(d.chapterId) || d.chapterId) : '';
    const hay = [d.title, d.description, STUDYDOC_LABELS[d.category] || 'Other', chapName, d.uploadedBy].filter(Boolean).join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  },

  _matchesObj(e){
    if (!e) return false;
    const d = e.doc || {};
    const isHidden = d.status === 'hidden';
    if (this._vis === 'hidden' && !isHidden) return false;
    if (this._vis === 'published' && isHidden) return false;
    if (this._type !== 'all') {
      if (this._type === 'objq' && e.kind !== 'qna-pack') return false;
      else if (this._type === 'obj' && e.kind !== 'note') return false;
      else if (this._type !== 'objq' && this._type !== 'obj' && d.category !== this._type) return false;
    }
    if (this._level !== 'all' && e.lv !== this._level) return false;
    const words = String(this._q || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = e._hay || [e.title, e.note, e.lvLabel, e.chapterName, e.topicName, e.ch].filter(Boolean).join(' ').toLowerCase();
    return words.every(w => hay.includes(w));
  },

  async load(force){
    const box = $('studydocs-list');
    if (!box) return;
    if (this.loaded && !force) { this.render(); return; }
    box.innerHTML = '<div class="skeleton sk-100"></div><div class="skeleton sk-80"></div><div class="skeleton sk-60"></div>';
    try {
      const r = await ADMIN.post('adminListStudyDocs');
      if (!r.success) throw new Error(r.error || 'Could not load the PDFs.');
      this.list = r.docs || []; this.loaded = true;
      this.render();
    } catch(e){
      box.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' + esc(e.message) +
        ' <button type="button" class="btn btn-quiet btn-sm" data-on-click="STUDYDOCS.load(true)">Try again</button></span></div>';
    }
  },

  setTab(t){
    this.tab = (t === 'objective') ? 'objective' : 'subjective';
    const subBtn = $('sd-tab-subjective'), objBtn = $('sd-tab-objective');
    if (subBtn) {
      const on = this.tab === 'subjective';
      subBtn.classList.toggle('active', on);
      subBtn.setAttribute('aria-selected', on ? 'true' : 'false');
      subBtn.setAttribute('tabindex', on ? '0' : '-1');
    }
    if (objBtn) {
      const on = this.tab === 'objective';
      objBtn.classList.toggle('active', on);
      objBtn.setAttribute('aria-selected', on ? 'true' : 'false');
      objBtn.setAttribute('tabindex', on ? '0' : '-1');
    }
    this.render();
  },

  /* Per-question PDFs (qna.*), Objective Topic Notes (obj.*), and Objective
     Q&A packs (objq.*) share this table so separate views keep them cleanly
     separated without touching the backend schema. */
  _docs(){
    return (this.list || []).filter(d =>
      !(typeof isQnaDoc === 'function' && isQnaDoc(d)) &&
      !(typeof isAnyObjDoc === 'function' ? isAnyObjDoc(d) : (typeof isObjNoteDoc === 'function' && isObjNoteDoc(d)))
    );
  },

  _objDocs(){
    const notes = typeof objNoteDocs === 'function' ? objNoteDocs(this.list || []).map(x => Object.assign({ kind: 'note' }, x)) : [];
    const packs = typeof objQnaDocs === 'function' ? objQnaDocs(this.list || []).map(x => Object.assign({ kind: 'qna-pack' }, x)) : [];
    return packs.concat(notes).sort((a, b) =>
      (a.order - b.order) || a.lvLabel.localeCompare(b.lvLabel) || a.chapterName.localeCompare(b.chapterName) || a.title.localeCompare(b.title)
    );
  },

  render(){
    const box = $('studydocs-list');
    if (!box) return;
    this._syncToolbarControls();
    if (this.tab === 'objective') {
      this._renderObjective(box);
      return;
    }
    const allDocs = this._docs();
    if (!allDocs.length) {
      this._updateCount(0, 0);
      box.innerHTML = '<div class="empty"><i class="ph ph-file-pdf"></i><div class="t">No study PDFs yet</div>' +
        '<div class="d">Upload a model-answer PDF and students will find it under Written answers.</div>' +
        '<div class="a"><button type="button" class="btn btn-primary" data-perm="studydocs_manage" data-on-click="STUDYDOCS.openUpload()">Upload a PDF</button></div></div>';
      ADMIN._applyPermissions();
      return;
    }
    const docs = allDocs.filter(d => this._matchesSubj(d));
    this._updateCount(docs.length, allDocs.length);
    if (!docs.length) {
      box.innerHTML = '<div class="empty"><i class="ph ph-magnifying-glass"></i><div class="t">No study PDFs match</div>' +
        '<div class="d">Try another keyword, or reset the type, level, and status filters.</div>' +
        '<div class="a"><button type="button" class="btn btn-quiet" data-on-click="STUDYDOCS.clearFilters()">Reset filters</button></div></div>';
      return;
    }
    const canManage = ADMIN.can('studydocs_manage');
    box.innerHTML = '<div class="rows">' + docs.map(d => {
      const hidden = d.status === 'hidden';
      const id = escAttrJs(d.id);
      return '<div class="row">' +
        '<div class="row-main"><div class="row-title">' + esc(d.title) + ' ' + badge(hidden ? 'archived' : 'live', hidden ? 'Hidden' : 'Visible') + '</div>' +
        '<div class="row-sub">' + esc(STUDYDOC_LABELS[d.category] || 'Other') + (d.chapterId && subjChapterName(d.chapterId) ? ' · ' + esc(subjChapterName(d.chapterId)) : '') + ' · ' + esc(formatBytes(d.sizeBytes)) +
          ' · added ' + esc(fullTime(d.uploadedAt)) + (d.uploadedBy ? ' by ' + esc(d.uploadedBy) : '') +
          (d.description ? '<br>' + esc(d.description) : '') + '</div></div>' +
        '<div class="row-actions">' +
          '<button type="button" class="icon-btn sm" data-on-click="STUDYDOCS.preview(\'' + id + '\',\'' + escAttrJs(d.title) + '\')" aria-label="Open ' + esc(d.title) + '" title="Open"><i class="ph ph-eye"></i></button>' +
          (canManage ? '<button type="button" class="icon-btn sm" data-on-click="STUDYDOCS.openEdit(\'' + id + '\')" aria-label="Edit ' + esc(d.title) + '" title="Edit"><i class="ph ph-pencil-simple"></i></button>' +
            '<button type="button" class="icon-btn sm" data-on-click="STUDYDOCS.setStatus(\'' + id + '\',\'' + (hidden ? 'published' : 'hidden') + '\')" aria-label="' + (hidden ? 'Show to students' : 'Hide from students') + '" title="' + (hidden ? 'Show to students' : 'Hide from students') + '"><i class="ph ph-' + (hidden ? 'eye-slash' : 'eye-closed') + '"></i></button>' +
            '<button type="button" class="icon-btn sm danger" data-on-click="STUDYDOCS.del(\'' + id + '\',\'' + escAttrJs(d.title) + '\')" aria-label="Delete ' + esc(d.title) + '" title="Delete"><i class="ph ph-trash"></i></button>' : '') +
        '</div></div>';
    }).join('') + '</div>';
  },

  _renderObjective(box){
    const allDocs = this._objDocs();
    if (!allDocs.length) {
      this._updateCount(0, 0);
      box.innerHTML = '<div class="empty"><i class="ph ph-list-checks"></i><div class="t">No objective Q&amp;As or topic notes yet</div>' +
        '<div class="d">Upload chapter MCQs with worked explanations or topic PDF notes tied to a Level, Chapter, and Subtopic — students see them in Objective Q&amp;As and can launch them directly in Quiz.</div>' +
        '<div class="a flex g2 wrap" style="justify-content:center">' +
          '<button type="button" class="btn btn-primary" data-perm="studydocs_manage" data-on-click="STUDYDOCS.openObjQnaUpload()"><i class="ph ph-list-checks"></i> Upload Objective Q&amp;As</button>' +
          '<button type="button" class="btn btn-secondary" data-perm="studydocs_manage" data-on-click="STUDYDOCS.openObjUpload()"><i class="ph ph-note-pencil"></i> Upload Objective Note</button>' +
        '</div></div>';
      ADMIN._applyPermissions();
      return;
    }
    const docs = allDocs.filter(e => this._matchesObj(e));
    this._updateCount(docs.length, allDocs.length);
    if (!docs.length) {
      box.innerHTML = '<div class="empty"><i class="ph ph-magnifying-glass"></i><div class="t">No objective Q&amp;As or notes match</div>' +
        '<div class="d">Try another keyword, or reset the type, level, and status filters.</div>' +
        '<div class="a"><button type="button" class="btn btn-quiet" data-on-click="STUDYDOCS.clearFilters()">Reset filters</button></div></div>';
      return;
    }
    const canManage = ADMIN.can('studydocs_manage');
    box.innerHTML = '<div class="rows">' + docs.map(e => {
      const d = e.doc || {};
      const hidden = d.status === 'hidden';
      const id = escAttrJs(e.id);
      const loc = [e.lvLabel, e.chapterName, e.topic ? e.topicName : ''].filter(Boolean).join(' · ');
      const kindBadge = e.kind === 'qna-pack'
        ? '<span class="badge badge-info flat">' + (e.qCount ? e.qCount + ' MCQs' : 'MCQ Pack') + '</span>'
        : '<span class="badge flat">Topic Note</span>';
      return '<div class="row">' +
        '<div class="row-main"><div class="row-title">' + esc(e.title) + ' ' + kindBadge + ' ' + badge(hidden ? 'archived' : 'live', hidden ? 'Hidden' : 'Visible') + '</div>' +
        '<div class="row-sub">' + esc(loc) + ' · ' + esc(formatBytes(e.sizeBytes)) +
          ' · added ' + esc(fullTime(d.uploadedAt)) +
          (e.note ? '<br>' + esc(e.note) : '') + '</div></div>' +
        '<div class="row-actions">' +
          '<button type="button" class="icon-btn sm" data-on-click="STUDYDOCS.preview(\'' + id + '\',\'' + escAttrJs(e.title) + '\')" aria-label="Open ' + esc(e.title) + '" title="Open PDF"><i class="ph ph-eye"></i></button>' +
          (canManage ? '<button type="button" class="icon-btn sm" data-on-click="STUDYDOCS.openObjEdit(\'' + id + '\')" aria-label="Edit ' + esc(e.title) + '" title="Edit"><i class="ph ph-pencil-simple"></i></button>' +
            '<button type="button" class="icon-btn sm" data-on-click="STUDYDOCS.setStatus(\'' + id + '\',\'' + (hidden ? 'published' : 'hidden') + '\')" aria-label="' + (hidden ? 'Show to students' : 'Hide from students') + '" title="' + (hidden ? 'Show to students' : 'Hide from students') + '"><i class="ph ph-' + (hidden ? 'eye-slash' : 'eye-closed') + '"></i></button>' +
            '<button type="button" class="icon-btn sm danger" data-on-click="STUDYDOCS.del(\'' + id + '\',\'' + escAttrJs(e.title) + '\')" aria-label="Delete ' + esc(e.title) + '" title="Delete"><i class="ph ph-trash"></i></button>' : '') +
        '</div></div>';
    }).join('') + '</div>';
  },

  _fields(d){
    const cats = Object.keys(STUDYDOC_LABELS);
    return '<div class="field"><label for="sd-title">Title</label>' +
        '<input class="input" type="text" id="sd-title" maxlength="120" placeholder="Soil Mechanics: 10-mark model answers" value="' + esc(d ? d.title : '') + '"></div>' +
      '<div class="field"><label for="sd-cat">Type</label><select class="select" id="sd-cat">' +
        cats.map(c => '<option value="' + c + '"' + ((d ? d.category : 'model-answer') === c ? ' selected' : '') + '>' + esc(STUDYDOC_LABELS[c]) + '</option>').join('') + '</select></div>' +
      '<div class="field"><label for="sd-chap">Written-answer chapter <span class="dim">(optional: students see a "model answer" button after their answer in this chapter is marked)</span></label>' +
        '<select class="select" id="sd-chap"><option value="">Not tied to a chapter</option>' +
        (window.SUBJECTIVE_CHAPTERS || []).map(c => '<option value="' + esc(c.id) + '"' + (d && d.chapterId === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') + '</select></div>' +
      '<div class="field"><label for="sd-desc">Short note <span class="dim">(optional, shown under the title)</span></label>' +
        '<input class="input" type="text" id="sd-desc" maxlength="400" placeholder="Worked answers for the last five years" value="' + esc(d ? d.description : '') + '"></div>' +
      '<label class="flex g2 mt2" style="align-items:center;cursor:pointer"><input type="checkbox" id="sd-pin"' + (d && d.sortOrder <= 1 ? ' checked' : '') + '> <span class="t-callout">Show at the top of the list</span></label>';
  },

  _objLevels(){
    return [
      ['level7', 'Level 7 — Civil'],
      ['level5', 'Level 5 — Diploma'],
      ['gk', 'General Knowledge (GK)'],
      ['iq', 'IQ']
    ];
  },

  _objChaptersFor(lv){
    const out = [];
    try {
      if (typeof ChapterData !== 'undefined' && ChapterData.chapters) {
        const chs = ChapterData.chapters(lv) || {};
        Object.keys(chs).forEach(id => out.push({ id, name: chs[id] }));
      }
    } catch (e) { /* ChapterData optional */ }
    return out;
  },

  _objTopicsFor(lv, ch){
    const seen = new Set(), out = [];
    try {
      if (typeof ChapterData !== 'undefined' && ChapterData.chapterFileRefs && lv && ch) {
        (ChapterData.chapterFileRefs(lv, ch) || []).forEach(r => {
          const s = String((r && r.subtopic) || '').trim();
          if (s && !seen.has(s)) { seen.add(s); out.push(s); }
        });
      }
    } catch (e) { /* ChapterData optional */ }
    return out;
  },

  _objFields(entry){
    const lv = (entry && entry.lv) || 'level7';
    const ch = (entry && entry.ch) || '';
    const topicText = (entry && entry.topic && entry.topicName !== 'General') ? entry.topicName : '';
    const chs = this._objChaptersFor(lv);
    const hasChosenInList = chs.some(c => c.id === ch);
    const customChVal = (!hasChosenInList && ch) ? ch : '';
    const selChVal = hasChosenInList ? ch : (customChVal ? '__custom' : (chs[0] ? chs[0].id : '__custom'));
    const effectiveCh = selChVal === '__custom' ? customChVal : selChVal;
    const topics = this._objTopicsFor(lv, effectiveCh);

    return '<div class="fld-row">' +
      '<div class="field"><label for="sd-obj-lv">Level</label><select class="select" id="sd-obj-lv" data-on-change="STUDYDOCS._objLvChanged()">' +
        this._objLevels().map(([id, lbl]) => '<option value="' + id + '"' + (lv === id ? ' selected' : '') + '>' + esc(lbl) + '</option>').join('') +
      '</select></div>' +
      '<div class="field"><label for="sd-obj-ch">Objective chapter</label><select class="select" id="sd-obj-ch" data-on-change="STUDYDOCS._objChChanged()">' +
        chs.map(c => '<option value="' + esc(c.id) + '"' + (selChVal === c.id ? ' selected' : '') + '>' + esc(c.name) + '</option>').join('') +
        '<option value="__custom"' + (selChVal === '__custom' ? ' selected' : '') + '>Custom chapter id…</option>' +
      '</select></div></div>' +
      '<div class="field" id="sd-obj-ch-custom-wrap"' + (selChVal === '__custom' ? '' : ' hidden') + '>' +
        '<label for="sd-obj-ch-custom">Chapter id</label>' +
        '<input class="input" type="text" id="sd-obj-ch-custom" maxlength="28" placeholder="e.g. concrete" value="' + esc(customChVal) + '">' +
      '</div>' +
      '<div class="fld-row">' +
        '<div class="field"><label for="sd-obj-topic-sel">Syllabus subtopic <span class="dim">(optional)</span></label>' +
          '<select class="select" id="sd-obj-topic-sel" data-on-change="STUDYDOCS._objTopicChanged()">' +
            '<option value="">Whole chapter (no subtopic)</option>' +
            topics.map(t => '<option value="' + esc(t) + '"' + (topicText === t ? ' selected' : '') + '>' + esc(t) + '</option>').join('') +
          '</select></div>' +
        '<div class="field"><label for="sd-obj-topic">Or custom topic name</label>' +
          '<input class="input" type="text" id="sd-obj-topic" maxlength="60" placeholder="e.g. Slump test" value="' + esc(topicText) + '"></div>' +
      '</div>' +
      '<div class="field"><label for="sd-obj-title">Note title</label>' +
        '<input class="input" type="text" id="sd-obj-title" maxlength="120" placeholder="Concrete Workability & Slump Limits" value="' + esc(entry ? entry.title : '') + '"></div>' +
      '<div class="field"><label for="sd-obj-desc">Summary / key points <span class="dim">(shown inline on Objective Q&amp;A cards · max 400 chars)</span></label>' +
        '<textarea class="input" id="sd-obj-desc" rows="3" maxlength="400" placeholder="Key formulas, IS code limits, or quick takeaways for this topic…">' + esc(entry ? entry.note : '') + '</textarea></div>' +
      '<label class="flex g2 mt2" style="align-items:center;cursor:pointer"><input type="checkbox" id="sd-obj-pin"' + (entry && entry.order <= 1 ? ' checked' : '') + '> <span class="t-callout">Pin at top of matching topic</span></label>';
  },

  _objLvChanged(){
    const lv = ($('sd-obj-lv') || {}).value || 'level7';
    const chSel = $('sd-obj-ch');
    if (!chSel) return;
    const chs = this._objChaptersFor(lv);
    chSel.innerHTML = chs.map(c => '<option value="' + esc(c.id) + '">' + esc(c.name) + '</option>').join('') +
      '<option value="__custom"' + (!chs.length ? ' selected' : '') + '>Custom chapter id…</option>';
    this._objChChanged();
  },

  _objChChanged(){
    const lv = ($('sd-obj-lv') || {}).value || 'level7';
    const ch = ($('sd-obj-ch') || {}).value || '';
    const customWrap = $('sd-obj-ch-custom-wrap');
    if (customWrap) customWrap.hidden = ch !== '__custom';
    const topSel = $('sd-obj-topic-sel');
    if (topSel) {
      const topics = ch && ch !== '__custom' ? this._objTopicsFor(lv, ch) : [];
      topSel.innerHTML = '<option value="">Whole chapter (no subtopic)</option>' +
        topics.map(t => '<option value="' + esc(t) + '">' + esc(t) + '</option>').join('');
    }
  },

  _objTopicChanged(){
    const sel = $('sd-obj-topic-sel'), inp = $('sd-obj-topic');
    if (sel && inp && sel.value) inp.value = sel.value;
  },

  _selectedObjChapterId(useQnaPrefix){
    const lv = ($('sd-obj-lv') || {}).value || 'level7';
    const chSel = ($('sd-obj-ch') || {}).value || '';
    const ch = chSel === '__custom' ? (($('sd-obj-ch-custom') || {}).value || '').trim() : chSel;
    const topic = (($('sd-obj-topic') || {}).value || '').trim();
    if (useQnaPrefix && typeof objQnaChapterId === 'function') return objQnaChapterId(lv, ch, topic);
    return (typeof objNoteChapterId === 'function') ? objNoteChapterId(lv, ch, topic) : '';
  },

  _objQnaRows: [],

  openObjQnaUpload(){
    this._objQnaRows = [{ q: '', options: ['', '', '', ''], correct: 0, explanation: '', img: '', imgCaption: '' }];
    this._objQnaShowAll = false;
    this._objQnaFocusIdx = 0;
    MODAL.sheet('Upload Objective Chapter Q&As',
      '<p class="t-foot mb3">Upload an MCQ <code>.json</code> or <code>.csv</code> file, paste questions, or add worked explanations and diagrams below. A printable solution PDF is auto-generated and synced live to <b>Objective Q&amp;As</b> and <b>Quiz</b>.</p>' +
      this._objFields(null).replace('Note title', 'Q&A Pack title').replace('Concrete Workability & Slump Limits', 'e.g. Level 7 Structural — Beam & Slab MCQs').replace('Summary / key points <span class="dim">(shown inline on Objective Q&amp;A cards · max 400 chars)</span>', 'Short summary <span class="dim">(optional)</span>') +
      '<div class="field mt3"><span class="field-label">Option A — Upload .json / .csv / .txt MCQ bank</span>' +
        '<label class="file-drop" for="sd-objq-file" style="padding:var(--sp-4)">' +
          '<input type="file" id="sd-objq-file" accept=".json,.csv,.tsv,.txt,application/json,text/csv,text/plain" data-on-change="STUDYDOCS.onObjQnaFilePicked()">' +
          '<i class="ph ph-file-arrow-up fd-icon"></i>' +
          '<span class="fd-main" id="sd-objq-file-name">Drop a .json, .csv, or .txt MCQ file here, or choose file</span>' +
          '<span class="fd-sub">Supports CSV (Q,A,B,C,D,Answer,Explanation), JSON, or numbered text</span>' +
        '</label>' +
      '</div>' +
      '<details class="mt2" id="sd-objq-paste-wrap"><summary class="t-foot" style="cursor:pointer;font-weight:600"><i class="ph ph-clipboard-text"></i> Option B — Paste CSV / Excel rows / numbered MCQs</summary>' +
        '<textarea class="input mt2" id="sd-objq-paste" rows="5" placeholder="Paste CSV (Q,A,B,C,D,Answer,Explanation), TSV from Excel, JSON array, or numbered text:&#10;1. Which soil has highest plasticity?&#10;A) Sand&#10;B) Silt&#10;C) Clay&#10;D) Gravel&#10;Answer: C&#10;Explanation: Clay minerals hold absorbed double-layer water."></textarea>' +
        '<div class="flex g2 mt2 wrap center">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-on-click="STUDYDOCS.importObjQnaPaste()"><i class="ph ph-magic-wand"></i> Parse &amp; preview MCQs</button>' +
          '<span class="t-cap" id="sd-objq-paste-status" aria-live="polite"></span>' +
        '</div>' +
      '</details>' +
      '<div class="field mt3"><div class="flex between center mb2 wrap g2"><span class="field-label">Questions &amp; Worked Answers (<span id="sd-objq-count">1</span>)</span>' +
        '<div class="flex g2"><span class="t-cap">Ctrl+V pastes figure to focused card</span><button type="button" class="btn btn-secondary btn-sm" data-on-click="STUDYDOCS.addObjQnaRow()"><i class="ph ph-plus"></i> Add MCQ</button></div></div>' +
        '<div id="sd-objq-rows" class="stack2"></div>' +
      '</div>' +
      '<div class="t-foot mt2" id="sd-objq-status" aria-live="polite"></div>' +
      '<label class="flex g2 mt3" style="align-items:center;cursor:pointer"><input type="checkbox" id="sd-obj-publish" checked> <span class="t-callout">Visible to students immediately</span></label>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
        '<button type="button" class="btn btn-primary" style="flex:2" id="sd-objq-save" data-on-click="STUDYDOCS.saveObjQnaPack()"><i class="ph ph-check"></i> Save Objective Q&amp;As</button></div>'
    );
    const rowsBox = $('sd-objq-rows');
    if (rowsBox && !rowsBox._pasteBound) {
      rowsBox._pasteBound = true;
      rowsBox.addEventListener('paste', e => {
        const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
        const imgItem = items.find(it => it.type && it.type.indexOf('image/') === 0);
        if (!imgItem) return;
        const file = imgItem.getAsFile && imgItem.getAsFile();
        if (!file) return;
        e.preventDefault();
        this._attachObjQnaImgFile(this._objQnaFocusIdx || 0, file);
      });
    }
    this._paintObjQnaRows();
  },

  toggleObjQnaShowAll(force){
    this._objQnaShowAll = force !== undefined ? !!force : !this._objQnaShowAll;
    this._paintObjQnaRows();
  },

  focusObjQnaRow(i){
    const idx = Math.max(0, Math.min(this._objQnaRows.length - 1, Number(i) || 0));
    this._objQnaFocusIdx = idx;
  },

  _paintObjQnaRows(){
    const box = $('sd-objq-rows');
    const countEl = $('sd-objq-count');
    if (countEl) countEl.textContent = String(this._objQnaRows.length);
    if (!box) return;
    if (this._objQnaRows.length > 15 && !this._objQnaShowAll) {
      box.innerHTML = '<div class="banner banner-accent"><i class="ph ph-check-circle"></i><span><b>' + this._objQnaRows.length + ' MCQs loaded</b> and ready to publish.</span>' +
        '<button type="button" class="btn btn-quiet btn-sm spacer" data-on-click="STUDYDOCS.toggleObjQnaShowAll(true)">Edit all visually</button></div>' +
        this._objQnaRows.slice(0, 5).map((r, i) =>
          '<div class="sub-card"><div class="t-callout" style="font-weight:600">' + (i + 1) + '. ' + esc(String(r.q || '').slice(0, 180)) + (r.img ? ' <span class="badge badge-accent flat">Figure</span>' : '') + '</div>' +
          '<div class="t-foot mt1">' + (r.options || []).map((o, oi) => String.fromCharCode(65 + oi) + ') ' + esc(o) + (Number(r.correct) === oi ? ' ✓' : '')).join(' · ') + '</div>' +
          (r.explanation ? '<div class="t-cap mt1">' + esc(String(r.explanation).slice(0, 140)) + '</div>' : '') + '</div>'
        ).join('');
      return;
    }
    const collapseHdr = this._objQnaRows.length > 15
      ? '<div class="flex between center mb2"><span class="t-cap">Showing all ' + this._objQnaRows.length + ' MCQs in visual editor</span>' +
          '<button type="button" class="btn btn-quiet btn-sm" data-on-click="STUDYDOCS.toggleObjQnaShowAll(false)">Collapse preview</button></div>'
      : '';
    box.innerHTML = collapseHdr + this._objQnaRows.map((r, i) => {
      const opts = r.options || ['', '', '', ''];
      return '<div class="sub-card" data-on-click="STUDYDOCS.focusObjQnaRow(' + i + ')">' +
        '<div class="flex between center mb2"><b class="t-foot">MCQ ' + (i + 1) + (r.img ? ' · <i class="ph ph-image"></i> Figure' : '') + '</b>' +
          '<div class="flex g1">' +
            (i > 0 ? '<button type="button" class="icon-btn sm" data-on-click="STUDYDOCS.moveObjQnaRow(' + i + ',-1);return false" aria-label="Move MCQ ' + (i + 1) + ' up"><i class="ph ph-arrow-up"></i></button>' : '') +
            (i < this._objQnaRows.length - 1 ? '<button type="button" class="icon-btn sm" data-on-click="STUDYDOCS.moveObjQnaRow(' + i + ',1);return false" aria-label="Move MCQ ' + (i + 1) + ' down"><i class="ph ph-arrow-down"></i></button>' : '') +
            (this._objQnaRows.length > 1 ? '<button type="button" class="icon-btn sm danger" data-on-click="STUDYDOCS.removeObjQnaRow(' + i + ');return false" aria-label="Remove MCQ ' + (i + 1) + '"><i class="ph ph-trash"></i></button>' : '') +
          '</div>' +
        '</div>' +
        '<textarea class="input" rows="2" placeholder="Question stem…" data-on-focus="STUDYDOCS.focusObjQnaRow(' + i + ')" data-on-input="STUDYDOCS.setObjQnaField(' + i + ',\'q\',this.value)">' + esc(r.q || '') + '</textarea>' +
        '<div class="fld-row mt2">' +
          [0, 1, 2, 3].map(oi => '<input class="input" type="text" placeholder="Option ' + String.fromCharCode(65 + oi) + '" value="' + esc(opts[oi] || '') + '" data-on-focus="STUDYDOCS.focusObjQnaRow(' + i + ')" data-on-input="STUDYDOCS.setObjQnaOpt(' + i + ',' + oi + ',this.value)">').join('') +
        '</div>' +
        '<div class="fld-row mt2">' +
          '<div class="sf" style="margin-bottom:0"><label>Correct option</label><select class="select" data-on-focus="STUDYDOCS.focusObjQnaRow(' + i + ')" data-on-change="STUDYDOCS.setObjQnaField(' + i + ',\'correct\',this.value)">' +
            [0, 1, 2, 3].map(oi => '<option value="' + oi + '"' + (Number(r.correct) === oi ? ' selected' : '') + '>' + String.fromCharCode(65 + oi) + '</option>').join('') +
          '</select></div>' +
          '<div class="sf" style="margin-bottom:0"><label>Worked explanation <span class="dim">(optional)</span></label>' +
            '<input class="input" type="text" placeholder="Why this option is right + formula…" value="' + esc(r.explanation || '') + '" data-on-focus="STUDYDOCS.focusObjQnaRow(' + i + ')" data-on-input="STUDYDOCS.setObjQnaField(' + i + ',\'explanation\',this.value)"></div>' +
        '</div>' +
        '<div class="ws-ed-fig mt2">' +
          '<label class="btn btn-quiet btn-sm"><i class="ph ph-image"></i> ' + (r.img ? 'Replace figure' : 'Attach figure') +
            '<input type="file" accept="image/*" hidden data-on-change="STUDYDOCS.attachObjQnaImg(' + i + ',this)">' +
          '</label>' +
          (r.img
            ? '<img class="ws-ed-thumb" src="' + esc(r.img) + '" alt="MCQ ' + (i + 1) + ' figure">' +
              '<input class="input ws-ed-cap" type="text" placeholder="Caption (optional)" value="' + esc(r.imgCaption || '') + '" data-on-input="STUDYDOCS.setObjQnaField(' + i + ',\'imgCaption\',this.value)">' +
              '<button type="button" class="btn btn-quiet btn-sm" data-on-click="STUDYDOCS.clearObjQnaImg(' + i + ');return false">Clear</button>'
            : '<span class="t-cap">No diagram</span>') +
        '</div>' +
      '</div>';
    }).join('');
  },

  addObjQnaRow(){
    this._objQnaRows.push({ q: '', options: ['', '', '', ''], correct: 0, explanation: '', img: '', imgCaption: '' });
    this._objQnaFocusIdx = this._objQnaRows.length - 1;
    this._paintObjQnaRows();
  },

  moveObjQnaRow(i, dir){
    const from = Number(i), to = from + Number(dir);
    if (to < 0 || to >= this._objQnaRows.length) return;
    const [item] = this._objQnaRows.splice(from, 1);
    this._objQnaRows.splice(to, 0, item);
    this._objQnaFocusIdx = to;
    this._paintObjQnaRows();
  },

  removeObjQnaRow(i){
    if (this._objQnaRows.length <= 1) return;
    this._objQnaRows.splice(Number(i), 1);
    this._objQnaFocusIdx = Math.max(0, Math.min(this._objQnaFocusIdx || 0, this._objQnaRows.length - 1));
    this._paintObjQnaRows();
  },

  async attachObjQnaImg(i, input){
    const file = input && input.files && input.files[0];
    if (!file) return;
    await this._attachObjQnaImgFile(i, file);
  },

  async _attachObjQnaImgFile(i, file){
    const idx = Math.max(0, Math.min(this._objQnaRows.length - 1, Number(i) || 0));
    const r = this._objQnaRows[idx];
    if (!r || !file) return;
    const status = $('sd-objq-status');
    try {
      let dataUrl = '';
      if (typeof WEEKLYSETS !== 'undefined' && typeof WEEKLYSETS._compressImgFile === 'function') {
        dataUrl = await WEEKLYSETS._compressImgFile(file, 900, 0.78);
      } else {
        dataUrl = await new Promise((res, rej) => {
          const fr = new FileReader();
          fr.onload = () => res(String(fr.result || ''));
          fr.onerror = () => rej(new Error('Could not read image.'));
          fr.readAsDataURL(file);
        });
      }
      r.img = dataUrl;
      this._objQnaFocusIdx = idx;
      this._paintObjQnaRows();
      if (status) status.textContent = 'Diagram attached to MCQ ' + (idx + 1) + '.';
    } catch (e) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">' + esc(e && e.message || 'Could not attach image') + '</span>';
    }
  },

  clearObjQnaImg(i){
    const r = this._objQnaRows[Number(i)];
    if (!r) return;
    r.img = ''; r.imgCaption = '';
    this._paintObjQnaRows();
  },

  setObjQnaField(i, field, val){
    const r = this._objQnaRows[Number(i)];
    if (!r) return;
    r[field] = field === 'correct' ? Number(val) || 0 : String(val || '');
  },

  setObjQnaOpt(i, oi, val){
    const r = this._objQnaRows[Number(i)];
    if (!r) return;
    if (!Array.isArray(r.options)) r.options = ['', '', '', ''];
    r.options[Number(oi)] = String(val || '');
  },

  _parseBulkMcqs(text){
    if (typeof WEEKLYSETS !== 'undefined' && typeof WEEKLYSETS.parseBulkMcqs === 'function') {
      return WEEKLYSETS.parseBulkMcqs(text);
    }
    const raw = JSON.parse(String(text || '').replace(/^\uFEFF/, ''));
    const arr = Array.isArray(raw) ? raw : (raw && (raw.questions || raw.data || raw.items)) || [];
    const questions = arr.filter(x => x && (x.q || x.question || x.stem)).map(x => ({
      q: String(x.q || x.question || x.stem || '').trim(),
      options: Array.isArray(x.options || x.opts || x.choices) ? (x.options || x.opts || x.choices).slice(0, 6).map(String) : ['', '', '', ''],
      correct: Math.max(0, Number(x.correct) || 0),
      explanation: String(x.explanation || x.exp || x.rationale || '').trim(),
      img: x.img ? String(x.img).trim() : '',
      imgCaption: x.imgCaption ? String(x.imgCaption).trim() : ''
    }));
    return { questions, warnings: [], skipped: 0, format: 'json' };
  },

  importObjQnaPaste(){
    const ta = $('sd-objq-paste'), pStat = $('sd-objq-paste-status'), status = $('sd-objq-status');
    try {
      const bulk = this._parseBulkMcqs(ta ? ta.value : '');
      if (!bulk.questions.length) throw new Error(bulk.warnings[0] || 'No valid MCQs found.');
      this._objQnaRows = bulk.questions.map(x => ({
        q: x.q,
        options: (x.options || []).slice(0, 6),
        correct: Math.max(0, Number(x.correct) || 0),
        explanation: x.explanation || '',
        img: x.img || '',
        imgCaption: x.imgCaption || ''
      }));
      this._objQnaShowAll = false;
      this._paintObjQnaRows();
      const skipMsg = bulk.skipped ? ' (' + bulk.skipped + ' skipped)' : '';
      if (pStat) pStat.innerHTML = '<span style="color:var(--success)">Imported ' + bulk.questions.length + ' MCQs' + esc(skipMsg) + '</span>';
      if (status) status.innerHTML = '<span style="color:var(--success)">' + bulk.questions.length + ' MCQs ready to save.</span>';
    } catch (e) {
      if (pStat) pStat.innerHTML = '<span style="color:var(--danger)">' + esc(e && e.message || 'Parse error') + '</span>';
    }
  },

  async onObjQnaFilePicked(){
    const input = $('sd-objq-file'), nameEl = $('sd-objq-file-name'), status = $('sd-objq-status');
    const f = (input && input.files && input.files[0]) || (input && input._droppedFile);
    if (input) input._droppedFile = null;
    if (!f) return;
    if (nameEl) nameEl.textContent = f.name;
    try {
      const txt = (await f.text()).replace(/^\uFEFF/, '');
      const bulk = this._parseBulkMcqs(txt);
      const valid = bulk.questions;
      if (!valid.length) throw new Error(bulk.warnings[0] || 'No valid MCQ items found in that file.');
      this._objQnaRows = valid;
      this._objQnaShowAll = false;
      const t = $('sd-obj-title');
      if (t && !t.value.trim()) t.value = f.name.replace(/\.(json|csv|tsv|txt)$/i, '').replace(/[_-]+/g, ' ').trim();
      this._paintObjQnaRows();
      const skipMsg = bulk.skipped ? ' (' + bulk.skipped + ' skipped)' : '';
      if (status) status.innerHTML = '<span style="color:var(--success)">' + valid.length + ' MCQs ready to save' + esc(skipMsg) + '.</span>';
    } catch (e) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">' + esc(e && e.message || 'Invalid MCQ file') + '</span>';
    }
  },

  async saveObjQnaPack(){
    const titleEl = $('sd-obj-title');
    const title = titleEl ? titleEl.value.trim() : '';
    const summary = (($('sd-obj-desc') || {}).value || '').trim();
    const chapterId = this._selectedObjChapterId(true);
    if (!chapterId) return TOAST.show('Choose an objective level and chapter', 'warning');
    if (!title) { if (titleEl) titleEl.classList.add('invalid'); return TOAST.show('Give this Q&A pack a title', 'warning'); }
    const cleanQs = (this._objQnaRows || []).map(r => {
      const item = {
        q: String(r.q || '').trim(),
        options: (r.options || []).map(o => String(o || '').trim()).filter(Boolean),
        correct: Math.max(0, Number(r.correct) || 0),
        explanation: String(r.explanation || '').trim()
      };
      if (r.img) item.img = String(r.img).trim();
      if (r.imgCaption) item.imgCaption = String(r.imgCaption).trim();
      return item;
    }).filter(r => r.q && r.options.length >= 2);
    if (!cleanQs.length) return TOAST.show('Enter at least one question with 2+ options', 'warning');

    const btn = $('sd-objq-save'), status = $('sd-objq-status');
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }
    try {
      if (status) status.innerHTML = '<span class="inline-loader">Building worked Q&amp;A PDF…</span>';
      const parsed = typeof objQnaParse === 'function' ? objQnaParse({ chapterId }) : { lv: '', ch: '', topic: '' };
      const topicVal = (($('sd-obj-topic') || {}).value || '').trim();
      const sub = [parsed.lv.toUpperCase(), parsed.ch, topicVal].filter(Boolean).join(' · ');
      const bodyLines = cleanQs.map((r, i) =>
        'Q' + (i + 1) + '. ' + r.q +
        (r.img ? '\n  [Diagram figure attached' + (r.imgCaption ? ': ' + r.imgCaption : '') + ']' : '') + '\n' +
        r.options.map((o, oi) => '  ' + String.fromCharCode(65 + oi) + ') ' + o + (oi === r.correct ? '  [Correct]' : '')).join('\n') +
        (r.explanation ? '\nExplanation: ' + r.explanation : '')
      ).join('\n\n');
      const kwPayload = typeof abhyasEncodePayload === 'function'
        ? [abhyasEncodePayload({ kind: 'objq', lv: parsed.lv, ch: parsed.ch, topic: topicVal || parsed.topic, questions: cleanQs })]
        : [];
      const bytes = await this._buildNotePdfBytes(title, sub + (summary ? ' — ' + summary : ''), bodyLines, kwPayload);

      const publish = !!($('sd-obj-publish') && $('sd-obj-publish').checked);
      const sortOrder = ($('sd-obj-pin') && $('sd-obj-pin').checked) ? 1 : 100;
      const desc = (cleanQs.length + 'Q · ' + (summary || 'Objective worked Q&As')).slice(0, 400);
      const payload = { title, category: 'notes', chapterId, description: desc, sortOrder, publish };

      if (bytes.length > 260000) {
        if (status) status.innerHTML = '<span class="inline-loader">Requesting storage slot…</span>';
        const up = await ADMIN.post('getStudyDocUploadUrl', {});
        if (!up.success || !up.signedUrl || !up.path) throw new Error(up.error || 'Could not get upload slot.');
        const blob = new Blob([bytes], { type: 'application/pdf' });
        const put = await fetch(up.signedUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: blob });
        if (!put.ok) throw new Error('Storage refused upload (HTTP ' + put.status + ').');
        payload.pdfPath = up.path;
      } else {
        payload.pdfData = 'data:application/pdf;base64,' + this._base64(bytes);
      }

      if (status) status.innerHTML = '<span class="inline-loader">Publishing…</span>';
      const r = await ADMIN.post('adminAddStudyDoc', payload, { fallback: false });
      if (!r.success) throw new Error(r.error || 'Save failed.');
      MODAL.close('sheet');
      this.setTab('objective');
      TOAST.show(cleanQs.length + ' objective Q&As published', 'success');
      this.load(true);
    } catch (e) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">' + esc(e && e.message || 'Save failed') + '</span>';
      if (btn) { btn.disabled = false; btn.classList.remove('loading'); }
    }
  },

  openObjUpload(){
    MODAL.sheet('Upload objective topic note',
      this._objFields(null) +
      '<div class="field mt2"><span class="field-label">PDF file <span class="dim">(optional — if omitted, a clean 1-page PDF is generated from your note above)</span></span>' +
        '<label class="file-drop" for="sd-obj-file">' +
          '<input type="file" id="sd-obj-file" accept="application/pdf,.pdf" data-on-change="STUDYDOCS.onObjFilePicked()">' +
          '<i class="ph ph-file-arrow-up fd-icon"></i>' +
          '<span class="fd-main" id="sd-obj-file-name">Choose a PDF (or leave blank for text note)</span>' +
          '<span class="fd-sub">Under 9 MB. Appears inside Objective Q&amp;As and Chapters.</span>' +
        '</label><div class="t-foot mt2" id="sd-obj-status" aria-live="polite"></div></div>' +
      '<label class="flex g2 mt2" style="align-items:center;cursor:pointer"><input type="checkbox" id="sd-obj-publish" checked> <span class="t-callout">Visible to students now</span></label>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
        '<button type="button" class="btn btn-primary" style="flex:2" id="sd-obj-save" data-on-click="STUDYDOCS.uploadObjNote()">Save objective note</button></div>');
  },

  onObjFilePicked(){
    const input = $('sd-obj-file'), status = $('sd-obj-status'), nameEl = $('sd-obj-file-name');
    const f = input && input.files && input.files[0];
    if (!f) return;
    if (nameEl) nameEl.textContent = f.name;
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      if (status) status.innerHTML = '<span style="color:var(--danger)">That is not a PDF.</span>';
      input.value = ''; if (nameEl) nameEl.textContent = 'Choose a PDF (or leave blank for text note)'; return;
    }
    if (f.size > this.MAX_BYTES) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">Keep PDFs under 9 MB.</span>';
      input.value = ''; if (nameEl) nameEl.textContent = 'Choose a PDF (or leave blank for text note)'; return;
    }
    if (status) status.textContent = formatBytes(f.size) + ' ready';
    const t = $('sd-obj-title');
    if (t && !t.value.trim()) t.value = f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
  },

  _pdfSafeText(s){
    return String(s || '')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, '-')
      .replace(/\u2022/g, '*')
      .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, ' ');
  },

  _base64(bytes){
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
    }
    return btoa(bin);
  },

  async _buildNotePdfBytes(title, subtitle, bodyText, keywords){
    if (typeof PDFLib === 'undefined' || !PDFLib.PDFDocument) {
      throw new Error('Attach a PDF file (PDF builder is not loaded yet).');
    }
    const pdfDoc = await PDFLib.PDFDocument.create();
    if (Array.isArray(keywords) && keywords.length && typeof pdfDoc.setKeywords === 'function') {
      pdfDoc.setKeywords(keywords);
    }
    const fontBold = await pdfDoc.embedFont(PDFLib.StandardFonts.HelveticaBold);
    const fontReg = await pdfDoc.embedFont(PDFLib.StandardFonts.Helvetica);
    let page = pdfDoc.addPage([595, 842]);
    let y = 790;
    const ensureSpace = (step) => {
      if (y - step < 54) {
        page = pdfDoc.addPage([595, 842]);
        y = 790;
      }
    };
    const drawWrapped = (text, font, size, maxWidth, step) => {
      const paras = this._pdfSafeText(text).split(/\r?\n/);
      for (const p of paras) {
        const words = p.trim().split(/\s+/).filter(Boolean);
        if (!words.length) { y -= step * 0.6; ensureSpace(step); continue; }
        let line = '';
        for (const w of words) {
          const test = line ? line + ' ' + w : w;
          if (font.widthOfTextAtSize(test, size) > maxWidth && line) {
            ensureSpace(step);
            page.drawText(line, { x: 48, y, size, font });
            y -= step;
            line = w;
          } else {
            line = test;
          }
        }
        if (line) {
          ensureSpace(step);
          page.drawText(line, { x: 48, y, size, font });
          y -= step;
        }
      }
    };
    drawWrapped(title, fontBold, 15, 499, 21);
    if (subtitle) { y -= 4; drawWrapped(subtitle, fontReg, 10.5, 499, 15); }
    y -= 10;
    if (bodyText) drawWrapped(bodyText, fontReg, 11, 499, 16);
    return await pdfDoc.save();
  },

  async uploadObjNote(){
    const titleEl = $('sd-obj-title');
    const title = titleEl ? titleEl.value.trim() : '';
    const desc = (($('sd-obj-desc') || {}).value || '').trim();
    const fileInput = $('sd-obj-file');
    const f = fileInput && fileInput.files && fileInput.files[0];
    const chapterId = this._selectedObjChapterId();
    if (!chapterId) return TOAST.show('Choose an objective level and chapter', 'warning');
    if (!title) { if (titleEl) titleEl.classList.add('invalid'); return TOAST.show('Give the note a title', 'warning'); }
    if (!f && !desc) return TOAST.show('Attach a PDF or enter note key points', 'warning');

    const btn = $('sd-obj-save'), status = $('sd-obj-status');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    try {
      const publish = !!($('sd-obj-publish') && $('sd-obj-publish').checked);
      const sortOrder = ($('sd-obj-pin') && $('sd-obj-pin').checked) ? 1 : 100;
      const payload = { title, category: 'notes', chapterId, description: desc.slice(0, 400), sortOrder, publish };

      if (f) {
        if (status) status.innerHTML = '<span class="inline-loader">Requesting upload slot</span>';
        const up = await ADMIN.post('getStudyDocUploadUrl', {});
        if (!up.success || !up.signedUrl || !up.path) throw new Error(up.error || 'The server did not return an upload slot.');
        if (status) status.innerHTML = '<span class="inline-loader">Uploading PDF</span>';
        const put = await fetch(up.signedUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: f });
        if (!put.ok) throw new Error('Storage refused the upload (HTTP ' + put.status + ').');
        payload.pdfPath = up.path;
      } else {
        if (status) status.innerHTML = '<span class="inline-loader">Creating note PDF</span>';
        const meta = typeof objNoteParse === 'function' ? objNoteParse({ chapterId }) : { lv: '', ch: '', topic: '' };
        const sub = [meta.lv.toUpperCase(), meta.ch, ($('sd-obj-topic') || {}).value || ''].filter(Boolean).join(' · ');
        const bytes = await this._buildNotePdfBytes(title, sub, desc);
        payload.pdfData = 'data:application/pdf;base64,' + this._base64(bytes);
      }

      if (status) status.innerHTML = '<span class="inline-loader">Saving</span>';
      const r = await ADMIN.post('adminAddStudyDoc', payload, { fallback: false });
      if (!r.success) throw new Error(r.error || 'Upload failed.');
      MODAL.close('sheet');
      this.setTab('objective');
      TOAST.show('Objective note saved' + (!publish ? ' (hidden)' : ''), 'success');
      this.load(true);
    } catch (e) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">' + esc(e.message) + '</span>';
      if (btn) { btn.disabled = false; btn.textContent = 'Save objective note'; }
    }
  },

  openObjEdit(id){
    const d = this.list.find(x => x.id === id);
    if (!d) return;
    const isQnaPack = typeof isObjQnaDoc === 'function' && isObjQnaDoc(d);
    const entry = isQnaPack
      ? objQnaEntry(d)
      : (typeof objNoteEntry === 'function' ? objNoteEntry(d) : { id: d.id, title: d.title, note: d.description, lv: 'level7', ch: '', topic: '', topicName: '', order: d.sortOrder });
    MODAL.sheet(isQnaPack ? 'Edit objective Q&A pack' : 'Edit objective topic note',
      this._objFields(entry) +
      '<div class="field mt2"><label for="sd-obj-state">Visibility</label><select class="select" id="sd-obj-state">' +
        '<option value="published"' + (d.status !== 'hidden' ? ' selected' : '') + '>Visible to students</option>' +
        '<option value="hidden"' + (d.status === 'hidden' ? ' selected' : '') + '>Hidden</option></select></div>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
        '<button type="button" class="btn btn-primary" style="flex:2" id="sd-obj-save" data-on-click="STUDYDOCS.saveObjEdit(\'' + escAttrJs(id) + '\')">Save</button></div>');
  },

  async saveObjEdit(id){
    const d = this.list.find(x => x.id === id);
    const isQnaPack = !!(d && typeof isObjQnaDoc === 'function' && isObjQnaDoc(d));
    const titleEl = $('sd-obj-title');
    const title = titleEl ? titleEl.value.trim() : '';
    const chapterId = this._selectedObjChapterId(isQnaPack);
    if (!chapterId) return TOAST.show('Choose an objective level and chapter', 'warning');
    if (!title) { if (titleEl) titleEl.classList.add('invalid'); return TOAST.show('Give it a title', 'warning'); }
    const btn = $('sd-obj-save'); if (btn) btn.disabled = true;
    try {
      const r = await ADMIN.post('adminUpdateStudyDoc', {
        id,
        title,
        category: 'notes',
        chapterId,
        description: (($('sd-obj-desc') || {}).value || '').trim().slice(0, 400),
        sortOrder: ($('sd-obj-pin') && $('sd-obj-pin').checked) ? 1 : 100,
        status: ($('sd-obj-state') || {}).value || 'published'
      });
      if (!r.success) throw new Error(r.error || 'Could not save.');
      MODAL.close('sheet'); TOAST.show('Saved', 'success'); this.load(true);
    } catch (e) { if (btn) btn.disabled = false; TOAST.show(e.message, 'error'); }
  },

  openUpload(){
    MODAL.sheet('Upload a study PDF',
      this._fields(null) +
      '<div class="field mt2"><span class="field-label">PDF file</span>' +
        '<label class="file-drop" for="sd-file">' +
          '<input type="file" id="sd-file" accept="application/pdf,.pdf" data-on-change="STUDYDOCS.onFilePicked()">' +
          '<i class="ph ph-file-arrow-up fd-icon"></i>' +
          '<span class="fd-main" id="sd-file-name">Choose a PDF</span>' +
          '<span class="fd-sub">Under 9 MB. Scanned pages are fine, but smaller files open faster on phones.</span>' +
        '</label><div class="t-foot mt2" id="sd-status" aria-live="polite"></div></div>' +
      '<label class="flex g2 mt2" style="align-items:center;cursor:pointer"><input type="checkbox" id="sd-publish" checked> <span class="t-callout">Visible to students now</span></label>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
        '<button type="button" class="btn btn-primary" style="flex:2" id="sd-save" data-on-click="STUDYDOCS.upload()">Upload</button></div>');
  },

  onFilePicked(){
    const input = $('sd-file'), status = $('sd-status'), nameEl = $('sd-file-name');
    const f = input && input.files && input.files[0];
    if (!f) return;
    if (nameEl) nameEl.textContent = f.name;
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      if (status) status.innerHTML = '<span style="color:var(--danger)">That is not a PDF.</span>';
      input.value = ''; if (nameEl) nameEl.textContent = 'Choose a PDF'; return;
    }
    if (f.size > this.MAX_BYTES) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">That file is ' + formatBytes(f.size) + '. Keep it under 9 MB (a scanner or PDF compressor can shrink it).</span>';
      input.value = ''; if (nameEl) nameEl.textContent = 'Choose a PDF'; return;
    }
    if (status) status.textContent = formatBytes(f.size) + ' ready';
    const t = $('sd-title');
    if (t && !t.value.trim()) t.value = f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
  },

  async upload(){
    const fileInput = $('sd-file');
    const f = fileInput && fileInput.files && fileInput.files[0];
    const titleEl = $('sd-title');
    const title = titleEl ? titleEl.value.trim() : '';
    if (!title) { if (titleEl) titleEl.classList.add('invalid'); return TOAST.show('Give the PDF a title', 'warning'); }
    if (!f) return TOAST.show('Choose a PDF file first', 'warning');
    const btn = $('sd-save'), status = $('sd-status');
    if (btn) { btn.disabled = true; btn.textContent = 'Uploading…'; }
    if (status) status.innerHTML = '<span class="inline-loader">Requesting upload slot</span>';
    try {
      const up = await ADMIN.post('getStudyDocUploadUrl', {});
      if (!up.success || !up.signedUrl || !up.path) {
        throw new Error(up.error || 'The server did not return an upload slot.');
      }
      if (status) status.innerHTML = '<span class="inline-loader">Uploading to storage</span>';
      const put = await fetch(up.signedUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/pdf' },
        body: f
      });
      if (!put.ok) throw new Error('Storage refused the upload (HTTP ' + put.status + ').');
      if (status) status.innerHTML = '<span class="inline-loader">Saving</span>';
      const r = await ADMIN.post('adminAddStudyDoc', {
        title,
        category: ($('sd-cat') || {}).value || 'model-answer',
        chapterId: ($('sd-chap') || {}).value || '',
        description: (($('sd-desc') || {}).value || '').trim(),
        sortOrder: ($('sd-pin') && $('sd-pin').checked) ? 1 : 100,
        publish: !!($('sd-publish') && $('sd-publish').checked),
        pdfPath: up.path
      }, { fallback: false });
      if (!r.success) throw new Error(r.error || 'Upload failed.');
      MODAL.close('sheet');
      TOAST.show('Uploaded' + ($('sd-publish') && !$('sd-publish').checked ? ' (hidden)' : ''), 'success');
      this.load(true);
    } catch(e){
      if (status) status.innerHTML = '<span style="color:var(--danger)">' + esc(e.message) + '</span>';
      if (btn) { btn.disabled = false; btn.textContent = 'Upload'; }
    }
  },

  preview(id, title){
    if (typeof PDFVIEW === 'undefined') return TOAST.show('The PDF reader did not load. Reload the page.', 'error');
    PDFVIEW.open({
      title: title || 'Study PDF',
      filename: (title || 'study').replace(/[^A-Za-z0-9_-]+/g, '_') + '.pdf',
      load: async () => {
        const r = await ADMIN.post('adminDownloadStudyDoc', { id });
        if (!r.success || !r.url) throw new Error(r.error || 'Could not open that PDF.');
        const blob = await fetch(r.url).then(res => {
          if (!res.ok) throw new Error('The signed URL replied with HTTP ' + res.status + '.');
          return res.blob();
        });
        const base64 = await new Promise((res2, rej) => {
          const fr = new FileReader();
          fr.onload = () => res2(String(fr.result).split(',')[1]);
          fr.onerror = () => rej(new Error('Could not read the PDF.'));
          fr.readAsDataURL(blob);
        });
        return { base64, filename: r.title ? r.title + '.pdf' : 'study.pdf' };
      }
    });
  },

  openEdit(id){
    const d = this.list.find(x => x.id === id);
    if (!d) return;
    MODAL.sheet('Edit study PDF',
      this._fields(d) +
      '<div class="field mt2"><label for="sd-state">Visibility</label><select class="select" id="sd-state">' +
        '<option value="published"' + (d.status !== 'hidden' ? ' selected' : '') + '>Visible to students</option>' +
        '<option value="hidden"' + (d.status === 'hidden' ? ' selected' : '') + '>Hidden</option></select></div>' +
      '<div class="t-foot mt2">To replace the file itself, upload the new PDF and delete this one.</div>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
        '<button type="button" class="btn btn-primary" style="flex:2" id="sd-save" data-on-click="STUDYDOCS.saveEdit(\'' + escAttrJs(id) + '\')">Save</button></div>');
  },

  async saveEdit(id){
    const titleEl = $('sd-title');
    const title = titleEl ? titleEl.value.trim() : '';
    if (!title) { if (titleEl) titleEl.classList.add('invalid'); return TOAST.show('Give the PDF a title', 'warning'); }
    const btn = $('sd-save'); if (btn) btn.disabled = true;
    try {
      const r = await ADMIN.post('adminUpdateStudyDoc', {
        id, title,
        category: ($('sd-cat') || {}).value || 'model-answer',
        chapterId: ($('sd-chap') || {}).value || '',
        description: (($('sd-desc') || {}).value || '').trim(),
        sortOrder: ($('sd-pin') && $('sd-pin').checked) ? 1 : 100,
        status: ($('sd-state') || {}).value || 'published'
      });
      if (!r.success) throw new Error(r.error || 'Could not save.');
      MODAL.close('sheet'); TOAST.show('Saved', 'success'); this.load(true);
    } catch(e){ if (btn) btn.disabled = false; TOAST.show(e.message, 'error'); }
  },

  async setStatus(id, status){
    const d = this.list.find(x => x.id === id);
    if (!d) return;
    try {
      const r = await ADMIN.post('adminUpdateStudyDoc', {
        id, title: d.title, category: d.category, chapterId: d.chapterId,
        description: d.description, sortOrder: d.sortOrder, status
      });
      if (!r.success) throw new Error(r.error || 'Could not update.');
      TOAST.show(status === 'hidden' ? 'Hidden from students' : 'Visible to students', 'success'); this.load(true);
    } catch(e){ TOAST.show(e.message, 'error'); }
  },

  async del(id, title){
    const ok = await CONFIRM.ask({ title: 'Delete this PDF?', body: '<b>' + esc(title) + '</b> will be removed for every student, including copies saved for offline reading once they next go online. This cannot be undone.', confirmText: 'Delete', tone: 'danger' });
    if (!ok) return;
    try {
      const r = await ADMIN.post('adminDeleteStudyDoc', { id });
      if (!r.success) throw new Error(r.error || 'Could not delete.');
      TOAST.show('Deleted', 'success'); this.load(true);
    } catch(e){ TOAST.show(e.message, 'error'); }
  }
};

window.STUDYDOCS = STUDYDOCS;