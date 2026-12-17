// js/admin/features/qna.js — "Questions & answers": split one question paper
// into one PDF per question, file each under the syllabus, and manage what
// students already have.
//
// The split happens in the browser with the vendored pdf-lib, then each slice
// is uploaded through the study-PDF endpoint the console already uses, so the
// deployed backend needs no new table, action or deploy:
//
//   pdf-lib  → copy the pages of one question into a new PDF
//   adminAddStudyDoc (pdfData) → validate + store it
//   chapterId 'qna.<chapter>.<topic>' → makes it a question (js/core/qna.js)
//
// MUST load AFTER: core.js (ADMIN, $, esc, escAttrJs, badge, fullTime,
// MODAL, CONFIRM, TOAST, BUSY), core/study-docs.js (formatBytes),
// core/qna.js (qnaSegments, qnaChapterId, qnaDescription, qnaDocs…),
// data/subjective_chapters.js, and js/admin/features/studydocs.js
// (STUDYDOCS.preview / del / setStatus are reused). PDFLib and pdfjsLib are
// vendored globals used at call time only.

const QNA_ADMIN = {
  list: [], loaded: false,
  _group: '', _q: '',
  MAX_SRC_BYTES: 40 * 1024 * 1024,

  DRAFT_KEY: 'abhyas_qna_draft',

  /* canvas scratch for the splitter, cleared when the sheet closes */
  _src: null, _pdf: null, _pages: 0,
  _starts: new Set([1]),
  _thumbs: {}, _text: {}, _rows: [],
  _chapter: '', _topic: '',
  _thumbToken: 0,
  /* rows already created on the server, keyed by row uid, so pressing
     Create again after a failure finishes the rest instead of duplicating */
  _created: {},
  _draft: null, _resume: null, _saveT: 0,

  /* ── list ─────────────────────────────────────────────────────────── */
  setGroup(g){
    this._group = String(g || '').toUpperCase();
    const grp = $('qna-admin-groups');
    if (grp) {
      grp.querySelectorAll('button[data-grp]').forEach(btn => {
        btn.classList.toggle('active', (btn.getAttribute('data-grp') || '') === this._group);
      });
    }
    this.render();
  },

  setQuery(v){
    this._q = String(v || '');
    this.render();
  },

  clearFilters(){
    this._group = '';
    this._q = '';
    const qEl = $('qna-admin-q');
    if (qEl) qEl.value = '';
    this.setGroup('');
  },

  async load(force){
    const box = $('qna-list');
    if (!box) return;
    if (this.loaded && !force) { this.render(); return; }
    box.innerHTML = '<div class="skeleton sk-100"></div><div class="skeleton sk-80"></div><div class="skeleton sk-60"></div>';
    try {
      const r = await ADMIN.post('adminListStudyDocs');
      if (!r.success) throw new Error(r.error || 'Could not load the question PDFs.');
      this.list = r.docs || [];
      this.loaded = true;
      this.render();
    } catch (e){
      box.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' + esc(e.message) +
        ' <button type="button" class="btn btn-quiet btn-sm" data-on-click="QNA_ADMIN.load(true)">Try again</button></span></div>';
    }
  },

  _questions(){
    const q = String(this._q || '').trim().toLowerCase();
    const words = q.split(/\s+/).filter(Boolean);
    return (this.list || []).filter(isQnaDoc).map(qnaEntry)
      .filter(e => !this._group || String(e.group || '').toUpperCase() === this._group)
      .filter(e => {
        if (!words.length) return true;
        const hay = (e._hay || '') + ' qn ' + e.order + ' q' + e.order;
        return words.every(w => hay.indexOf(w) !== -1);
      })
      .sort((a, b) => (a.group.localeCompare(b.group)) || (a.chapterName.localeCompare(b.chapterName)) || (a.topicName.localeCompare(b.topicName)) || (a.order - b.order));
  },

  render(){
    const box = $('qna-list');
    if (!box) return;
    const allEntries = qnaDocs(this.list);
    if (!allEntries.length){
      box.innerHTML = '<div class="empty"><i class="ph ph-text-columns"></i>' +
        '<div class="t">No subjective Q&amp;As yet</div>' +
        '<div class="d">Add solved questions with Qn # &amp; group/topic tagging, batch import from text/JSON, or split an existing question paper PDF.</div>' +
        '<div class="a flex g2 wrap" style="justify-content:center">' +
          '<button type="button" class="btn btn-primary" data-perm="studydocs_manage" data-on-click="QNA_ADMIN.openAddSingle()"><i class="ph ph-plus"></i> Add solved Q&amp;A</button>' +
          '<button type="button" class="btn btn-secondary" data-perm="studydocs_manage" data-on-click="QNA_ADMIN.openBatchAdd()"><i class="ph ph-list-plus"></i> Batch add Q&amp;As</button>' +
          '<button type="button" class="btn btn-secondary" data-perm="studydocs_manage" data-on-click="QNA_ADMIN.openSplit()"><i class="ph ph-scissors"></i> Split PDF paper</button>' +
        '</div></div>';
      ADMIN._applyPermissions();
      return;
    }

    const filtered = this._questions();
    const tree = qnaTree(this.list, { q: '', group: this._group, entries: filtered });
    if (!tree.length){
      box.innerHTML = '<div class="empty"><i class="ph ph-magnifying-glass"></i>' +
        '<div class="t">No subjective Q&amp;As match</div>' +
        '<div class="d">Try clearing your search term or switching group filter.</div>' +
        '<div class="a"><button type="button" class="btn btn-quiet" data-on-click="QNA_ADMIN.clearFilters()">Reset filters</button></div></div>';
      return;
    }

    const canManage = ADMIN.can('studydocs_manage');
    const byGrp = { A: [], B: [], C: [], D: [], '': [] };
    tree.forEach(ch => {
      const g = (ch.group && byGrp[ch.group]) ? ch.group : '';
      byGrp[g].push(ch);
    });

    const grpOrder = ['A', 'B', 'C', 'D', ''];
    box.innerHTML = grpOrder.filter(g => byGrp[g].length > 0).map(g => {
      const chapters = byGrp[g];
      const grpTotal = chapters.reduce((s, c) => s + c.count, 0);
      const grpTitle = (typeof qnaGroupName === 'function') ? qnaGroupName(g) : (g ? 'Group ' + g : 'Other');
      return '<div class="qna-admin-sec">' +
        '<div class="qna-admin-sec-h"><span>' + esc(grpTitle) + '</span><span>' + grpTotal + ' question' + (grpTotal === 1 ? '' : 's') + '</span></div>' +
        chapters.map(ch => {
          return '<div class="qna-admin-group"><div class="qna-admin-h">' + esc(ch.name) +
            '<span>' + ch.count + ' question' + (ch.count === 1 ? '' : 's') + ' · ' + ch.topics.length + ' topic' + (ch.topics.length === 1 ? '' : 's') + '</span></div>' +
            ch.topics.map(t => {
              return '<div class="qna-admin-topic"><div class="qna-admin-topic-h">' + esc(t.name) + ' <small>' + t.items.length + '</small></div>' +
                '<div class="rows">' + t.items.map(e => {
                  const hidden = e.doc.status === 'hidden';
                  const id = escAttrJs(e.id);
                  const qnNum = (e.order && e.order < 1000) ? e.order : e.index;
                  return '<div class="row">' +
                    '<div class="row-main"><div class="row-title">' +
                      '<span class="badge badge-info flat">Qn ' + qnNum + '</span> ' + esc(e.title) + ' ' +
                      (e.marks ? '<span class="badge badge-info flat">' + e.marks + 'M</span> ' : '') + badge(hidden ? 'archived' : 'live', hidden ? 'Hidden' : 'Live') + '</div>' +
                      '<div class="row-sub">' + esc(t.name) + ' · ' + esc(formatBytes(e.sizeBytes)) +
                      (e.note ? '<br>' + esc(e.note) : '') + '</div></div>' +
                    '<div class="row-actions">' +
                      '<button type="button" class="icon-btn sm" aria-label="Open ' + esc(e.title) + '" title="Open PDF" data-on-click="QNA_ADMIN.open(\'' + id + '\',\'' + escAttrJs(e.title) + '\')"><i class="ph ph-eye"></i></button>' +
                      (canManage ? '<button type="button" class="icon-btn sm" aria-label="Edit ' + esc(e.title) + '" title="Edit" data-on-click="QNA_ADMIN.openEdit(\'' + id + '\')"><i class="ph ph-pencil-simple"></i></button>' +
                        '<button type="button" class="icon-btn sm" aria-label="' + (hidden ? 'Show to students' : 'Hide from students') + '" title="' + (hidden ? 'Show to students' : 'Hide from students') + '" data-on-click="QNA_ADMIN.setStatus(\'' + id + '\',\'' + (hidden ? 'published' : 'hidden') + '\')"><i class="ph ph-' + (hidden ? 'eye-slash' : 'eye-closed') + '"></i></button>' +
                        '<button type="button" class="icon-btn sm danger" aria-label="Delete ' + esc(e.title) + '" title="Delete" data-on-click="QNA_ADMIN.del(\'' + id + '\',\'' + escAttrJs(e.title) + '\')"><i class="ph ph-trash"></i></button>' : '') +
                    '</div></div>';
                }).join('') + '</div></div>';
            }).join('') +
          '</div>';
        }).join('') +
      '</div>';
    }).join('');
  },

  /* ── one existing question ────────────────────────────────────────── */
  open(id, title){
    if (typeof STUDYDOCS === 'undefined' || !STUDYDOCS.preview) return TOAST.show('The PDF reader is not available.', 'error');
    STUDYDOCS.preview(id, title);
  },

  _chapterOptions(chapters, group, selectedChapter){
    const filtered = (chapters || []).filter(c => !group || String(c.group || '').toUpperCase() === group);
    return '<option value="">Choose a chapter</option>' +
      filtered.map(c => '<option value="' + esc(c.id) + '"' + (selectedChapter === c.id ? ' selected' : '') + '>' + esc(c.name) + (c.group ? ' · Group ' + esc(c.group) : '') + '</option>').join('');
  },

  _fields(e){
    const chapters = window.SUBJECTIVE_CHAPTERS || [];
    const group = e ? String(e.group || '').toUpperCase() : (this._group || '');
    const chapter = e ? e.chapterId : this._chapter;
    const chObj = chapters.find(c => c.id === chapter) || null;
    const topics = (chObj && chObj.topics) || [];
    const eTopicSlug = e ? String(e.topic || '') : '';
    const topicInList = !!(eTopicSlug && topics.some(t => qnaSlug(t) === eTopicSlug));
    const customTopic = (e && eTopicSlug && !topicInList) ? (e.topicName || eTopicSlug) : '';
    const qnVal = e && e.order ? e.order : 1;

    return '<div class="fld-row">' +
        '<div class="field"><label for="qna-e-group">Group</label><select class="select" id="qna-e-group" data-on-change="QNA_ADMIN._repaintChapters(\'qna-e-group\',\'qna-e-chapter\',\'qna-e-topic\',\'qna-e-topic-custom\')">' +
          '<option value="">All groups</option>' +
          ['A', 'B', 'C', 'D'].map(g => '<option value="' + g + '"' + (group === g ? ' selected' : '') + '>' + esc(qnaGroupName(g)) + '</option>').join('') +
        '</select></div>' +
        '<div class="field"><label for="qna-e-chapter">Chapter</label><select class="select" id="qna-e-chapter" data-on-change="QNA_ADMIN._repaintTopics(\'qna-e-chapter\',\'qna-e-topic\',\'qna-e-topic-custom\')">' +
          this._chapterOptions(chapters, group, chapter) +
        '</select></div>' +
      '</div>' +
      '<div class="field"><label for="qna-e-topic">Topic <span class="dim">(syllabus topic or custom)</span></label>' +
        '<select class="select" id="qna-e-topic" data-on-change="QNA_ADMIN._clearCustomTopic(\'qna-e-topic-custom\')">' +
          this._topicOptions(topics, topicInList ? eTopicSlug : '') + '</select>' +
        '<input class="input mt2" type="text" id="qna-e-topic-custom" maxlength="60" placeholder="Or type a custom topic name (optional)" value="' + esc(customTopic) + '">' +
      '</div>' +
      '<div class="field"><label for="qna-e-title">Question</label>' +
        '<textarea class="input" id="qna-e-title" rows="2" maxlength="300" placeholder="Define bearing capacity and state the Terzaghi equation.">' + esc(e ? e.title : '') + '</textarea></div>' +
      '<div class="fld-row">' +
        '<div class="sf" style="margin-bottom:0"><label for="qna-e-order">Qn #</label>' +
          '<input class="input" type="number" id="qna-e-order" min="1" max="999" value="' + qnVal + '"></div>' +
        '<div class="sf" style="margin-bottom:0"><label for="qna-e-marks">Marks</label><select class="select" id="qna-e-marks">' +
          [0, 2.5, 5, 10, 15, 20].map(m => '<option value="' + m + '"' + ((e ? Number(e.marks) : 5) === m ? ' selected' : '') + '>' + (m ? m + ' marks' : 'No marks') + '</option>').join('') +
        '</select></div>' +
        '<div class="sf" style="margin-bottom:0"><label for="qna-e-status">Visibility</label><select class="select" id="qna-e-status">' +
          '<option value="published"' + (!e || e.doc.status !== 'hidden' ? ' selected' : '') + '>Visible</option>' +
          '<option value="hidden"' + (e && e.doc.status === 'hidden' ? ' selected' : '') + '>Hidden</option>' +
        '</select></div>' +
      '</div>' +
      '<div class="field"><label for="qna-e-note">Answer key / examiner note <span class="dim">(optional — short takeaway shown under question)</span></label>' +
        '<input class="input" type="text" id="qna-e-note" maxlength="380" value="' + esc(e ? e.note : '') + '"></div>';
  },

  _topicOptions(topics, selected){
    const slug = selected || '';
    return '<option value="">Whole chapter</option>' + (topics || []).map(t => {
      const s = qnaSlug(t);
      return '<option value="' + esc(s) + '"' + (s === slug ? ' selected' : '') + '>' + esc(t) + '</option>';
    }).join('');
  },

  _repaintChapters(groupId, chapterId, topicId, customId){
    const chapters = window.SUBJECTIVE_CHAPTERS || [];
    const group = (($ (groupId) || {}).value || '').toUpperCase();
    const chSel = $(chapterId);
    if (chSel) chSel.innerHTML = this._chapterOptions(chapters, group, '');
    this._repaintTopics(chapterId, topicId, customId);
  },

  _repaintTopics(chapterId, topicId, customId){
    const ch = (window.SUBJECTIVE_CHAPTERS || []).find(c => c.id === ($(chapterId) || {}).value);
    const sel = $(topicId);
    if (sel) sel.innerHTML = this._topicOptions((ch && ch.topics) || [], '');
    if (customId) this._clearCustomTopic(customId);
  },

  _clearCustomTopic(customId){
    const inp = $(customId);
    if (inp) inp.value = '';
  },

  _resolveTopic(selId, customId){
    const custom = (($ (customId) || {}).value || '').trim();
    if (custom) return custom;
    return (($ (selId) || {}).value || '').trim();
  },

  openEdit(id){
    const e = this._questions().find(x => x.id === id);
    if (!e) return TOAST.show('That question is no longer in the list — reload.', 'warning');
    MODAL.sheet('Edit subjective Q&A',
      this._fields(e) +
      '<div class="t-foot mt2">The PDF itself cannot be replaced here. Delete this question and add/split again if the pages are wrong.</div>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
      '<button type="button" class="btn btn-primary" style="flex:2" id="qna-e-save" data-on-click="QNA_ADMIN.saveEdit(\'' + escAttrJs(id) + '\')">Save</button></div>');
  },

  async saveEdit(id){
    const title = qnaTitle(($('qna-e-title') || {}).value || '');
    const chapter = ($('qna-e-chapter') || {}).value || '';
    const topic = this._resolveTopic('qna-e-topic', 'qna-e-topic-custom');
    const qn = Math.max(1, parseInt(($('qna-e-order') || {}).value, 10) || 1);
    if (!title) return TOAST.show('Write the question first.', 'warning');
    if (!chapter) return TOAST.show('Choose the chapter this question belongs to.', 'warning');
    const btn = $('qna-e-save'); if (btn) btn.disabled = true;
    try {
      const r = await ADMIN.post('adminUpdateStudyDoc', {
        id,
        title,
        category: 'model-answer',
        chapterId: qnaChapterId(chapter, topic),
        description: qnaDescription(($('qna-e-marks') || {}).value, ($('qna-e-note') || {}).value),
        sortOrder: qn,
        status: ($('qna-e-status') || {}).value || 'published'
      });
      if (!r.success) throw new Error(r.error || 'Could not save.');
      MODAL.close('sheet');
      TOAST.show('Saved', 'success');
      this.load(true);
    } catch (e){
      if (btn) btn.disabled = false;
      TOAST.show(e.message, 'error');
    }
  },

  async setStatus(id, status){
    const e = this._questions().find(x => x.id === id);
    if (!e) return;
    try {
      const r = await ADMIN.post('adminUpdateStudyDoc', {
        id, title: e.title, category: 'model-answer', chapterId: e.doc.chapterId,
        description: e.doc.description, sortOrder: e.order, status
      });
      if (!r.success) throw new Error(r.error || 'Could not update.');
      TOAST.show(status === 'hidden' ? 'Hidden from students' : 'Visible to students', 'success');
      this.load(true);
    } catch (err){ TOAST.show(err.message, 'error'); }
  },

  async del(id, title){
    const ok = await CONFIRM.ask({
      title: 'Delete this question?',
      body: '<b>' + esc(title) + '</b> disappears from the syllabus for every student. The PDF is removed with it. This cannot be undone.',
      confirmText: 'Delete', tone: 'danger'
    });
    if (!ok) return;
    try {
      const r = await ADMIN.post('adminDeleteStudyDoc', { id });
      if (!r.success) throw new Error(r.error || 'Could not delete.');
      TOAST.show('Deleted', 'success');
      this.load(true);
    } catch (e){ TOAST.show(e.message, 'error'); }
  },

  /* ══ Single solved Q&A creator ═════════════════════════════════════ */
  openAddSingle(){
    MODAL.sheet('Add solved subjective Q&A',
      '<p class="t-foot mb3">Enter a subjective question with its Qn #, marks, Group/Chapter/Topic, and full worked solution (or attach your scanned answer PDF). A multi-page printable solution PDF is auto-generated and synced to students.</p>' +
      this._fields(null) +
      '<div class="field"><label for="qna-s-answer">Solved answer / model solution <span class="dim">(formulas, steps, final result — displayed inline + inside the PDF)</span></label>' +
        '<textarea class="input" id="qna-s-answer" rows="6" placeholder="Given data: ...&#10;Step 1: Formula & substitution ...&#10;Therefore, bearing capacity = ..."></textarea></div>' +
      '<div class="field mt2"><span class="field-label">Or attach an existing PDF <span class="dim">(optional — overrides auto-generated PDF if selected)</span></span>' +
        '<label class="file-drop" for="qna-s-file" style="padding:var(--sp-3)">' +
          '<input type="file" id="qna-s-file" accept="application/pdf,.pdf" data-on-change="QNA_ADMIN.onSingleFilePicked()">' +
          '<i class="ph ph-file-pdf fd-icon"></i>' +
          '<span class="fd-main" id="qna-s-file-name">Optional PDF upload (up to 9 MB)</span>' +
          '<span class="fd-sub">Leave empty to build a clean PDF automatically from your solved answer above.</span>' +
        '</label></div>' +
      '<label class="flex g2 mt3" style="align-items:center;cursor:pointer"><input type="checkbox" id="qna-s-publish" checked> <span class="t-callout">Visible to students immediately</span></label>' +
      '<div class="t-foot mt2" id="qna-s-status" aria-live="polite"></div>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
        '<button type="button" class="btn btn-primary" style="flex:2" id="qna-s-save" data-on-click="QNA_ADMIN.saveAddSingle()"><i class="ph ph-check"></i> Save solved Q&amp;A</button></div>'
    );
  },

  onSingleFilePicked(){
    const inp = $('qna-s-file'), nameEl = $('qna-s-file-name'), status = $('qna-s-status');
    const f = (inp && inp.files && inp.files[0]) || (inp && inp._droppedFile);
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      if (status) status.innerHTML = '<span style="color:var(--danger)">That is not a PDF.</span>';
      inp.value = ''; return;
    }
    if (f.size > 9 * 1024 * 1024) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">Keep attached PDFs under 9 MB.</span>';
      inp.value = ''; return;
    }
    if (nameEl) nameEl.textContent = f.name + ' · ' + formatBytes(f.size);
    if (status) status.textContent = 'Attached PDF ready.';
  },

  async saveAddSingle(){
    const title = qnaTitle(($('qna-e-title') || {}).value || '');
    const chapter = ($('qna-e-chapter') || {}).value || '';
    const topic = this._resolveTopic('qna-e-topic', 'qna-e-topic-custom');
    const qn = Math.max(1, parseInt(($('qna-e-order') || {}).value, 10) || 1);
    const marks = ($('qna-e-marks') || {}).value || '0';
    const note = (($('qna-e-note') || {}).value || '').trim();
    const answer = (($('qna-s-answer') || {}).value || '').trim();
    const fileInput = $('qna-s-file');
    const f = (fileInput && fileInput.files && fileInput.files[0]) || (fileInput && fileInput._droppedFile);
    if (fileInput) fileInput._droppedFile = null;

    if (!chapter) return TOAST.show('Choose a Group and Chapter first.', 'warning');
    if (!title) return TOAST.show('Write the question text.', 'warning');
    if (!answer && !f) return TOAST.show('Write the solved answer or attach a PDF.', 'warning');

    const ch = (window.SUBJECTIVE_CHAPTERS || []).find(c => c.id === chapter) || { name: chapter, group: '' };
    const topicLabel = qnaTopicName(ch, qnaSlug(topic)) || topic || 'General';
    const publish = !!($('qna-s-publish') && $('qna-s-publish').checked);
    const btn = $('qna-s-save'), status = $('qna-s-status');
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }
    try {
      const payload = {
        title,
        category: 'model-answer',
        chapterId: qnaChapterId(chapter, topic),
        description: qnaDescription(marks, note),
        sortOrder: qn,
        publish
      };

      if (f) {
        if (status) status.innerHTML = '<span class="inline-loader">Requesting upload slot…</span>';
        const up = await ADMIN.post('getStudyDocUploadUrl', {});
        if (!up.success || !up.signedUrl || !up.path) throw new Error(up.error || 'Could not get upload slot.');
        if (status) status.innerHTML = '<span class="inline-loader">Uploading PDF…</span>';
        const put = await fetch(up.signedUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: f });
        if (!put.ok) throw new Error('Storage refused upload (HTTP ' + put.status + ').');
        payload.pdfPath = up.path;
      } else {
        if (typeof STUDYDOCS === 'undefined' || !STUDYDOCS._buildNotePdfBytes) {
          throw new Error('PDF builder is not available.');
        }
        if (status) status.innerHTML = '<span class="inline-loader">Generating solution PDF…</span>';
        const sub = [qnaGroupName(ch.group), ch.name, topicLabel, Number(marks) ? marks + ' Marks' : ''].filter(Boolean).join(' · ');
        const body = answer + (note ? '\n\nExaminer Note: ' + note : '');
        const kw = typeof abhyasEncodePayload === 'function'
          ? [abhyasEncodePayload({ kind: 'subj-qna', qn, group: ch.group || '', chapterId: chapter, topic: topicLabel, marks: Number(marks) || 0, q: title, note, answer })]
          : [];
        const bytes = await STUDYDOCS._buildNotePdfBytes('Qn ' + qn + '. ' + title, sub, body, kw);
        if (bytes.length > 260000) {
          const up = await ADMIN.post('getStudyDocUploadUrl', {});
          if (!up.success || !up.signedUrl || !up.path) throw new Error(up.error || 'Could not get upload slot.');
          const blob = new Blob([bytes], { type: 'application/pdf' });
          const put = await fetch(up.signedUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: blob });
          if (!put.ok) throw new Error('Storage refused upload (HTTP ' + put.status + ').');
          payload.pdfPath = up.path;
        } else {
          payload.pdfData = 'data:application/pdf;base64,' + this._base64(bytes);
        }
      }

      if (status) status.innerHTML = '<span class="inline-loader">Publishing…</span>';
      const r = await ADMIN.post('adminAddStudyDoc', payload, { fallback: false });
      if (!r.success) throw new Error(r.error || 'Save failed.');
      MODAL.close('sheet');
      TOAST.show('Solved Qn ' + qn + ' published', 'success');
      this.load(true);
    } catch (e) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">' + esc(e && e.message || 'Save failed') + '</span>';
      if (btn) { btn.disabled = false; btn.classList.remove('loading'); }
    }
  },

  /* ══ Batch solved Q&As uploader ════════════════════════════════════ */
  _batchItems: [],

  openBatchAdd(){
    this._batchItems = [];
    const chapters = window.SUBJECTIVE_CHAPTERS || [];
    const grp = this._group || '';
    MODAL.sheet('Batch add solved subjective Q&As',
      '<p class="t-foot mb3">Upload a <code>.json</code> list or paste <code>---</code>-separated blocks with Qn #, Marks, Topic, Question, and Solved Answer. Each question becomes a numbered card under its Group, Chapter, and Topic.</p>' +
      '<div class="fld-row">' +
        '<div class="field"><label for="qna-b-group">Group</label><select class="select" id="qna-b-group" data-on-change="QNA_ADMIN._repaintChapters(\'qna-b-group\',\'qna-b-chapter\',\'qna-b-topic\',\'qna-b-topic-custom\')">' +
          '<option value="">All groups</option>' +
          ['A', 'B', 'C', 'D'].map(g => '<option value="' + g + '"' + (grp === g ? ' selected' : '') + '>' + esc(qnaGroupName(g)) + '</option>').join('') +
        '</select></div>' +
        '<div class="field"><label for="qna-b-chapter">Chapter</label><select class="select" id="qna-b-chapter" data-on-change="QNA_ADMIN._repaintTopics(\'qna-b-chapter\',\'qna-b-topic\',\'qna-b-topic-custom\')">' +
          this._chapterOptions(chapters, grp, this._chapter) +
        '</select></div>' +
      '</div>' +
      '<div class="fld-row">' +
        '<div class="field"><label for="qna-b-topic">Default topic</label><select class="select" id="qna-b-topic" data-on-change="QNA_ADMIN._clearCustomTopic(\'qna-b-topic-custom\')">' +
          this._topicOptions((chapters.find(c => c.id === this._chapter) || {}).topics || [], '') +
        '</select></div>' +
        '<div class="field"><label for="qna-b-topic-custom">Or custom topic name</label><input class="input" type="text" id="qna-b-topic-custom" maxlength="60" placeholder="Optional topic name"></div>' +
        '<div class="field" style="max-width:110px"><label for="qna-b-start">Start Qn #</label><input class="input" type="number" id="qna-b-start" min="1" max="999" value="1" data-on-input="QNA_ADMIN._onBatchText()"></div>' +
      '</div>' +
      '<div class="field mt2"><span class="field-label">Upload JSON file <span class="dim">(or paste blocks below)</span></span>' +
        '<label class="file-drop" for="qna-b-file" style="padding:var(--sp-3)">' +
          '<input type="file" id="qna-b-file" accept=".json,.txt,application/json,text/plain" data-on-change="QNA_ADMIN.onBatchFilePicked()">' +
          '<i class="ph ph-file-arrow-up fd-icon"></i>' +
          '<span class="fd-main" id="qna-b-file-name">Drop a .json / .txt file, or choose file</span>' +
          '<span class="fd-sub">JSON shape: [{qn, marks, topic, q, note, answer}]</span>' +
        '</label></div>' +
      '<div class="field mt2"><label for="qna-b-text">Paste <code>---</code>-separated solved Q&amp;As</label>' +
        '<textarea class="textarea mono" id="qna-b-text" rows="6" style="font-size:var(--fs-foot)" data-on-input="QNA_ADMIN._onBatchText()" placeholder="Qn 1 [10M] Topic: Bearing Capacity&#10;Q: State Terzaghi assumptions and derive ultimate bearing capacity.&#10;Note: Mention local vs general shear failure.&#10;Ans: Assumptions:&#10;1. Footing is shallow (Df <= B)...&#10;---&#10;Qn 2 [5M]&#10;Q: Factors affecting settlement of foundation.&#10;Ans: Immediate, consolidation, secondary compression..."></textarea></div>' +
      '<div id="qna-b-preview" class="stack2 mt2"></div>' +
      '<label class="flex g2 mt3" style="align-items:center;cursor:pointer"><input type="checkbox" id="qna-b-publish" checked> <span class="t-callout">Visible to students immediately</span></label>' +
      '<div class="t-foot mt2" id="qna-b-status" aria-live="polite"></div>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
        '<button type="button" class="btn btn-primary" style="flex:2" id="qna-b-save" data-on-click="QNA_ADMIN.saveBatchAdd()"><i class="ph ph-check"></i> Publish batch</button></div>'
    );
  },

  _parseBatchInput(raw, startQn){
    const txt = String(raw || '').replace(/^\uFEFF/, '').trim();
    const baseQn = Math.max(1, parseInt(startQn, 10) || 1);
    if (!txt) return [];
    if (/^[[{]/.test(txt)) {
      const parsed = JSON.parse(txt);
      const arr = Array.isArray(parsed) ? parsed : (parsed && (parsed.questions || parsed.items || parsed.data)) || [];
      return arr.filter(x => x && (x.q || x.question || x.title)).map((x, idx) => ({
        qn: Math.max(1, parseInt(x.qn || x.order || x.number, 10) || (baseQn + idx)),
        marks: Number(x.marks) || 0,
        topic: String(x.topic || '').trim(),
        q: qnaTitle(x.q || x.question || x.title || ''),
        note: String(x.note || '').trim(),
        answer: String(x.answer || x.solution || x.ans || '').trim()
      })).filter(x => x.q);
    }
    const blocks = txt.split(/\r?\n\s*---+\s*\r?\n/).map(b => b.trim()).filter(Boolean);
    const out = [];
    blocks.forEach((blk, idx) => {
      const lines = blk.split(/\r?\n/);
      let qn = baseQn + idx, marks = 0, topic = '', q = '', note = '';
      const ansLines = [];
      let inAns = false;
      lines.forEach(line => {
        const s = line.trim();
        if (!inAns) {
          const head = /^(?:Qn\.?\s*(\d+))(?:\s*\[(\d+(?:\.\d+)?)\s*M?\])?(?:\s+Topic:\s*(.+))?$/i.exec(s);
          if (head) {
            qn = Math.max(1, parseInt(head[1], 10) || qn);
            if (head[2]) marks = Number(head[2]) || 0;
            if (head[3]) topic = head[3].trim();
            return;
          }
          const qMatch = /^Q(?:\s*(\d+))?\s*:\s*(.+)$/i.exec(s);
          if (qMatch && !q) {
            if (qMatch[1]) qn = Math.max(1, parseInt(qMatch[1], 10) || qn);
            q = qnaTitle(qMatch[2]);
            return;
          }
          const mMatch = /^Marks\s*:\s*(\d+(?:\.\d+)?)/i.exec(s);
          if (mMatch) { marks = Number(mMatch[1]) || 0; return; }
          const tMatch = /^Topic\s*:\s*(.+)$/i.exec(s);
          if (tMatch) { topic = tMatch[1].trim(); return; }
          const nMatch = /^Note\s*:\s*(.+)$/i.exec(s);
          if (nMatch) { note = nMatch[1].trim(); return; }
          const aMatch = /^Ans(?:wer)?\s*:\s*(.*)$/i.exec(s);
          if (aMatch) {
            inAns = true;
            if (aMatch[1]) ansLines.push(aMatch[1].trim());
            return;
          }
          if (!q && s) q = qnaTitle(s);
          else if (s) ansLines.push(line);
        } else {
          ansLines.push(line);
        }
      });
      if (q) out.push({ qn, marks, topic, q, note, answer: ansLines.join('\n').trim() });
    });
    return out;
  },

  _onBatchText(){
    const txt = ($('qna-b-text') || {}).value || '';
    const startQn = ($('qna-b-start') || {}).value || 1;
    try {
      this._batchItems = this._parseBatchInput(txt, startQn);
      this._paintBatchPreview();
    } catch (e) {
      this._batchItems = [];
      const box = $('qna-b-preview');
      if (box) box.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' + esc(e && e.message || 'Could not parse batch input') + '</span></div>';
    }
  },

  async onBatchFilePicked(){
    const inp = $('qna-b-file'), nameEl = $('qna-b-file-name'), txtEl = $('qna-b-text');
    const f = (inp && inp.files && inp.files[0]) || (inp && inp._droppedFile);
    if (inp) inp._droppedFile = null;
    if (!f) return;
    if (nameEl) nameEl.textContent = f.name + ' · ' + formatBytes(f.size);
    const raw = await f.text();
    if (txtEl) txtEl.value = raw;
    this._onBatchText();
  },

  _paintBatchPreview(){
    const box = $('qna-b-preview');
    if (!box) return;
    const items = this._batchItems || [];
    if (!items.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="banner banner-accent"><i class="ph ph-check-circle"></i><span><b>' + items.length + ' solved question' + (items.length === 1 ? '' : 's') + '</b> parsed and ready to upload.</span></div>' +
      items.slice(0, 4).map(it =>
        '<div class="sub-card"><div class="t-callout" style="font-weight:650">Qn ' + it.qn + '. ' + esc(it.q) + (it.marks ? ' <span class="badge badge-info flat">' + it.marks + 'M</span>' : '') + '</div>' +
        (it.topic ? '<div class="t-cap mt1">Topic: ' + esc(it.topic) + '</div>' : '') +
        (it.answer ? '<div class="t-foot mt1">' + esc(it.answer.slice(0, 140)) + (it.answer.length > 140 ? '…' : '') + '</div>' : '<div class="t-foot mt1" style="color:var(--warning)">No answer text</div>') +
        '</div>'
      ).join('') +
      (items.length > 4 ? '<div class="t-foot">…plus ' + (items.length - 4) + ' more question(s).</div>' : '');
  },

  async saveBatchAdd(){
    const chapter = ($('qna-b-chapter') || {}).value || '';
    if (!chapter) return TOAST.show('Choose a Group and Chapter first.', 'warning');
    if (!this._batchItems || !this._batchItems.length) this._onBatchText();
    const items = this._batchItems || [];
    if (!items.length) return TOAST.show('Paste or upload at least one question.', 'warning');

    const ch = (window.SUBJECTIVE_CHAPTERS || []).find(c => c.id === chapter) || { name: chapter, group: '' };
    const defaultTopic = this._resolveTopic('qna-b-topic', 'qna-b-topic-custom');
    const publish = !!($('qna-b-publish') && $('qna-b-publish').checked);
    const btn = $('qna-b-save'), status = $('qna-b-status');
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }
    BUSY.start();
    let done = 0, failed = 0;
    try {
      for (const it of items) {
        if (status) status.innerHTML = '<span class="inline-loader">Publishing Qn ' + it.qn + ' (' + (done + failed + 1) + ' of ' + items.length + ')…</span>';
        try {
          const topic = it.topic || defaultTopic;
          const topicLabel = qnaTopicName(ch, qnaSlug(topic)) || topic || 'General';
          const sub = [qnaGroupName(ch.group), ch.name, topicLabel, it.marks ? it.marks + ' Marks' : ''].filter(Boolean).join(' · ');
          const body = (it.answer || it.note || 'Refer to question stem.') + (it.note && it.answer ? '\n\nExaminer Note: ' + it.note : '');
          const kw = typeof abhyasEncodePayload === 'function'
            ? [abhyasEncodePayload({ kind: 'subj-qna', qn: it.qn, group: ch.group || '', chapterId: chapter, topic: topicLabel, marks: Number(it.marks) || 0, q: it.q, note: it.note, answer: it.answer })]
            : [];
          const bytes = await STUDYDOCS._buildNotePdfBytes('Qn ' + it.qn + '. ' + it.q, sub, body, kw);
          const payload = {
            title: it.q,
            category: 'model-answer',
            chapterId: qnaChapterId(chapter, topic),
            description: qnaDescription(it.marks, it.note),
            sortOrder: it.qn,
            publish
          };
          if (bytes.length > 260000) {
            const up = await ADMIN.post('getStudyDocUploadUrl', {});
            if (!up.success || !up.signedUrl || !up.path) throw new Error('Upload slot error');
            const put = await fetch(up.signedUrl, { method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, body: new Blob([bytes], { type: 'application/pdf' }) });
            if (!put.ok) throw new Error('HTTP ' + put.status);
            payload.pdfPath = up.path;
          } else {
            payload.pdfData = 'data:application/pdf;base64,' + this._base64(bytes);
          }
          const res = await ADMIN.post('adminAddStudyDoc', payload, { fallback: false });
          if (!res || !res.success) throw new Error((res && res.error) || 'Failed');
          done++;
        } catch (err) {
          failed++;
          console.warn('[qna batch] Qn', it.qn, err && err.message);
        }
      }
      if (done) {
        TOAST.show(done + ' solved Q&A' + (done === 1 ? '' : 's') + ' uploaded' + (failed ? ' (' + failed + ' failed)' : ''), failed ? 'warning' : 'success');
        await this.load(true);
        if (!failed) MODAL.close('sheet');
      } else {
        TOAST.show('None of the questions could be uploaded.', 'error');
      }
      if (status) status.textContent = 'Published ' + done + ' of ' + items.length + (failed ? ' · ' + failed + ' failed' : '');
    } finally {
      BUSY.stop();
      if (btn) { btn.disabled = false; btn.classList.remove('loading'); }
    }
  },

  /* ══ the splitter ══════════════════════════════════════════════════ */
  openSplit(){
    this._src = null; this._pdf = null; this._pages = 0;
    this._starts = new Set([1]); this._thumbs = {}; this._text = {}; this._rows = [];
    this._thumbToken++;
    const chapters = window.SUBJECTIVE_CHAPTERS || [];
    this._chapter = ''; this._topic = '';
    this._created = {}; this._resume = null;
    this._draft = this._readDraft();

    MODAL.sheet('Split a question paper',
      this._paintDraftBanner() +
      '<p class="t-callout">Upload the paper once. Mark the page where each question starts, name the questions, ' +
        'and the console cuts one PDF per question — question pages plus its solution — and files each under the syllabus.</p>' +
      '<div class="field mt3"><span class="field-label">Step 1 — the paper</span>' +
        '<label class="file-drop" for="qna-src">' +
          '<input type="file" id="qna-src" accept="application/pdf,.pdf" data-on-change="QNA_ADMIN.onFile(this)">' +
          '<i class="ph ph-file-pdf fd-icon"></i>' +
          '<span class="fd-main" id="qna-src-name">Choose the question paper (PDF)</span>' +
          '<span class="fd-sub">A 30-page scan is fine. Under 40 MB.</span>' +
        '</label><div class="t-foot mt2" id="qna-src-status" aria-live="polite"></div></div>' +
      '<div id="qna-split-work" hidden>' +
        '<div class="field mt4"><span class="field-label">Step 2 — where does each question start?</span>' +
          '<div class="t-foot">Tap a page to mark it. A question runs from its page up to the page before the next mark.</div>' +
          '<div class="flex g2 wrap mt2">' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="QNA_ADMIN.preset(\'each\')">One question per page</button>' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="QNA_ADMIN.preset(\'pairs\')">Every two pages</button>' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="QNA_ADMIN.preset(\'reset\')">Start over</button>' +
            '<span class="t-foot" id="qna-split-count"></span>' +
          '</div>' +
          '<div class="qna-pages" id="qna-pages"></div>' +
        '</div>' +
        '<div class="field mt4"><span class="field-label">Step 3 — name each question</span>' +
          '<div class="t-foot">Students search these words, so write the question as it appears on the paper.</div>' +
          '<div id="qna-rows" class="qna-rows"></div>' +
          /* A scan has no text layer, so every box would have to be typed.
             A typed paper (or the question list read off the scan) can be
             pasted once and laid over the rows in page order. */
          '<label for="qna-bulk" class="mt3" style="display:block">Paste the questions instead</label>' +
          '<div class="t-foot">One per line, in page order. Each line fills the next question above.</div>' +
          '<textarea class="input mt2" id="qna-bulk" rows="3" placeholder="Define bearing capacity of soil.&#10;Compute the transmissivity of an 8 m confined aquifer.&#10;Design a singly reinforced beam for Mu = 120 kNm."></textarea>' +
          '<div class="flex g2" style="align-items:center">' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="QNA_ADMIN.applyBulk()">Fill the questions</button>' +
            '<span class="t-foot" id="qna-bulk-msg" aria-live="polite"></span>' +
          '</div>' +
        '</div>' +
        '<label class="flex g2 mt3" style="align-items:center;cursor:pointer"><input type="checkbox" id="qna-publish" checked> ' +
          '<span class="t-callout">Visible to students as soon as it is created</span></label>' +
        '<div class="flex g2 mt3"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="QNA_ADMIN.closeSplit()">Cancel</button>' +
          '<button type="button" class="btn btn-primary" style="flex:2" id="qna-split-go" data-on-click="QNA_ADMIN.commit()"><i class="ph ph-scissors"></i> Create the question PDFs</button></div>' +
        '<div class="t-foot mt2" id="qna-split-log" aria-live="polite"></div>' +
      '</div>');
  },

  closeSplit(){
    this._saveDraft();
    this._thumbToken++;
    try { if (this._pdf) this._pdf.destroy(); } catch (e) { window.warnCaught && window.warnCaught('js/admin/features/qna.js', e); }
    this._pdf = null; this._src = null; this._thumbs = {};
    MODAL.close('sheet');
  },

  async onFile(input){
    const f = input && input.files && input.files[0];
    const status = $('qna-src-status'), nameEl = $('qna-src-name');
    if (!f) return;
    if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
      if (status) status.innerHTML = '<span style="color:var(--danger)">That is not a PDF.</span>';
      input.value = ''; return;
    }
    if (f.size > this.MAX_SRC_BYTES) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">That file is ' + formatBytes(f.size) + '. Keep it under 40 MB.</span>';
      input.value = ''; return;
    }
    if (this._draft && !this._resume) {
      /* Picking the paper named in the draft is the resume the teacher meant,
         even without pressing Continue. A different paper replaces an
         unfinished split — ask, because the banner can be scrolled away. */
      if (this._draft.fileName === f.name) this._resume = this._draft;
      else if ((this._draft.rows || []).length) {
        const ok = await CONFIRM.ask({
          title: 'Open a different paper?',
          body: 'You have an unfinished split of <b>' + esc(this._draft.fileName) + '</b> (' +
            this._draft.rows.length + ' question' + (this._draft.rows.length === 1 ? '' : 's') +
            '). Opening this file replaces it.',
          confirmText: 'Open this one', tone: 'danger'
        });
        if (!ok) { input.value = ''; return; }
        this.discardDraft();
      }
    }
    if (nameEl) nameEl.textContent = f.name + ' · ' + formatBytes(f.size);
    if (status) status.innerHTML = '<span class="inline-loader">Opening the paper</span>';
    const rd = new FileReader();
    rd.onerror = () => { if (status) status.innerHTML = '<span style="color:var(--danger)">Could not read that file.</span>'; };
    rd.onload = () => this._openBytes(new Uint8Array(rd.result), f.name);
    rd.readAsArrayBuffer(f);
  },

  async _openBytes(bytes, name){
    const status = $('qna-src-status');
    if (typeof pdfjsLib === 'undefined' || typeof PDFLib === 'undefined') {
      if (status) status.innerHTML = '<span style="color:var(--danger)">The PDF tools did not load. Reload the page and try again.</span>';
      return;
    }
    try {
      try { pdfjsLib.GlobalWorkerOptions.workerSrc = './tools/vendor/pdfjs/pdf.worker.min.js'; } catch (e) { window.warnCaught && window.warnCaught('js/admin/features/qna.js', e); }
      this._src = { bytes, name: name || '' };
      this._pdf = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
      this._pages = this._pdf.numPages;
      this._starts = new Set([1]);
      this._thumbs = {}; this._text = {};
      if (status) status.textContent = this._pages + ' page' + (this._pages === 1 ? '' : 's') + ' loaded.';
      const work = $('qna-split-work'); if (work) work.hidden = false;
      await this._extractText();
      if (this._resume) this._restoreDraft(this._resume);
      this._rebuild();
      this._paintPages();
      this._renderThumbs();
    } catch (e){
      if (status) status.innerHTML = '<span style="color:var(--danger)">' + esc(e && e.message ? e.message : 'Could not open that PDF.') + '</span>';
    }
  },

  /* A digital paper carries its text layer; a scan does not. When it is
     there, the question is already written for the teacher. */
  async _extractText(){
    for (let n = 1; n <= this._pages; n++) {
      try {
        const page = await this._pdf.getPage(n);
        const tc = await page.getTextContent();
        this._text[n] = tc.items.map(i => i.str).join(' ').replace(/\s+/g, ' ').trim();
      } catch (e){ this._text[n] = ''; }
    }
  },

  _segments(){ return qnaSegments(this._starts, this._pages); },

  async preset(kind){
    let next;
    if (kind === 'each') {
      next = new Set(); for (let n = 1; n <= this._pages; n++) next.add(n);
    } else if (kind === 'pairs') {
      next = new Set(); for (let n = 1; n <= this._pages; n += 2) next.add(n);
    } else {
      next = new Set([1]);
    }
    const lost = this._wouldLose(next);
    if (lost.length && !(await this._confirmLost(lost))) return;
    this._starts = next;
    this._rebuild(); this._paintPages();
  },

  /* Removing a mark merges its pages into the question before it and would
     discard the text typed for that question — one accidental tap away while
     marking a 30-page paper, so ask first. */
  _wouldLose(nextStarts){
    return qnaCarryRows(this._rows, qnaSegments(nextStarts, this._pages)).dropped;
  },

  /* Name what is actually discarded. A row protected only by its marks has no
     text to lose, so the old wording claimed something that was never there. */
  async _confirmLost(dropped){
    const lost = dropped[0];
    const work = lost.work || [];
    const bits = [];
    if (work.indexOf('title') !== -1) bits.push('a typed question');
    if (work.indexOf('chapter') !== -1) bits.push('a chapter');
    if (work.indexOf('topic') !== -1) bits.push('a topic');
    if (work.indexOf('marks') !== -1) bits.push((Number(lost.marks) || 0) + ' mark' + (Number(lost.marks) === 1 ? '' : 's'));
    if (work.indexOf('note') !== -1) bits.push('a note');
    const list = bits.length > 1
      ? bits.slice(0, -1).join(', ') + ' and ' + bits[bits.length - 1]
      : (bits[0] || 'work');
    const pages = lost.end > lost.start ? 'pages ' + lost.start + '–' + lost.end : 'page ' + lost.start;
    return await CONFIRM.ask({
      title: 'Discard this question?',
      body: 'The question on ' + pages + ' has ' + list + '. Removing its page mark merges those pages into the question before it, and that is discarded.',
      confirmText: 'Discard it', tone: 'danger'
    });
  },

  async toggleStart(n){
    n = Number(n) || 0;
    if (n <= 1 || n > this._pages) return;
    if (!this._starts.has(n)) {
      this._starts.add(n);
      this._rebuild(); this._paintPages();
      return;
    }
    const next = new Set(this._starts);
    next.delete(n);
    const lost = this._wouldLose(next);
    if (lost.length && !(await this._confirmLost(lost))) return;
    this._starts = next;
    this._rebuild(); this._paintPages();
  },

  _paintPages(){
    const box = $('qna-pages');
    if (!box) return;
    let html = '';
    for (let n = 1; n <= this._pages; n++) {
      const on = this._starts.has(n);
      html += '<button type="button" class="qna-page' + (on ? ' on' : '') + '" data-on-click="QNA_ADMIN.toggleStart(' + n + ')" aria-pressed="' + on + '" title="Page ' + n + (on ? ' — starts a question' : '') + '">' +
        '<img data-page-img="' + n + '" alt=""' + (this._thumbs[n] ? ' src="' + this._thumbs[n] + '"' : '') + '>' +
        '<span class="qna-page-n">' + n + '</span>' +
        (on ? '<span class="qna-page-flag">Q</span>' : '') +
      '</button>';
    }
    box.innerHTML = html;
    const count = $('qna-split-count');
    if (count) count.textContent = this._segments().length + ' question' + (this._segments().length === 1 ? '' : 's');
  },

  async _renderThumbs(){
    const box = $('qna-pages');
    if (!box || !this._pdf) return;
    const token = ++this._thumbToken;
    for (let n = 1; n <= this._pages; n++) {
      if (token !== this._thumbToken) return;
      if (this._thumbs[n]) continue;
      try {
        const page = await this._pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const vp = page.getViewport({ scale: 132 / base.width });
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(vp.width));
        c.height = Math.max(1, Math.round(vp.height));
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        this._thumbs[n] = c.toDataURL('image/jpeg', 0.7);
        const img = box.querySelector('[data-page-img="' + n + '"]');
        if (img) img.src = this._thumbs[n];
      } catch (e){ /* a page that will not render still keeps its number */ }
      if (n % 2 === 0) await new Promise(r => setTimeout(r, 0));
    }
  },

  /* Segments → editable rows. A typed question follows the pages it belongs
     to; text a change would discard is reported by qnaCarryRows and confirmed
     before any mark is removed. */
  _rebuild(){
    const segs = this._segments();
    const chapters = window.SUBJECTIVE_CHAPTERS || [];
    const carried = qnaCarryRows(this._rows, segs, { sample: n => this._text[n] });
    const fallback = this._chapter || (chapters[0] || {}).id || '';
    /* Remember that the chapter was filled in, not chosen, so a row the
       teacher never touched is not mistaken for protected work. */
    carried.rows.forEach(r => {
      if (!r.chapter) { r.chapter = fallback; r.chapterDefault = true; }
      if (!r.order) r.order = r.number;
    });
    this._rows = carried.rows;
    this._paintRows();
    this._saveDraftSoon();
  },

  _paintRows(){
    const box = $('qna-rows');
    if (!box) return;
    const chapters = window.SUBJECTIVE_CHAPTERS || [];
    box.innerHTML = this._rows.map((r, i) => {
      const meta = chapters.find(c => c.id === r.chapter) || null;
      const qnVal = Math.max(1, parseInt(r.order, 10) || r.number);
      return '<div class="qna-row-edit">' +
        '<div class="qna-row-h"><b>Qn ' + qnVal + '</b>' +
          '<span>page' + (r.pages === 1 ? ' ' : 's ') + r.start + (r.pages > 1 ? '–' + r.end : '') + '</span>' +
          (this._created[r.uid] ? '<span class="badge badge-info flat">created</span>' : '') +
          '<button type="button" class="icon-btn sm" title="Open these pages" aria-label="Preview pages ' + r.start + '–' + r.end + '" data-on-click="QNA_ADMIN.previewRow(' + i + ')"><i class="ph ph-eye"></i></button>' +
        '</div>' +
        '<textarea class="input" rows="2" maxlength="300" placeholder="The question, as written on the paper" data-on-input="QNA_ADMIN.setRow(' + i + ',\'title\',this.value)">' + esc(r.title) + '</textarea>' +
        '<div class="fld-row mt2">' +
          '<div class="sf" style="margin-bottom:0;max-width:86px"><label>Qn #</label><input class="input" type="number" min="1" max="999" value="' + qnVal + '" data-on-input="QNA_ADMIN.setRow(' + i + ',\'order\',this.value)"></div>' +
          '<div class="sf" style="margin-bottom:0"><label>Chapter</label><select class="select" data-on-change="QNA_ADMIN.setRow(' + i + ',\'chapter\',this.value)">' +
            '<option value="">Choose</option>' +
            chapters.map(c => '<option value="' + esc(c.id) + '"' + (r.chapter === c.id ? ' selected' : '') + '>' + esc(c.name) + (c.group ? ' · G' + esc(c.group) : '') + '</option>').join('') +
          '</select></div>' +
          '<div class="sf" style="margin-bottom:0"><label>Topic</label><select class="select" data-on-change="QNA_ADMIN.setRow(' + i + ',\'topic\',this.value)">' +
            this._topicOptions((meta && meta.topics) || [], r.topic) + '</select></div>' +
          '<div class="sf" style="margin-bottom:0;max-width:96px"><label>Marks</label><select class="select" data-on-change="QNA_ADMIN.setRow(' + i + ',\'marks\',this.value)">' +
            [0, 2.5, 5, 10, 15, 20].map(m => '<option value="' + m + '"' + (Number(r.marks) === m ? ' selected' : '') + '>' + (m ? m + 'M' : '—') + '</option>').join('') +
          '</select></div>' +
        '</div>' +
        '<input class="input mt2" type="text" maxlength="380" placeholder="Answer note: the idea, the common misconception, what earns the marks" value="' + esc(r.note) + '" data-on-input="QNA_ADMIN.setRow(' + i + ',\'note\',this.value)">' +
      '</div>';
    }).join('') || '<div class="t-foot">Mark at least one page above.</div>';

    /* Remember the defaults the teacher picked so the next split starts from
       the same chapter. */
    const first = this._rows[0];
    if (first) { this._chapter = first.chapter; }
  },

  setRow(i, field, value){
    const row = this._rows[i];
    if (!row) return;
    row[field] = value;
    if (field === 'title') row.auto = false;
    /* The row now differs from the copy already on the server, so a retry
       must create it again rather than skip it. */
    if (row.uid) delete this._created[row.uid];
    if (field === 'chapter') {
      delete row.chapterDefault;
      row.topic = ''; this._chapter = value; this._paintRows();
    }
    this._saveDraftSoon();
  },

  /* One question per line, laid over the marked page ranges in order. Extra
     lines are reported rather than silently dropped, because a mismatch
     means the page marks and the list disagree and the cut would file the
     wrong question under a page range. */
  applyBulk(){
    const box = $('qna-bulk'), msg = $('qna-bulk-msg');
    if (!box || !this._rows.length) {
      if (msg) msg.textContent = 'Mark the question pages first.';
      return;
    }
    const lines = String(box.value || '')
      .split(/\r?\n/)
      .map(s => s.replace(/^\s*(?:Q(?:uestion)?\s*)?\d{1,2}\s*[.):-]\s*/i, '').trim())
      .filter(Boolean);

    if (!lines.length) {
      if (msg) msg.textContent = 'Paste at least one question.';
      return;
    }

    const n = Math.min(lines.length, this._rows.length);
    for (let i = 0; i < n; i++) {
      this._rows[i].title = qnaTitle(lines[i]);
      this._rows[i].auto = false;
      if (this._rows[i].uid) delete this._created[this._rows[i].uid];
    }
    this._paintRows();
    this._saveDraftSoon();

    if (msg) {
      msg.textContent = lines.length === this._rows.length
        ? n + ' question' + (n === 1 ? '' : 's') + ' filled.'
        : n + ' of ' + lines.length + ' lines used — ' + this._rows.length + ' page range' + (this._rows.length === 1 ? '' : 's') + ' marked.' +
          (lines.length > this._rows.length ? ' Mark another page for each extra question.' : ' Add a line for each remaining range.');
    }
  },

  /* ── the draft ──────────────────────────────────────────────────────
     Page marks and typed questions live in memory, so closing the sheet,
     reloading, or a crashed tab used to throw a whole paper's work away.
     Only the small metadata is kept: the PDF itself is re-picked from disk,
     which is why the resume banner names the file it wants. */
  _readDraft(){
    try {
      const raw = localStorage.getItem(this.DRAFT_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (!d || d.v !== 1 || !Array.isArray(d.rows) || !Array.isArray(d.starts)) return null;
      if (!Number(d.pages)) return null;
      return d;
    } catch (e){ return null; }
  },

  _saveDraftSoon(){
    clearTimeout(this._saveT);
    this._saveT = setTimeout(() => this._saveDraft(), 400);
  },

  _saveDraft(){
    if (!this._rows.length || !this._pages) return;
    try {
      localStorage.setItem(this.DRAFT_KEY, JSON.stringify({
        v: 1,
        fileName: (this._src && this._src.name) || '',
        pages: this._pages, chapter: this._chapter,
        starts: [...this._starts].sort((a, b) => a - b),
        rows: this._rows,
        created: this._created
      }));
    } catch (e){ window.warnCaught && window.warnCaught('js/admin/features/qna.js', e); }
  },

  _clearDraft(){
    clearTimeout(this._saveT);
    try { localStorage.removeItem(this.DRAFT_KEY); } catch (e) { window.warnCaught && window.warnCaught('js/admin/features/qna.js', e); }
  },

  _paintDraftBanner(){
    const d = this._draft;
    if (!d) return '';
    const n = (d.rows || []).length;
    return '<div class="banner banner-info mt3" id="qna-draft"><i class="ph ph-clock-counter-clockwise"></i><span>' +
      'Unfinished split: <b>' + esc(d.fileName || 'a paper') + '</b> · ' + d.pages + ' page' + (Number(d.pages) === 1 ? '' : 's') +
      ' · ' + n + ' question' + (n === 1 ? '' : 's') + '. ' +
      '<button type="button" class="btn btn-sm btn-quiet" data-on-click="QNA_ADMIN.resumeDraft()">Continue it</button> ' +
      '<button type="button" class="btn btn-sm btn-quiet" data-on-click="QNA_ADMIN.discardDraft()">Throw it away</button></span></div>';
  },

  resumeDraft(){
    const d = this._draft || this._readDraft();
    if (!d) return;
    this._resume = d;
    this._draft = d;
    const nameEl = $('qna-src-name');
    if (nameEl) nameEl.textContent = 'Choose “' + (d.fileName || 'the same paper') + '” again to continue';
    const banner = $('qna-draft');
    if (banner) banner.innerHTML = '<i class="ph ph-clock-counter-clockwise"></i><span>Waiting for <b>' +
      esc(d.fileName || 'the same paper') + '</b> — your page marks and text come back when it opens.</span>';
    TOAST.show('Pick the same PDF; your page marks and text come back with it.', 'info', 5000);
  },

  discardDraft(){
    this._resume = null;
    this._draft = null;
    this._clearDraft();
    const banner = $('qna-draft');
    if (banner) banner.remove();
  },

  _restoreDraft(d){
    if (!d) return;
    if (Number(d.pages) !== this._pages) {
      this._resume = null;
      TOAST.show('That file has ' + this._pages + ' pages; the saved split had ' + d.pages + '. Choose the same paper.', 'warning', 6000);
      return;
    }
    const starts = new Set((d.starts || []).map(Number).filter(n => n >= 1 && n <= this._pages));
    this._starts = starts.size ? starts : new Set([1]);
    this._rows = (d.rows || []).map(r => Object.assign({}, r));
    this._chapter = d.chapter || this._chapter;
    this._created = Object.assign({}, d.created || {});
    this._resume = null;
    TOAST.show('Draft restored — ' + this._rows.length + ' question' + (this._rows.length === 1 ? '' : 's') + ' back.', 'success', 4000);
  },

  async previewRow(i){
    const row = this._rows[i];
    if (!row || !this._src) return;
    if (typeof PDFVIEW === 'undefined') return TOAST.show('The PDF reader is not available.', 'error');
    const bytes = this._src.bytes;
    const start = row.start, end = row.end;
    PDFVIEW.open({
      title: 'Question ' + row.number + ' · pages ' + start + (end > start ? '–' + end : ''),
      filename: 'question-' + row.number + '.pdf',
      load: async () => ({ bytes: await this._slice(bytes, start, end), filename: 'question-' + row.number + '.pdf' })
    });
  },

  async _slice(bytes, start, end){
    const src = await PDFLib.PDFDocument.load(bytes.slice(0), { ignoreEncryption: true });
    const out = await PDFLib.PDFDocument.create();
    const idx = [];
    for (let p = start; p <= end; p++) idx.push(p - 1);
    const copied = await out.copyPages(src, idx);
    copied.forEach(p => out.addPage(p));
    return await out.save();
  },

  _base64(bytes){
    let binary = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(binary);
  },

  async commit(){
    if (!this._src || !this._rows.length) return TOAST.show('Open a PDF and mark the question pages first.', 'warning');
    const rows = this._rows;
    const missing = rows.filter(r => !String(r.title || '').trim());
    if (missing.length) return TOAST.show('Question ' + missing[0].number + ' has no text yet.', 'warning');
    const noChapter = rows.filter(r => !r.chapter);
    if (noChapter.length) return TOAST.show('Choose a chapter for question ' + noChapter[0].number + '.', 'warning');

    /* A run that failed halfway keeps the questions it managed to create.
       Pressing Create again must finish the rest, not upload the same
       question a second time under the same title. */
    const pending = qnaPendingRows(rows, this._created);
    if (!pending.length) return TOAST.show('Every question on this paper is already created.', 'info');
    const already = rows.length - pending.length;

    const ok = await CONFIRM.ask({
      title: 'Create ' + pending.length + ' question PDF' + (pending.length === 1 ? '' : 's') + '?',
      body: 'The paper is cut into ' + pending.length + ' PDF' + (pending.length === 1 ? '' : 's') +
        (already ? ' (the ' + already + ' already created stay as they are)' : '') +
        ', one for each marked range, and each one is filed under the chapter and topic you chose. ' +
        'Students see them in <b>Questions &amp; answers</b>.',
      confirmText: 'Create them'
    });
    if (!ok) return;

    const btn = $('qna-split-go'), log = $('qna-split-log');
    if (btn) { btn.disabled = true; btn.classList.add('loading'); }
    BUSY.start();
    const publish = !!($('qna-publish') && $('qna-publish').checked);
    let done = 0, failed = 0;
    const say = (html) => { if (log) log.innerHTML = html; };

    try {
      for (const row of pending) {
        say('<span class="inline-loader">Question ' + row.number + ' — ' + (done + failed + 1) + ' of ' + pending.length + '</span>');
        try {
          const pdf = await this._slice(this._src.bytes, row.start, row.end);
          const res = await ADMIN.post('adminAddStudyDoc', {
            title: qnaTitle(row.title),
            category: 'model-answer',
            chapterId: qnaChapterId(row.chapter, row.topic),
            description: qnaDescription(row.marks, row.note),
            sortOrder: Math.max(1, parseInt(row.order, 10) || row.number),
            publish,
            pdfData: 'data:application/pdf;base64,' + this._base64(pdf)
          }, { fallback: false });
          if (!res || !res.success) throw new Error((res && res.error) || 'The server refused it.');
          /* Remembered against the row, and saved with the draft, so a
             refresh mid-run resumes instead of re-creating. */
          this._created[row.uid] = res.id || true;
          this._saveDraft();
          done++;
        } catch (e){
          failed++;
          console.warn('[qna] question', row.number, 'failed:', e && e.message);
        }
      }

      say('Created ' + done + ' of ' + pending.length +
        (already ? ' · ' + already + ' already created' : '') +
        (failed ? ' · ' + failed + ' failed — press Create again to retry only those' : ''));
      if (done) {
        TOAST.show(done + ' question PDF' + (done === 1 ? '' : 's') + ' created', 'success', 5000);
        this.loaded = false;
        await this.load(true);
        /* closeSplit saves a draft; clearing after it removes that copy too. */
        if (!failed) { this.closeSplit(); this._clearDraft(); }
      }
      if (failed) {
        if (btn) btn.innerHTML = '<i class="ph ph-scissors"></i> Retry the ' + failed + ' that failed';
        TOAST.show(failed + ' could not be uploaded. See the log.', 'error', 7000);
      }
    } finally {
      BUSY.stop();
      if (btn) { btn.disabled = false; btn.classList.remove('loading'); }
    }
  }
};

window.QNA_ADMIN = QNA_ADMIN;
