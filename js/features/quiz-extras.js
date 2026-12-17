// js/features/quiz-extras.js — confidence, misconceptions, recovery,
// read-aloud, fast-guess, image zoom, copy-explanation, question notes + history.

window.CONF = {
  _hint(q, wasWrong, level){
    if (wasWrong) return 'Today';
    if (typeof REV === 'undefined' || typeof REV.intervalFor !== 'function') return '';
    const item = (typeof QKEY !== 'undefined' && typeof S !== 'undefined' && Array.isArray(S.wr)) ? QKEY.find(S.wr, q) : null;
    if (!item) return level === 'guess' ? '+1d' : '';
    const last = item._lastTrack;
    const before = (last && Date.now() - last.at < 15 * 60 * 1000)
      ? last.before
      : Math.max(0, (Number(item._streak) || 0) - 1);
    if (level !== 'guess' && typeof WR_GRADUATE_AT !== 'undefined' && (before + 1) >= WR_GRADUATE_AT) return 'Mastered';
    const d = REV.intervalFor(before, level);
    return d <= 0 ? 'Today' : '+' + d + 'd';
  },
  render(){
    const box = $('fc-conf');
    if (!box) return;
    if (!S.quiz || !S.quiz.qs) { box.innerHTML = ''; return; }
    const idx = S.quiz.idx;
    const q = S.quiz.qs[idx];
    const ans = S.quiz.ans[idx];
    const answered = ans !== null && ans !== undefined;
    if (!answered || S.quiz.reviewOnly) { box.innerHTML = ''; return; }
    const wasWrong = q ? !isOk(ans, q.correct) : false;
    const chosen = (S.quiz.conf && S.quiz.conf[idx]) || null;
    const opts = [
      { id: 'sure', label: 'Sure' },
      { id: 'unsure', label: 'Not sure' },
      { id: 'guess', label: 'Guessed' }
    ];
    const btns = opts.map(o => {
      const h = q ? this._hint(q, wasWrong, o.id) : '';
      return '<button type="button" class="conf-btn' + (chosen === o.id ? ' on' : '') + '" data-level="' + o.id + '" data-on-click="QUIZ.setConf(\'' + o.id + '\')">' +
        '<span>' + o.label + '</span>' +
        (h ? '<span class="conf-d">' + esc(h) + '</span>' : '') +
      '</button>';
    }).join('');
    const chosenHint = chosen && q ? this._hint(q, wasWrong, chosen) : '';
    const note = chosen && chosenHint
      ? '<div class="conf-note">' + (wasWrong ? 'Scheduled for review: ' : 'Next review: ') + '<b>' + esc(chosenHint) + '</b></div>'
      : '';
    box.innerHTML =
      '<div class="conf-prompt">' +
        '<div class="conf-q">How sure were you?</div>' +
        '<div class="conf-btns" role="group" aria-label="Confidence in this answer">' + btns + '</div>' +
        note +
      '</div>';
  }
};

