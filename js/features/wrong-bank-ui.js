// js/features/wrong-bank-ui.js — the four Weak-spots views (due / all / misconceptions / hardest).
// MUST load AFTER: core/state.js (S), core/format.js (shuf, today), core/text.js (esc, escAttrJs),
// core/storage.js (_save), core/toast.js (toast), core/scope.js (fidFromUid),
// core/question.js (normQ), report/report-matching.js (sameQuestionAfterCorrection),
// features/review.js (REV) — this file monkey-patches REV.renderList, so review.js must load first,
// features/quiz-engine.js (QUIZ), features/quiz-extras.js (QNOTE),
// features/online-study.js (prettySub), data/chapters-data.js (ChapterData).
// All symbols the object references are resolved at call time via the shared global scope.

/* The weak-spots views' own messages, in the student's language. */
const WRONGBY_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

window.WRONGBY = {
  _open: {},
  _last: [],
  _refs: null,

  /* ChapterData is static for the life of a page, but its full reference list
     is not: this object used to scan it once per missed question. Keep one
     fid lookup for groups(), review plans and start(). */
  _refMap(){
    if (this._refs) return this._refs;
    let refs = [];
    try { refs = ChapterData.allFileRefs() || []; }
    catch (e) { window.warnCaught && window.warnCaught('js/features/wrong-bank-ui.js', e); }
    /* Leave the cache empty until content exists, so a render before data
       loads cannot pin every later lookup to an empty map. */
    if (!refs.length) return new Map();
    const map = new Map();
    refs.forEach(r => { if (r && r.fid) map.set(r.fid, r); });
    this._refs = map;
    return map;
  },
  _ref(fid){ return this._refMap().get(fid) || null; },
  _due(q){ return !(q._nextDue > Date.now()); },   // missing/malformed dates are due, never stuck
  _fidOf(q){ return fidFromUid(String((q && q.uid) || '')); },
  _reason(q){
    if (!q) return '';
    if (q._reason) return String(q._reason);
    if (q._misconception) return 'careless';
    return '';
  },

  groups(){
    const byFid = {};
    (S.wr || []).forEach(q => {
      if (q._withdrawn) return;
      const fid = this._fidOf(q);
      const ref = this._ref(fid);
      if (!ref) return;
      const g = byFid[fid] || (byFid[fid] = { fid: fid, ref: ref, items: [], due: 0, careless: 0, concept: 0, formula: 0, time: 0 });
      g.items.push(q);
      if (this._due(q)) g.due++;
      const r = this._reason(q);
      if (r === 'careless') g.careless++;
      else if (r === 'concept') g.concept++;
      else if (r === 'formula') g.formula++;
      else if (r === 'time') g.time++;
    });
    const byCh = {};
    Object.values(byFid).forEach(g => {
      const k = g.ref.lv + '|' + g.ref.ch;
      const c = byCh[k] || (byCh[k] = {
        key: k, lv: g.ref.lv, ch: g.ref.ch,
        name: ChapterData.chapterName(g.ref.lv, g.ref.ch),
        files: [], n: 0, due: 0, careless: 0, concept: 0, formula: 0, time: 0
      });
      c.files.push(g);
      c.n += g.items.length;
      c.due += g.due;
      c.careless += g.careless;
      c.concept += g.concept;
      c.formula += g.formula;
      c.time += g.time;
    });
    return Object.values(byCh).sort((a, b) => b.due - a.due || b.n - a.n);
  },

  countFor(fid){
    return (S.wr || []).filter(q => this._fidOf(q) === fid).length;
  },
  countForChapter(lv, ch){
    return (S.wr || []).filter(q => {
      const ref = this._ref(this._fidOf(q));
      return ref && ref.lv === lv && ref.ch === ch;
    }).length;
  },

  async start(fids, dueOnly, mode, opts){
    opts = opts || {};
    const wanted = Array.isArray(opts.items) ? opts.items : null;
    let items = wanted
      ? wanted.filter(q => q && !q._withdrawn)
      : (S.wr || []).filter(q => !q._withdrawn && (fids || []).indexOf(this._fidOf(q)) !== -1);
    if (dueOnly) items = items.filter(q => this._due(q));
    if (!items.length) { toast(dueOnly ? WRONGBY_T('Nothing due here right now.') : WRONGBY_T('No missed questions here.')); return; }
    const useFids = (fids && fids.length) ? fids : [...new Set(items.map(q => this._fidOf(q)).filter(Boolean))];
    QUIZ._showLoader('Getting your missed questions…');
    /* Fresh copies are looked up by the permanent id first (a teacher may have
       rewritten the stem or moved the question); position is only the fallback
       for questions that have no qid. */
    const fresh = {}, byNid = {}, byPqn = {};
    for (const fid of useFids) {
      const ref = this._ref(fid);
      if (!ref) continue;
      try {
        const raw = await QUIZ._fetch(ref.fid, ref.key);
        normQ(raw, ref.fid).forEach(q => {
          fresh[q.uid] = q;
          const k = QKEY.ids(q);
          if (k.nid) byNid[k.nid] = q;
          if (k.pqn) byPqn[k.pqn] = q;
        });
      } catch (e) { window.warnCaught && window.warnCaught('js/features/wrong-bank-ui.js', e); }
    }
    QUIZ._hideLoader();
    /* The corrected copy of a saved question is found by id, in priority order:
       non-public id, then public number, and only for a question that has no id
       (or whose file publishes none) by position, and then only if the text
       still agrees. A position that now holds a different id is never matched. */
    const merged = items.map(q => {
      const k = QKEY.ids(q);
      let f = (k.nid && byNid[k.nid]) || null;
      if (!f && k.pqn && byPqn[k.pqn]) {
        const c = byPqn[k.pqn], ck = QKEY.ids(c);
        if (!(k.nid && ck.nid && k.nid !== ck.nid)) f = c;
      }
      if (!f) {
        const c = fresh[q.uid];
        if (!c) return q;
        const ck = QKEY.ids(c);
        if ((k.nid || k.pqn) && (ck.nid || ck.pqn)) return q;       // both have ids and they differ: another question
        if (!sameQuestionAfterCorrection(q, c, 0.6)) return q;
        f = c;
      }
      /* Keep every local review field, not only the four we knew about when
         this was written. New scheduling data must survive a corrected fetch. */
      const carry = {};
      Object.keys(q).forEach(k => { if (k.charAt(0) === '_') carry[k] = q[k]; });
      return Object.assign({}, f, carry);
    });
    const ref0 = useFids.length ? this._ref(useFids[0]) : null;
    const label = opts.label || ((ref0 ? ChapterData.chapterName(ref0.lv, ref0.ch) : 'Missed') + ' — Missed');
    QUIZ.startWith(opts.keepOrder ? merged : shuf(merged), mode || 'flashcard', label);
  },

  startChapter(i, dueOnly, mode){
    const c = this._last[i];
    if (c) this.start(c.files.map(f => f.fid), dueOnly, mode);
  },
  startFile(fid, dueOnly, mode){ this.start([fid], dueOnly, mode); },
  _notes(term){
    term = String(term || '').trim();
    if (!term) return;
    if (typeof QNA === 'undefined' || typeof QNA.openQuery !== 'function') {
      toast(WRONGBY_T('Notes and Q&A are not available right now.'));
      return;
    }
    QNA.openQuery(term);
  },
  notesChapter(i){
    const c = this._last[i];
    if (c) this._notes(c.name);
  },
  notesFile(fid){
    const c = (this._last || []).find(x => (x.files || []).some(f => f.fid === fid));
    const f = c && (c.files || []).find(x => x.fid === fid);
    const ref = (f && f.ref) || {};
    const sub = (typeof prettySub === 'function') ? prettySub(ref.subtopic) : ref.subtopic;
    this._notes(sub || ref.ch);
  },
  notesQuestion(uid){
    const ref = this._ref(this._fidOf({ uid: uid }));
    if (!ref){ toast(WRONGBY_T('Notes are not available for this question.')); return; }
    const sub = (typeof prettySub === 'function') ? prettySub(ref.subtopic) : ref.subtopic;
    this._notes(sub || ref.ch);
  },
  toggle(i){ const c = this._last[i]; if (!c) return; this._open[c.key] = !this._open[c.key]; this.render(); },
  downloadChapter(i){
    const c = this._last[i];
    if (!c) { toast(WRONGBY_T('That chapter is not available.')); return; }
    const items = c.files.reduce((all, f) => all.concat((f && f.items) || []), []).filter(q => q && !q._withdrawn);
    if (!items.length) { toast(WRONGBY_T('No missed questions to download here.')); return; }
    if (typeof PRINT_Q === 'undefined' || typeof PRINT_Q.missed !== 'function') { toast(WRONGBY_T('Download is not available right now.')); return; }
    PRINT_Q.missed(items, c.name + ' \u2014 Missed questions');
  },

  downloadAll(){
    const items = this._items();
    if (!items.length) { toast(WRONGBY_T('No missed questions to download yet.')); return; }
    if (typeof PRINT_Q === 'undefined' || typeof PRINT_Q.missed !== 'function') { toast(WRONGBY_T('Download is not available right now.')); return; }
    PRINT_Q.missed(items, 'All missed questions');
  },

  /* Build every uid's miss count in one pass. The old version walked every
     session for every uid, which made the hardest-20 and review-plan views
     quadratic as the session history grew. */
  /* Misses counted per question. A question is recognised by its ids in priority
     order: non-public id, then public number, and only for answers recorded with
     neither (older history) its position. An answer that carries an id is never
     merged with another question just because they shared a position, and a
     re-exported set keeps its counts. */
  _missIndex(){
    if (this._missCache) return this._missCache;
    const ix = QKEY.makeIndex(), counts = Object.create(null);
    const raw = S.prog && S.prog.sessions;                 // one read: the history can be large
    const sessions = Array.isArray(raw) ? raw : [];
    for (let i = 0; i < sessions.length; i++){
      const qres = sessions[i] && sessions[i].qres;
      if (!Array.isArray(qres)) continue;
      for (let j = 0; j < qres.length; j++){
        const r = qres[j];
        if (!r) continue;
        const c = ix.add(r);
        if (c && r.ok === false) counts[c] = (counts[c] || 0) + 1;
      }
    }
    this._missCache = { ix, counts };
    return this._missCache;
  },
  /* `who` is a question or record (preferred) or a bare id string. */
  missCount(who){
    if (!who) return 0;
    const m = this._missIndex(), c = m.ix.find(who);
    return c ? (m.counts[c] || 0) : 0;
  },
  _reasonLabel(r){
    return r === 'concept' ? 'Concept gap'
      : r === 'formula' ? 'Formula / Unit'
      : r === 'careless' ? 'Careless'
      : r === 'time' ? 'Time pressure' : '';
  },

  /* `uid` only tells us which file to load; `key` (QKEY.of) says which question. */
  async practiceSimilar(uid, key){
    if (!uid) return;
    const fid = fidFromUid(String(uid));
    const ref = this._ref(fid);
    if (!ref){ toast(WRONGBY_T('That chapter is not available.')); return; }
    QUIZ._showLoader('Finding similar questions…');
    let pool;
    try {
      const raw = await QUIZ._fetch(ref.fid, ref.key);
      pool = normQ(raw, ref.fid);
    } catch(e){ QUIZ._hideLoader(); toast(WRONGBY_T('Could not load the chapter.')); return; }
    QUIZ._hideLoader();
    if (pool.length < 2){ toast(WRONGBY_T('Not enough questions in this file.')); return; }
    const current = pool.find(q => QKEY.same(q, key || uid));
    if (!current){ toast(WRONGBY_T('Could not find this question.')); return; }
    const STOP = new Set(['which','whose','what','where','when','there',
      'their','these','those','about','following','correct','choose',
      'select','given','below','above','value','values','calculate',
      'determine','find','state','explain','describe','consider','shall',
      'will','would','could','should','might','must','been','being',
      'while','other','another','first','second','third']);
    const tok = s => String(s||'').toLowerCase().split(/[^a-z0-9]+/)
      .filter(w => w.length >= 5 && !STOP.has(w));
    const curTok = new Set(tok(current.q));
    const scored = pool.filter(q => q !== current).map(q => {
      const t = tok(q.q);
      let hits = 0;
      for (const w of t) if (curTok.has(w)) hits++;
      return { q: q, score: hits };
    });
    scored.sort((a,b) => b.score - a.score);
    const picked = scored.filter(x => x.score > 0).slice(0, 5).map(x => x.q);
    if (!picked.length){ toast(WRONGBY_T('No similar questions found in this file.')); return; }
    const chapName = ChapterData.chapterName(ref.lv, ref.ch) + ' \u2014 ' + ref.book;
    QUIZ.startWith(picked, 'flashcard', 'Similar \u2014 ' + chapName,
      { lv: ref.lv, ch: ref.ch, book: ref.book, sub: ref.subtopic, fid: ref.fid });
  },

  setNote(who, note){
    if (typeof QNOTE !== 'undefined') { QNOTE.set(who, note); return; }
    const q = QKEY.find(S.wr || [], who);
    if (!q) return;
    q._note = String(note || '').slice(0, 160).trim();
    _save(LS.WR, S.wr);
  },

  setReason(who, reason){
    const q = QKEY.find(S.wr || [], who);
    if (!q) return;
    q._reason = reason || '';
    if (reason === 'careless' || reason === 'time') q._misconception = true;
    else if (reason === 'concept' || reason === 'formula') q._misconception = false;
    _save(LS.WR, S.wr);
    this.render();
  },

  dueAll(){
    const allFids = this._last.flatMap(c => c.files.map(f => f.fid));
    if (!allFids.length) { toast(WRONGBY_T('Nothing to review yet.')); return; }
    this.start(allFids, true);
  },

  _tab: 'due',
  TABS: ['due', 'all', 'misconceptions', 'hardest', 'reports'],
  _items(){ return (S.wr || []).filter(q => !q._withdrawn); },
  _wNote(){
    const n = (S.wr || []).filter(x => x._withdrawn).length;
    return n ? '<div class="t-foot" style="color:var(--ink-2);margin:0 0 var(--sp-3)"><i class="ph ph-prohibit"></i> ' + n + ' withdrawn question' + (n === 1 ? '' : 's') + ' (removed from the bank, never practised)</div>' : '';
  },
  _text(q){ return String((q && (q.q || q.question || q.text)) || '').replace(/\s+/g, ' ').trim(); },
  _syncTabs(){
    document.querySelectorAll('#view-wrong .tabbar button').forEach(b => {
      const on = b.getAttribute('data-tab') === WRONGBY._tab;
      b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on));
    });
    const el = document.getElementById('wr-list'); if (el) el.setAttribute('role', 'tabpanel');
  },
  _syncPanes(){
    const weak = document.getElementById('wr-weak-pane');
    const reports = document.getElementById('wr-reports-pane');
    if (weak) weak.hidden = this._tab === 'reports';
    if (reports) reports.hidden = this._tab !== 'reports';
  },
  tab(name){
    WRONGBY._tab = WRONGBY.TABS.indexOf(name) === -1 ? 'due' : name;
    WRONGBY.render();
  },
  startList(items, label){
    if (!items.length) { toast(WRONGBY_T('Nothing to practise here yet.')); return; }
    QUIZ.startWith(shuf(items.slice()), 'flashcard', label);
  },
  startReason(r){
    const want = (r === 'concept' || r === 'formula' || r === 'careless' || r === 'time') ? r : '';
    const items = WRONGBY._items().filter(q => (WRONGBY._reason(q) || '') === want);
    const lbl = want === 'concept' ? 'Concept gaps'
      : want === 'formula' ? 'Formula / Unit misses'
      : want === 'careless' ? 'Careless mistakes'
      : want === 'time' ? 'Time pressure'
      : 'Not sorted yet';
    WRONGBY.startList(items, lbl + ' \u00b7 Missed');
  },
  _hardest(){
    return WRONGBY._items().map(q => ({ q: q, n: WRONGBY.missCount(q) })).filter(x => x.n > 0)
      .sort((a, b) => b.n - a.n || (a.q._streak || 0) - (b.q._streak || 0)).slice(0, 20);
  },
  startHardest(){ WRONGBY.startList(WRONGBY._hardest().map(x => x.q), 'Hardest 20 \u00b7 Missed'); },

  /* Due review used to be all-or-nothing: tap once and a hundred cards start,
     or get a generic “how many?” dialog. This ranks the due queue by how long
     it has waited, how often it has been missed and whether the error was a
     concept gap, then offers a focused first set. */
  reviewPlan(limit){
    const now = Date.now();
    const day = 24 * 60 * 60 * 1000;
    const ranked = this._items().filter(q => this._due(q)).map(q => {
      const dueAt = q._nextDue == null ? NaN : Number(q._nextDue);
      const overdueDays = Number.isFinite(dueAt) ? Math.max(0, Math.floor((now - dueAt) / day)) : 0;
      const reason = this._reason(q);
      const missed = this.missCount(q);
      const reasonScore = reason === 'concept' ? 6 : reason === 'formula' ? 5 : reason === 'time' ? 3 : reason === 'careless' ? 2 : 0;
      return {
        q: q, overdueDays: overdueDays, reason: reason, missed: missed,
        score: overdueDays * 100 + missed * 10 + reasonScore
      };
    }).sort((a, b) =>
      b.score - a.score ||
      (a.q._streak || 0) - (b.q._streak || 0) ||
      String(a.q.uid).localeCompare(String(b.q.uid)));
    const n = Number(limit);
    const picked = n > 0 ? ranked.slice(0, n) : ranked;
    const isTagged = r => r === 'concept' || r === 'formula' || r === 'careless' || r === 'time';
    return {
      items: picked.map(x => x.q),
      all: ranked.map(x => x.q),
      total: ranked.length,
      overdue: ranked.filter(x => x.overdueDays > 0).length,
      concept: ranked.filter(x => x.reason === 'concept').length,
      formula: ranked.filter(x => x.reason === 'formula').length,
      careless: ranked.filter(x => x.reason === 'careless').length,
      time: ranked.filter(x => x.reason === 'time').length,
      unsorted: ranked.filter(x => !isTagged(x.reason)).length,
      details: picked.map(x => ({ q: x.q, overdueDays: x.overdueDays, reason: x.reason, missed: x.missed }))
    };
  },
  smartStart(limit){
    const plan = this.reviewPlan(limit || 10);
    if (!plan.items.length) { toast(WRONGBY_T('Nothing is due right now.')); return; }
    this.start([], true, 'flashcard', {
      items: plan.items,
      keepOrder: true,
      label: 'Smart review \u2014 ' + plan.items.length + ' due'
    });
  },

  _renderDue(el){
    const due = this._last.map((c, i) => ({ c: c, i: i })).filter(x => x.c.due > 0);
    const total = this._last.reduce((n, c) => n + c.n, 0);
    const dueTotal = due.reduce((n, x) => n + x.c.due, 0);
    if (!dueTotal) {
      el.innerHTML = this._wNote() + '<div class="card"><div class="t-callout" style="color:var(--ink)"><b>Nothing is due right now.</b></div>' +
        '<div class="t-foot mt2" style="color:var(--ink-2)">' + total + ' missed question' + (total === 1 ? ' is' : 's are') + ' waiting. Each comes back for review on a spaced schedule.</div>' +
        '<button type="button" class="btn btn-quiet btn-blk mt3" data-on-click="WRONGBY.tab(\'all\')">See all missed questions</button></div>';
      return;
    }
    const plan = this.reviewPlan(10);
    const smart = dueTotal > plan.items.length;
    const preview = (plan.details || []).slice(0, 3).map(x => {
      const dueText = x.overdueDays > 0 ? x.overdueDays + 'd overdue' : 'Due today';
      const why = this._reasonLabel(x.reason);
      return '<div class="row" style="padding:var(--sp-2) 0;border-top:1px solid var(--sep)">' +
        '<div class="row-main"><div class="t-foot" style="color:var(--ink);line-height:1.45;font-weight:600">' +
          esc(this._text(x.q).slice(0, 96) || 'Question') + '</div>' +
          '<div class="t-cap">' + esc(dueText) + ' \u00b7 missed ' + x.missed + '\u00d7' + (why ? ' \u00b7 ' + esc(why) : '') + '</div></div>' +
        '<button class="btn btn-sm btn-quiet" type="button" data-on-click="WRONGBY.notesQuestion(\'' + escAttrJs(x.q.uid) + '\')" title="Open notes for this question" aria-label="Open notes for this question"><i class="ph ph-text-columns"></i></button>' +
      '</div>';
    }).join('');
    const dueMeta = [
      plan.overdue + ' overdue',
      plan.concept + ' concept gap' + (plan.concept === 1 ? '' : 's'),
      plan.formula ? (plan.formula + ' formula/unit') : '',
      plan.time ? (plan.time + ' time') : '',
      plan.careless + ' careless'
    ].filter(Boolean).join(' \u00b7 ');
    el.innerHTML = this._wNote() + '<div class="card" style="margin-bottom:var(--sp-3);background:var(--accent-soft);border-color:var(--accent-line)">' +
        '<div class="t-callout" style="color:var(--ink)"><b>' + dueTotal + '</b> due today across ' + due.length + ' chapter' + (due.length === 1 ? '' : 's') + '.</div>' +
        '<div class="t-foot mt2" style="color:var(--ink-2)">' + dueMeta + '</div>' +
        (preview ? '<div class="t-cap" style="margin-top:var(--sp-3);color:var(--ink-3);font-weight:750">Next in line</div>' + preview : '') +
        '<div class="bg mt3">' +
          (smart ? '<button type="button" class="btn btn-solid" data-on-click="WRONGBY.smartStart()" title="Start with the most overdue and hardest questions"><i class="ph ph-target"></i> Smart review ' + plan.items.length + ' first</button>' : '') +
          '<button type="button" class="btn btn-' + (smart ? 'quiet' : 'solid') + '" data-on-click="WRONGBY.dueAll()"><i class="ph ph-repeat"></i> Review all ' + dueTotal + ' due now</button>' +
        '</div></div>' +
      due.map(x => '<div class="card" style="margin-bottom:var(--sp-2)"><div class="card-hd"><h3>' + esc(x.c.name) + '</h3><span class="ctag tr">' + x.c.due + ' due</span></div>' +
        '<div class="bg"><button type="button" class="btn btn-sm btn-solid" data-on-click="WRONGBY.startChapter(' + x.i + ',true)">Do what\'s due</button>' +
        '<button type="button" class="btn btn-sm btn-quiet" data-on-click="WRONGBY.notesChapter(' + x.i + ')" title="Open notes and Q&A for this chapter" aria-label="Open notes and Q&A for this chapter"><i class="ph ph-text-columns"></i> Notes</button>' +
        '<button type="button" class="btn btn-sm btn-quiet" data-on-click="WRONGBY.downloadChapter(' + x.i + ')" title="Download missed questions for this chapter" aria-label="Download missed questions for this chapter"><i class="ph ph-download-simple"></i> Download</button></div></div>').join('');
  },

  _renderReasons(el){
    const by = { concept: [], formula: [], careless: [], time: [], other: [] };
    this._items().forEach(q => {
      const r = this._reason(q);
      by[r === 'concept' || r === 'formula' || r === 'careless' || r === 'time' ? r : 'other'].push(q);
    });
    const meta = [
      ['concept',  'Concept gaps',      'ph-book',      'You did not know the principle or had the idea wrong. Revise the core topic, then practise.'],
      ['formula',  'Formula / Unit',    'ph-function',  'Wrong equation, IS/NBC clause, or unit conversion slip. Check the Formula Drawer first.'],
      ['time',     'Time pressure',     'ph-timer',     'Rushed near the clock or misread under timed pressure. Drill with short sets.'],
      ['careless', 'Careless mistakes', 'ph-lightning', 'You knew it well but slipped. Slow down and double-check the stem before tapping.'],
      ['other',    'Not sorted yet',    'ph-question',  'Open All missed, choose Show every question, and tag why you missed it to move it above.']
    ];
    const cards = meta.filter(c => by[c[0]].length);
    if (!cards.length) { el.innerHTML = this._wNote() + '<div class="card"><div class="t-callout" style="color:var(--ink)">Nothing here yet. Missed questions are grouped by why you missed them.</div><div class="bg mt3"><button class="btn btn-sm btn-solid" type="button" data-on-click="UI.go(\'online\')"><i class="ph ph-books" aria-hidden="true"></i> ' + esc(WRONGBY_T('Practise a chapter')) + '</button></div></div>'; return; }
    const total = by.concept.length + by.formula.length + by.careless.length + by.time.length + by.other.length;
    const radar = '<div class="miscon-radar">' +
      meta.filter(m => m[0] !== 'other' || by.other.length > 0).map(m =>
        '<div class="miscon-radar-tile"><div class="t-cap">' + m[1] + '</div><div class="miscon-radar-n">' + by[m[0]].length + '</div><div class="t-cap">' + Math.round(by[m[0]].length * 100 / total) + '% of misses</div></div>'
      ).join('') +
    '</div>';
    el.innerHTML = this._wNote() + radar + cards.map(c => '<div class="card" style="margin-bottom:var(--sp-2)"><div class="card-hd"><h3><i class="ph ' + c[2] + '"></i> ' + c[1] + '</h3>' +
      '<span class="ctag ' + (c[0] === 'other' ? 'ta' : 'tr') + '">' + by[c[0]].length + '</span></div>' +
      '<p class="t-callout mb4">' + c[3] + '</p>' +
      '<div class="bg"><button type="button" class="btn btn-sm btn-solid" data-on-click="WRONGBY.startReason(\'' + c[0] + '\')">Practise these ' + by[c[0]].length + '</button></div></div>').join('');
  },

  _renderHardest(el){
    const top = this._hardest();
    if (!top.length) { el.innerHTML = this._wNote() + '<div class="card"><div class="t-callout" style="color:var(--ink)">No question has beaten you more than once yet.</div><div class="t-foot mt2" style="color:var(--ink-2)">Questions you miss again and again appear here, hardest first.</div><div class="bg mt3"><button class="btn btn-sm btn-solid" type="button" data-on-click="UI.go(\'online\')"><i class="ph ph-books" aria-hidden="true"></i> ' + esc(WRONGBY_T('Practise a chapter')) + '</button></div></div>'; return; }
    el.innerHTML = this._wNote() + '<div class="card" style="margin-bottom:var(--sp-3);background:var(--accent-soft);border-color:var(--accent-line)">' +
        '<div class="t-callout" style="color:var(--ink)">Your <b>' + top.length + '</b> hardest question' + (top.length === 1 ? '' : 's') + ', most missed first.</div>' +
        '<button type="button" class="btn btn-solid btn-blk mt3" data-on-click="WRONGBY.startHardest()"><i class="ph ph-target"></i> Practise these ' + top.length + '</button></div>' +
      '<div class="card">' + top.map(x => '<div class="row" style="padding:var(--sp-2) 0"><div class="row-main"><div class="t-callout" style="color:var(--ink)">' + esc(this._text(x.q).slice(0, 120) || 'Question') +
        '</div><div class="t-cap">missed ' + x.n + ' time' + (x.n === 1 ? '' : 's') + '</div></div></div>').join('') + '</div>';
  },

  render(){
    const el = document.getElementById('wr-list');
    if (!el) return;
    this._syncTabs();
    this._syncPanes();
    if (this._tab === 'reports') {
      if (typeof REPORTS !== 'undefined' && REPORTS.render) REPORTS.render('wr-reports-list');
      return;
    }
    this._last = this.groups();
    if (!this._last.length) { WRONGBY._plain('wr'); return; }
    const t = this._tab || 'due';
    if (t === 'due') return this._renderDue(el);
    if (t === 'misconceptions') return this._renderReasons(el);
    if (t === 'hardest') return this._renderHardest(el);
    return this._renderAll();
  },

  _renderAll(){
    const el = document.getElementById('wr-list');
    if (!el) return;
    this._last = this.groups();
    if (!this._last.length) { WRONGBY._plain('wr'); return; }

    const total = this._last.reduce((n, c) => n + c.n, 0);
    const dueTotal = this._last.reduce((n, c) => n + c.due, 0);
    const careless = this._last.reduce((n, c) => n + c.careless, 0);
    const concept = this._last.reduce((n, c) => n + c.concept, 0);
    const formula = this._last.reduce((n, c) => n + (c.formula || 0), 0);
    const time = this._last.reduce((n, c) => n + (c.time || 0), 0);
    const withdrawn = (S.wr || []).filter(x => x._withdrawn).length;
    const reasonParts = [
      concept ? '<i class="ph ph-book"></i> ' + concept + ' concept gap' : '',
      formula ? '<i class="ph ph-function"></i> ' + formula + ' formula/unit' : '',
      time ? '<i class="ph ph-timer"></i> ' + time + ' time' : '',
      careless ? '<i class="ph ph-lightning"></i> ' + careless + ' careless' : ''
    ].filter(Boolean);

    const head =
      '<div class="card" style="margin-bottom:var(--sp-3);background:var(--accent-soft);border-color:var(--accent-line)">' +
        '<div class="t-callout" style="color:var(--ink)">' + total + ' missed question' + (total === 1 ? '' : 's') +
        ' across ' + this._last.length + ' chapter' + (this._last.length === 1 ? '' : 's') + '.' +
        (dueTotal ? ' <button type="button" class="btn btn-sm btn-quiet" data-on-click="WRONGBY.tab(\'due\')"><b>' + dueTotal + '</b> due now</button>' : '') + '</div>' +
        (reasonParts.length
          ? '<div class="t-foot mt2" style="color:var(--ink-2)">' + reasonParts.join(' · ') + '</div>'
          : '') +
        (withdrawn ? '<div class="t-foot mt2" style="color:var(--ink-2)"><i class="ph ph-prohibit"></i> ' + withdrawn + ' withdrawn question' + (withdrawn === 1 ? '' : 's') + ' (removed from the question bank) ' + (withdrawn === 1 ? 'is' : 'are') + ' kept in the full list and left out of practice.</div>' : '') +
        '<div class="bg" style="margin-top:var(--sp-3)">' +
          '<button type="button" class="btn btn-quiet" data-on-click="WRONGBY.downloadAll()" title="Download every missed question as one printable sheet" aria-label="Download all missed questions"><i class="ph ph-download-simple"></i> Download all ' + total + '</button>' +
        '</div>' +
      '</div>';

    el.innerHTML = head + this._last.map((c, i) => {
      const open = this._open[c.key];
      const files = open ? c.files.map(f =>
        '<div class="row" style="padding:var(--sp-2) 0">' +
          '<div class="row-main">' +
            '<div class="t-callout" style="color:var(--ink);font-weight:600">' + esc(prettySub(f.ref.subtopic)) + '</div>' +
            '<div class="t-cap">' + f.items.length + ' missed · ' + f.due + ' due' + '</div>' +
          '</div>' +
          '<button type="button" class="btn btn-sm btn-a" data-on-click="WRONGBY.startFile(\'' + escAttrJs(f.fid) + '\',false)">Practise</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="WRONGBY.startFile(\'' + escAttrJs(f.fid) + '\',false,\'exam\')">Test</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="WRONGBY.notesFile(\'' + escAttrJs(f.fid) + '\')" title="Open notes and Q&A for this topic" aria-label="Open notes and Q&A for this topic"><i class="ph ph-text-columns"></i> Notes</button>' +
        '</div>'
      ).join('') : '';
      return '<div class="card" style="margin-bottom:var(--sp-2)">' +
        '<div class="card-hd"><h3>' + esc(c.name) + '</h3>' +
          '<span class="ctag ' + (c.due ? 'tr' : 'ta') + '">' + c.n + ' missed' + (c.due ? ' · ' + c.due + ' due' : '') + '</span>' +
        '</div>' +
        '<div class="bg">' +
          (c.due ? '<button type="button" class="btn btn-sm btn-solid" data-on-click="WRONGBY.startChapter(' + i + ',true)">Do what\'s due</button>' : '') +
          '<button type="button" class="btn btn-sm btn-a" data-on-click="WRONGBY.startChapter(' + i + ',false)">All ' + c.n + '</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="WRONGBY.notesChapter(' + i + ')" title="Open notes and Q&A for this chapter" aria-label="Open notes and Q&A for this chapter"><i class="ph ph-text-columns"></i> Notes</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="WRONGBY.downloadChapter(' + i + ')" title="Download missed questions for this chapter" aria-label="Download missed questions for this chapter"><i class="ph ph-download-simple"></i> Download</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="WRONGBY.toggle(' + i + ')">' + (open ? 'Hide files' : 'By file (' + c.files.length + ')') + '</button>' +
        '</div>' +
        files +
      '</div>';
    }).join('') + '<button type="button" class="btn btn-quiet btn-blk" data-on-click="WRONGBY._plain(\'wr\')">Show every question (to report or remove one)</button>';
  }
};

WRONGBY._plain = REV.renderList.bind(REV);
REV.renderList = function(kind){
  return kind === 'wr' ? WRONGBY.render() : WRONGBY._plain(kind);
};