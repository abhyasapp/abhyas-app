// js/features/chapter-nav.js — chapter grid, mastery, verdicts, heatmap.

// i18n.js loads before this file (both defer), so I18N exists by the time
// anything here renders. Guard anyway: a missing dictionary must degrade to
// English, never blank the chapter grid.
const T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

window.MASTERY = {
  _fids(lv, ch){ 
    try { return ChapterData.chapterFileRefs(lv, ch).map(r => r.fid); } catch(e){ return []; }
  },
  chapter(lv, ch){
    return chapterMastery({ fids: this._fids(lv, ch), fcount: S.fcount, cov: S.cov, wr: S.wr });
  },
  filteredChapters(){
    const out = [];
    if (typeof SPRINT_LEVELS === 'undefined') return out;
    SPRINT_LEVELS.forEach(lv => {
      try { 
        Object.keys(ChapterData.chapters(lv)).forEach(ch => { 
          if (ChapterData.chapterFileRefs(lv, ch).length) out.push({ lv, ch }); 
        }); 
      } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
    });
    return out;
  },
  summary(){
    const list = this.filteredChapters();
    let done = 0;
    list.forEach(c => { if (this.chapter(c.lv, c.ch).state === 'complete') done++; });
    return { done, total: list.length };
  }
};

window.CH_GRID = {
  lv: '',
  mf: 'all',            // mastery filter: all | not-started | practising | strong
  qf: '',               // quick filter: '' | missed | streak
  q: '',                // chapter-name search
  LEVELS: (typeof LEVELS !== 'undefined' ? LEVELS : ['level7', 'level5', 'gk', 'iq']).map(lv => [lv, (typeof LEVEL_LABELS !== 'undefined' ? LEVEL_LABELS[lv] : null) || lv]),
  MFILTERS: ['all', 'not-started', 'practising', 'strong'],
  STATE_TAG: { 'not-started': '', practising: 'tw', strong: 'tg' },
  /* What a student does next differs by state, so the copy teaches rather than
     scores: nothing here says "weak", "behind" or "failed". */
  EMPTY_COPY: {
    'not-started': 'Every chapter here is untouched. Pick one and start — your first answer moves it to Practising.',
    'practising': 'Nothing here yet. Work through a chapter and it joins this list.',
    'strong': 'No strong chapters yet. Answer 85% or more of a chapter with nothing left in your wrong bank and it lands here.'
  },

  // One of the three student-facing states. `chapterMastery` can also report
  // 'unknown' when question counts have not downloaded yet; an answer attempt
  // is proof enough on its own, so that stays "Practising" rather than
  // vanishing into an unknown bucket.
  _state(mst){
    if (!mst) return null;
    if (mst.state === 'complete') return 'strong';
    return (mst.attempted || 0) > 0 ? 'practising' : 'not-started';
  },

  _stateLabel(state){
    if (state === 'strong') return T('Strong');
    if (state === 'practising') return T('Practising');
    return T('Not started');
  },

  _stats(refs){
    if (!Array.isArray(refs)) return { seen: 0, total: 0, complete: false };
    let seen = 0, total = 0, known = 0;
    refs.forEach(r => {
      const c = S.cov && S.cov[r.fid];
      if (c && c.p) for (let i = 0; i < c.p.length; i++) if (c.p[i] !== '0') seen++;
      const n = S.fcount && S.fcount[r.fid];
      if (n != null) { total += n; known++; }
    });
    // A removed question can leave an old coverage bit behind. Never report
    // more seen than the set now contains.
    if (total > 0) seen = Math.min(seen, total);
    return { seen: seen, total: total, complete: refs.length > 0 && known === refs.length };
  },

  _dayKey(ts){
    const d = new Date(Number(ts) || 0);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  },

  _chapterStreak(lv, ch, refs){
    const sessions = (typeof S !== 'undefined' && S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
    if (!sessions.length) return 0;
    const fids = new Set((Array.isArray(refs) ? refs : []).map(r => r && r.fid).filter(Boolean));
    const days = new Set();
    const wantLv = String(lv || '');
    const wantCh = String(ch || '');
    for (const s of sessions) {
      if (!s) continue;
      const ts = s.at || s.ts;
      if (!ts) continue;
      const hit = (s.lv === wantLv && String(s.ch || '') === wantCh) ||
        (s.fid && fids.has(s.fid)) ||
        (Array.isArray(s.fileIds) && s.fileIds.some(fid => fids.has(fid))) ||
        (Array.isArray(s.qres) && s.qres.some(qr => qr && fids.has(qr.fid)));
      if (!hit) continue;
      const k = this._dayKey(ts);
      if (k) days.add(k);
    }
    if (!days.size) return 0;
    const cur = new Date();
    cur.setHours(0, 0, 0, 0);
    let key = this._dayKey(cur.getTime());
    if (!days.has(key)) {
      cur.setDate(cur.getDate() - 1);
      key = this._dayKey(cur.getTime());
      if (!days.has(key)) return 0;
    }
    let streak = 0;
    while (days.has(this._dayKey(cur.getTime()))) {
      streak++;
      cur.setDate(cur.getDate() - 1);
    }
    return streak;
  },

  _last(){
    return ((S.prog && S.prog.sessions) || []).find(x => x && x.fid && x.lv && x.ch) || null;
  },

  _ref(fid){
    try { return chapterRef(fid); } catch(e){ return null; }
  },

  render(){
    const box = $('chgrid');
    if (!box || typeof ChapterData === 'undefined') return;
    const keepSearch = document.activeElement && document.activeElement.id === 'chg-q';
    const caret = keepSearch ? document.activeElement.selectionStart : null;
    
    try {
      const last = this._last();
      if (!this.lv) this.lv = (last && last.lv) || 'level7';

      let html = '';
      const lastRef = last ? this._ref(last.fid) : null;
      if (lastRef) {
        const st = this._stats([lastRef]);
        html += '<div class="card" style="border-color:var(--accent-line);background:var(--accent-soft)">' +
          '<div class="t-cap" style="color:var(--accent);font-weight:700">Continue</div>' +
          '<div class="t-t3" style="margin:2px 0 var(--sp-2)">' + esc(ChapterData.chapterName(lastRef.lv, lastRef.ch)) + ': ' + esc(prettySub(lastRef.subtopic)) + '</div>' +
          '<div class="t-foot mb3">' + (st.total ? st.seen + ' of ' + st.total + ' seen' : st.seen + ' seen') + '</div>' +
          '<div class="bg"><button class="btn btn-solid" type="button" data-on-click="CH_GRID.startFid(\'' + lastRef.fid + '\',\'flashcard\')">Practise</button>' +
          '<button class="btn btn-quiet" type="button" data-on-click="CH_GRID.startFid(\'' + lastRef.fid + '\',\'exam\')">Timed test</button></div></div>';
      }

      const tabs = this.LEVELS.map(l =>
        '<button type="button" class="' + (l[0] === this.lv ? 'active' : '') + '" aria-pressed="' + (l[0] === this.lv ? 'true' : 'false') + '" data-on-click="CH_GRID.setLevel(\'' + l[0] + '\')">' + esc(l[1]) + '</button>').join('');
      
      let chs = {};
      try { chs = ChapterData.chapters(this.lv) || {}; } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
      
      requestAnimationFrame(() => {
        const items = Object.keys(chs).map(ch => {
          const refs = (() => { try { return ChapterData.chapterFileRefs(this.lv, ch); } catch(e){ return []; } })();
          const has = refs.length > 0;
          const st = this._stats(refs);
          const pct = (st.complete && st.total) ? Math.min(100, Math.round(st.seen / st.total * 100)) : null;
          const missed = (typeof WRONGBY !== 'undefined') ? WRONGBY.countForChapter(this.lv, ch) : 0;
          const streak = has ? this._chapterStreak(this.lv, ch, refs) : 0;
          const mst = has ? MASTERY.chapter(this.lv, ch) : null;
          const done = !!mst && mst.state === 'complete';
          const gate = (mst && mst.state === 'in-progress' && mst.needs && mst.needs.length) ? mst.needs[0] : '';
          return { ch: ch, refs: refs, has: has, st: st, pct: pct, missed: missed, streak: streak,
                   mst: mst, done: done, gate: gate, state: this._state(mst) };
        });

        // Counts cover only chapters you can act on: one with no downloaded
        // sets has no state to show, so it appears under All and nowhere else.
        const counts = { 'not-started': 0, practising: 0, strong: 0 };
        let missedTotal = 0, streakTotal = 0;
        items.forEach(it => {
          if (it.has && counts[it.state] != null) counts[it.state]++;
          if (it.has && it.missed > 0) missedTotal++;
          if (it.has && it.streak >= 1) streakTotal++;
        });
        let shown = items.filter(it => this.mf === 'all' ? true : (it.has && it.state === this.mf));
        if (this.qf === 'missed') shown = shown.filter(it => it.has && it.missed > 0);
        else if (this.qf === 'streak') shown = shown.filter(it => it.has && it.streak >= 1);
        const needle = String(this.q || '').trim().toLowerCase();
        const searched = shown.filter(it => !needle || String(chs[it.ch] || '').toLowerCase().indexOf(needle) !== -1);

        const filterRow = '<div class="chg-mfilter" role="group" aria-label="' + esc(T('Filter chapters by mastery')) + '">' +
          this.MFILTERS.map(id => {
            const n = id === 'all' ? items.length : counts[id];
            return '<button type="button" class="chg-mf' + (id === this.mf ? ' active' : '') + '"' +
              (id === this.mf ? ' aria-current="true"' : '') +
              ' data-on-click="CH_GRID.setFilter(\'' + id + '\')">' +
              esc(id === 'all' ? T('All') : this._stateLabel(id)) +
              '<span class="n">' + n + '</span></button>';
          }).join('') + '</div>';

        const quickRow = '<div class="chg-qfilter" role="group" aria-label="' + esc(T('Quick filters')) + '">' +
          '<button type="button" class="chg-qf' + (this.qf === 'missed' ? ' active' : '') + '" aria-pressed="' + (this.qf === 'missed') + '" data-on-click="CH_GRID.toggleQuickFilter(\'missed\')">' +
            '<i class="ph ph-target" aria-hidden="true"></i> ' + esc(T('Has missed')) + '<span class="n">' + missedTotal + '</span></button>' +
          '<button type="button" class="chg-qf' + (this.qf === 'streak' ? ' active' : '') + '" aria-pressed="' + (this.qf === 'streak') + '" data-on-click="CH_GRID.toggleQuickFilter(\'streak\')">' +
            '<i class="ph ph-flame" aria-hidden="true"></i> ' + esc(T('On streak')) + '<span class="n">' + streakTotal + '</span></button>' +
        '</div>';

        const cards = searched.map(it => {
          if (!it.has) {
            return '<button type="button" class="chg-card" disabled>' +
              '<span class="chg-name">' + esc(chs[it.ch]) + '</span>' +
              '<span class="chg-meta">' + esc(T('Coming soon')) + '</span></button>';
          }
          const meta = (it.done ? Math.round(it.mst.accuracy * 100) + '% accuracy \u00b7 '
                        : (it.pct !== null ? it.pct + '% seen \u00b7 ' : (it.st.seen ? it.st.seen + ' seen \u00b7 ' : ''))) +
              it.refs.length + (it.refs.length === 1 ? ' set' : ' sets') +
              (it.streak >= 1 ? ' \u00b7 ' + it.streak + 'd streak' : '') +
              (it.missed ? ' \u00b7 ' + it.missed + ' missed' : '') + (it.gate ? ' \u00b7 ' + it.gate : '');
          // The missed chip used to float over the card and could collide with
          // the title; both chips now share a row with the title below them.
          const chips = '<span class="chg-top">' +
            '<span class="ctag chg-state ' + this.STATE_TAG[it.state] + '">' + esc(this._stateLabel(it.state)) + '</span>' +
            (it.missed ? '<span class="ctag tr">' + it.missed + ' missed</span>' : '') + '</span>';
          return '<button type="button" class="chg-card" data-on-click="CH_GRID.open(\'' + this.lv + '\',\'' + it.ch + '\')">' +
            chips +
            '<span class="chg-name">' + esc(chs[it.ch]) + '</span>' +
            '<span class="pb" style="display:block"><span class="pb-f" style="display:block;width:' + (it.pct === null ? 0 : it.pct) + '%"></span></span>' +
            '<span class="chg-meta">' + esc(meta) + '</span></button>';
        }).join('');

        const empty = cards ? '' : (needle
          ? '<div class="chg-empty"><p>' + esc(T('No chapters match your search.')) + '</p>' +
            '<button type="button" class="btn btn-quiet" data-on-click="CH_GRID.setQuery(\'\')">' + esc(T('Clear search')) + '</button></div>'
          : this.qf
            ? '<div class="chg-empty"><p>' + esc(this.qf === 'missed' ? T('No chapters with missed questions here.') : T('No active chapter streaks here yet — practise a set to start one.')) + '</p>' +
              '<button type="button" class="btn btn-quiet" data-on-click="CH_GRID.toggleQuickFilter(\'' + this.qf + '\')">' + esc(T('Show all chapters')) + '</button></div>'
            : '<div class="chg-empty"><p>' + esc(this.EMPTY_COPY[this.mf] || T('No chapters in this list yet.')) + '</p>' +
              '<button type="button" class="btn btn-quiet" data-on-click="CH_GRID.setFilter(\'all\')">' + esc(T('Show all chapters')) + '</button></div>');

        box.innerHTML = html +
          '<div class="chg-search"><i class="ph ph-magnifying-glass"></i><input class="input" type="search" id="chg-q" value="' + esc(this.q) + '" placeholder="' + esc(T('Search chapters')) + '" aria-label="' + esc(T('Search chapters')) + '" data-on-input="CH_GRID.setQuery(this.value)"></div>' +
          '<div class="chg-tabs">' + tabs + '</div>' + filterRow + quickRow +
          '<div class="chg-tools"><span class="chg-tools-hint">' + esc(T('Out of date?')) + '</span>' +
            '<button type="button" class="btn btn-quiet btn-sm" data-on-click="DATA.refreshQuestions()"><i class="ph ph-arrows-clockwise"></i> ' + esc(T('Refresh questions')) + '</button></div>' +
          '<div class="chg-grid">' + cards + '</div>' + empty;
        if (keepSearch) {
          const input = box.querySelector('#chg-q');
          if (input) { input.focus(); try { input.setSelectionRange(caret, caret); } catch (e) { /* type=search */ } }
        }
      });
    } catch (err) {
      console.error('[CH_GRID.render] failed:', err);
      box.innerHTML = '<div class="card"><div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>Could not load chapters. Try refreshing the page.</span></div></div>';
    }
  },

  setLevel(id){ 
    if (navigator.vibrate) navigator.vibrate(5);
    this.lv = id; 
    this.render(); 
  },

  // Tap a state to see only those chapters; tap it again or "Show all" to
  // clear. Kept on the object (not in a store) so it survives the re-render.
  setFilter(id){
    if (navigator.vibrate) navigator.vibrate(5);
    this.mf = this.MFILTERS.includes(id) ? id : 'all';
    if (id === 'all' && this.qf) this.qf = '';
    this.render();
  },

  toggleQuickFilter(id){
    if (navigator.vibrate) navigator.vibrate(5);
    const next = (id === 'missed' || id === 'streak') ? id : '';
    this.qf = (this.qf === next) ? '' : next;
    this.render();
  },

  setQuery(value){
    this.q = String(value == null ? '' : value);
    this.render();
  },

  async open(lv, ch){
    try {
      const refs = ChapterData.chapterFileRefs(lv, ch);
      if (!refs.length) return;
      const name = ChapterData.chapterName(lv, ch);
      // The stored count can be older than the file after a content update.
      // Reconcile the cached copies now so the sheet counts what Practice uses.
      if (typeof CNT !== 'undefined' && CNT.reconcileCached) {
        try { await CNT.reconcileCached(refs); } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
      }
      let keys = new Set();
      try { keys = new Set(await QDB.keys()); } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
      const offline = !(S.online && !S.forcedOffline);
      const missedFor = fid => (typeof WRONGBY !== 'undefined') ? WRONGBY.countFor(fid) : 0;
      
      const isTrial = (typeof ACCESS_GATE !== 'undefined' && ACCESS_GATE.isTrial());
      const freeLimit = isTrial ? ACCESS_GATE.FREE_SETS_PER_CHAPTER : Infinity;

      requestAnimationFrame(() => {
        const rows = refs.map((r, idx) => {
          const st = this._stats([r]);
          const cached = keys.has(r.key);
          const blocked = offline && !cached;
          const lockedTrial = isTrial && idx >= freeLimit;
          const m = missedFor(r.fid);
          const imp = (typeof PROGRESS_RESET !== 'undefined') ? PROGRESS_RESET.setImpact(r.fid) : null;
          const canSetReset = !!(imp && (imp.sessions || imp.missed || imp.sets));
          return '<div class="row' + (lockedTrial ? ' trial-lock-row' : '') + '">' +
            '<div class="row-main">' +
              '<div class="t-callout ch-part-name">' + esc(prettySub(r.subtopic)) +
                (r.book ? '<span class="ch-part-book">' + esc(r.book) + '</span>' : '') +
                (lockedTrial ? ' <span class="badge st-trial"><i class="ph ph-lock-simple"></i> Paid</span>' : '') + '</div>' +
              '<div class="t-cap"><span class="ch-part-seen" data-fid="' + esc(r.fid) + '">' +
              (st.total ? st.seen + ' of ' + st.total + ' seen' : (st.seen ? st.seen + ' seen' : 'Not started')) + '</span>' +
              (cached ? ' · saved on this device' : (blocked ? ' · needs a connection' : '')) +
              (m ? ' · ' + m + ' missed' : '') + '</div>' +
            '</div>' +
            '<div class="ch-part-actions">' +
              (lockedTrial
                ? '<button class="btn btn-sm btn-quiet" type="button" data-on-click="ACCESS_GATE.promptUpgrade()"><i class="ph ph-lock-simple"></i> Unlock</button>'
                : '<button class="btn btn-sm btn-a" type="button"' + (blocked ? ' disabled' : '') + ' data-on-click="CH_GRID.go(\'' + r.fid + '\',\'flashcard\')">Practise</button>' +
                  (m ? '<button class="btn btn-sm btn-r" type="button" data-on-click="closeMod();WRONGBY.startFile(\'' + escAttrJs(r.fid) + '\',false)">Missed (' + m + ')</button>' : '') +
                  '<button class="btn btn-sm btn-quiet" type="button"' + (blocked ? ' disabled' : '') + ' data-on-click="CH_GRID.go(\'' + r.fid + '\',\'exam\')">Test</button>') +
              (canSetReset ? '<button class="btn btn-sm btn-quiet ch-row-reset" type="button" title="' + esc(T('Reset this set')) + '" aria-label="' + esc(T('Reset this set') + ': ' + prettySub(r.subtopic)) + '" data-on-click="CH_GRID.resetSet(\'' + escAttrJs(r.fid) + '\')"><i class="ph ph-trash"></i></button>' : '') +
            '</div></div>';
        }).join('');
        
        const head = refs.length > 1
          ? '<div class="bg mb3"><button class="btn btn-solid" type="button"' + (offline ? ' disabled' : '') + ' data-on-click="CH_GRID.startChapter(\'' + lv + '\',\'' + ch + '\',\'flashcard\')">Practise the whole chapter</button>' +
            '<button class="btn btn-quiet" type="button"' + (offline ? ' disabled' : '') + ' data-on-click="CH_GRID.startChapter(\'' + lv + '\',\'' + ch + '\',\'exam\')">Timed test</button></div>'
          : '';
          
        const cachedCount = refs.filter(r => keys.has(r.key)).length;
        const missingCount = refs.length - cachedCount;
        const packBar = (typeof PACKS !== 'undefined')
          ? '<div class="ch-off-bundle">' +
              '<span class="t-foot"><i class="ph ' + (missingCount ? 'ph-cloud-arrow-down' : 'ph-check-circle') + '"></i> ' +
                esc(cachedCount + ' of ' + refs.length + ' sets saved on this device') + '</span>' +
              '<button class="btn btn-sm ' + (missingCount ? 'btn-solid' : 'btn-quiet') + '" type="button"' + (offline ? ' disabled' : '') +
                ' data-on-click="CH_GRID.saveOffline(\'' + escAttrJs(lv) + '\',\'' + escAttrJs(ch) + '\')">' +
                '<i class="ph ' + (missingCount ? 'ph-download-simple' : 'ph-arrows-clockwise') + '"></i> ' +
                esc(missingCount ? 'Save chapter offline (' + missingCount + ')' : 'Check for updates') +
              '</button>' +
            '</div>'
          : '';

        const docMatches = (typeof STUDYDOCS !== 'undefined' && Array.isArray(STUDYDOCS.docs))
          ? STUDYDOCS.docs.filter(d => {
              if (!d) return false;
              if (typeof isObjNoteDoc === 'function' && isObjNoteDoc(d)) {
                const p = objNoteParse(d);
                return String(p.lv || '').toLowerCase() === String(lv || '').toLowerCase() && p.ch === String(ch || '');
              }
              const hay = String((d.chapter || '') + ' ' + (d.title || '')).toLowerCase();
              const needle = String(name || '').toLowerCase().replace(/^ch\d+:\s*/, '').trim();
              return needle && hay.includes(needle);
            }).slice(0, 4)
          : [];
        const pdfBox = (docMatches.length || typeof QNA !== 'undefined' || typeof OBJ_QNA !== 'undefined')
          ? '<div class="ch-pdf-links"><div class="t-cap mb2"><b>' + esc(T('Notes & Q&A')) + '</b></div><div class="bg">' +
              (typeof OBJ_QNA !== 'undefined' ? '<button class="btn btn-sm btn-solid" type="button" data-on-click="CH_GRID.openObjQna(\'' + escAttrJs(lv) + '\',\'' + escAttrJs(ch) + '\')"><i class="ph ph-exam"></i> ' + esc(T('Objective Notes')) + '</button>' : '') +
              docMatches.map(d => '<button class="btn btn-sm btn-quiet" type="button" data-on-click="CH_GRID.openPdf(\'' + escAttrJs(d.id) + '\')"><i class="ph ph-file-pdf"></i> ' + esc(d.title) + '</button>').join('') +
              (typeof QNA !== 'undefined' ? '<button class="btn btn-sm btn-quiet" type="button" data-on-click="CH_GRID.openQna(\'' + escAttrJs(name) + '\')"><i class="ph ph-text-columns"></i> ' + esc(T('Written Q&As')) + '</button>' : '') +
            '</div></div>'
          : '';

        const reset = '<div class="bg" style="margin-top:var(--sp-3)">' +
          '<button class="btn btn-quiet" type="button" data-on-click="CH_GRID.resetChapter(\'' + lv + '\',\'' + ch + '\')">' +
          '<i class="ph ph-trash"></i> ' + esc(T('Reset chapter progress')) + '</button></div>';
        openMod(name, head + packBar + '<div class="rows ch-parts">' + rows + '</div>' + pdfBox + reset, { wide: true });
        // Cached files answer instantly, but a content update can leave their
        // counts behind the published files. Refresh only rows we actually hold
        // and patch the visible count when the network answers.
        if (typeof CNT !== 'undefined' && CNT.refreshRemote) {
          const cachedRefs = refs.filter(r => keys.has(r.key));
          CNT.refreshRemote(cachedRefs, (ref, n) => {
            const el = [...document.querySelectorAll('#mbody .ch-part-seen')]
              .find(x => x.dataset.fid === ref.fid);
            if (!el) return;
            let seen = 0;
            const c = S.cov && S.cov[ref.fid];
            if (c && c.p) for (let i = 0; i < c.p.length; i++) if (c.p[i] !== '0') seen++;
            seen = Math.min(seen, n);
            el.textContent = seen + ' of ' + n + ' seen';
          }).catch(() => {});
        }
      });
    } catch(e) {
      console.error('[CH_GRID.open] failed:', e);
      toast(T('Could not open chapter. Please try again.'));
    }
  },

  /* Reset one chapter's progress from its sheet, with an undo toast. The work
     itself lives in PROGRESS_RESET so the chapter sheet and the reset dialog
     always clear the same things. */
  async resetChapter(lv, ch){
    if(typeof PROGRESS_RESET === 'undefined' || typeof ASK === 'undefined'){ toast(T('Reset is not available right now.')); return; }
    let name = '';
    try { name = ChapterData.chapterName(lv, ch) || ''; } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
    const impact = PROGRESS_RESET.chapterImpact(lv, ch);
    if(!impact.sessions && !impact.missed && !impact.sets){ toast(T('Nothing to reset in this chapter.')); return; }
    const ok = await ASK.confirm({
      title: T('Reset chapter progress?'),
      body: T('Clear all practice progress for {chapter}? This removes its sessions, accuracy, coverage and missed questions. Bookmarks, flags and notes are kept.', { chapter: name }) + ' ' +
        T('Sessions: {sessions} · Answered: {answered} · Missed: {missed}.', impact),
      ok: T('Reset'),
      danger: true
    });
    if(!ok) return;
    closeMod();
    const at = PROGRESS_RESET.runChapter(lv, ch);
    if(!at){ toast(T('Nothing to reset in this chapter.')); return; }
    try { CH_GRID.render(); PROG.render(); HOME.render(); HOME.updateBadges(); } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
    toastUndo(T('Chapter progress reset'), () => {
      if(!RESET_SNAPSHOT.restore()) return;
      try { CH_GRID.render(); PROG.render(); HOME.render(); HOME.updateBadges(); RESET_SNAPSHOT.renderCard(); } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
      toast(T('Restored.'));
    }, 12000);
  },

  /* One downloaded set: its own sessions, its coverage and missed questions,
     and its answers inside chapter-wide sessions. Other sets stay intact. */
  async resetSet(fid){
    if(typeof PROGRESS_RESET === 'undefined' || typeof ASK === 'undefined'){ toast(T('Reset is not available right now.')); return; }
    const ref = this._ref(fid);
    const label = ref ? ChapterData.chapterName(ref.lv, ref.ch) + ' \u2014 ' + prettySub(ref.subtopic) : '';
    const impact = PROGRESS_RESET.setImpact(fid);
    if(!impact.sessions && !impact.missed && !impact.sets){ toast(T('Nothing to reset in this set.')); return; }
    const ok = await ASK.confirm({
      title: T('Reset set progress?'),
      body: T('Clear progress for {set}? This removes its coverage, missed questions and the answers it recorded inside chapter sessions. Bookmarks, flags and notes are kept.', { set: label }) + ' ' +
        T('Sessions: {sessions} · Answered: {answered} · Missed: {missed}.', impact),
      ok: T('Reset'),
      danger: true
    });
    if(!ok) return;
    closeMod();
    const at = PROGRESS_RESET.runSet(fid);
    if(!at){ toast(T('Nothing to reset in this set.')); return; }
    try { CH_GRID.render(); PROG.render(); HOME.render(); HOME.updateBadges(); } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
    toastUndo(T('Set progress reset'), () => {
      if(!RESET_SNAPSHOT.restore()) return;
      try { CH_GRID.render(); PROG.render(); HOME.render(); HOME.updateBadges(); RESET_SNAPSHOT.renderCard(); } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
      toast(T('Restored.'));
    }, 12000);
  },

  async saveOffline(lv, ch){
    if (typeof PACKS === 'undefined' || !PACKS.sync) { toast(T('Offline packs are not ready yet.')); return; }
    await PACKS.sync(PACKS.id ? PACKS.id(lv, ch) : (lv + ':' + ch));
    this.open(lv, ch);
  },

  openPdf(id){
    closeMod();
    const doc = (typeof STUDYDOCS !== 'undefined' && Array.isArray(STUDYDOCS.docs)) ? STUDYDOCS.docs.find(x => x && x.id === id) : null;
    if (doc && typeof isObjNoteDoc === 'function' && isObjNoteDoc(doc)) {
      if (typeof STUDYDOCS !== 'undefined' && STUDYDOCS.open) STUDYDOCS.open(id);
      return;
    }
    UI.go('studydocs');
    setTimeout(() => { if (typeof STUDYDOCS !== 'undefined' && STUDYDOCS.open) STUDYDOCS.open(id); }, 80);
  },

  openObjQna(lv, ch){
    closeMod();
    if (typeof OBJ_QNA !== 'undefined' && OBJ_QNA.openChapter) OBJ_QNA.openChapter(lv, ch);
    else UI.go('obj-qna');
  },

  openQna(name){
    closeMod();
    if (typeof QNA !== 'undefined' && QNA.openQuery) QNA.openQuery(String(name || '').replace(/^ch\d+:\s*/i, '').trim());
    else UI.go('qna');
  },

  go(fid, mode){ closeMod(); this.startFid(fid, mode); },

  startFid(fid, mode){
    if (navigator.vibrate) navigator.vibrate(10);
    const r = this._ref(fid);
    if (!r) { toast(T('That set is not available.')); return; }
    const name = ChapterData.chapterName(r.lv, r.ch) + ' \u2014 ' + r.book;
    QUIZ.load(r.fid, r.key, mode, name, { lv: r.lv, ch: r.ch, book: r.book, sub: r.subtopic, fid: r.fid });
  },

  async startChapter(lv, ch, mode){
    if (typeof ACCESS_GATE !== 'undefined' && ACCESS_GATE.isTrial()) {
      ACCESS_GATE.promptUpgrade('Full-chapter runs require paid access. On trial, open the first ' + ACCESS_GATE.FREE_SETS_PER_CHAPTER + ' topic sets inside each chapter.');
      return;
    }
    closeMod();
    const refs = ChapterData.chapterFileRefs(lv, ch);
    if (!refs.length) return;
    QUIZ._showLoader('Loading ' + refs.length + ' sets…');
    const all = [];
    let i = 0, done = 0, failed = 0;
    
    const worker = async () => {
      while (i < refs.length) {
        const ref = refs[i++];
        try { all.push(...normQ(await QUIZ._fetch(ref.fid, ref.key), ref.fid)); }
        catch(e){ failed++; }
        done++;
        const m = $('quiz-loader-msg');
        if (m) m.textContent = 'Loading sets (' + done + '/' + refs.length + ')…';
      }
    };
    
    await Promise.all(Array.from({ length: Math.min(4, refs.length) }, worker));
    QUIZ._hideLoader();
    if (!all.length) { toast(T('Could not load this chapter. Download it while online first.'), 5000); return; }
    if (failed) toast(failed + ' set(s) could not load. Starting with ' + all.length + ' questions.', 4000);
    QUIZ.startWith(all, mode, ChapterData.chapterName(lv, ch) + ' \u2014 ' + refs[0].book, { lv: lv, ch: ch });
  }
};

window.QUICK_JUMP = {
  lv: '',
  ch: '',
  bk: '',
  fid: '',

  _levels(){
    return (typeof CH_GRID !== 'undefined' && Array.isArray(CH_GRID.LEVELS))
      ? CH_GRID.LEVELS
      : [['level7', 'Level 7 — Civil'], ['level5', 'Level 5 — Diploma'], ['gk', 'General Knowledge'], ['iq', 'IQ']];
  },

  _refs(lv, ch){
    try { return (lv && ch && typeof ChapterData !== 'undefined') ? ChapterData.chapterFileRefs(lv, ch) : []; }
    catch (e) { return []; }
  },

  _books(lv, ch){
    const refs = this._refs(lv, ch);
    const seen = [];
    refs.forEach(r => {
      const bk = String((r && r.book) || 'Standard').trim() || 'Standard';
      if (seen.indexOf(bk) === -1) seen.push(bk);
    });
    return seen;
  },

  _subtopics(lv, ch, bk){
    return this._refs(lv, ch).filter(r => {
      const rbk = String((r && r.book) || 'Standard').trim() || 'Standard';
      return !bk || rbk === bk;
    });
  },

  init(){
    const lvEl = $('qj-lv');
    if (!lvEl) return;
    lvEl.innerHTML = '<option value="">' + esc(T('Select a level…')) + '</option>' +
      this._levels().map(([id, lbl]) => '<option value="' + esc(id) + '">' + esc(T(lbl)) + '</option>').join('');
    if (this.lv) lvEl.value = this.lv;
    this._syncChapters();
    this._syncBooks();
    this._syncSubtopics();
    this._syncButtons();
  },

  onLevel(lv){
    this.lv = String(lv || '');
    this.ch = '';
    this.bk = '';
    this.fid = '';
    this._syncChapters();
    this._syncBooks();
    this._syncSubtopics();
    this._syncButtons();
  },

  onChapter(ch){
    this.ch = String(ch || '');
    this.bk = '';
    this.fid = '';
    this._syncBooks();
    this._syncSubtopics();
    this._syncButtons();
  },

  onBook(bk){
    this.bk = String(bk || '');
    this.fid = '';
    this._syncSubtopics();
    this._syncButtons();
  },

  onSubtopic(fid){
    this.fid = String(fid || '');
    this._syncButtons();
  },

  _syncChapters(){
    const chEl = $('qj-ch');
    if (!chEl) return;
    if (!this.lv) {
      chEl.disabled = true;
      chEl.innerHTML = '<option value="">' + esc(T('Select a chapter…')) + '</option>';
      return;
    }
    let chs = {};
    try { chs = ChapterData.chapters(this.lv) || {}; } catch (e) { chs = {}; }
    const keys = Object.keys(chs).filter(ch => this._refs(this.lv, ch).length > 0);
    chEl.disabled = !keys.length;
    chEl.innerHTML = '<option value="">' + esc(T('Select a chapter…')) + '</option>' +
      keys.map(ch => '<option value="' + esc(ch) + '">' + esc(chs[ch]) + '</option>').join('');
    if (this.ch && keys.indexOf(this.ch) !== -1) chEl.value = this.ch;
    else this.ch = '';
  },

  _syncBooks(){
    const bkEl = $('qj-bk');
    if (!bkEl) return;
    if (!this.lv || !this.ch) {
      bkEl.disabled = true;
      bkEl.innerHTML = '<option value="">' + esc(T('Select a book…')) + '</option>';
      return;
    }
    const books = this._books(this.lv, this.ch);
    bkEl.disabled = !books.length;
    bkEl.innerHTML = '<option value="">' + esc(T('Select a book…')) + '</option>' +
      books.map(bk => '<option value="' + esc(bk) + '">' + esc(bk) + '</option>').join('');
    if (books.length === 1 && !this.bk) this.bk = books[0];
    if (this.bk && books.indexOf(this.bk) !== -1) bkEl.value = this.bk;
    else this.bk = '';
  },

  _syncSubtopics(){
    const subEl = $('qj-sub');
    if (!subEl) return;
    if (!this.lv || !this.ch || !this.bk) {
      subEl.disabled = true;
      subEl.innerHTML = '<option value="">' + esc(T('Select a subtopic…')) + '</option>';
      return;
    }
    const refs = this._subtopics(this.lv, this.ch, this.bk);
    subEl.disabled = !refs.length;
    subEl.innerHTML = '<option value="">' + esc(T('Select a subtopic…')) + '</option>' +
      refs.map(r => '<option value="' + esc(r.fid) + '">' + esc(prettySub(r.subtopic)) + '</option>').join('');
    if (refs.length === 1 && !this.fid) this.fid = refs[0].fid;
    if (this.fid && refs.some(r => r.fid === this.fid)) subEl.value = this.fid;
    else this.fid = '';
  },

  _syncButtons(){
    const ok = !!this.fid;
    const pr = $('qj-pr'), ex = $('qj-ex');
    if (pr) pr.disabled = !ok;
    if (ex) ex.disabled = !ok;
  },

  start(mode){
    if (!this.fid) { toast(T('Choose a subtopic first.')); return; }
    if (typeof CH_GRID !== 'undefined' && CH_GRID.startFid) CH_GRID.startFid(this.fid, mode || 'flashcard');
  }
};

window.CHAP_VERDICTS = {
  render(){
    const box = $('chap-verdicts');
    if (!box) return;
    let entries = [];
    try { entries = (typeof CHAPSTATS !== 'undefined') ? CHAPSTATS.entries() : []; } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
    entries = entries.filter(e => e.attempted >= 3);
    if (!entries.length) {
      box.innerHTML = '<p class="t-foot" style="padding:var(--sp-2) 0">Complete a few sessions to see which chapters are strongest.</p>';
      return;
    }
    
    entries.sort((a, b) => a.accuracy - b.accuracy);
    
    requestAnimationFrame(() => {
      box.innerHTML = entries.slice(0, 5).map(e => {
        const pct = e.accuracy;
        const kind = pct >= 80 ? 'ready' : pct >= 60 ? 'needs' : 'weak';
        const icon = pct >= 80 ? 'ph-check-circle' : pct >= 60 ? 'ph-warning-circle' : 'ph-x-circle';
        return '<button class="chap-verdict ' + kind + '" data-on-click="CHAP_VERDICTS.go(\'' + escAttrJs(e.chapter) + '\')">' +
          '<i class="ph ' + icon + ' mark"></i>' +
          '<span class="lbl">' + esc(e.chapter) + '</span>' +
          '<span class="t-cap mono">' + e.correct + '/' + e.attempted + '</span>' +
          '<span class="t-cap" style="color:var(--ink-3);font-weight:650">' + pct + '%</span>' +
        '</button>';
      }).join('');
    });
  },
  go(chapter){
    try {
      UI.go('online');
      setTimeout(() => {
        const refs = ChapterData.allFileRefs();
        const ref = refs.find(r => ChapterData.chapterName(r.lv, r.ch) === chapter);
        if (!ref) return;
        if (typeof CH_GRID !== 'undefined' && CH_GRID.open) {
          CH_GRID.lv = ref.lv;
          CH_GRID.open(ref.lv, ref.ch);
        }
      }, 150);
    } catch(e){ UI.go('progress'); }
  }
};

window.HEATMAP = {
  _lv: 'level7',
  _state: 'all',
  _homeLv: 'level7',
  _homeState: 'all',
  _homeSort: 'priority', // 'priority' | 'syllabus'
  _homeAll: false,
  _LEVEL_IDS: ['level7', 'level5', 'gk', 'iq'],

  _normLevel(lv){
    return this._LEVEL_IDS.indexOf(lv) !== -1 ? lv : 'level7';
  },

  setLevel(lv){
    this._lv = this._normLevel(lv);
    this.render();
  },

  setState(st){
    this._state = st || 'all';
    this.render();
  },

  setHomeLevel(lv){
    this._homeLv = this._normLevel(lv);
    this._homeAll = false;
    this.renderDashboard();
  },

  setHomeState(st){
    this._homeState = st || 'all';
    this._homeAll = false;
    this.renderDashboard();
  },

  toggleHomeSort(){
    this._homeSort = this._homeSort === 'priority' ? 'syllabus' : 'priority';
    this.renderDashboard();
  },

  toggleHomeAll(){
    this._homeAll = !this._homeAll;
    this.renderDashboard();
  },

  _collect(){
    const levels = [['level7','Level 7 — Civil','L7'], ['level5','Level 5 — Diploma','L5'], ['gk','General Knowledge','GK'], ['iq','IQ','IQ']];
    const stats = {};
    (typeof CHAPSTATS !== 'undefined' ? CHAPSTATS.entries() : []).forEach(e => {
      stats[e.chapter] = e;
      if (e.lv) stats[e.lv + '|' + e.chapter] = e;
    });

    let weakN = 0, needsN = 0, strongN = 0, untouchedN = 0;
    const rows = [];
    levels.forEach(([lv, name, shortLv]) => {
      let chs = {};
      try { chs = ChapterData.chapters(lv) || {}; } catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }
      Object.keys(chs).forEach(ch => {
        const refs = (() => { try { return ChapterData.chapterFileRefs(lv, ch); } catch(e){ return []; } })();
        if (!refs.length) return;
        const label = ChapterData.chapterName(lv, ch);
        const s = stats[lv + '|' + label] || stats[label];
        const acc = s ? s.accuracy : null;
        let seen = 0, totalQ = 0;
        refs.forEach(r => {
          const c = S.cov && S.cov[r.fid];
          const fq = (S.fcount && S.fcount[r.fid]) ? Number(S.fcount[r.fid]) : 0;
          if (fq) totalQ += fq;
          if (c) {
            let fSeen = 0;
            if (c.p && c.p.length) {
              for (let i = 0; i < c.p.length; i++) if (c.p[i] !== '0') fSeen++;
            } else if (c.a) {
              fSeen = Number(c.a) || 0;
            }
            if (fq > 0) fSeen = Math.min(fSeen, fq);
            seen += fSeen;
          }
        });
        const cls = acc === null ? 'untouched' : acc >= 80 ? 'strong' : acc >= 60 ? 'needs' : 'weak';
        if (cls === 'weak') weakN++;
        else if (cls === 'needs') needsN++;
        else if (cls === 'strong') strongN++;
        else untouchedN++;

        const missed = (typeof WRONGBY !== 'undefined') ? WRONGBY.countForChapter(lv, ch) : 0;
        const covPct = totalQ > 0 ? Math.min(100, Math.round((seen / totalQ) * 100)) : 0;
        rows.push({ lv, lvName: name, shortLv, ch, title: chs[ch], label, acc, seen, totalQ, covPct, cls, missed });
      });
    });
    return { rows, levels, weakN, needsN, strongN, untouchedN };
  },

  renderDashboard(){
    const box = document.getElementById('home-weak-heatmap');
    if (!box || typeof ChapterData === 'undefined') return;

    const { rows } = this._collect();
    const rd = (typeof READINESS !== 'undefined' && READINESS.compute) ? READINESS.compute() : null;

    const score = rd ? rd.score : 0;
    const circ = 2 * Math.PI * 26;
    const offset = circ * (1 - score / 100);
    const ringTone = !rd ? 'is-idle' : score >= 70 ? 'is-ready' : score >= 50 ? 'is-mid' : 'is-weak';
    const verdict = !rd
      ? T('Baseline needed')
      : score >= 75 ? T('Exam ready')
      : score >= 55 ? T('Building readiness')
      : T('Needs focused practice');

    const activeLv = this._normLevel(this._homeLv);
    this._homeLv = activeLv;
    const lvRows = rows.filter(r => r.lv === activeLv);
    const lvWeak = lvRows.filter(r => r.cls === 'weak').length;
    const lvNeeds = lvRows.filter(r => r.cls === 'needs').length;
    const lvStrong = lvRows.filter(r => r.cls === 'strong').length;
    const lvUntouched = lvRows.filter(r => r.cls === 'untouched').length;
    const filtered = lvRows.filter(r => this._homeState === 'all' || r.cls === this._homeState);

    const priorityRank = { weak: 0, needs: 1, strong: 2, untouched: 3 };
    const ordered = this._homeSort === 'priority'
      ? filtered.slice().sort((a, b) => {
          const pa = priorityRank[a.cls], pb = priorityRank[b.cls];
          if (pa !== pb) return pa - pb;
          if (a.acc !== null && b.acc !== null) {
            if (a.acc !== b.acc) return a.acc - b.acc;
            return b.missed - a.missed;
          }
          return (b.totalQ || 0) - (a.totalQ || 0);
        })
      : filtered;

    const cap = (!this._homeAll && ordered.length > 12) ? 12 : ordered.length;
    const shown = ordered.slice(0, cap);

    const topWeak = lvRows
      .filter(r => r.cls === 'weak' || r.cls === 'needs')
      .sort((a, b) => (a.acc ?? 100) - (b.acc ?? 100) || b.missed - a.missed)[0]
      || rows.filter(r => r.cls === 'weak' || r.cls === 'needs')
        .sort((a, b) => (a.acc ?? 100) - (b.acc ?? 100) || b.missed - a.missed)[0];

    const ctaHtml = topWeak
      ? '<button type="button" class="btn btn-solid hhm-cta" data-on-click="HEATMAP.drillChapter(\'' + escAttrJs(topWeak.lv) + '\',\'' + escAttrJs(topWeak.ch) + '\')">' +
          '<i class="ph ph-target" aria-hidden="true"></i> ' + esc(T('Drill')) + ': ' + esc(topWeak.title) +
        '</button>'
      : '<button type="button" class="btn btn-solid hhm-cta" data-on-click="TODAY_PLAN.quick5()">' +
          '<i class="ph ph-lightning" aria-hidden="true"></i> ' + esc(T('Quick 5 check')) +
        '</button>';

    const factorText = rd
      ? T('Accuracy') + ' ' + rd.acc + '% · ' +
        T('Syllabus coverage') + ' ' + rd.covPct + '% · ' +
        T('Review health') + ' ' + rd.srsPct + '% · ' +
        T('14-day pace') + ' ' + rd.pacePct + '%' +
        (rd.provisional ? ' · ' + T('Provisional') : '')
      : T('Answer 5 questions in any chapter to see your readiness score.');

    const lvTabs = [['level7','Level 7'], ['level5','Level 5'], ['gk','GK'], ['iq','IQ']].map(([id, lbl]) =>
      '<button type="button" class="' + (activeLv === id ? 'active' : '') + '" aria-pressed="' + (activeLv === id) + '" data-on-click="HEATMAP.setHomeLevel(\'' + id + '\')">' + esc(T(lbl)) + '</button>'
    ).join('');

    const stTabs = [
      ['all', T('All') + ' (' + lvRows.length + ')'],
      ['weak', T('Weak') + ' (' + lvWeak + ')'],
      ['needs', T('Needs work') + ' (' + lvNeeds + ')'],
      ['strong', T('Strong') + ' (' + lvStrong + ')'],
      ['untouched', T('Unstarted') + ' (' + lvUntouched + ')']
    ].map(([id, lbl]) =>
      '<button type="button" class="mtab' + (this._homeState === id ? ' active' : '') + '" aria-pressed="' + (this._homeState === id) + '" data-on-click="HEATMAP.setHomeState(\'' + id + '\')">' + esc(lbl) + '</button>'
    ).join('');

    const tilesHtml = shown.length
      ? '<div class="hhm-grid">' + shown.map(r => {
          const stateLbl = r.cls === 'strong' ? T('Strong') : r.cls === 'needs' ? T('Needs work') : r.cls === 'weak' ? T('Weak') : T('Not started');
          const fillPct = r.acc !== null ? r.acc : r.covPct;
          const canDrill = r.missed > 0 || (r.acc !== null && r.acc < 80);
          return '<div class="hhm-tile hm-' + r.cls + '">' +
            '<button type="button" class="hhm-tile-main" data-on-click="HEATMAP.go(\'' + escAttrJs(r.lv) + '\',\'' + escAttrJs(r.ch) + '\')">' +
              '<div class="hhm-tile-top">' +
                '<span class="hhm-state">' + esc(stateLbl) + '</span>' +
                '<span class="hhm-acc mono">' + (r.acc !== null ? r.acc + '%' : '—') + '</span>' +
              '</div>' +
              '<span class="hhm-name">' + esc(r.title) + '</span>' +
              '<span class="hhm-bar" aria-hidden="true"><i style="width:' + Math.max(r.acc === null ? 0 : 6, fillPct) + '%"></i></span>' +
              '<div class="hhm-tile-meta">' +
                '<span>' + esc(r.shortLv) + ' · ' + (r.acc === null ? esc(r.totalQ ? (r.totalQ + ' Q') : T('Not started')) : (r.seen + ' Q' + (r.missed ? ' · ' + r.missed + ' ' + esc(T('weak')) : ''))) + '</span>' +
              '</div>' +
            '</button>' +
            (canDrill
              ? '<button type="button" class="btn btn-sm btn-quiet hhm-drill" data-on-click="HEATMAP.drillChapter(\'' + escAttrJs(r.lv) + '\',\'' + escAttrJs(r.ch) + '\')"><i class="ph ph-target" aria-hidden="true"></i> ' + esc(T('Drill 10')) + '</button>'
              : '') +
          '</div>';
        }).join('') + '</div>'
      : '<div class="empty"><p>' + esc(T('No chapters match this filter.')) + '</p></div>';

    const moreHtml = ordered.length > 12
      ? '<div class="hhm-more"><button type="button" class="btn btn-sm btn-quiet" data-on-click="HEATMAP.toggleHomeAll()">' +
          esc(this._homeAll ? T('Show top 12') : (T('Show all') + ' (' + ordered.length + ')')) +
        '</button></div>'
      : '';

    box.innerHTML =
      '<div class="card-hd hhm-hd">' +
        '<div>' +
          '<h2 id="home-hm-h"><i class="ph ph-squares-four" aria-hidden="true"></i> ' + esc(T('Weak-topic heatmap')) + '</h2>' +
          '<p class="t-cap hhm-summary">' +
            lvWeak + ' ' + esc(T('weak')) + ' · ' +
            lvNeeds + ' ' + esc(T('Needs work').toLowerCase()) + ' · ' +
            lvStrong + ' ' + esc(T('strong')) + ' · ' +
            lvUntouched + ' ' + esc(T('Not started').toLowerCase()) +
          '</p>' +
        '</div>' +
        '<a class="quiet-btn hhm-link" href="#progress/heatmap">' + esc(T('Full trends')) + ' <i class="ph ph-arrow-right" aria-hidden="true"></i></a>' +
      '</div>' +

      '<div class="hhm-ready">' +
        '<div class="hhm-ring ' + ringTone + '" role="img" aria-label="' + esc(T('Exam readiness')) + ': ' + score + '%">' +
          '<svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">' +
            '<circle class="hhm-ring-bg" cx="32" cy="32" r="26"></circle>' +
            '<circle class="hhm-ring-fg" cx="32" cy="32" r="26" stroke-dasharray="' + circ.toFixed(2) + '" stroke-dashoffset="' + offset.toFixed(2) + '"></circle>' +
          '</svg>' +
          '<span class="hhm-ring-val mono">' + score + '%</span>' +
        '</div>' +
        '<div class="hhm-ready-info">' +
          '<div class="hhm-ready-title">' + esc(T('Exam readiness')) + ': <b>' + esc(verdict) + '</b></div>' +
          '<div class="hhm-ready-sub">' + esc(factorText) + '</div>' +
        '</div>' +
        '<div class="hhm-ready-act">' + ctaHtml + '</div>' +
      '</div>' +

      '<div class="hhm-controls">' +
        '<div class="chg-tabs hhm-lv-tabs" role="group" aria-label="Filter dashboard heatmap by level">' + lvTabs + '</div>' +
        '<div class="hhm-subbar">' +
          '<div class="mtabs hhm-st-tabs" role="group" aria-label="Filter dashboard heatmap by status">' + stTabs + '</div>' +
          '<button type="button" class="btn btn-sm btn-quiet hhm-sort" data-on-click="HEATMAP.toggleHomeSort()">' +
            '<i class="ph ph-sort-descending" aria-hidden="true"></i> ' + esc(this._homeSort === 'priority' ? T('Weakest first') : T('Syllabus order')) +
          '</button>' +
        '</div>' +
        '<div class="hhm-legend" aria-label="Heatmap color key">' +
          '<span class="hhm-key"><i class="hhm-swatch hm-weak" aria-hidden="true"></i> ' + esc(T('Weak')) + ' &lt;60%</span>' +
          '<span class="hhm-key"><i class="hhm-swatch hm-needs" aria-hidden="true"></i> ' + esc(T('Needs work')) + ' 60–79%</span>' +
          '<span class="hhm-key"><i class="hhm-swatch hm-strong" aria-hidden="true"></i> ' + esc(T('Strong')) + ' 80%+</span>' +
          '<span class="hhm-key"><i class="hhm-swatch hm-untouched" aria-hidden="true"></i> ' + esc(T('Not started')) + '</span>' +
        '</div>' +
      '</div>' +

      tilesHtml +
      moreHtml;
  },

  render(){
    const box = document.getElementById('heatmap-body');
    if (!box || typeof ChapterData === 'undefined') return;
    const { rows, levels } = this._collect();
    const activeLv = this._normLevel(this._lv);
    this._lv = activeLv;
    const lvRows = rows.filter(r => r.lv === activeLv);
    const lvWeak = lvRows.filter(r => r.cls === 'weak').length;
    const lvNeeds = lvRows.filter(r => r.cls === 'needs').length;
    const lvStrong = lvRows.filter(r => r.cls === 'strong').length;
    const lvUntouched = lvRows.filter(r => r.cls === 'untouched').length;

    const filtered = lvRows.filter(r => this._state === 'all' || r.cls === this._state);

    const lvTabs = [['level7','Level 7'], ['level5','Level 5'], ['gk','GK'], ['iq','IQ']].map(([id, lbl]) =>
      '<button type="button" class="' + (activeLv === id ? 'active' : '') + '" aria-pressed="' + (activeLv === id) + '" data-on-click="HEATMAP.setLevel(\'' + id + '\')">' + esc(T(lbl)) + '</button>'
    ).join('');

    const stTabs = [
      ['all', T('All') + ' (' + lvRows.length + ')'],
      ['weak', T('Weak') + ' (' + lvWeak + ')'],
      ['needs', T('Needs work') + ' (' + lvNeeds + ')'],
      ['strong', T('Strong') + ' (' + lvStrong + ')'],
      ['untouched', T('Unstarted') + ' (' + lvUntouched + ')']
    ].map(([id, lbl]) =>
      '<button type="button" class="mtab' + (this._state === id ? ' active' : '') + '" aria-pressed="' + (this._state === id) + '" data-on-click="HEATMAP.setState(\'' + id + '\')">' + esc(lbl) + '</button>'
    ).join('');

    const grouped = levels.filter(([lv]) => lv === activeLv).map(([lv, name]) => {
      const items = filtered.filter(r => r.lv === lv);
      if (!items.length) return '';
      const cards = items.map(r => {
        const badgeLbl = r.cls === 'strong' ? 'Strong' : r.cls === 'needs' ? 'Needs work' : r.cls === 'weak' ? 'Weak' : 'Unstarted';
        const showDrill = r.missed > 0 || (r.acc !== null && r.acc < 75);
        return '<div class="hm-card hm-' + r.cls + '">' +
          '<button type="button" class="hm-main" data-on-click="HEATMAP.go(\'' + escAttrJs(r.lv) + '\',\'' + escAttrJs(r.ch) + '\')">' +
            '<div class="hm-top"><span class="hm-state">' + esc(T(badgeLbl)) + '</span>' +
              (r.acc !== null ? '<span class="hm-acc mono">' + r.acc + '%</span>' : '') + '</div>' +
            '<span class="hm-name">' + esc(r.title) + '</span>' +
            '<span class="pb"><span class="pb-f" style="width:' + (r.acc === null ? 0 : r.acc) + '%"></span></span>' +
            '<span class="hm-meta">' +
              (r.acc === null ? esc(T('Not started')) : r.seen + ' answered') +
              (r.missed ? ' · ' + r.missed + ' missed' : '') +
            '</span>' +
          '</button>' +
          (showDrill
            ? '<button type="button" class="btn btn-sm btn-quiet hm-drill" data-on-click="HEATMAP.drillChapter(\'' + escAttrJs(r.lv) + '\',\'' + escAttrJs(r.ch) + '\')"><i class="ph ph-target" aria-hidden="true"></i> ' + esc(T('Drill 10')) + '</button>'
            : '') +
        '</div>';
      }).join('');
      return '<div class="section-head"><h2>' + esc(name) + '</h2></div><div class="chg-grid">' + cards + '</div>';
    }).join('');

    requestAnimationFrame(() => {
      box.innerHTML =
        '<div class="card hm-wrap">' +
          '<div class="card-hd"><h3><i class="ph ph-squares-four"></i> ' + esc(T('Weak-topic heatmap')) + '</h3>' +
            '<span class="t-cap mono">' + lvWeak + ' ' + esc(T('weak')) + ' · ' + lvStrong + ' ' + esc(T('strong')) + '</span></div>' +
          '<div class="chg-tabs" role="group" aria-label="Filter heatmap by level">' + lvTabs + '</div>' +
          '<div class="mtabs hm-st-tabs" role="group" aria-label="Filter heatmap by status">' + stTabs + '</div>' +
          (grouped || '<div class="empty"><p>' + esc(T('No chapters match this filter.')) + '</p></div>') +
        '</div>';
    });
  },

  go(lv, ch){
    if (typeof CH_GRID !== 'undefined') { CH_GRID.lv = lv; CH_GRID.open(lv, ch); }
  },

  async drillChapter(lv, ch){
    if (typeof ChapterData === 'undefined' || typeof QUIZ === 'undefined') return;
    const refs = ChapterData.chapterFileRefs(lv, ch);
    if (!refs.length) { toast(T('No questions found in this chapter.')); return; }
    const fids = refs.map(r => r.fid);
    const name = ChapterData.chapterName(lv, ch);

    // Prefer existing missed items in this chapter first
    const missed = (S.wr || []).filter(q => q && !q._withdrawn && typeof fidFromUid === 'function' && fids.indexOf(fidFromUid(String(q.uid || ''))) !== -1);
    if (missed.length && typeof WRONGBY !== 'undefined') {
      const cap = missed.slice(0, 10);
      await WRONGBY.start(fids, false, 'flashcard', { items: cap, label: name + ' — Remediation' });
      return;
    }

    // Otherwise pull up to 10 questions (preferring unseen) from chapter sets
    QUIZ._showLoader(T('Building chapter drill…'));
    const all = [];
    for (const ref of refs) {
      try {
        const qs = normQ(await QUIZ._fetch(ref.fid, ref.key), ref.fid);
        const cov = S.cov && S.cov[ref.fid];
        const p = (cov && cov.p) ? String(cov.p) : '';
        qs.forEach((q, idx) => {
          const seenBefore = idx < p.length && p[idx] !== '0';
          all.push({ q, seenBefore });
        });
      } catch (e) { /* offline missing file skipped */ }
    }
    QUIZ._hideLoader();
    if (!all.length) { toast(T('Download this chapter first to drill offline.')); return; }
    const unseen = shuf(all.filter(x => !x.seenBefore).map(x => x.q));
    const seen = shuf(all.filter(x => x.seenBefore).map(x => x.q));
    const picked = unseen.concat(seen).slice(0, 10);
    QUIZ.startWith(picked, 'flashcard', name + ' — Drill', { lv, ch, sessionKind: 'drill' });
  }
};

try {
  if (typeof UI !== 'undefined' && UI.onEnter) UI.onEnter('home', () => HEATMAP.renderDashboard());
  document.addEventListener('abhyas:lang', () => HEATMAP.renderDashboard());
  document.addEventListener('abhyas:progress', () => HEATMAP.renderDashboard());
} catch (e) { window.warnCaught && window.warnCaught('js/features/chapter-nav.js', e); }