QUIZ.setConf = function(level){
  if (!S.quiz || S.quiz.reviewOnly) return;
  const idx = S.quiz.idx;
  if (!S.quiz.conf) S.quiz.conf = {};
  S.quiz.conf[idx] = level;
  const q = S.quiz.qs[idx];
  const ans = S.quiz.ans[idx];
  if (!q || ans === null || ans === undefined) { CONF.render(); return; }
  const wasWrong = !isOk(ans, q.correct);
  /* Scheduling lives in REV so the same rules apply to flashcards, exams and
     any future answer surface. A guessed-correct answer is not allowed to
     take the normal long interval. */
  if (typeof REV !== 'undefined' && REV.applyConfidence) {
    REV.applyConfidence(q, level, { correct: !wasWrong });
  }
  CONF.render();
  try { if (typeof QUIZ._paintFeedback === 'function') QUIZ._paintFeedback(); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
  try { if (typeof PRACTICE_RESUME !== 'undefined') PRACTICE_RESUME.snapshot(); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
};

window.MISCONCEPTIONS = {
  list(){
    try { return (S.wr || []).filter(x => x._misconception); } catch(e){ return []; }
  },
  render(){
    const box = $('misconception-slot');
    if (!box) return;
    const items = this.list();
    if (!items.length) { box.innerHTML = ''; return; }
    box.innerHTML =
      '<section class="misconception-card">' +
        '<div class="head"><i class="ph ph-warning-circle"></i> Misconceptions to fix' +
          '<span class="count">' + items.length + '</span></div>' +
        '<p>You were <b>sure</b> of the wrong answer on these. Fixing a misconception raises your score faster than anything else \u2014 the idea is already in your head, it just needs correcting.</p>' +
        '<button type="button" class="btn btn-solid btn-blk" data-on-click="MISCONCEPTIONS.start()">' +
          '<i class="ph ph-target"></i> Review these ' + items.length + ' now' +
        '</button>' +
      '</section>';
  },
  start(){
    const items = this.list();
    if (!items.length) return;
    QUIZ.startWith(items.slice(), 'flashcard', '\u{1F3AF} Misconceptions', null);
  }
};

window.RECOVERY = {
  KEY: 'abhyas_last_active',
  DAYS: 3,

  markActive(){
    try { localStorage.setItem(this.KEY, String(Date.now())); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
  },
  _gapMs(){
    try {
      const raw = Number(localStorage.getItem(this.KEY) || 0);
      if (!raw) return 0;
      return Date.now() - raw;
    } catch(e){ return 0; }
  },
  shouldShow(){
    const gap = this._gapMs();
    return gap >= this.DAYS * 24 * 60 * 60 * 1000;
  },
  render(){
    const box = $('recovery-slot');
    if (!box) return;
    if (!this.shouldShow()) { box.innerHTML = ''; return; }
    const days = Math.round(this._gapMs() / 86400000);
    box.innerHTML =
      '<section class="recovery-card">' +
        '<div class="head"><i class="ph ph-hand-waving"></i> Welcome back</div>' +
        '<p>It\u2019s been ' + days + ' day' + (days === 1 ? '' : 's') + '. Nothing is lost \u2014 your progress and streak are safe. Let\u2019s start with 5 gentle questions from the chapters you\u2019re strongest at.</p>' +
        '<div class="bg">' +
          '<button type="button" class="btn btn-solid" data-on-click="RECOVERY.start()"><i class="ph ph-play-circle"></i> Start gently</button>' +
          '<button type="button" class="btn btn-quiet" data-on-click="RECOVERY.dismiss()">Skip for now</button>' +
        '</div>' +
      '</section>';
  },
  dismiss(){
    const box = $('recovery-slot');
    if (box) box.innerHTML = '';
  },
  async start(){
    const refs = this._strongFiles();
    if (!refs.length) { QUIZ.daily(); return; }
    toast(typeof I18N !== 'undefined' ? I18N.t('Loading 5 gentle questions…') : 'Loading 5 gentle questions…', 1500);
    const all = [];
    for (const ref of refs.slice(0, 2)) {
      try {
        const raw = await QUIZ._fetch(ref.fid, ref.key);
        all.push(...normQ(raw, ref.fid));
      } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
      if (all.length >= 15) break;
    }
    if (!all.length) { QUIZ.daily(); return; }
    QUIZ.startWith(shuf(all).slice(0, 5), 'flashcard', '\u{1F44B} Back gently', null);
    this.markActive();
  },
  _strongFiles(){
    try {
      const entries = (typeof CHAPSTATS !== 'undefined' && CHAPSTATS.entries) ? CHAPSTATS.entries() : [];
      const strongChapters = new Set(
        entries.filter(e => e.attempted >= 5 && e.accuracy >= 70).map(e => e.chapter)
      );
      if (!strongChapters.size) return [];
      const all = ChapterData.allFileRefs();
      return shuf(all.filter(r => strongChapters.has(ChapterData.chapterName(r.lv, r.ch))));
    } catch(e){ return []; }
  }
};

/* Copy the question as plain text, so a learner can paste it into a message to
   a teacher. Format: the question, a blank line, then one option per line as
   "A.option" (no space after the dot). */
window.QNCOPY = {
  text(){
    if (typeof S === 'undefined' || !S.quiz || !S.quiz.qs) return '';
    const q = S.quiz.qs[S.quiz.idx];
    if (!q) return '';
    const opts = (q.options || [])
      .map(o => String(o == null ? '' : o).replace(/^[A-Ea-e][.)]\s*/, '').trim())
      .map((o, i) => String.fromCharCode(65 + i) + '.' + o);
    return [String(q.q || '').trim(), ''].concat(opts).join('\n').trim();
  },
  async copy(){
    const txt = this.text();
    if (!txt) { toast(typeof I18N !== 'undefined' ? I18N.t('Nothing to copy yet') : 'Nothing to copy yet', 1500); return; }
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(txt);
        ok = true;
      }
    } catch (e) { ok = false; }
    if (!ok) {
      /* Older browsers, or a page not served over https. */
      try {
        const ta = document.createElement('textarea');
        ta.value = txt;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:-9999px';
        document.body.appendChild(ta);
        ta.select();
        ok = !!(document.execCommand && document.execCommand('copy'));
        document.body.removeChild(ta);
      } catch (e) { ok = false; }
    }
    toast(ok ? 'Question copied' : 'Could not copy \u2014 select the text and copy it', ok ? 1600 : 4000);
  }
};

window.READALOUD = {
  _btn: null,
  supported(){
    return typeof window.speechSynthesis !== 'undefined' &&
           typeof window.SpeechSynthesisUtterance !== 'undefined';
  },
  _text(){
    if (!S.quiz || !S.quiz.qs) return '';
    const q = S.quiz.qs[S.quiz.idx];
    if (!q) return '';
    const opts = (q.options || []).map((o, i) => String.fromCharCode(65 + i) + ': ' + o).join('. ');
    return (q.q || '') + '. ' + opts;
  },
  render(){
    const box = $('fc-tools');
    if (!box) return;
    /* Copy, Formulas, and Focus timer (in practice mode) share the compact tool strip. */
    const supported = this.supported();
    const speaking = supported && window.speechSynthesis.speaking;
    const isExam = typeof S !== 'undefined' && S.quiz && S.quiz.mode === 'exam';
    const pomoRunning = typeof POMODORO !== 'undefined' && POMODORO._running;
    const pomoText = (typeof POMODORO !== 'undefined' && (pomoRunning || POMODORO._secs !== POMODORO._durations()[POMODORO._phase]))
      ? POMODORO._fmt(POMODORO._secs)
      : 'Focus';
    box.innerHTML =
      '<button type="button" class="tts-btn" ' +
        'data-on-click="QNCOPY.copy()" aria-label="Copy this question and its options">' +
        '<i class="ph ph-copy"></i> Copy' +
      '</button>' +
      (supported
        ? '<button type="button" class="tts-btn' + (speaking ? ' speaking' : '') + '" ' +
            'data-on-click="READALOUD.toggle()" aria-label="Read this question aloud">' +
            '<i class="ph ph-speaker-high"></i> ' + (speaking ? 'Stop' : 'Read') +
          '</button>'
        : '') +
      (!isExam
        ? '<button type="button" class="tts-btn" ' +
            'data-on-click="FORMULAS.open()" title="Study reference: formulas, PDFs &amp; notes (R)" aria-label="Open study reference drawer">' +
            '<i class="ph ph-book-open-text"></i> Reference' +
          '</button>' +
          '<button type="button" class="tts-btn' + (pomoRunning ? ' is-active' : '') + '" id="fc-pomo-btn" ' +
            'data-on-click="POMODORO.togglePopover()" title="Focus timer (P)" aria-label="Toggle Pomodoro focus timer">' +
            '<i class="ph ph-timer"></i> <span id="fc-pomo-lbl">' + esc(pomoText) + '</span>' +
          '</button>'
        : '') +
      '<button type="button" class="tts-btn" id="fc-rp-btn" ' +
        'data-on-click="ROUGHPAD.toggle()" title="Rough pad (S)" aria-label="Open quick rough pad">' +
        '<i class="ph ph-pencil-line"></i> Rough pad' +
      '</button>';
  },
  toggle(){
    if (!this.supported()) return;
    if (window.speechSynthesis.speaking) { this.stop(); return; }
    const text = this._text();
    if (!text) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-IN';
      u.rate = 0.95;
      u.onend = () => READALOUD.render();
      u.onerror = () => READALOUD.render();
      window.speechSynthesis.speak(u);
      this.render();
    } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
  },
  stop(){
    if (!this.supported()) return;
    try { window.speechSynthesis.cancel(); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
    this.render();
  }
};

