// js/features/qna.js — "Questions & answers": one PDF per question, filed
// under the syllabus so students can find it by chapter, topic or a word
// from the question itself.
//
// There is no second storage: a question is a study_docs row with a
// "qna.<chapter>.<topic>" chapterId (js/core/qna.js explains the encoding).
// The list therefore comes from the same cached call the notes screen makes,
// and opening a question reuses STUDYDOCS.open, which already keeps opened
// PDFs on the device for offline reading.
//
// MUST load AFTER: core/study-docs.js (STUDYDOCS, formatBytes), core/qna.js
// (qnaDocs, qnaTree, qnaGroups), core/text.js (esc), core/dom.js ($), and
// js/data/subjective_chapters.js. PDFVIEW is used at call time only.

window.QNA = {
  STALE_MS: 10 * 60 * 1000,
  WARM_DELAY_MS: 2500,
  _openId: '', _warmT: 0,
  docs: [], loaded: false, loading: false,
  q: '', group: '',
  _expanded: new Set(),
  _answers: {},
  _openAnswers: new Set(),
  _loadingAnswers: new Set(),
  _at: 0,

  _store(){ return (typeof STUDYDOCS !== 'undefined') ? STUDYDOCS : null; },

  _readPosition(e){
    try {
      return (typeof PDFVIEW !== 'undefined' && typeof PDFVIEW.position === 'function')
        ? PDFVIEW.position('studydoc:' + e.id) : null;
    } catch (err) { return null; }
  },

  async load(force){
    const box = $('qna-body');
    if (!box) return;
    if (this.loading) return;

    const store = this._store();
    if (!store) {
      box.innerHTML = '<div class="card"><div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' +
        'The notes module did not load. Reload the page and try again.</span></div></div>';
      return;
    }

    const fresh = this.loaded && (Date.now() - this._at) < this.STALE_MS;
    if (fresh && !force) { this.render(); return; }

    this.loading = true;
    if (!this.loaded) {
      box.innerHTML = '<div class="card"><div class="skel w80"></div><div class="skel w60"></div><div class="skel w100"></div></div>';
      this._skeletonChips();
    }
    try {
      await store.ensureLoaded();
      this.docs = store.docs || [];
      this.loaded = true; this._at = Date.now();
    } catch (e) {
      /* ensureLoaded already falls back to the saved list; reaching here
         means there is nothing at all to show. */
      box.innerHTML = '<div class="card"><div class="banner banner-warning"><i class="ph ph-wifi-slash"></i><span>' +
        esc(e && e.message ? e.message : 'Could not load the questions.') +
        ' <button type="button" class="btn btn-sm btn-quiet" data-on-click="QNA.load(true)">Try again</button></span></div></div>';
      this.loading = false;
      return;
    }
    this.loading = false;
    this.render();
  },

  _skeletonChips(){
    const chips = $('qna-chips');
    if (chips) chips.innerHTML = '';
  },

  setQuery(v){
    this.q = String(v || '');
    clearTimeout(this._qt);
    this._qt = setTimeout(() => this.render(), 120);
  },

  setGroup(g){
    this.group = g || '';
    this.render();
  },

  clearFilters(){
    this.q = ''; this.group = '';
    const inp = $('qna-q'); if (inp) inp.value = '';
    this.render();
  },

  toggleChapter(id){
    id = String(id || '');
    if (!id) return;
    if (this._expanded.has(id)) this._expanded.delete(id); else this._expanded.add(id);
    this.render();
  },

  _open(){ return !!this.q || !!this.group; },

  _visibleEntries(){
    const out = [];
    qnaTree(this.docs, { q: this.q, group: this.group }).forEach(ch => {
      (ch.items || []).forEach(e => out.push(e));
    });
    return out;
  },

  render(){
    const box = $('qna-body');
    if (!box) return;
    const chips = $('qna-chips');
    const entries = qnaDocs(this.docs);

    if (chips) {
      const groups = qnaGroups(this.docs, null, entries);
      chips.innerHTML = groups.length < 2 ? '' :
        '<button type="button" class="sd-chip' + (this.group === '' ? ' on' : '') + '" data-on-click="QNA.setGroup(\'\')">All<small>' + entries.length + '</small></button>' +
        groups.map(g => '<button type="button" class="sd-chip' + (this.group === g.group ? ' on' : '') + '" data-on-click="QNA.setGroup(\'' + esc(g.group) + '\')">' +
          'Group ' + esc(g.group) + '<small>' + g.count + '</small></button>').join('');
    }

    if (!entries.length) {
      box.innerHTML = '<div class="card"><div class="empty">' +
        '<div class="empty-i"><i class="ph ph-text-columns"></i></div>' +
        '<p>No question PDFs yet</p>' +
        '<p>Your teacher can split a question paper into one PDF per question, each with its worked solution. ' +
        'Until then, whole-chapter model answers are under <b>Model answers &amp; notes</b>.</p>' +
        '<div class="a"><button type="button" class="btn btn-solid" data-on-click="UI.go(\'studydocs\')"><i class="ph ph-file-pdf"></i> Open notes &amp; model answers</button></div>' +
        '</div></div>';
      return;
    }

    const tree = qnaTree(this.docs, { q: this.q, group: this.group, entries: entries });
    if (!tree.length) {
      box.innerHTML = '<div class="card"><div class="empty">' +
        '<div class="empty-i"><i class="ph ph-magnifying-glass"></i></div>' +
        '<p>Nothing matches' + (this.q ? ' “' + esc(this.q) + '”' : '') + '</p>' +
        '<p>Try a word from the question, or pick another group.</p>' +
        '<div class="a"><button type="button" class="btn btn-solid" data-on-click="QNA.clearFilters()">Show everything</button></div>' +
        '</div></div>';
      return;
    }

    const total = tree.reduce((n, c) => n + c.count, 0);
    const head = '<p class="t-foot qna-count">' + total + ' question' + (total === 1 ? '' : 's') +
      ' across ' + tree.length + ' chapter' + (tree.length === 1 ? '' : 's') +
      (this.q ? ' matching “' + esc(this.q) + '”' : '') + '</p>';

    const byGrp = { A: [], B: [], C: [], D: [], '': [] };
    tree.forEach(ch => {
      const g = (ch.group && byGrp[ch.group]) ? ch.group : '';
      byGrp[g].push(ch);
    });

    const grpOrder = ['A', 'B', 'C', 'D', ''];
    const html = grpOrder.filter(g => byGrp[g].length > 0).map(g => {
      const grpName = (typeof qnaGroupName === 'function') ? qnaGroupName(g) : (g ? 'Group ' + g : 'Other');
      const chaptersHtml = byGrp[g].map(ch => {
        const open = this._open() || this._expanded.has(ch.chapterId);
        const topics = ch.topics.map(t => {
          return '<div class="qna-topic"><span class="qna-topic-h">' + esc(t.name) +
            '<small>' + t.items.length + '</small></span>' +
            t.items.map(e => this._row(e)).join('') + '</div>';
        }).join('');

        return '<div class="subj-group qna-group' + (open ? ' open' : '') + '">' +
          '<div class="subj-group-hd" data-on-click="QNA.toggleChapter(\'' + escAttrJs(ch.chapterId) + '\')">' +
            '<div><div>' + (ch.icon ? esc(ch.icon) + ' ' : '') + esc(ch.name) +
              (ch.group ? ' <span style="color:var(--t3);font-weight:400">· Group ' + esc(ch.group) + '</span>' : '') + '</div>' +
              '<div class="meta">' + ch.count + ' question' + (ch.count === 1 ? '' : 's') + ' · ' +
              ch.topics.length + ' topic' + (ch.topics.length === 1 ? '' : 's') + '</div></div>' +
            '<i class="ph ph-caret-right chev"></i>' +
          '</div>' +
          '<div class="subj-group-body">' + topics + '</div>' +
        '</div>';
      }).join('');

      return '<section class="qna-sec-group"><h3 class="qna-sec-h">' + esc(grpName) + '</h3>' + chaptersHtml + '</section>';
    }).join('');

    const recentChip = (typeof READING_RESUME !== 'undefined' && READING_RESUME.chip)
      ? READING_RESUME.chip('qna') : '';
    box.innerHTML = head + recentChip + '<div class="qna-tree">' + html + '</div>';
  },

  _row(e){
    const marks = e.marks ? '<span class="qm ' + (e.marks >= 10 ? 'm10' : 'm5') + '">' + e.marks + 'M</span>' : '';
    const readAt = (this._readPosition(e) || {}).page || 0;
    const openLabel = readAt > 1 ? 'Continue p. ' + readAt : 'PDF';
    const openTitle = readAt > 1 ? 'Continue reading at page ' + readAt : 'Open the full PDF';
    const qnNum = (e.order && e.order < 1000) ? e.order : e.index;
    const isAnsOpen = this._openAnswers.has(e.id);
    const isAnsLoading = this._loadingAnswers.has(e.id);
    const ansText = this._answers[e.id];
    const idJs = escAttrJs(e.id);

    return '<div class="subj-q-row qna-row">' +
      '<span class="qn">Qn ' + qnNum + '.</span>' +
      '<div class="qna-main">' +
        '<span class="qt">' + esc(e.title) + '</span>' +
        (e.note ? '<span class="qna-note">' + esc(e.note) + '</span>' : '') +
        '<div class="qna-row-acts">' +
          '<button type="button" class="qna-open qna-ans-btn' + (isAnsOpen ? ' on' : '') + '" data-on-click="QNA.toggleAnswer(\'' + idJs + '\')">' +
            '<i class="ph ph-' + (isAnsOpen ? 'caret-up' : 'check-square-offset') + '"></i> ' + (isAnsOpen ? 'Hide answer' : 'Solved answer') +
          '</button>' +
          '<button type="button" class="qna-open" data-on-click="QNA.open(\'' + idJs + '\')" title="' + openTitle + '">' +
            '<i class="ph ph-file-pdf"></i> ' + openLabel +
          '</button>' +
        '</div>' +
        (isAnsOpen ? '<div class="qna-inline-ans">' +
          (isAnsLoading
            ? '<span class="t-foot">Loading solved answer…</span>'
            : (ansText
                ? '<div class="qna-inline-ans-txt">' + esc(ansText).replace(/\n/g, '<br>') + '</div>'
                : '<span class="t-foot">Scanned PDF solution — tap <b>PDF</b> to view full pages.</span>')) +
        '</div>' : '') +
      '</div>' + marks +
    '</div>';
  },

  async toggleAnswer(id){
    if (!id) return;
    if (this._openAnswers.has(id)) {
      this._openAnswers.delete(id);
      this.render();
      return;
    }
    if (typeof ACCESS_GATE !== 'undefined' && typeof ACCESS_GATE.canOpenStudyDoc === 'function') {
      if (!ACCESS_GATE.canOpenStudyDoc(id)) {
        ACCESS_GATE.promptUpgrade('Trial includes ' + ACCESS_GATE.FREE_STUDY_PDFS + ' solved Q&As / study PDFs. Upgrade to unlock all solved solutions.');
        return;
      }
      ACCESS_GATE.recordStudyOpen(id);
    }
    this._openAnswers.add(id);
    if (Object.prototype.hasOwnProperty.call(this._answers, id)) {
      this.render();
      return;
    }
    this._loadingAnswers.add(id);
    this.render();
    try {
      let b64 = '';
      if (typeof QDB !== 'undefined' && QDB.get) {
        const hit = await QDB.get('studydoc:' + id);
        if (hit && hit.base64) b64 = hit.base64;
      }
      if (!b64) {
        const store = this._store();
        const doc = (store && store.docs || []).find(d => d && d.id === id);
        if (store && doc && typeof store._fetchStudyPdf === 'function') {
          const res = await store._fetchStudyPdf(doc);
          if (res && res.base64) {
            b64 = res.base64;
            if (typeof store._cacheSet === 'function') store._cacheSet(doc, res);
          }
        }
      }
      if (b64 && typeof abhyasExtractPayloadFromPdfBase64 === 'function') {
        const parsed = abhyasExtractPayloadFromPdfBase64(b64);
        this._answers[id] = (parsed && parsed.ok && parsed.data && parsed.data.answer)
          ? String(parsed.data.answer) : '';
      } else {
        this._answers[id] = '';
      }
    } catch (e) {
      this._answers[id] = '';
    } finally {
      this._loadingAnswers.delete(id);
      this.render();
    }
  },

  _queryFor(q, scope){
    const sc = scope || {};
    let term = String(sc.sub || '').trim();
    if (!term) {
      try {
        if (sc.lv && sc.ch && typeof ChapterData !== 'undefined') term = ChapterData.chapterName(sc.lv, sc.ch) || '';
      } catch (e) { term = ''; }
    }
    return term;
  },

  openQuery(term){
    term = String(term || '').trim();
    this.q = term; this.group = '';
    const inp = $('qna-q'); if (inp) inp.value = term;
    if (typeof UI !== 'undefined' && UI.go) UI.go('qna');
    else this.render();
  },

  fromCurrent(){
    const q = (typeof S !== 'undefined' && S.quiz && S.quiz.qs) ? S.quiz.qs[S.quiz.idx] : null;
    if (!q) return;
    this.openQuery(this._queryFor(q, S.quiz.scope));
  },

  fromResult(i){
    const q = (typeof S !== 'undefined' && S.quiz && S.quiz.qs) ? S.quiz.qs[i] : null;
    if (!q) return;
    this.openQuery(this._queryFor(q, S.quiz.scope));
  },

  open(id){
    const store = this._store();
    if (!store) { toast('The PDF reader is not available. Reload the page.'); return; }
    if (!store.docs || !store.docs.some(d => d && d.id === id)) {
      toast('That question PDF is no longer available.');
      return;
    }
    const entries = this._visibleEntries();
    const at = entries.findIndex(e => e.id === id);
    const nav = at >= 0 ? {
      label: 'Question ' + (at + 1) + ' of ' + entries.length,
      prev: at > 0 ? () => this.open(entries[at - 1].id) : null,
      next: at < entries.length - 1 ? () => this.open(entries[at + 1].id) : null
    } : null;
    store.open(id, nav ? { nav: nav } : undefined);
    this._openId = id;
    this._scheduleWarm(at >= 0 && entries[at + 1] ? entries[at + 1].id : '', id);
  },

  /* Warm the next question while this one is read: "Question 7 of 22" is a
     one-at-a-time walk, and a cold fetch on a slow connection is the whole
     delay. The timer is dropped as soon as another question opens, and the
     callback refuses a download the reader has moved away from — closing the
     reader used to leave a prefetch running behind it. */
  _scheduleWarm(nextId, fromId){
    clearTimeout(this._warmT);
    this._warmT = 0;
    if (!nextId) return;
    this._warmT = setTimeout(() => {
      this._warmT = 0;
      if (this._openId !== fromId) return;
      if (typeof PDFVIEW !== 'undefined' && typeof PDFVIEW.isOpen === 'function' && !PDFVIEW.isOpen()) return;
      const store = this._store();
      if (!store || typeof store.prefetch !== 'function') return;
      try { store.prefetch(nextId); } catch (e) { /* best effort */ }
    }, this.WARM_DELAY_MS);
  }
};