window.FAST_GUESS = {
  _shownAt: {},
  _durations: {},
  markShown(idx){ if (this._shownAt[idx] == null) this._shownAt[idx] = Date.now(); },
  markAnswered(idx){
    if (this._shownAt[idx] == null) return;
    this._durations[idx] = Date.now() - this._shownAt[idx];
    delete this._shownAt[idx];
  },
  reset(){ this._shownAt = {}; this._durations = {}; },
  fastWrongIndexes(quiz){
    const out = [];
    if (!quiz || !quiz.qs || !quiz.ans) return out;
    quiz.qs.forEach((q, i) => {
      const ms = this._durations[i];
      if (ms == null) return;
      const wasWrong = !isOk(quiz.ans[i], q.correct);
      if (wasWrong && ms < 10000) out.push(i);
    });
    return out;
  }
};

window.IMGZOOM = {
  open(src, alt){
    const box = $('img-fullscreen');
    const img = $('img-fullscreen-img');
    if (!box || !img) return;
    img.src = src;
    img.alt = alt || 'Question image';
    box.classList.add('show');
    document.body.style.overflow = 'hidden';
    /* Tab-trap the zoom view; Escape closes it (handled here, not shell-hooks). */
    DIALOG.open(box, { onEscape: () => IMGZOOM.close() });
  },
  close(){
    const box = $('img-fullscreen');
    if (!box) return;
    box.classList.remove('show');
    document.body.style.overflow = '';
    DIALOG.release(box);
  }
};

window.COPY_EXPL = {
  async copy(text, btn){
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      if (btn) {
        const orig = btn.innerHTML;
        btn.innerHTML = '<i class="ph ph-check"></i>';
        setTimeout(() => { btn.innerHTML = orig; }, 1200);
      }
      if (typeof toast === 'function') toast(typeof I18N !== 'undefined' ? I18N.t('Explanation copied') : 'Explanation copied');
    } catch(e){
      if (typeof toast === 'function') toast(typeof I18N !== 'undefined' ? I18N.t('Could not copy — long-press the text instead') : 'Could not copy — long-press the text instead');
    }
  }
};

window.QNOTE = {
  KEY: 'abhyas_qnotes',
  /* The question each note belongs to. Saved beside the note, under the SAME
     key, so a note pulled from Drive or exported on its own still shows the
     full question, its options and the answer. Text keeps the LaTeX the
     content published; renderMath() turns it into formulas on screen. */
  META_KEY: 'abhyas_qnote_meta',
  MAX: 500,
  META_MAX_BYTES: 600 * 1024,
  _cache: null,
  _metaCache: null,

  _load(){
    if (this._cache) return this._cache;
    try {
      const raw = localStorage.getItem(this.KEY);
      const o = raw ? JSON.parse(raw) : {};
      this._cache = (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    } catch(e){ this._cache = {}; }
    return this._cache;
  },
  _save(){
    try { localStorage.setItem(this.KEY, JSON.stringify(this._cache || {})); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
    this.noteChanged();
  },

  /* A note changed: let the Drive backup know, so the day's copy follows the
     edit instead of waiting for the next launch. */
  noteChanged(){
    try { if (typeof CLOUD_UI !== 'undefined' && CLOUD_UI.scheduleBackup) CLOUD_UI.scheduleBackup(); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
  },

  _loadMeta(){
    if (this._metaCache) return this._metaCache;
    try {
      const raw = localStorage.getItem(this.META_KEY);
      const o = raw ? JSON.parse(raw) : {};
      this._metaCache = (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
    } catch(e){ this._metaCache = {}; }
    return this._metaCache;
  },
  /* Keep the newest notes first and stay inside the size guard, so the meta
     store can never fill localStorage and take the notes down with it. */
  _pruneMeta(meta, maxBytes){
    const m = (meta && typeof meta === 'object') ? meta : {};
    const limit = Number(maxBytes) || this.META_MAX_BYTES;
    let json;
    try { json = JSON.stringify(m); } catch (e) { return {}; }
    if (json.length <= limit) return m;
    const keys = Object.keys(m).sort((a, b) => (Number(m[b] && m[b].at) || 0) - (Number(m[a] && m[a].at) || 0));
    const out = {};
    for (const k of keys) {
      out[k] = m[k];
      try { if (JSON.stringify(out).length > limit) { delete out[k]; break; } } catch (e) { /* skip */ }
    }
    return out;
  },
  _saveMeta(meta){
    const out = this._pruneMeta(meta, this.META_MAX_BYTES);
    this._metaCache = out;
    try { localStorage.setItem(this.META_KEY, JSON.stringify(out)); } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
  },

  /* The question object behind a note: the question itself when it was passed,
     otherwise the saved copy in the miss bank, saved list or flags. */
  _enrich(who){
    if (who && typeof who === 'object' && (who.q || who.question)) return who;
    try {
      if (typeof QKEY !== 'undefined' && typeof S !== 'undefined') {
        const pools = [S.wr, S.bk, S.fl];
        for (const list of pools) {
          const hit = QKEY.find(list || [], who);
          if (hit) return hit;
        }
      }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/quiz-extras.js', e); }
    return null;
  },

  meta(who){
    const k = this._keys(who);
    if (!k.primary) return null;
    const m = this._loadMeta();
    const v = m[k.primary];
    return (v && typeof v === 'object') ? v : null;
  },
  question(who){ const m = this.meta(who); return m ? String(m.q || '') : ''; },
  options(who){ const m = this.meta(who); return (m && Array.isArray(m.options)) ? m.options : []; },

  /* Record the question behind the note. Called on every save, so editing a
     note also refreshes its question copy and its time. */
  remember(who){
    const k = this._keys(who);
    if (!k.primary) return;
    const q = this._enrich(who);
    if (!q) return;
    const text = String(q.q || q.question || '').trim();
    if (!text) return;
    const m = this._loadMeta();
    const prev = (m[k.primary] && typeof m[k.primary] === 'object') ? m[k.primary] : {};
    const ids = (typeof QKEY !== 'undefined') ? QKEY.ids(q) : {};
    m[k.primary] = {
      q: text,
      options: Array.isArray(q.options) ? q.options.map(String) : (Array.isArray(prev.options) ? prev.options : []),
      correct: (q.correct !== undefined && q.correct !== null) ? q.correct : prev.correct,
      explanation: String(q.explanation || prev.explanation || ''),
      pqn: ids.pqn || q.pqn || prev.pqn || '',
      nid: (ids.nid !== undefined && ids.nid !== '') ? ids.nid : (q.nid !== undefined && q.nid !== null ? q.nid : prev.nid),
      at: Date.now()
    };
    this._saveMeta(m);
  },
  forget(who){
    const k = this._keys(who);
    if (!k.primary) return;
    const m = this._loadMeta();
    let hit = false;
    [k.primary].concat(k.legacy || []).forEach(key => { if (key && m[key] !== undefined) { delete m[key]; hit = true; } });
    if (hit) this._saveMeta(m);
  },

  /* One card for a note that carries its question: used where the chapter file
     is not on this device. The caller runs renderMath() on the box. */
  cardHtml(who){
    const m = this.meta(who);
    if (!m) return '';
    const opts = (Array.isArray(m.options) ? m.options : []).slice(0, 6).map((o, i) =>
      '<div class="eo' + (Number(m.correct) === i ? ' shc' : '') + '">' +
        String.fromCharCode(65 + i) + ') ' + esc(String(o)) +
      '</div>').join('');
    return '<div class="lib-qnote-q">' +
      (m.pqn ? '<div class="t-cap mono">QN ' + esc(String(m.pqn)) + '</div>' : '') +
      '<div class="qt">' + esc(String(m.q || '')) + '</div>' +
      (opts ? '<div style="margin-top:.4rem">' + opts + '</div>' : '') +
    '</div>';
  },

  /* Notes live under the question's permanent id ('q:<qid>'). Content that has
     no qid yet keeps the old positional-uid key. `who` is a question, a note key
     or a legacy uid string. A note found under the old uid is moved to the
     permanent id the first time it is read or written with a question that has
     one, so it stops depending on where the question sits in its set. */
  _keys(who){
    return (typeof QKEY !== 'undefined') ? QKEY.mapKeys(who) : { primary: String((who && who.uid) || who || ''), legacy: [] };
  },
  _has(k){ return !!k && Object.prototype.hasOwnProperty.call(this._load(), k); },

  /* Move a note saved under the old positional uid to the permanent id. Done on
     every question-based read, so a later clear/edit by key can never find (or
     resurrect) a stale positional copy. */
  _adopt(k){
    if (!k.primary) return;
    /* Every older key this question may have been saved under: the old public-first
       key, the other id, the positional uid. The note at the permanent key wins. */
    (k.legacy || []).forEach(l => { if (l !== k.primary && this._has(l)) this.rekey(l, k.primary); });
  },

  get(who){
    const k = this._keys(who);
    if (!k.primary) return '';
    this._adopt(k);
    const m = this._load();
    const v = this._has(k.primary) ? m[k.primary] : '';
    /* Reads normalise what was damaged on the way in, so a note saved before
       this existed heals on the next render. Nothing needs the pristine value:
       exports and sync read localStorage directly, and set() repairs before
       it stores. */
    return (typeof repairPasted === 'function') ? repairPasted(v || '') : String(v || '');
  },
  set(who, text){
    const k = this._keys(who);
    if (!k.primary) return;
    this._adopt(k);
    const m = this._load();
    const raw = (typeof repairPasted === 'function')
      ? repairPasted(text)
      : String(text == null ? '' : text);
    const t = raw.slice(0, this.MAX).trim();
    if (t) m[k.primary] = t; else delete m[k.primary];
    (k.legacy || []).forEach(l => { delete m[l]; });   // the older copies are superseded
    this._save();
    if (t) this.remember(who); else this.forget(who);
  },
  remove(who, containerId){
    this.set(who, '');
    if (containerId) this.render(containerId, who);
  },

  /* Move a note from one key to another (a question moved, or learned its qid).
     Never overwrites a note already at the destination, never loses one. */
  rekey(from, to){
    if (!from || !to || from === to) return false;
    const m = this._load();
    if (!this._has(from)) return false;
    if (!this._has(to)) m[to] = m[from];
    else if (m[to] !== m[from] && String(m[to]).indexOf(String(m[from])) === -1) {
      /* Two devices wrote a note for the same question under different keys. Keep
         both texts rather than silently dropping one. */
      m[to] = (String(m[to]) + '\n\n' + String(m[from])).slice(0, this.MAX);
    }
    delete m[from];
    this._save();
    /* the question copy moves with the note */
    const mm = this._loadMeta();
    if (mm[from]) { if (!mm[to]) mm[to] = mm[from]; delete mm[from]; this._saveMeta(mm); }
    return true;
  },

  _inputId(key){ return 'qnote-input-' + String(key).replace(/[^a-zA-Z0-9]/g, '_'); },

  render(containerId, who, opts){
    const box = document.getElementById(containerId);
    if (!box) return;
    const key = this._keys(who).primary;
    this._adopt(this._keys(who));
    box.dataset.uid = key || '';
    if (!key) { box.innerHTML = ''; return; }

    const note = this.get(who);
    const readOnly = !!(opts && opts.readOnly);
    const editing  = !!(opts && opts.editing);
    /* Handlers receive the NOTE KEY, never a position. */
    const safeUid  = escAttrJs(key);
    const safeBox  = escAttrJs(containerId);
    const inputId  = this._inputId(key);

    if (editing) {
      box.innerHTML =
        '<div class="qnote-box editing">' +
          '<div class="qnote-hd"><i class="ph ph-note"></i> Your note</div>' +
          '<textarea class="qnote-input" id="' + inputId + '" maxlength="' + this.MAX + '" ' +
            'placeholder="Write something you want to remember about this question\u2026">' +
            esc(note) +
          '</textarea>' +
          '<div class="qnote-actions">' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="QNOTE.cancel(\'' + safeBox + '\')">Cancel</button>' +
            '<button type="button" class="btn btn-sm btn-solid" data-on-click="QNOTE.commit(\'' + safeUid + '\',\'' + safeBox + '\')">Save note</button>' +
          '</div>' +
        '</div>';
      setTimeout(() => { const t = document.getElementById(inputId); if (t) { t.focus(); t.selectionStart = t.value.length; } }, 30);
      return;
    }

    if (note) {
      box.innerHTML =
        '<div class="qnote-box">' +
          '<div class="qnote-hd">' +
            '<i class="ph ph-note"></i> Your note' +
            (readOnly ? '' :
              '<button type="button" class="qnote-act" data-on-click="QNOTE.edit(\'' + safeUid + '\',\'' + safeBox + '\')" aria-label="Edit your note"><i class="ph ph-pencil-simple"></i></button>' +
              '<button type="button" class="qnote-act danger" data-on-click="QNOTE.remove(\'' + safeUid + '\',\'' + safeBox + '\')" aria-label="Delete your note"><i class="ph ph-trash"></i></button>') +
          '</div>' +
          '<div class="qnote-text">' + esc(note) + '</div>' +
        '</div>';
      /* The note is written after any surrounding renderMath() call has
         already run (the flashcard renders fc-wrap first), so it renders its
         own box rather than relying on the caller's order. */
      renderMath(box);
      return;
    }

    if (readOnly) { box.innerHTML = ''; return; }

    box.innerHTML =
      '<button type="button" class="qnote-add" data-on-click="QNOTE.edit(\'' + safeUid + '\',\'' + safeBox + '\')">' +
        '<i class="ph ph-plus"></i> Add a personal note' +
      '</button>';
  },

  /* The buttons carry the note key, so edit/commit/remove act on exactly the
     question that was on screen even if the list re-sorts underneath. */
  edit(key, containerId){ this.render(containerId, key, { editing: true }); },
  cancel(containerId){
    const box = document.getElementById(containerId);
    const key = box && box.dataset ? box.dataset.uid : '';
    this.render(containerId, key);
  },
  commit(key, containerId){
    const ta = document.getElementById(this._inputId(key));
    const txt = ta ? ta.value : '';
    this.set(key, txt);
    toast(this.get(key) ? 'Note saved' : 'Note cleared');
    this.render(containerId, key);
  }
};

window.QHIST = {
  _cache: null,
  /* One record per question, found by its ids in priority order (non-public id,
     public number, then position only for answers recorded without any id), so
     history follows a question through a re-export and never leaks to another
     question that happens to take its old position. */
  _index(){
    if (this._cache) return this._cache;
    const ix = QKEY.makeIndex(), recs = Object.create(null);
    const raw = S.prog && S.prog.sessions;                 // one read: the history can be large
    const sessions = Array.isArray(raw) ? raw : [];
    for (let i = 0; i < sessions.length; i++){
      const qres = sessions[i] && sessions[i].qres;
      if (!Array.isArray(qres)) continue;
      for (let j = 0; j < qres.length; j++){
        const r = qres[j];
        if (!r) continue;
        const c = ix.add(r);
        if (!c) continue;
        const rec = recs[c] || (recs[c] = { seen: 0, correct: 0 });
        rec.seen++;
        if (r.ok) rec.correct++;
      }
    }
    this._cache = { ix, recs };
    return this._cache;
  },
  /* `who` is a question or record (preferred) or a bare id string. */
  forUid(who){ const m = this._index(), c = m.ix.find(who); return c ? (m.recs[c] || null) : null; },
  render(containerId, uid){
    const box = document.getElementById(containerId);
    if (!box) return;
    if (!uid){ box.innerHTML = ''; return; }
    const r = this.forUid(uid);
    if (!r || r.seen < 2){ box.innerHTML = ''; return; }
    const pct = Math.round((r.correct / r.seen) * 100);
    const cls = pct >= 70 ? 'ok' : pct >= 40 ? 'mid' : 'low';
    box.innerHTML =
      '<div class="qhist-line">' +
        '<i class="ph ph-clock-counter-clockwise"></i> ' +
        'Seen ' + r.seen + '\u00d7 \u00b7 ' + r.correct + ' correct ' +
        '<b class="' + cls + '">(' + pct + '%)</b>' +
      '</div>';
  }
};

function rpT(s){ return typeof I18N !== 'undefined' ? I18N.t(s) : s; }

window.ROUGHPAD = {
  _box: null,
  _tab: 'sketch',
  _tool: 'pen',
  _strokes: [],
  _notes: '',
  _curStroke: null,
  _drawing: false,
  _qIdx: null,
  _qCollapsed: false,

  isOpen(){
    return !!(this._box && !this._box.hidden);
  },
  toggle(){
    if (this.isOpen()) this.close();
    else this.open();
  },
  reset(){
    this.close();
    this._strokes = [];
    this._notes = '';
    this._curStroke = null;
    this._drawing = false;
    this._qIdx = null;
    this._qCollapsed = false;
    const ta = document.getElementById('rp-notes');
    if (ta) ta.value = '';
    this._renderQuestion();
    this._redraw();
  },
  _ensureBox(){
    if (this._box) return this._box;
    const bg = document.createElement('div');
    bg.id = 'roughpad-drawer';
    bg.className = 'fd-bg';
    bg.hidden = true;
    bg.setAttribute('role', 'dialog');
    bg.setAttribute('aria-modal', 'true');
    bg.setAttribute('aria-label', rpT('Rough pad'));
    bg.innerHTML =
      '<div class="fd-sheet rp-sheet" data-on-click="event.stopPropagation()">' +
        '<div class="fd-hd">' +
          '<div class="fd-title-wrap"><i class="ph ph-pencil-line"></i><h3>' + esc(rpT('Rough pad')) + '</h3></div>' +
          '<button type="button" class="mcl" data-on-click="ROUGHPAD.close()" aria-label="Close"><i class="ph ph-x"></i></button>' +
        '</div>' +
        '<section class="rp-q-card" id="rp-q-card" hidden aria-label="' + esc(rpT('Current question')) + '"></section>' +
        '<div class="rp-tabs" role="tablist">' +
          '<button type="button" class="rp-tab is-active" id="rp-tab-sketch" data-rp-tab="sketch" data-on-click="ROUGHPAD.setTab(\'sketch\')"><i class="ph ph-scribble-loop"></i> ' + esc(rpT('Sketch')) + '</button>' +
          '<button type="button" class="rp-tab" id="rp-tab-notes" data-rp-tab="notes" data-on-click="ROUGHPAD.setTab(\'notes\')"><i class="ph ph-note-pencil"></i> ' + esc(rpT('Scratch notes')) + '</button>' +
        '</div>' +
        '<div class="rp-pane" id="rp-pane-sketch">' +
          '<div class="rp-toolbar">' +
            '<div class="rp-tool-group" role="group" aria-label="Drawing tool">' +
              '<button type="button" class="btn btn-sm btn-solid" id="rp-tool-pen" data-on-click="ROUGHPAD.setTool(\'pen\')"><i class="ph ph-pen"></i> ' + esc(rpT('Pen')) + '</button>' +
              '<button type="button" class="btn btn-sm btn-quiet" id="rp-tool-eraser" data-on-click="ROUGHPAD.setTool(\'eraser\')"><i class="ph ph-eraser"></i> ' + esc(rpT('Eraser')) + '</button>' +
            '</div>' +
            '<div class="rp-tool-group">' +
              '<button type="button" class="btn btn-sm btn-quiet" id="rp-undo" data-on-click="ROUGHPAD.undo()"><i class="ph ph-arrow-counter-clockwise"></i> ' + esc(rpT('Undo')) + '</button>' +
              '<button type="button" class="btn btn-sm btn-quiet" id="rp-clear" data-on-click="ROUGHPAD.clear()"><i class="ph ph-trash"></i> ' + esc(rpT('Clear')) + '</button>' +
            '</div>' +
          '</div>' +
          '<div class="rp-canvas-wrap">' +
            '<canvas id="rp-canvas" class="rp-canvas" aria-label="' + esc(rpT('Sketch')) + '"></canvas>' +
          '</div>' +
        '</div>' +
        '<div class="rp-pane" id="rp-pane-notes" hidden>' +
          '<textarea id="rp-notes" class="rp-notes-input" placeholder="Quick steps, equations, constants\u2026"></textarea>' +
          '<div class="rp-notes-foot">' +
            '<span class="t-cap">Session scratchpad \u2014 clears when you start a new quiz.</span>' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="ROUGHPAD.clearNotes()"><i class="ph ph-trash"></i> ' + esc(rpT('Clear')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    bg.addEventListener('click', e => { if (e.target === bg) this.close(); });
    document.body.appendChild(bg);
    this._box = bg;
    this._bindCanvas();
    const ta = bg.querySelector('#rp-notes');
    if (ta) {
      ta.value = this._notes || '';
      ta.addEventListener('input', () => { this._notes = ta.value; });
    }
    return bg;
  },
  _visibleIndices(){
    if (typeof S === 'undefined' || !S.quiz || !Array.isArray(S.quiz.qs) || !S.quiz.qs.length) return [];
    if (S.quiz.mode === 'exam') {
      if (typeof QUIZ !== 'undefined' && typeof QUIZ._sectionEligibleIndices === 'function') {
        const eligible = QUIZ._sectionEligibleIndices();
        if (eligible.length) return eligible;
      }
      const vis = Array.from(document.querySelectorAll('#ex-qs .eqc:not([hidden])'))
        .map(el => parseInt(String(el.id || '').replace('eqc-', ''), 10))
        .filter(n => Number.isFinite(n) && n >= 0 && n < S.quiz.qs.length);
      if (vis.length) return vis;
    }
    return S.quiz.qs.map((_, i) => i);
  },
  _resolveQuestionIdx(){
    if (typeof S === 'undefined' || !S.quiz || !S.quiz.active || !Array.isArray(S.quiz.qs) || !S.quiz.qs.length) return -1;
    const maxIdx = S.quiz.qs.length - 1;
    if (S.quiz.mode !== 'exam') {
      return Math.max(0, Math.min(maxIdx, Number(S.quiz.idx) || 0));
    }
    const idx = Number(S.quiz.idx);
    if (Number.isFinite(idx) && idx >= 0 && idx <= maxIdx) {
      const card = document.getElementById('eqc-' + idx);
      if (card && !card.hidden) {
        const r = card.getBoundingClientRect();
        if (r.height === 0 && r.bottom === 0) return idx;
        if (r.bottom > 110 && r.top < (window.innerHeight || 800) - 40) return idx;
      } else if (!document.getElementById('ex-qs') || !document.querySelector('#ex-qs .eqc')) {
        return idx;
      }
    }
    if (typeof QUIZ !== 'undefined' && typeof QUIZ._exCurrent === 'function') {
      const cur = Number(QUIZ._exCurrent());
      if (Number.isFinite(cur)) return Math.max(0, Math.min(maxIdx, cur));
    }
    return Math.max(0, Math.min(maxIdx, Number(S.quiz.idx) || 0));
  },
  syncQuestion(explicitIdx){
    if (typeof S === 'undefined' || !S.quiz || !S.quiz.active || !Array.isArray(S.quiz.qs) || !S.quiz.qs.length) {
      this._qIdx = null;
      this._renderQuestion();
      return;
    }
    const maxIdx = S.quiz.qs.length - 1;
    if (explicitIdx !== undefined && explicitIdx !== null && Number.isFinite(Number(explicitIdx))) {
      this._qIdx = Math.max(0, Math.min(maxIdx, Number(explicitIdx)));
    } else {
      this._qIdx = this._resolveQuestionIdx();
    }
    this._renderQuestion();
  },
  toggleQuestion(){
    this._qCollapsed = !this._qCollapsed;
    this._renderQuestion();
    if (this.isOpen() && this._tab === 'sketch') {
      requestAnimationFrame(() => { this._resizeCanvas(); this._redraw(); });
    }
  },
  stepQuestion(delta){
    if (typeof S === 'undefined' || !S.quiz || !S.quiz.active || !Array.isArray(S.quiz.qs) || !S.quiz.qs.length) return;
    const step = delta > 0 ? 1 : -1;
    if (S.quiz.mode !== 'exam') {
      if (typeof QUIZ !== 'undefined' && typeof QUIZ.fcNav === 'function') QUIZ.fcNav(step);
      return;
    }
    const vis = this._visibleIndices();
    if (!vis.length) return;
    const cur = (this._qIdx != null && vis.indexOf(this._qIdx) !== -1) ? this._qIdx : this._resolveQuestionIdx();
    let pos = vis.indexOf(cur);
    if (pos === -1) pos = 0;
    const nextPos = Math.max(0, Math.min(vis.length - 1, pos + step));
    const target = vis[nextPos];
    this._qIdx = target;
    S.quiz.idx = target;
    const el = document.getElementById('eqc-' + target);
    if (el && !el.hidden && el.scrollIntoView) {
      try { el.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (_) {}
    }
    this._renderQuestion();
    if (this.isOpen() && this._tab === 'sketch') {
      requestAnimationFrame(() => { this._resizeCanvas(); this._redraw(); });
    }
  },
  pickOption(qi, oi){
    if (typeof S === 'undefined' || !S.quiz || !S.quiz.active || S.quiz.mode !== 'exam' || S.quiz.reviewOnly) return;
    if (typeof QUIZ !== 'undefined' && typeof QUIZ.exAnswer === 'function') {
      QUIZ.exAnswer(qi, oi);
    }
  },
  _renderQuestion(){
    const card = document.getElementById('rp-q-card');
    if (!card) return;
    if (typeof S === 'undefined' || !S.quiz || !S.quiz.active || !Array.isArray(S.quiz.qs) || !S.quiz.qs.length) {
      card.hidden = true;
      card.innerHTML = '';
      return;
    }
    const maxIdx = S.quiz.qs.length - 1;
    let qi = (this._qIdx != null && Number.isFinite(this._qIdx)) ? this._qIdx : this._resolveQuestionIdx();
    if (qi < 0 || qi > maxIdx) qi = this._resolveQuestionIdx();
    if (qi < 0 || !S.quiz.qs[qi]) {
      card.hidden = true;
      card.innerHTML = '';
      return;
    }
    this._qIdx = qi;
    const q = S.quiz.qs[qi];
    const total = S.quiz.qs.length;
    const vis = this._visibleIndices();
    const visPos = vis.indexOf(qi);
    const hasPrev = visPos > 0;
    const hasNext = visPos !== -1 && visPos < vis.length - 1;
    const savedAns = Array.isArray(S.quiz.ans) ? S.quiz.ans[qi] : null;
    const hasAns = savedAns !== null && savedAns !== undefined;
    const interactiveExam = S.quiz.mode === 'exam' && !S.quiz.reviewOnly;
    const optsHtml = Array.isArray(q.options) && q.options.length
      ? '<div class="rp-q-opts">' + q.options.map((opt, oi) => {
          const sel = hasAns && savedAns === oi;
          const letter = String.fromCharCode(65 + oi);
          const cleanOpt = String(opt == null ? '' : opt).replace(/^[A-Ea-e][.)]\s*/, '');
          if (interactiveExam) {
            return '<button type="button" class="rp-q-opt' + (sel ? ' is-selected' : '') + '" data-on-click="ROUGHPAD.pickOption(' + qi + ',' + oi + ')" aria-pressed="' + sel + '">' +
              '<span class="rp-q-opt-k">' + letter + '</span>' +
              '<span class="rp-q-opt-v">' + esc(cleanOpt) + '</span>' +
            '</button>';
          }
          return '<div class="rp-q-opt is-readonly' + (sel ? ' is-selected' : '') + '">' +
            '<span class="rp-q-opt-k">' + letter + '</span>' +
            '<span class="rp-q-opt-v">' + esc(cleanOpt) + '</span>' +
          '</div>';
        }).join('') + '</div>'
      : '';
    const imgHtml = (typeof qImgHtml === 'function') ? qImgHtml(q) : '';
    const chapText = q.ch ? String(q.ch) : '';
    card.hidden = false;
    card.classList.toggle('is-collapsed', !!this._qCollapsed);
    card.innerHTML =
      '<div class="rp-q-head">' +
        '<div class="rp-q-meta">' +
          '<span class="rp-q-num mono">Q' + (qi + 1) + '/' + total + '</span>' +
          (hasAns ? '<span class="rp-q-picked">' + esc(rpT('Selected')) + ': ' + String.fromCharCode(65 + savedAns) + '</span>' : '') +
          (chapText ? '<span class="rp-q-ch">' + esc(chapText) + '</span>' : '') +
        '</div>' +
        '<div class="rp-q-ctrls">' +
          '<button type="button" class="rp-q-nav-btn" data-on-click="ROUGHPAD.stepQuestion(-1)"' + (hasPrev ? '' : ' disabled') + ' aria-label="' + esc(rpT('Previous question')) + '" title="' + esc(rpT('Previous question')) + '"><i class="ph ph-caret-left"></i></button>' +
          '<button type="button" class="rp-q-nav-btn" data-on-click="ROUGHPAD.stepQuestion(1)"' + (hasNext ? '' : ' disabled') + ' aria-label="' + esc(rpT('Next question')) + '" title="' + esc(rpT('Next question')) + '"><i class="ph ph-caret-right"></i></button>' +
          '<button type="button" class="rp-q-toggle" data-on-click="ROUGHPAD.toggleQuestion()" aria-expanded="' + (!this._qCollapsed) + '">' +
            esc(rpT(this._qCollapsed ? 'Show' : 'Hide')) + ' <i class="ph ph-caret-' + (this._qCollapsed ? 'down' : 'up') + '"></i>' +
          '</button>' +
        '</div>' +
      '</div>' +
      '<div class="rp-q-body"' + (this._qCollapsed ? ' hidden' : '') + '>' +
        '<div class="rp-q-stem">' + esc(q.q || '') + '</div>' +
        imgHtml +
        optsHtml +
      '</div>';
    if (typeof renderMath === 'function') renderMath(card);
    if (typeof wireQImgRetries === 'function') wireQImgRetries(card);
  },
  open(){
    const bg = this._ensureBox();
    bg.hidden = false;
    this.syncQuestion();
    requestAnimationFrame(() => {
      bg.classList.add('show');
      this._resizeCanvas();
      this._redraw();
    });
    if (typeof DIALOG !== 'undefined') DIALOG.open(bg, { onEscape: () => ROUGHPAD.close() });
    if (this._tab === 'notes') {
      const ta = document.getElementById('rp-notes');
      if (ta) setTimeout(() => ta.focus(), 50);
    }
  },
  close(){
    if (!this._box || this._box.hidden) return;
    this._box.classList.remove('show');
    this._box.hidden = true;
    if (typeof DIALOG !== 'undefined') DIALOG.release(this._box);
  },
  setTab(tab){
    if (tab !== 'sketch' && tab !== 'notes') return;
    this._tab = tab;
    const skBtn = document.getElementById('rp-tab-sketch');
    const ntBtn = document.getElementById('rp-tab-notes');
    const skPane = document.getElementById('rp-pane-sketch');
    const ntPane = document.getElementById('rp-pane-notes');
    if (skBtn) skBtn.classList.toggle('is-active', tab === 'sketch');
    if (ntBtn) ntBtn.classList.toggle('is-active', tab === 'notes');
    if (skPane) skPane.hidden = (tab !== 'sketch');
    if (ntPane) ntPane.hidden = (tab !== 'notes');
    if (tab === 'sketch') requestAnimationFrame(() => { this._resizeCanvas(); this._redraw(); });
    else { const ta = document.getElementById('rp-notes'); if (ta) setTimeout(() => ta.focus(), 40); }
  },
  setTool(tool){
    this._tool = (tool === 'eraser') ? 'eraser' : 'pen';
    const pen = document.getElementById('rp-tool-pen');
    const ers = document.getElementById('rp-tool-eraser');
    if (pen) { pen.classList.toggle('btn-solid', this._tool === 'pen'); pen.classList.toggle('btn-quiet', this._tool !== 'pen'); }
    if (ers) { ers.classList.toggle('btn-solid', this._tool === 'eraser'); ers.classList.toggle('btn-quiet', this._tool !== 'eraser'); }
  },
  undo(){
    if (!this._strokes.length) return;
    this._strokes.pop();
    this._redraw();
  },
  clear(){
    this._strokes = [];
    this._redraw();
    if (typeof toast === 'function') toast(rpT('Rough pad cleared'), 1400);
  },
  clearNotes(){
    this._notes = '';
    const ta = document.getElementById('rp-notes');
    if (ta) { ta.value = ''; ta.focus(); }
  },
  _resizeCanvas(){
    const c = document.getElementById('rp-canvas');
    if (!c || !c.parentElement) return;
    const rect = c.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(240, Math.round(rect.width));
    const h = Math.max(240, Math.round(rect.height));
    if (c.width !== w * dpr || c.height !== h * dpr) {
      c.width = w * dpr;
      c.height = h * dpr;
      c.style.width = w + 'px';
      c.style.height = h + 'px';
    }
  },
  _bindCanvas(){
    const c = document.getElementById('rp-canvas');
    if (!c || c._rpBound) return;
    c._rpBound = true;
    const pt = e => {
      const r = c.getBoundingClientRect();
      return [
        Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width))),
        Math.max(0, Math.min(1, (e.clientY - r.top) / Math.max(1, r.height)))
      ];
    };
    c.addEventListener('pointerdown', e => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      this._resizeCanvas();
      this._drawing = true;
      try { c.setPointerCapture && c.setPointerCapture(e.pointerId); } catch (_) {}
      this._curStroke = { tool: this._tool, pts: [pt(e)] };
      this._strokes.push(this._curStroke);
      this._redraw();
    });
    c.addEventListener('pointermove', e => {
      if (!this._drawing || !this._curStroke) return;
      this._curStroke.pts.push(pt(e));
      this._redraw();
    });
    const finish = () => {
      this._drawing = false;
      this._curStroke = null;
    };
    c.addEventListener('pointerup', finish);
    c.addEventListener('pointercancel', finish);
    window.addEventListener('resize', () => { if (this.isOpen() && this._tab === 'sketch') { this._resizeCanvas(); this._redraw(); } });
  },
  _redraw(){
    const c = document.getElementById('rp-canvas');
    if (!c) return;
    if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) return;
    let ctx;
    try { ctx = c.getContext && c.getContext('2d'); } catch (_) { ctx = null; }
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = c.width, h = c.height;
    ctx.clearRect(0, 0, w, h);
    const styles = getComputedStyle(document.documentElement);
    const ink = (styles.getPropertyValue('--ink') || '#18181b').trim();
    const bg = (styles.getPropertyValue('--surface') || '#ffffff').trim();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of this._strokes) {
      const pts = s.pts || [];
      if (!pts.length) continue;
      ctx.beginPath();
      ctx.strokeStyle = (s.tool === 'eraser') ? bg : ink;
      ctx.lineWidth = (s.tool === 'eraser' ? 16 : 2.4) * dpr;
      ctx.moveTo(pts[0][0] * w, pts[0][1] * h);
      if (pts.length === 1) {
        ctx.lineTo(pts[0][0] * w + 0.1, pts[0][1] * h + 0.1);
      } else {
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0] * w, pts[i][1] * h);
      }
      ctx.stroke();
    }
  }
};