/* Objective Worked Q&As (MCQs with answers, worked explanations, and direct
   practice links). Keeps live quiz/results context synchronized without storing
   duplicate question banks. */
window.OBJ_QNA = {
  PAGE_SIZE: 40,
  _loaded: false,
  _loading: false,
  _warming: false,
  _items: [],
  _notes: [],
  _qnaPacks: [],
  _packCache: {},
  _previewPacks: new Set(),
  _previewLimits: new Map(),
  _revealedPackAnswers: new Map(),
  _loadingPacks: new Set(),
  _lastFiltered: [],
  _sessionQs: [],
  _sessionLabel: '',
  _revealed: new Set(),
  _revealAll: false,
  _focusKey: '',
  _lv: 'all',
  _ch: '',
  _mode: 'all',
  _q: '',
  _limit: 40,
  _cachedSetCount: 0,
  _totalSetCount: 0,
  _qt: 0,

  _t(s, v){ return (typeof I18N !== 'undefined' ? I18N.t(s, v) : s); },

  _syncNotes(){
    try {
      let docs = [];
      if (typeof STUDYDOCS !== 'undefined') {
        docs = (Array.isArray(STUDYDOCS.docs) && STUDYDOCS.docs.length)
          ? STUDYDOCS.docs
          : (typeof STUDYDOCS._read === 'function' ? STUDYDOCS._read(STUDYDOCS.LIST_KEY, []) : []);
      }
      this._notes = (typeof objNoteDocs === 'function' ? objNoteDocs(docs) : [])
        .filter(n => !n.doc || n.doc.status !== 'hidden')
        .sort((a, b) => (a.order - b.order) || a.chapterName.localeCompare(b.chapterName) || a.title.localeCompare(b.title));
      this._qnaPacks = (typeof objQnaDocs === 'function' ? objQnaDocs(docs) : [])
        .filter(p => !p.doc || p.doc.status !== 'hidden')
        .sort((a, b) => (a.order - b.order) || a.chapterName.localeCompare(b.chapterName) || a.title.localeCompare(b.title));
    } catch (e) {
      this._notes = [];
      this._qnaPacks = [];
    }
  },

  _itemKey(q){
    if (!q) return '';
    try {
      if (typeof QKEY !== 'undefined' && typeof QKEY.of === 'function') {
        const k = QKEY.of(q);
        if (k) return String(k);
      }
    } catch (e) { /* fallback below */ }
    return String(q.qid || q.uid || '').trim();
  },

  _correctIdx(q){
    const opts = Array.isArray(q && q.options) ? q.options : [];
    for (let i = 0; i < opts.length; i++) {
      if (typeof isOk === 'function' ? isOk(i, q.correct) : String(i) === String(q.correct)) return i;
    }
    return -1;
  },

  _chapterMeta(lv, ch){
    let name = String(ch || '');
    try {
      if (typeof ChapterData !== 'undefined' && ChapterData.chapterName && lv && ch) {
        name = ChapterData.chapterName(lv, ch) || name;
      }
    } catch (e) { /* keep id */ }
    const lvLabel = (typeof levelLabel === 'function' && lv) ? levelLabel(lv) : String(lv || '');
    return { name, lvLabel };
  },

  _toItem(q, meta){
    const m = meta || {};
    const key = this._itemKey(q) || ('oq_' + Math.random().toString(36).slice(2, 9));
    const opts = Array.isArray(q.options) ? q.options.slice() : [];
    const correct = this._correctIdx(q);
    const lv = String(m.lv || q.lv || '').toLowerCase();
    const ch = String(m.ch || q.ch || '');
    const resolved = this._chapterMeta(lv, ch);
    const chapterName = m.chapterName || resolved.name || '';
    const lvLabel = resolved.lvLabel || '';
    const subtopic = String(m.subtopic || q.subtopic || q.sub || '').trim();
    const book = String(m.book || q.book || '').trim();
    const explanation = String(q.explanation || '').trim();
    const hay = [q.q, opts.join(' '), explanation, chapterName, subtopic, book, lvLabel].join(' ').toLowerCase();
    return {
      key,
      uid: String(q.uid || key),
      fid: String(m.fid || q.fileId || ''),
      lv,
      lvLabel,
      ch,
      chKey: (lv && ch) ? (lv + '|' + ch) : '',
      chapterName,
      subtopic,
      book,
      q: String(q.q || ''),
      options: opts,
      correct,
      explanation,
      rawQ: q,
      hay
    };
  },

  _captureSession(qs, label){
    if (!Array.isArray(qs) || !qs.length) return;
    this._sessionQs = qs.slice();
    this._sessionLabel = String(label || '');
  },

  async _buildIndex(){
    const refs = (typeof ChapterData !== 'undefined' && ChapterData.allFileRefs)
      ? ChapterData.allFileRefs() : [];
    this._totalSetCount = refs.length;

    let keySet = new Set();
    if (typeof QDB !== 'undefined' && typeof QDB.keys === 'function') {
      const ks = await QDB.keys();
      keySet = new Set(Array.isArray(ks) ? ks : []);
    }

    const byKey = new Map();
    let cachedSets = 0;

    // Seed active quiz questions first so live sessions are immediately searchable
    const liveQs = (typeof S !== 'undefined' && S.quiz && Array.isArray(S.quiz.qs) && S.quiz.qs.length)
      ? S.quiz.qs : this._sessionQs;
    const liveScope = (typeof S !== 'undefined' && S.quiz && S.quiz.scope) ? S.quiz.scope : {};
    if (Array.isArray(liveQs) && liveQs.length) {
      liveQs.forEach(q => {
        if (!q || !q.q) return;
        const refMeta = (q.fileId && typeof chapterRef === 'function') ? (chapterRef(q.fileId) || {}) : {};
        const item = this._toItem(q, {
          fid: q.fileId || refMeta.fid || '',
          lv: refMeta.lv || liveScope.lv || '',
          ch: refMeta.ch || liveScope.ch || '',
          book: refMeta.book || liveScope.book || '',
          subtopic: refMeta.subtopic || liveScope.sub || '',
          chapterName: refMeta.lv && refMeta.ch ? '' : this._sessionLabel
        });
        if (!byKey.has(item.key)) byKey.set(item.key, item);
      });
    }

    for (const ref of refs) {
      if (!ref || !keySet.has(ref.key)) continue;
      try {
        const raw = await QDB.get(ref.key);
        if (!raw) continue;
        const list = (typeof normQ === 'function') ? normQ(raw, ref.fid) : [];
        if (!list.length) continue;
        cachedSets++;
        list.forEach(q => {
          if (!q || !q.q) return;
          const item = this._toItem(q, {
            fid: ref.fid,
            lv: ref.lv,
            ch: ref.ch,
            book: ref.book,
            subtopic: ref.subtopic
          });
          if (!byKey.has(item.key)) byKey.set(item.key, item);
        });
      } catch (e) { /* skip unreadable cache entry */ }
    }

    if (typeof STUDYDOCS !== 'undefined' && typeof STUDYDOCS.ensureLoaded === 'function') {
      try { await STUDYDOCS.ensureLoaded(); } catch (e) { /* offline or guest */ }
    }
    this._syncNotes();
    await this._unpackQnaPacks(byKey);
    this._cachedSetCount = cachedSets;
    this._items = [...byKey.values()];
    this._loaded = true;
  },

  async ensureIndex(force){
    if (this._loading) return;
    if (this._loaded && !force) return;
    this._loading = true;
    try {
      await this._buildIndex();
    } finally {
      this._loading = false;
    }
  },

  async load(force){
    const box = $('obj-qna-body');
    if (!box) return;
    if (this._loading) return;
    if (this._loaded && !force) { this.render(); return; }

    this._loading = true;
    if (!this._loaded) {
      box.innerHTML = '<div class="card"><div class="skel w80"></div><div class="skel w60"></div><div class="skel w100"></div></div>';
    }

    try {
      await this._buildIndex();
    } catch (e) {
      box.innerHTML = '<div class="card"><div class="banner banner-warning"><i class="ph ph-warning"></i><span>' +
        esc(this._t('Could not build the objective Q&A index.')) +
        ' <button type="button" class="btn btn-sm btn-quiet" data-on-click="OBJ_QNA.load(true)">' + esc(this._t('Try again')) + '</button></span></div></div>';
      this._loading = false;
      return;
    }

    this._loading = false;
    this.render();
  },

  setQuery(v){
    this._q = String(v || '');
    this._limit = this.PAGE_SIZE;
    clearTimeout(this._qt);
    this._qt = setTimeout(() => this.render(), 110);
  },

  setLevel(lv){
    this._lv = String(lv || 'all');
    this._ch = '';
    this._limit = this.PAGE_SIZE;
    this.render();
  },

  setChapter(chKey){
    this._ch = String(chKey || '');
    this._limit = this.PAGE_SIZE;
    this.render();
  },

  setMode(m){
    this._mode = String(m || 'all');
    this._limit = this.PAGE_SIZE;
    this.render();
  },

  clearFilters(){
    this._q = '';
    this._lv = 'all';
    this._ch = '';
    this._mode = 'all';
    this._focusKey = '';
    this._limit = this.PAGE_SIZE;
    const inp = $('obj-qna-q'); if (inp) inp.value = '';
    const chSel = $('obj-qna-ch'); if (chSel) chSel.value = '';
    this.render();
  },

  toggleReveal(key){
    key = String(key || '');
    if (!key) return;
    if (this._revealAll) {
      this._revealAll = false;
      this._items.forEach(it => this._revealed.add(it.key));
      this._revealed.delete(key);
    } else if (this._revealed.has(key)) {
      this._revealed.delete(key);
    } else {
      this._revealed.add(key);
    }
    this.render();
  },

  toggleRevealAll(){
    this._revealAll = !this._revealAll;
    if (!this._revealAll) this._revealed.clear();
    this.render();
  },

  showMore(){
    this._limit += this.PAGE_SIZE;
    this.render();
  },

  _isStarred(item){
    try {
      if (typeof S === 'undefined' || !Array.isArray(S.bk)) return false;
      if (typeof QKEY !== 'undefined' && QKEY.has) return QKEY.has(S.bk, item.rawQ || item);
      return S.bk.some(x => x && (x.uid === item.uid || x.qid === item.rawQ.qid));
    } catch (e) { return false; }
  },

  _isMissed(item){
    try {
      if (typeof S === 'undefined' || !Array.isArray(S.wr)) return false;
      const activeWr = S.wr.filter(x => x && !x._withdrawn);
      if (typeof QKEY !== 'undefined' && QKEY.has) return QKEY.has(activeWr, item.rawQ || item);
      return activeWr.some(x => x && (x.uid === item.uid || x.qid === item.rawQ.qid));
    } catch (e) { return false; }
  },

  _hasNote(item){
    try {
      return typeof QNOTE !== 'undefined' && typeof QNOTE.has === 'function' && QNOTE.has(item.rawQ || item);
    } catch (e) { return false; }
  },

  toggleStar(key){
    const item = this._items.find(x => x.key === key);
    if (!item || typeof S === 'undefined') return;
    if (!Array.isArray(S.bk)) S.bk = [];
    const q = item.rawQ;
    const idx = (typeof QKEY !== 'undefined' && QKEY.indexOf)
      ? QKEY.indexOf(S.bk, q)
      : S.bk.findIndex(x => x && (x.uid === q.uid || (q.qid && x.qid === q.qid)));
    if (idx >= 0) {
      S.bk.splice(idx, 1);
      if (typeof toast === 'function') toast(this._t('Removed from saved questions'));
    } else {
      S.bk.push(Object.assign({}, q, { ts: Date.now() }));
      if (typeof toast === 'function') toast(this._t('Saved to My Library'));
    }
    if (typeof _save === 'function' && typeof LS !== 'undefined' && LS.BK) _save(LS.BK, S.bk);
    try { if (typeof HOME !== 'undefined' && HOME.updateBadges) HOME.updateBadges(); } catch (e) { /* noop */ }
    this.render();
  },

  openNote(key){
    const item = this._items.find(x => x.key === key);
    if (!item) return;
    if (typeof FORMULAS !== 'undefined' && FORMULAS.open) {
      FORMULAS.open({ q: item.rawQ, tab: 'note' });
    }
  },

  _filtered(){
    const q = this._q.trim().toLowerCase();
    const lv = this._lv;
    const ch = this._ch;
    const mode = this._mode;
    const fk = this._focusKey;

    const list = this._items.filter(it => {
      if (lv !== 'all' && it.lv !== lv) return false;
      if (ch && it.chKey !== ch) return false;
      if (mode === 'worked' && !it.explanation) return false;
      if (mode === 'missed' && !this._isMissed(it)) return false;
      if (mode === 'saved' && !this._isStarred(it) && !this._hasNote(it)) return false;
      if (q && !it.hay.includes(q)) return false;
      return true;
    });

    if (fk) {
      list.sort((a, b) => (b.key === fk ? 1 : 0) - (a.key === fk ? 1 : 0));
    }
    return list;
  },

  _filteredNotes(){
    if (this._mode === 'missed' || this._mode === 'saved') return [];
    const q = this._q.trim().toLowerCase();
    const lv = this._lv;
    const ch = this._ch;
    return (this._notes || []).filter(n => {
      if (lv !== 'all' && n.lv !== lv) return false;
      if (ch && n.chKey !== ch) return false;
      if (q && !(n._hay || '').includes(q)) return false;
      return true;
    });
  },

  _filteredPacks(){
    if (this._mode === 'missed' || this._mode === 'saved') return [];
    const q = this._q.trim().toLowerCase();
    const lv = this._lv;
    const ch = this._ch;
    return (this._qnaPacks || []).filter(p => {
      if (lv !== 'all' && p.lv !== lv) return false;
      if (ch && p.chKey !== ch) return false;
      if (q && !(p._hay || '').includes(q)) return false;
      return true;
    });
  },

  async _unpackQnaPacks(byKey){
    const packs = this._qnaPacks || [];
    if (!packs.length || typeof abhyasExtractPayloadFromPdfBase64 !== 'function') return;
    let netFetches = 0;
    const online = (typeof STUDYDOCS !== 'undefined' && STUDYDOCS._online) ? STUDYDOCS._online() : false;
    for (const pack of packs) {
      let questions = this._packCache[pack.id];
      if (!questions) {
        let base64 = '';
        try {
          if (typeof QDB !== 'undefined' && QDB.get) {
            const hit = await QDB.get('studydoc:' + pack.id);
            if (hit && hit.base64) base64 = hit.base64;
          }
        } catch (e) { /* ignore cache miss */ }
        if (!base64 && online && netFetches < 6 && typeof STUDYDOCS !== 'undefined' && STUDYDOCS._fetchStudyPdf && pack.doc) {
          netFetches++;
          try {
            const res = await STUDYDOCS._fetchStudyPdf(pack.doc);
            if (res && res.base64) {
              base64 = res.base64;
              if (typeof STUDYDOCS._cacheSet === 'function') STUDYDOCS._cacheSet(pack.doc, res);
            }
          } catch (e) { /* ignore fetch failure */ }
        }
        if (base64) {
          const parsed = abhyasExtractPayloadFromPdfBase64(base64);
          if (parsed && parsed.ok && parsed.data && Array.isArray(parsed.data.questions)) {
            questions = parsed.data.questions;
            this._packCache[pack.id] = questions;
          }
        }
      }
      if (Array.isArray(questions) && questions.length) {
        pack.items = [];
        questions.forEach((q, qi) => {
          if (!q || !q.q) return;
          const stamped = Object.assign({ uid: 'objq_' + pack.id + '_' + qi }, q);
          pack.items.push(stamped);
          const item = this._toItem(stamped, {
            fid: 'studydoc:' + pack.id,
            lv: pack.lv,
            ch: pack.ch,
            subtopic: (pack.topic && pack.topicName !== 'General') ? pack.topicName : '',
            chapterName: pack.chapterName,
            book: pack.title
          });
          if (!byKey.has(item.key)) byKey.set(item.key, item);
        });
      }
    }
  },

  _topicList(lv, ch){
    const seen = new Map();
    const add = (name) => {
      const t = String(name || '').trim();
      if (!t || t === 'General') return;
      const k = t.toLowerCase();
      if (!seen.has(k)) seen.set(k, t);
    };
    try {
      if (typeof ChapterData !== 'undefined' && ChapterData.chapterFileRefs && lv && ch) {
        (ChapterData.chapterFileRefs(lv, ch) || []).forEach(r => add(r && r.subtopic));
      }
    } catch (e) { /* optional */ }
    (this._notes || []).forEach(n => {
      if (n.lv === lv && n.ch === ch) add(n.topicName);
    });
    return [...seen.values()];
  },

  filterTopic(topic){
    this._q = String(topic || '').trim();
    this._limit = this.PAGE_SIZE;
    const inp = $('obj-qna-q'); if (inp) inp.value = this._q;
    this.render();
  },

  _renderFilterBars(){
    const lvsEl = $('obj-qna-lvs');
    if (lvsEl) {
      const levels = [
        ['all', 'All'],
        ['level7', 'Level 7'],
        ['level5', 'Level 5'],
        ['gk', 'GK'],
        ['iq', 'IQ']
      ];
      lvsEl.innerHTML = levels.map(([id, lbl]) => {
        const on = this._lv === id;
        return '<button type="button" class="' + (on ? 'active' : '') + '" aria-pressed="' + on + '" data-on-click="OBJ_QNA.setLevel(\'' + id + '\')">' + esc(this._t(lbl)) + '</button>';
      }).join('');
    }

    const modesEl = $('obj-qna-modes');
    if (modesEl) {
      const modes = [
        ['all', 'All'],
        ['worked', 'With explanation'],
        ['missed', 'Missed'],
        ['saved', 'Saved / noted']
      ];
      modesEl.innerHTML = modes.map(([id, lbl]) => {
        const on = this._mode === id;
        return '<button type="button" class="mtab' + (on ? ' active' : '') + '" aria-pressed="' + on + '" data-on-click="OBJ_QNA.setMode(\'' + id + '\')">' + esc(this._t(lbl)) + '</button>';
      }).join('');
    }

    const chSel = $('obj-qna-ch');
    if (chSel) {
      const chMap = new Map();
      const ensureCh = (lv, ch, rawName) => {
        const l = String(lv || '').toLowerCase();
        const c = String(ch || '');
        if (!l || !c) return null;
        if (this._lv !== 'all' && l !== this._lv) return null;
        const key = l + '|' + c;
        if (!chMap.has(key)) {
          const meta = this._chapterMeta(l, c);
          const base = rawName || meta.name || c;
          const lbl = base + (this._lv === 'all' && meta.lvLabel ? ' (' + meta.lvLabel + ')' : '');
          chMap.set(key, { key, label: lbl, qCount: 0, noteCount: 0 });
        }
        return chMap.get(key);
      };

      try {
        if (typeof ChapterData !== 'undefined' && ChapterData.chapters) {
          const lvs = this._lv === 'all'
            ? ((ChapterData.levels && ChapterData.levels()) || ['level7', 'level5', 'gk', 'iq'])
            : [this._lv];
          lvs.forEach(lv => {
            const chs = ChapterData.chapters(lv) || {};
            Object.keys(chs).forEach(ch => ensureCh(lv, ch, chs[ch]));
          });
        }
      } catch (e) { /* ChapterData optional */ }

      this._items.forEach(it => {
        const entry = ensureCh(it.lv, it.ch, it.chapterName);
        if (entry) entry.qCount++;
      });
      (this._notes || []).forEach(n => {
        const entry = ensureCh(n.lv, n.ch, n.chapterName);
        if (entry) entry.noteCount++;
      });

      const sorted = [...chMap.values()].sort((a, b) => a.label.localeCompare(b.label));
      const cur = chMap.has(this._ch) ? this._ch : '';
      if (this._ch && !cur) this._ch = '';
      chSel.innerHTML = '<option value="">' + esc(this._t('All chapters')) + '</option>' +
        sorted.map(c => {
          const parts = [];
          if (c.qCount) parts.push(c.qCount + ' Q');
          if (c.noteCount) parts.push(c.noteCount + ' note' + (c.noteCount === 1 ? '' : 's'));
          return '<option value="' + esc(c.key) + '"' + (c.key === cur ? ' selected' : '') + '>' +
            esc(c.label + (parts.length ? ' (' + parts.join(' · ') + ')' : '')) + '</option>';
        }).join('');
    }

    const revBtn = $('obj-qna-reveal-all');
    if (revBtn) revBtn.textContent = this._revealAll ? this._t('Hide answers') : this._t('Show all answers');
  },

  _renderTopicBar(){
    if (!this._ch) return '';
    const idx = this._ch.indexOf('|');
    if (idx < 0) return '';
    const lv = this._ch.slice(0, idx), ch = this._ch.slice(idx + 1);
    const meta = this._chapterMeta(lv, ch);
    const topics = this._topicList(lv, ch);
    const activeQ = this._q.trim();
    const activeMatch = topics.find(t => t.toLowerCase() === activeQ.toLowerCase()) || '';

    const chipsHtml = topics.length
      ? '<div class="oqna-topics">' +
          '<button type="button" class="sd-chip' + (!activeMatch ? ' on' : '') + '" data-on-click="OBJ_QNA.filterTopic(\'\')">' + esc(this._t('All topics')) + '</button>' +
          topics.map(t =>
            '<button type="button" class="sd-chip' + (activeMatch === t ? ' on' : '') + '" data-on-click="OBJ_QNA.filterTopic(\'' + escAttrJs(t) + '\')">' + esc(t) + '</button>'
          ).join('') +
        '</div>'
      : '';

    return '<div class="card oqna-topic-bar">' +
      '<div class="oqna-topic-hd">' +
        '<div><strong>' + esc(meta.name) + '</strong>' + (meta.lvLabel ? ' <span class="t-cap">· ' + esc(meta.lvLabel) + '</span>' : '') + '</div>' +
        '<div class="bg">' +
          '<button type="button" class="btn btn-sm btn-solid" data-on-click="OBJ_QNA.practiseTopic(\'' + escAttrJs(lv) + '\',\'' + escAttrJs(ch) + '\',\'' + escAttrJs(activeMatch) + '\',\'flashcard\')"><i class="ph ph-play"></i> ' + esc(activeMatch ? this._t('Practise topic') : this._t('Practise chapter')) + '</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="OBJ_QNA.practiseTopic(\'' + escAttrJs(lv) + '\',\'' + escAttrJs(ch) + '\',\'' + escAttrJs(activeMatch) + '\',\'exam\')"><i class="ph ph-timer"></i> ' + esc(this._t('Timed test')) + '</button>' +
        '</div>' +
      '</div>' +
      chipsHtml +
    '</div>';
  },

  _findPack(id){
    const pid = String(id || '');
    if (!pid) return null;
    let pack = (this._qnaPacks || []).find(p => p && p.id === pid) || null;
    if (!pack) {
      this._syncNotes();
      pack = (this._qnaPacks || []).find(p => p && p.id === pid) || null;
    }
    return pack;
  },

  async _loadPackQuestions(pack){
    if (!pack || !pack.id) return [];
    let qs = Array.isArray(pack.items) && pack.items.length ? pack.items : this._packCache[pack.id];
    if (Array.isArray(qs) && qs.length) {
      pack.items = qs;
      return qs;
    }
    let base64 = '';
    try {
      if (typeof QDB !== 'undefined' && typeof QDB.get === 'function') {
        const hit = await QDB.get('studydoc:' + pack.id);
        if (hit && hit.base64) base64 = hit.base64;
      }
    } catch (e) { /* ignore cache miss */ }
    if (!base64 && typeof STUDYDOCS !== 'undefined' && STUDYDOCS._fetchStudyPdf && pack.doc) {
      try {
        const res = await STUDYDOCS._fetchStudyPdf(pack.doc);
        if (res && res.base64) {
          base64 = res.base64;
          if (typeof STUDYDOCS._cacheSet === 'function') STUDYDOCS._cacheSet(pack.doc, res);
        }
      } catch (e) { /* ignore network failure */ }
    }
    if (base64 && typeof abhyasExtractPayloadFromPdfBase64 === 'function') {
      const parsed = abhyasExtractPayloadFromPdfBase64(base64);
      if (parsed && parsed.ok && parsed.data && Array.isArray(parsed.data.questions)) {
        qs = parsed.data.questions
          .filter(q => q && q.q)
          .map((q, qi) => Object.assign({ uid: 'objq_' + pack.id + '_' + qi }, q));
      }
    }
    qs = Array.isArray(qs) ? qs : [];
    if (qs.length) {
      this._packCache[pack.id] = qs;
      pack.items = qs;
    }
    return qs;
  },

  _refreshPackViews(){
    try {
      if (typeof STUDYDOCS !== 'undefined' && typeof STUDYDOCS.render === 'function' && $('studydocs-body')) {
        STUDYDOCS.render();
      }
    } catch (e) { /* noop */ }
  },

  async togglePackPreview(id){
    const pid = String(id || '');
    if (!pid) return;
    if (this._previewPacks.has(pid)) {
      this._previewPacks.delete(pid);
      this._refreshPackViews();
      return;
    }
    if (typeof ACCESS_GATE !== 'undefined' && typeof ACCESS_GATE.canOpenStudyDoc === 'function') {
      if (!ACCESS_GATE.canOpenStudyDoc(pid)) {
        ACCESS_GATE.promptUpgrade('Free trial allows up to ' + ACCESS_GATE.FREE_STUDY_PDFS + ' study PDFs / solved Q&As. Upgrade for unlimited access.');
        return;
      }
      ACCESS_GATE.recordStudyOpen(pid);
    }
    this._previewPacks.add(pid);
    const pack = this._findPack(pid);
    if (!pack) { this._refreshPackViews(); return; }
    const hasCached = (Array.isArray(pack.items) && pack.items.length) || (Array.isArray(this._packCache[pid]) && this._packCache[pid].length);
    if (!hasCached) {
      this._loadingPacks.add(pid);
      this._refreshPackViews();
      try {
        await this._loadPackQuestions(pack);
      } finally {
        this._loadingPacks.delete(pid);
      }
    }
    this._refreshPackViews();
  },

  showAllPackPreview(id){
    const pid = String(id || '');
    if (!pid) return;
    this._previewLimits.set(pid, Infinity);
    this._refreshPackViews();
  },

  togglePackAnswer(packId, qi){
    const pid = String(packId || '');
    const idx = Number(qi);
    if (!pid || !Number.isFinite(idx)) return;
    let set = this._revealedPackAnswers.get(pid);
    if (!set) {
      set = new Set();
      this._revealedPackAnswers.set(pid, set);
    }
    if (set.has(idx)) set.delete(idx); else set.add(idx);
    this._refreshPackViews();
  },

  _renderPackPreviewHtml(p){
    const pid = String(p.id || '');
    const idJs = escAttrJs(pid);
    if (this._loadingPacks.has(pid)) {
      return '<div class="objq-prev"><div class="objq-prev-empty t-foot">' + esc(this._t('Loading MCQ preview…')) + '</div></div>';
    }
    const qs = (Array.isArray(p.items) && p.items.length) ? p.items : (this._packCache[pid] || []);
    if (!qs.length) {
      return '<div class="objq-prev"><div class="objq-prev-empty t-foot">' +
        esc(this._t('Scanned PDF MCQ pack — tap Read PDF to view pages.')) + '</div></div>';
    }
    const limit = this._previewLimits.get(pid) || 5;
    const shown = qs.slice(0, limit);
    const revSet = this._revealedPackAnswers.get(pid) || new Set();
    const rowsHtml = shown.map((q, qi) => {
      const opts = Array.isArray(q.options) ? q.options : [];
      const corrIdx = this._correctIdx(q);
      const isRev = revSet.has(qi);
      const optsHtml = opts.length
        ? '<ul class="oqna-opts objq-prev-opts">' + opts.map((opt, oi) => {
            const ok = isRev && oi === corrIdx;
            return '<li class="oqna-opt' + (ok ? ' is-correct' : '') + '">' +
              '<span class="oqna-let">' + String.fromCharCode(65 + oi) + '.</span>' +
              '<span>' + esc(opt) + '</span>' +
              (ok ? '<i class="ph ph-check-circle" aria-hidden="true"></i>' : '') +
            '</li>';
          }).join('') + '</ul>'
        : '';
      const explHtml = (isRev && q.explanation)
        ? '<div class="oqna-expl">' + esc(q.explanation) + '</div>'
        : '';
      const imgHtml = (typeof qImgHtml === 'function') ? qImgHtml(q) : '';
      return '<div class="objq-prev-item">' +
        '<div class="objq-prev-q"><span class="objq-prev-n">' + (qi + 1) + '.</span><span>' + esc(q.q) + '</span></div>' +
        imgHtml +
        optsHtml +
        explHtml +
        '<div class="objq-prev-acts">' +
          '<button type="button" class="btn btn-sm btn-quiet" aria-pressed="' + isRev + '" data-on-click="OBJ_QNA.togglePackAnswer(\'' + idJs + '\',' + qi + ')">' +
            '<i class="ph ph-' + (isRev ? 'eye-slash' : 'eye') + '"></i> ' + esc(this._t(isRev ? 'Hide answer' : 'Check answer')) +
          '</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="OBJ_QNA.practisePackFrom(\'' + idJs + '\',' + qi + ',\'flashcard\')">' +
            '<i class="ph ph-play"></i> ' + esc(this._t('Practise from here')) +
          '</button>' +
        '</div>' +
      '</div>';
    }).join('');
    const moreBtn = qs.length > shown.length
      ? '<div class="objq-prev-more"><button type="button" class="btn btn-sm btn-quiet" data-on-click="OBJ_QNA.showAllPackPreview(\'' + idJs + '\')">' +
          esc(this._t('Show all {n} MCQs', { n: qs.length })) + '</button></div>'
      : '';
    return '<div class="objq-prev">' + rowsHtml + moreBtn + '</div>';
  },

  _renderPacksHtml(packs){
    if (!packs || !packs.length) return '';
    return '<div class="oqna-notes-sec">' +
      '<div class="oqna-summary">' +
        '<span class="t-cap"><strong>' + esc(this._t('Uploaded objective Q&A packs')) + ' (' + packs.length + ')</strong></span>' +
      '</div>' +
      '<div class="oqna-notes-list">' + packs.map(p => {
        const meta = [p.lvLabel, p.chapterName, p.topic ? p.topicName : ''].filter(Boolean).join(' · ');
        const qs = (Array.isArray(p.items) && p.items.length) ? p.items : (this._packCache[p.id] || []);
        const qBadge = p.qCount ? (p.qCount + ' MCQs') : (qs.length ? (qs.length + ' MCQs') : 'MCQ Pack');
        const cached = (typeof STUDYDOCS !== 'undefined' && STUDYDOCS._isCached) ? STUDYDOCS._isCached(p.doc || p) : false;
        const isOpen = this._previewPacks.has(p.id);
        const idJs = escAttrJs(p.id);
        return '<article class="card oqna-note-card objq-pack-card">' +
          '<div class="oqna-meta">' + esc(meta) + ' · ' + esc(qBadge) + (cached ? ' · ' + esc(this._t('Offline ready')) : '') + '</div>' +
          '<div class="oqna-note-t"><i class="ph ph-list-checks"></i> ' + esc(p.title) + '</div>' +
          (p.note ? '<div class="oqna-expl">' + esc(p.note) + '</div>' : '') +
          '<div class="oqna-foot">' +
            '<button type="button" class="btn btn-sm btn-quiet' + (isOpen ? ' is-open' : '') + '" aria-expanded="' + isOpen + '" data-on-click="OBJ_QNA.togglePackPreview(\'' + idJs + '\')">' +
              '<i class="ph ph-' + (isOpen ? 'caret-up' : 'list-magnifying-glass') + '"></i> ' + esc(this._t(isOpen ? 'Hide preview' : 'Preview MCQs')) +
            '</button>' +
            '<button type="button" class="btn btn-sm btn-solid" data-on-click="OBJ_QNA.practisePack(\'' + idJs + '\',\'flashcard\')"><i class="ph ph-play"></i> ' + esc(this._t('Practise pack')) + '</button>' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="OBJ_QNA.practisePack(\'' + idJs + '\',\'exam\')"><i class="ph ph-timer"></i> ' + esc(this._t('Timed test')) + '</button>' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="STUDYDOCS.open(\'' + idJs + '\')"><i class="ph ph-file-pdf"></i> ' + esc(this._t('Read PDF')) + '</button>' +
          '</div>' +
          (isOpen ? this._renderPackPreviewHtml(p) : '') +
        '</article>';
      }).join('') + '</div>' +
    '</div>';
  },

  _renderNotesHtml(notes){
    if (!notes || !notes.length) return '';
    return '<div class="oqna-notes-sec">' +
      '<div class="oqna-summary">' +
        '<span class="t-cap"><strong>' + esc(this._t('Teacher topic notes')) + ' (' + notes.length + ')</strong></span>' +
      '</div>' +
      '<div class="oqna-notes-list">' + notes.map(n => {
        const meta = [n.lvLabel, n.chapterName, n.topic ? n.topicName : ''].filter(Boolean).join(' · ');
        const cached = (typeof STUDYDOCS !== 'undefined' && STUDYDOCS._isCached) ? STUDYDOCS._isCached(n.doc || n) : false;
        const topicArg = (n.topic && n.topicName !== 'General') ? n.topicName : '';
        return '<article class="card oqna-note-card">' +
          '<div class="oqna-meta">' + esc(meta) + (cached ? ' · ' + esc(this._t('Offline ready')) : '') + '</div>' +
          '<div class="oqna-note-t"><i class="ph ph-note-pencil"></i> ' + esc(n.title) + '</div>' +
          (n.note ? '<div class="oqna-expl">' + esc(n.note) + '</div>' : '') +
          '<div class="oqna-foot">' +
            '<button type="button" class="btn btn-sm btn-solid" data-on-click="STUDYDOCS.open(\'' + escAttrJs(n.id) + '\')"><i class="ph ph-file-pdf"></i> ' + esc(this._t('Read PDF note')) + '</button>' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="OBJ_QNA.practiseTopic(\'' + escAttrJs(n.lv) + '\',\'' + escAttrJs(n.ch) + '\',\'' + escAttrJs(topicArg) + '\',\'flashcard\')"><i class="ph ph-play"></i> ' + esc(this._t('Practise topic')) + '</button>' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="OBJ_QNA.practiseTopic(\'' + escAttrJs(n.lv) + '\',\'' + escAttrJs(n.ch) + '\',\'' + escAttrJs(topicArg) + '\',\'exam\')"><i class="ph ph-timer"></i> ' + esc(this._t('Timed test')) + '</button>' +
          '</div>' +
        '</article>';
      }).join('') + '</div>' +
    '</div>';
  },

  /* This tab is the objective-notes shelf. The cached MCQ list and the uploaded
     objective Q&A packs are not shown here: notes only, and the shelf starts
     empty until notes are uploaded. */
  render(){
    const box = $('obj-qna-body');
    if (!box) return;
    this._syncNotes();
    this._items = [];

    const notes = this._filteredNotes();
    const notesHtml = this._renderNotesHtml(notes);

    if (!notes.length) {
      box.innerHTML = '<div class="card"><div class="empty">' +
        '<div class="empty-i"><i class="ph ph-note-pencil"></i></div>' +
        '<p>' + esc(this._t('No objective notes yet')) + '</p>' +
        '<p>' + esc(this._t('Notes uploaded for the objective paper will appear here.')) + '</p>' +
        '</div></div>';
      return;
    }

    box.innerHTML = notesHtml;

    try {
      if (typeof renderMath === 'function') renderMath(box);
    } catch (e) { /* KaTeX optional */ }
  },

  practiseItem(idx){
    const item = this._lastFiltered[idx];
    if (!item || typeof QUIZ === 'undefined') return;
    if (item.fid && typeof QUIZ.open === 'function' && item.lv && item.ch) {
      const ref = (typeof chapterRef === 'function') ? chapterRef(item.fid) : null;
      if (ref && typeof QUIZ._doStart === 'function') {
        const sameSet = this._items.filter(x => x.fid === item.fid).map(x => x.rawQ);
        if (sameSet.length) {
          const ordered = [item.rawQ].concat(sameSet.filter(q => q !== item.rawQ));
          QUIZ._doStart(ordered, 'flashcard', (item.chapterName || ref.book || 'Objective Q&As'), false, {
            lv: ref.lv, ch: ref.ch, book: ref.book, sub: ref.subtopic, fid: ref.fid
          });
          return;
        }
      }
    }
    const qs = [item.rawQ].concat(this._lastFiltered.slice(0, 29).map(x => x.rawQ).filter(q => q !== item.rawQ));
    if (typeof QUIZ.startWith === 'function') {
      QUIZ.startWith(qs, 'flashcard', item.chapterName || this._t('Objective Q&As'), { sessionKind: 'drill' });
    }
  },

  practiseFiltered(){
    const list = this._lastFiltered.slice(0, 50).map(x => x.rawQ);
    if (!list.length || typeof QUIZ === 'undefined') return;
    const title = this._q
      ? ('Objective Q&As — ' + this._q)
      : (this._ch && this._lastFiltered[0] && this._lastFiltered[0].chapterName) || this._t('Objective Q&As');
    if (typeof QUIZ.startWith === 'function') {
      QUIZ.startWith(list, 'flashcard', title, { sessionKind: 'drill' });
    }
  },

  async practisePack(id, mode){
    return this.practisePackFrom(id, 0, mode);
  },

  async practisePackFrom(id, startIdx, mode){
    if (typeof QUIZ === 'undefined' || typeof QUIZ.startWith !== 'function') return;
    const pack = this._findPack(id);
    if (!pack) return;
    let qs = Array.isArray(pack.items) && pack.items.length ? pack.items : this._packCache[pack.id];
    if (!qs || !qs.length) {
      if (typeof QUIZ._showLoader === 'function') QUIZ._showLoader(this._t('Loading pack…'));
      try {
        qs = await this._loadPackQuestions(pack);
      } catch (e) {
        qs = [];
      } finally {
        if (typeof QUIZ._hideLoader === 'function') QUIZ._hideLoader();
      }
    }
    if (!qs || !qs.length) {
      if (typeof STUDYDOCS !== 'undefined' && STUDYDOCS.open) STUDYDOCS.open(pack.id);
      return;
    }
    const offset = Math.max(0, Math.min(Number(startIdx) || 0, qs.length - 1));
    const ordered = offset > 0 ? qs.slice(offset).concat(qs.slice(0, offset)) : qs.slice();
    const quizMode = mode === 'exam' ? 'exam' : 'flashcard';
    QUIZ.startWith(ordered, quizMode, pack.title || pack.chapterName, {
      lv: pack.lv,
      ch: pack.ch,
      sub: pack.topicName !== 'General' ? pack.topicName : '',
      sessionKind: 'drill',
      preserveOrder: true
    });
  },

  async warmMissing(){
    if (this._warming) return;
    if (typeof S !== 'undefined' && (!S.online || S.forcedOffline)) {
      if (typeof toast === 'function') toast(this._t('Connect to the internet once to load chapter Q&As.'));
      return;
    }
    if (typeof ChapterData === 'undefined' || !ChapterData.allFileRefs || typeof QUIZ === 'undefined' || !QUIZ._fetch) return;
    this._warming = true;
    this.render();
    try {
      const keySet = (typeof QDB !== 'undefined' && typeof QDB.keys === 'function')
        ? new Set(await QDB.keys()) : new Set();
      let refs = ChapterData.allFileRefs().filter(r => !keySet.has(r.key));
      if (this._lv !== 'all') refs = refs.filter(r => String(r.lv || '').toLowerCase() === this._lv);
      if (this._ch) refs = refs.filter(r => (String(r.lv || '').toLowerCase() + '|' + String(r.ch || '')) === this._ch);
      const batch = refs.slice(0, 8);
      for (const ref of batch) {
        try { await QUIZ._fetch(ref.fid, ref.key, 1, 'bg'); } catch (e) { /* continue */ }
      }
      if (typeof toast === 'function') {
        toast(batch.length ? this._t('Loaded {n} more chapter sets', { n: batch.length }) : this._t('All matching sets are already loaded.'));
      }
    } finally {
      this._warming = false;
      await this.load(true);
    }
  },

  async practiseTopic(lv, ch, topic, mode){
    if (typeof QUIZ === 'undefined') return;
    const quizMode = mode === 'exam' ? 'exam' : 'flashcard';
    const l = String(lv || '').toLowerCase();
    const c = String(ch || '');
    const t = String(topic || '').trim();
    const meta = this._chapterMeta(l, c);
    const label = [meta.name, t].filter(Boolean).join(' — ') || this._t('Objective Q&As');

    let refs = [];
    try {
      if (typeof ChapterData !== 'undefined' && ChapterData.chapterFileRefs && l && c) {
        refs = ChapterData.chapterFileRefs(l, c) || [];
      }
    } catch (e) { refs = []; }

    if (t && refs.length) {
      const tSlug = typeof qnaSlug === 'function' ? qnaSlug(t) : t.toLowerCase();
      const matched = refs.filter(r => {
        const s = String((r && r.subtopic) || '').trim();
        return s && ((typeof qnaSlug === 'function' && qnaSlug(s) === tSlug) || s.toLowerCase().includes(t.toLowerCase()));
      });
      if (matched.length) refs = matched;
    }

    if (refs.length === 1 && typeof QUIZ.load === 'function') {
      const r = refs[0];
      QUIZ.load(r.fid, r.key, quizMode, label, { lv: l, ch: c, book: r.book, sub: r.subtopic || t, fid: r.fid });
      return;
    }

    if (refs.length > 1 && QUIZ._fetch && typeof QUIZ.startWith === 'function') {
      QUIZ._showLoader(this._t('Loading topic sets…'));
      const all = [];
      let i = 0;
      const worker = async () => {
        while (i < refs.length) {
          const ref = refs[i++];
          try {
            const list = normQ(await QUIZ._fetch(ref.fid, ref.key), ref.fid);
            all.push(...list);
          } catch (e) { /* continue */ }
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, refs.length) }, worker));
      QUIZ._hideLoader();
      if (all.length) {
        QUIZ.startWith(all, quizMode, label, { lv: l, ch: c, sub: t, sessionKind: 'drill' });
        return;
      }
    }

    // Fallback to already-cached items in this chapter
    const cached = this._items.filter(it => it.lv === l && it.ch === c && (!t || it.hay.includes(t.toLowerCase()))).map(x => x.rawQ);
    if (cached.length && typeof QUIZ.startWith === 'function') {
      QUIZ.startWith(cached, quizMode, label, { lv: l, ch: c, sub: t, sessionKind: 'drill' });
      return;
    }
    if (typeof toast === 'function') toast(this._t('Could not load this chapter. Download it while online first.'));
  },

  notesFor(lv, ch, sub, chLbl, limit){
    this._syncNotes();
    const max = Math.max(1, limit || 4);
    if (!this._notes.length) return [];
    const l = String(lv || '').toLowerCase();
    const c = String(ch || '');
    const s = String(sub || '').toLowerCase();
    const cl = String(chLbl || '').toLowerCase();
    const scored = [];
    for (const n of this._notes) {
      let sc = 0;
      if (l && n.lv === l) sc += 1;
      if (c && n.ch === c) sc += 5;
      else if (cl && n.chapterName && n.chapterName.toLowerCase() === cl) sc += 4;
      if (s && (n.topicName.toLowerCase().includes(s) || n.title.toLowerCase().includes(s))) sc += 3;
      if (sc > 0) scored.push({ n, sc });
    }
    scored.sort((a, b) => b.sc - a.sc || (a.n.order - b.n.order));
    return scored.slice(0, max).map(x => x.n);
  },

  relatedFor(q, chLbl, limit){
    const max = Math.max(1, limit || 4);
    if (!this._items.length) return [];
    const curKey = q ? this._itemKey(q) : '';
    const tokens = String((chLbl || '') + ' ' + (q && q.q ? q.q.slice(0, 120) : ''))
      .toLowerCase().replace(/[^a-z0-9\s]+/g, ' ').split(/\s+/).filter(w => w.length >= 3);
    const scored = [];
    for (const it of this._items) {
      if (curKey && it.key === curKey) continue;
      let sc = it.explanation ? 1 : 0;
      if (chLbl && it.chapterName && it.chapterName.toLowerCase() === String(chLbl).toLowerCase()) sc += 4;
      for (const tok of tokens) { if (it.hay.includes(tok)) sc += 1; }
      if (sc > (it.explanation ? 1 : 0)) scored.push({ it, sc });
    }
    scored.sort((a, b) => b.sc - a.sc);
    return scored.slice(0, max).map(x => x.it);
  },

  openQuery(term, opts){
    const o = opts || {};
    this._q = String(term || '').trim();
    this._lv = o.lv ? String(o.lv).toLowerCase() : 'all';
    this._ch = o.ch ? String(o.ch) : '';
    this._mode = 'all';
    this._limit = this.PAGE_SIZE;
    this._focusKey = o.focusKey ? String(o.focusKey) : '';
    if (this._focusKey) this._revealed.add(this._focusKey);
    if (Array.isArray(o.sessionQs) && o.sessionQs.length) this._captureSession(o.sessionQs, o.sessionLabel || '');
    const inp = $('obj-qna-q'); if (inp) inp.value = this._q;
    if (typeof UI !== 'undefined' && UI.go) UI.go('obj-qna');
    else this.load(true);
  },

  openChapter(lv, ch, sub){
    const l = String(lv || '').toLowerCase();
    const c = String(ch || '');
    this.openQuery(sub || '', { lv: l || 'all', ch: (l && c) ? (l + '|' + c) : '' });
  },

  _openFromQuestion(q, scope){
    if (!q) return;
    const sc = scope || {};
    let lv = String(sc.lv || '').toLowerCase();
    let ch = String(sc.ch || '');
    if ((!lv || !ch) && q.fileId && typeof chapterRef === 'function') {
      const ref = chapterRef(q.fileId);
      if (ref) {
        if (!lv) lv = String(ref.lv || '').toLowerCase();
        if (!ch) ch = String(ref.ch || '');
      }
    }
    let chLbl = '';
    try {
      if (lv && ch && typeof ChapterData !== 'undefined') chLbl = ChapterData.chapterName(lv, ch) || '';
    } catch (e) { chLbl = ''; }
    const term = String(sc.sub || chLbl || '').trim();
    const focusKey = this._itemKey(q);
    this._loaded = false; // re-index so current session questions are guaranteed included
    this.openQuery('', {
      lv: lv || 'all',
      ch: (lv && ch) ? (lv + '|' + ch) : '',
      focusKey,
      sessionQs: (typeof S !== 'undefined' && S.quiz && Array.isArray(S.quiz.qs)) ? S.quiz.qs : [q],
      sessionLabel: chLbl || term
    });
  },

  fromCurrent(){
    const q = (typeof S !== 'undefined' && S.quiz && S.quiz.qs) ? S.quiz.qs[S.quiz.idx] : null;
    if (!q) { this.openQuery(''); return; }
    this._openFromQuestion(q, S.quiz.scope);
  },

  fromResult(i){
    const q = (typeof S !== 'undefined' && S.quiz && S.quiz.qs) ? S.quiz.qs[i] : null;
    if (!q) { this.openQuery(''); return; }
    this._openFromQuestion(q, S.quiz.scope);
  }
};

