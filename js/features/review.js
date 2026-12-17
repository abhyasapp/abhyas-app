// js/features/review.js — bookmarks, flags, wrong bank, spaced repetition.

/* One place for this screen's messages, so they follow the app's language. I18N falls
   back to the English key, so an untranslated string still reads correctly. */
const REV_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

const REV = {
  _filters: { bk: '', fl: '', wr: '' },
  _FILTERS_KEY: 'abhyas_rev_filters',

  _loadFilters() {
    try {
      const raw = sessionStorage.getItem(this._FILTERS_KEY);
      if (!raw) return;
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      ['bk', 'fl', 'wr'].forEach(k => { if (typeof o[k] === 'string') this._filters[k] = o[k]; });
    } catch (e) { window.warnCaught && window.warnCaught('js/features/review.js', e); }
  },
  _saveFilters() {
    try { sessionStorage.setItem(this._FILTERS_KEY, JSON.stringify(this._filters)); } catch (e) { window.warnCaught && window.warnCaught('js/features/review.js', e); }
  },

  filterList(kind, term) {
    this._filters[kind] = String(term || '').toLowerCase().trim();
    this._saveFilters();
    this._limit[kind] = this.PAGE;                         // a new search starts from the first page
    clearTimeout(this._ft);                                // re-draw once typing pauses, not on every key
    this._ft = setTimeout(() => {
      if (kind === 'wr' && typeof WRONGBY !== 'undefined' && WRONGBY.render) WRONGBY.render();
      else this.renderList(kind);
    }, 180);
  },
  clearFilter(kind) {
    const id = kind === 'wr' ? 'wr-search' : kind === 'bk' ? 'bk-search' : 'fl-search';
    const input = document.getElementById(id);
    if (input) input.value = '';
    this._filters[kind] = '';
    this._saveFilters();
    this._limit[kind] = this.PAGE;
    clearTimeout(this._ft);
    if (kind === 'wr' && typeof WRONGBY !== 'undefined' && WRONGBY.render) WRONGBY.render();
    else this.renderList(kind);
  },
  _matches(q, term) {
    if (!term) return true;
    if (!q) return false;
    return (String(q.q || '').toLowerCase().indexOf(term) !== -1) ||
           (Array.isArray(q.options) && q.options.some(o => String(o).toLowerCase().indexOf(term) !== -1)) ||
           (String(q.explanation || '').toLowerCase().indexOf(term) !== -1) ||
           (String(q.tag || '').toLowerCase().indexOf(term) !== -1);
  },
  _store(kind) { 
    const arr = kind === 'bk' ? S.bk : kind === 'fl' ? S.fl : S.wr;
    return Array.isArray(arr) ? arr : [];
  },
  _lsKey(kind) { return kind === 'bk' ? LS.BK : kind === 'fl' ? LS.FL : LS.WR; },
  _listEl(kind) { return kind === 'bk' ? 'bk-list' : kind === 'fl' ? 'fl-list' : 'wr-list'; },

  _stripHeavy(q) {
    if (!q || !q.img) return q;
    const { img, imgCaption, ...rest } = q;
    return rest;
  },

  toggle(kind, question) {
    if (!question || (!question.uid && !question.qid)) return false;
    const arr = REV._store(kind);
    const i = QKEY.indexOf(arr, question);
    if (i > -1) {
      arr.splice(i, 1);
      toast(kind === 'bk' ? REV_T('⭐ Removed bookmark') : REV_T('🚩 Removed flag'));
    } else {
      arr.push(kind === 'bk' ? { ...REV._stripHeavy(question), tag: '' } : REV._stripHeavy(question));
      toast(kind === 'bk' ? REV_T('⭐ Bookmarked') : REV_T('🚩 Flagged'));
    }
    _save(REV._lsKey(kind), arr);
    if (typeof HOME !== 'undefined') HOME.updateBadges();
    return i === -1;
  },
  
  /* `who` is a question, a key from QKEY.of(), or a legacy uid/qid string. */
  has(kind, who) {
    return QKEY.has(REV._store(kind), who);
  },
  getTag(who) { 
    const item = QKEY.find(REV._store('bk'), who);
    return item ? (item.tag || '') : ''; 
  },
  
  setTag(who, tag, questionObj) {
    if (!who) return;
    let item = QKEY.find(REV._store('bk'), questionObj || who);
    if (!item && questionObj) { 
      item = { ...REV._stripHeavy(questionObj), tag: '' }; 
      S.bk.push(item); 
    }
    if (!item) return;
    item.tag = tag;
    _save(LS.BK, S.bk);
    REV.renderList('bk');
    if (typeof HOME !== 'undefined') HOME.updateBadges?.();
  },

  addWrong(question) {
    if (!question || (!question.uid && !question.qid)) return;
    const existing = QKEY.find(REV._store('wr'), question);
    if (existing) {
      QKEY.adopt(existing, question);
      existing._streak = 0;
      existing._nextDue = REV._dueAt(0);
      _save(LS.WR, S.wr);
      if (typeof HOME !== 'undefined') HOME.updateBadges();
      return;
    }
    S.wr.push({ ...REV._stripHeavy(question), _streak: 0, _nextDue: REV._dueAt(0), _addedAt: Date.now() });
    _save(LS.WR, S.wr);
    if (typeof HOME !== 'undefined') HOME.updateBadges();
  },
  
  /* Cross-device removal markers: write the permanent id AND the legacy uid so
     a device that only knows one of them still honours the removal. */
  _noteRemoved(item) {
    if (typeof PROGRESS_RESET === 'undefined' || !item) return;
    /* Mark every id the question has, so a device that knows it only by its
       non-public id, only by its public number, or only by position honours it. */
    const k = QKEY.ids(item), seen = new Set();
    [k.nid, k.pqn, item.qid, k.uid].forEach(v => {
      const id = (v === undefined || v === null) ? '' : String(v);
      if (id && !seen.has(id)) { seen.add(id); PROGRESS_RESET.noteRemoved(id); }
    });
  },

  removeWrong(who) {
    if (!who) return;
    const i = QKEY.indexOf(S.wr, who);
    if (i > -1) {
      const gone = S.wr[i];
      S.wr.splice(i, 1);
      _save(LS.WR, S.wr);
      if (typeof HOME !== 'undefined') HOME.updateBadges();
      REV._noteRemoved(gone);
    }
  },

  MASTERED_KEY: 'abhyas_wr_mastered',
  _masteredLoad() {
    try { const v = JSON.parse(localStorage.getItem(REV.MASTERED_KEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  },
  _masteredSave(list) {
    try { localStorage.setItem(REV.MASTERED_KEY, JSON.stringify(list)); return true; }
    catch (e) { return false; }
  },
  
  graduate(who) {
    if (!who) return false;
    const i = QKEY.indexOf(S.wr, who);
    if (i < 0) return false;
    const item = S.wr[i];
    const list = REV._masteredLoad();
    list.unshift({ ...item, _masteredAt: Date.now() });
    if (!REV._masteredSave(list)) {
      toast(REV_T('Storage is full, so this question stays in your wrong bank. Free up space in Data.'));
      return false;
    }
    S.wr.splice(i, 1);
    _save(LS.WR, S.wr);
    if (typeof HOME !== 'undefined') HOME.updateBadges();
    REV._noteRemoved(item);
    REV._updateMasteredBtn();
    if (typeof toastUndo === 'function') {
      toastUndo('Mastered: moved out of your wrong bank', () => REV._restoreOne(item));
    }
    return true;
  },
  
  _restoreOne(who) {
    if (!who) return false;
    const list = REV._masteredLoad();
    const j = QKEY.indexOf(list, who);
    if (j < 0) return false;
    const item = list[j];
    if (!QKEY.has(S.wr, item)) {
      const back = { ...item, _streak: 0, _nextDue: Date.now(), _addedAt: Date.now() };
      delete back._masteredAt;
      S.wr.push(back);
      _save(LS.WR, S.wr);
    }
    list.splice(j, 1);
    REV._masteredSave(list);
    if (typeof HOME !== 'undefined') HOME.updateBadges();
    REV._updateMasteredBtn();
    if (typeof REV.renderList === 'function') REV.renderList('wr');
    if (typeof PSYNC !== 'undefined') PSYNC.scheduleSync();
    return true;
  },
  
  restoreMastered() {
    const items = REV._masteredLoad().filter(x => x && (x.qid || x.uid));
    if (!items.length) { toast(REV_T('No mastered questions yet')); return; }
    let n = 0;
    items.forEach(it => { if (REV._restoreOne(it)) n++; });
    toast(n === 1 ? REV_T('Brought back {n} mastered question for revision', { n })
                 : REV_T('Brought back {n} mastered questions for revision', { n }));
  },
  
  _updateMasteredBtn() {
    const b = document.getElementById('wr-mastered-btn');
    if (!b) return;
    const n = REV._masteredLoad().length;
    b.hidden = n === 0;
    b.textContent = 'Bring back mastered (' + n + ')';
  },
  
  /* The interval should reflect how the answer was reached, not just whether
     it was right. A guess must not buy a two-week holiday; an unsure answer
     gets a short consolidation step; a confident answer follows the normal
     ladder. `streak` is the value BEFORE this answer, matching the old
     SR_INTERVALS[prev] behaviour. */
  intervalFor(streak, confidence) {
    const i = Math.max(0, Math.min(SR_INTERVALS.length - 1, Math.floor(Number(streak) || 0)));
    const base = SR_INTERVALS[i];
    if (confidence === 'guess') return 1;
    if (confidence === 'unsure') return Math.min(base, 3);
    return base;
  },

  /* Re-price a just-recorded answer when the learner reports confidence after
     answering (flashcards ask after the tap). This keeps the reason and due
     date honest even when the initial trackAnswer had no confidence value. */
  applyConfidence(who, level, opts) {
    const item = QKEY.find(S.wr, who);
    if (!item) return false;
    const correct = !!(opts && opts.correct);
    item._lastConfidence = level || '';
    if (!correct) {
      if (level === 'sure') { item._reason = 'careless'; item._misconception = true; }
      else if (level === 'unsure' || level === 'guess') { item._reason = 'concept'; item._misconception = false; }
      item._nextDue = REV._dueAt(0);
    } else {
      /* Flashcards record the answer before the confidence tap. Recompute
         from the streak before that answer so “guessed” really does take
         back the point it briefly earned. */
      const last = item._lastTrack;
      if (last && Date.now() - last.at < 15 * 60 * 1000) {
        const next = level === 'guess' ? last.before : last.before + 1;
        if (next >= WR_GRADUATE_AT) { REV.graduate(item); return true; }
        item._streak = next;
        item._nextDue = REV._dueAt(REV.intervalFor(last.before, level));
        if (level === 'guess') item._guessed = (Number(item._guessed) || 0) + 1;
      } else if (level === 'guess' || level === 'unsure') {
        const before = Math.max(0, (Number(item._streak) || 0) - 1);
        item._nextDue = REV._dueAt(REV.intervalFor(before, level));
      }
    }
    _save(LS.WR, S.wr);
    return true;
  },

  trackAnswer(question, isCorrect, opts) {
    if (!question || (!question.uid && !question.qid)) return;
    const confidence = (opts && opts.conf) || '';
    if (isCorrect) {
      const item = QKEY.find(S.wr, question);
      if (!item) return;
      QKEY.adopt(item, question);
      /* Every correct answer counts toward mastery, even one given before
         the scheduled review date. Five in a row graduates the question.
         A guessed-correct answer is evidence of luck, not recall, so it
         keeps the streak where it was and comes back tomorrow. */
      const prev = Number(item._streak) || 0;
      const next = confidence === 'guess' ? prev : prev + 1;
      item._lastConfidence = confidence;
      item._lastTrack = { at: Date.now(), before: prev, after: next, conf: confidence };
      if (next >= WR_GRADUATE_AT) { REV.graduate(item); return; }
      item._streak = next;
      const wait = REV.intervalFor(prev, confidence);
      item._nextDue = REV._dueAt(wait);
      _save(LS.WR, S.wr);
      if (typeof HOME !== 'undefined') HOME.updateBadges?.();
    } else {
      REV.addWrong(question);
      const item = QKEY.find(S.wr, question);
      if (item) {
        item._lastConfidence = confidence;
        if (confidence === 'sure') { item._reason = 'careless'; item._misconception = true; }
        else if (confidence === 'unsure' || confidence === 'guess') { item._reason = 'concept'; item._misconception = false; }
        item._nextDue = REV._dueAt(0);
        _save(LS.WR, S.wr);
      }
    }
  },
  
  dueWrong() {
    /* A missing or malformed due date is treated as due, never as "not yet":
       NaN would otherwise make a question unreachable forever. */
    return REV._store('wr').filter(x => x && !x._withdrawn && !(x._nextDue > Date.now()));
  },
  
  dueCount() { return REV.dueWrong().length; },

  /* ── Review forecast: how many reviews land tomorrow / this week, so the
     student can plan instead of being surprised. Boundaries use local midnight
     so "tomorrow" is the next calendar day. */
  _dayStart(ts) { const d = new Date(Number(ts) || Date.now()); d.setHours(0, 0, 0, 0); return d.getTime(); },

  /* ── Day-granular scheduling (2.93): a review unlocks at the start of its
     day, not at the exact clock time it was answered. A question missed at
     11pm used to come back at 11pm, and one due "today" could stay hidden
     until late afternoon. Now the queue you see in the morning is the whole
     day's work, and the next review is booked for the morning of its day. */
  _dueAt(days) {
    const d = new Date(REV._dayStart(Date.now()));
    d.setDate(d.getDate() + Math.max(0, Math.floor(Number(days) || 0)));
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  },
  /* Calendar days between today and the due day. A malformed date is due now,
     matching dueWrong(). */
  daysUntil(ts) {
    const t = Number(ts);
    if (!Number.isFinite(t)) return 0;
    return Math.round((REV._dayStart(t) - REV._dayStart(Date.now())) / 86400000);
  },
  dueLabel(ts) {
    const n = REV.daysUntil(ts);
    if (n <= 0) return REV_T('Due now');
    if (n === 1) return REV_T('Due tomorrow');
    return REV_T('Due in {n}d', { n });
  },
  dueBetween(from, to) {
    return REV._store('wr').filter(x => {
      if (!x || x._withdrawn) return false;
      const t = Number(x._nextDue);
      /* malformed/missing due dates count as due now, matching dueWrong() */
      if (!Number.isFinite(t)) return true;
      const day = REV._dayStart(t);
      return day >= from && day < to;
    }).length;
  },
  dueTomorrow() {
    const t = REV._dayStart(Date.now());
    return REV.dueBetween(t + 86400000, t + 2 * 86400000);
  },
  dueWeek() {
    const t = REV._dayStart(Date.now());
    return REV.dueBetween(-Infinity, t + 7 * 86400000);
  },

  /* ── Leeches (follow-up #8): questions missed 4+ times need a different
     treatment than "review again". */
  LEECH_AT: 4,
  leeches() {
    if (typeof WRONGBY === 'undefined' || typeof WRONGBY.missCount !== 'function') return [];
    return REV._store('wr').filter(x => x && !x._withdrawn && WRONGBY.missCount(x) >= REV.LEECH_AT);
  },
  startLeeches() {
    const arr = REV.leeches();
    if (!arr.length) { toast(REV_T('No repeated misses yet — keep going')); return; }
    QUIZ.startWith(shuf(arr), 'flashcard', '🔁 Repeated misses', { sessionKind: 'review' });
  },

  /* ── Storage self-heal (follow-up #14): repair malformed progress so a bad
     sync or an old build can never hide a question. Returns records changed. */
  _healed: false,
  heal() {
    let fixed = 0;
    REV._store('wr').forEach(x => {
      if (!x || typeof x !== 'object') return;
      const due = Number(x._nextDue);
      if (!Number.isFinite(due)) { x._nextDue = REV._dueAt(0); fixed++; }
      else {
        /* Records saved before 2.93 were due at the clock time they were
           answered. Move each onto the start of its day so one rule schedules
           everything, old and new. */
        const day = REV._dayStart(due);
        if (day !== due) { x._nextDue = day; fixed++; }
      }
      const streak = Number(x._streak);
      if (!Number.isFinite(streak) || streak < 0) { x._streak = 0; fixed++; }
      const added = Number(x._addedAt);
      if (!Number.isFinite(added)) { x._addedAt = Date.now(); fixed++; }
    });
    if (fixed) { _save(LS.WR, S.wr); if (typeof HOME !== 'undefined') HOME.updateBadges?.(); }
    return fixed;
  },
  healOnce() { if (REV._healed) return 0; REV._healed = true; return REV.heal(); },

  _updateLeechBtn() {
    const b = document.getElementById('wr-leeches-btn');
    if (!b) return;
    const n = REV.leeches().length;
    b.hidden = n === 0;
    b.textContent = 'Focus repeated misses (' + n + ')';
  },

  /* Long lists are drawn PAGE cards at a time. Drawing 1,500 wrong answers at once
     meant ~39,000 DOM nodes and a multi-second freeze on a mid-range phone. */
  PAGE: 40,
  _limit: { bk: 40, fl: 40, wr: 40 },
  _moreHtml(kind, total, shown) {
    if (shown >= total) return total > REV.PAGE ? '<p class="t-foot" style="text-align:center;margin:var(--sp-3) 0">All ' + total + ' shown</p>' : '';
    const left = total - shown;
    return '<button class="btn btn-quiet btn-blk" type="button" data-rev-more="' + kind + '" data-on-click="REV.more(\'' + kind + '\')">Show ' + Math.min(REV.PAGE, left) + ' more <span class="t-foot">(' + shown + ' of ' + total + ' shown)</span></button>';
  },
  more(kind) {
    const el = document.getElementById(REV._listEl(kind)); if (!el) return;
    let arr = REV._store(kind);
    const filter = REV._filters[kind] || '';
    if (filter) arr = arr.filter(q => REV._matches(q, filter));
    if (kind === 'wr') arr = [...arr].sort((a, b) => (a._nextDue ?? 0) - (b._nextDue ?? 0));
    const from = el.querySelectorAll('.qcard').length;
    const to = Math.min(arr.length, from + REV.PAGE);
    REV._limit[kind] = to;
    const old = el.querySelector('[data-rev-more]'); const note = el.querySelector(':scope > .t-foot'); if (old) old.remove(); if (note) note.remove();
    const chunk = document.createElement('div'); chunk.className = 'rev-chunk';
    chunk.innerHTML = arr.slice(from, to).map((q, j) => REV._cardHtml(kind, q, from + j)).join('');
    el.appendChild(chunk);
    el.insertAdjacentHTML('beforeend', REV._moreHtml(kind, arr.length, to));
    renderMath(chunk);                       // only the new cards, not the whole list
    const nb = el.querySelector('.rev-chunk:last-of-type .qcard'); if (nb && nb.focus) { nb.setAttribute('tabindex', '-1'); nb.focus({ preventScroll: true }); }
  },
  _cardHtml(kind, q, i) {
          if (!q) return '';
          const opts = (Array.isArray(q.options) ? q.options : []).map((o, j) => {
            const c = String(j) === String(q.correct) || j === Number(q.correct);
            return `<div class="eo${c ? ' shc' : ''}">${String.fromCharCode(65 + j)}) ${esc(o)}</div>`;
          }).join('');
          
          const uidJson = JSON.stringify(QKEY.of(q));
          const kindJson = JSON.stringify(kind);
          
          const tagPicker = kind === 'bk' ? `
            <select class="sel-c" style="margin-top:.4rem;font-size:.7rem;padding:.25rem .4rem;width:auto" data-on-change='REV.setTag(${uidJson}, this.value)'>
              <option value="">🏷 No tag</option>
              ${BK_TAGS.map(t => `<option value="${t}" ${q.tag === t ? 'selected' : ''}>${t}</option>`).join('')}
            </select>` : '';
          
          const reasonPicker = kind === 'wr' ? (() => {
            const r = q._reason || (q._misconception ? 'careless' : '');
            return `<select class="sel-c" style="margin-top:.4rem;font-size:.7rem;padding:.25rem .4rem;width:auto" data-on-change='WRONGBY.setReason(${uidJson}, this.value)'>
              <option value="">Why did I miss this?</option>
              <option value="concept"  ${r === 'concept'  ? 'selected' : ''}>Concept gap</option>
              <option value="formula"  ${r === 'formula'  ? 'selected' : ''}>Formula / Unit</option>
              <option value="careless" ${r === 'careless' ? 'selected' : ''}>Careless</option>
              <option value="time"     ${r === 'time'     ? 'selected' : ''}>Time pressure</option>
            </select>`;
          })() : '';
          
          const notePicker = kind === 'wr' ? (() => {
            const n = (typeof QNOTE !== 'undefined') ? QNOTE.get(q) : String(q._note || '');
            return `<div style="margin-top:.4rem">` +
              `<input class="input" type="text" maxlength="500" ` +
              `placeholder="Your note on this question (optional)" ` +
              `value="${escAttrJs(n)}" ` +
              `data-on-change='WRONGBY.setNote(${uidJson}, this.value)' ` +
              `style="font-size:var(--fs-foot)">` +
            `</div>`;
          })() : '';
          
          let missBadge = '';
          if (kind === 'wr' && typeof WRONGBY !== 'undefined') {
            const mc = WRONGBY.missCount(q);
            if (mc >= 3) missBadge = `<span class="ctag tr" style="margin-left:.3rem" title="You have missed this question ${mc} times"><i class="ph ph-warning"></i> missed ${mc}\u00d7</span>`;
          }
          
          let srBadge = '';
          if (kind === 'wr') {
            const isDue = !(q._nextDue > Date.now());
            const streak = q._streak || 0;
            if (isDue) srBadge = `<span class="ctag tr" style="margin-left:.3rem"><i class="ph ph-repeat"></i> ${esc(REV.dueLabel(q._nextDue))}</span>`;
            else srBadge = `<span class="ctag ta" style="margin-left:.3rem">⏳ ${esc(REV.dueLabel(q._nextDue))}</span>`;
            if (streak > 0) srBadge += `<span class="ctag tg" style="margin-left:.3rem"><i class="ph ph-check"></i>×${streak}</span>`;
          }
          
          return `<div class="qcard" style="margin-bottom:.5rem">
            <div class="qm"><span class="qn mono">#${i + 1}</span>
              ${q.tag ? `<span class="ctag ta" style="margin-left:.3rem"><i class="ph ph-tag"></i> ${esc(q.tag)}</span>` : ''}
              ${srBadge}
              ${missBadge}
              ${q._withdrawn ? `<span class="ctag tr" style="margin-left:.3rem" title="This question was removed from the question bank"><i class="ph ph-prohibit"></i> Withdrawn</span>` : ''}
              ${(q._corrected && Date.now() - q._corrected < 14 * 24 * 60 * 60 * 1000) ? `<span class="ctag tg" style="margin-left:.3rem" title="Your teacher corrected this question"><i class="ph ph-check-circle"></i> Corrected</span>` : ''}
              ${qReportHtml(q, `USER_REPORT.reportList(${kindJson},${uidJson})`)}
              ${qSearchHtml(q)}
              <button type="button" class="ib" data-on-click='REV._removeOne(${kindJson},${uidJson})' title="Remove from review" aria-label="Remove from review"><i class="ph ph-trash"></i></button>
            </div>
            ${typeof qMetaHtml === 'function' ? qMetaHtml(q) : ''}
            <div class="qt" style="font-size:.82rem">${esc(q.q)}</div>
            ${qImgHtml(q)}
            <div style="margin-top:.3rem">${opts}</div>
            ${q.explanation ? `<div class="expl show" style="margin-top:.45rem">${esc(q.explanation)}</div>` : ''}
            ${tagPicker}
            ${reasonPicker}
            ${notePicker}
          </div>`;
  },

  renderList(kind) {
    /* Saved questions are drawn by My library; keep it in step. */
    if (kind === 'bk' || kind === 'fl') {
      if (kind === 'bk' && typeof UI !== 'undefined' && UI.cur === 'library' && typeof LIBRARY !== 'undefined') LIBRARY.render();
      return;
    }
    let arr = REV._store(kind);
    REV._loadFilters();
    
    const _inputId = kind === 'bk' ? 'bk-search' : kind === 'fl' ? 'fl-search' : 'wr-search';
    const _input = document.getElementById(_inputId);
    if (_input && _input.value !== REV._filters[kind]) _input.value = REV._filters[kind];
    
    const filter = this._filters[kind] || '';
    if (filter) arr = arr.filter(q => this._matches(q, filter));
    if (kind === 'wr') { REV.healOnce(); REV._updateMasteredBtn(); REV._updateLeechBtn(); }
    
    const el = document.getElementById(REV._listEl(kind));
    if (!el) return;
    
    if (!arr.length) {
      const copy = kind === 'bk'
        ? { i: '<i class="ph ph-star"></i>', t: 'No bookmarks yet', s: 'Tap the star on any question while studying to save it here.' }
        : kind === 'fl'
        ? { i: '<i class="ph ph-flag"></i>', t: 'No flagged questions yet', s: 'Tap the flag on a question you want to come back to.' }
        : { i: '<i class="ph ph-x-circle"></i>', t: 'No wrong answers yet', s: 'Questions you miss land here automatically, ready for spaced review.' };
      const T = (s) => (typeof I18N !== 'undefined' ? I18N.t(s) : s);
      const action = filter
        ? `<div class="empty-actions"><button type="button" class="btn btn-sm btn-quiet" data-on-click="REV.clearFilter('${kind}')">${esc(T('Clear search'))}</button></div>`
        : kind === 'wr'
          ? `<div class="empty-actions"><button type="button" class="btn btn-sm btn-solid" data-on-click="UI.go('online')"><i class="ph ph-books" aria-hidden="true"></i> ${esc(T('Practise a chapter'))}</button></div>`
          : '';
      el.innerHTML = `<div class="empty">
        <div class="empty-i">${copy.i}</div>
        <p>${esc(T(copy.t))}</p>
        <p style="font-size:.72rem;color:var(--t3);margin-top:.15rem">${esc(T(copy.s))}</p>
        ${action}
      </div>`;
      return;
    }

    if (kind === 'wr') arr = [...arr].sort((a, b) => (a._nextDue ?? 0) - (b._nextDue ?? 0));
    
    requestAnimationFrame(() => {
      try {
        const total = arr.length;
        const lim = Math.max(REV.PAGE, (REV._limit[kind] || REV.PAGE));
        el.innerHTML = '<div class="rev-chunk">' + arr.slice(0, lim).map((q, i) => REV._cardHtml(kind, q, i)).join('') + '</div>' + REV._moreHtml(kind, total, lim);
        renderMath(el);
      } catch (err) {
        console.error('[REV.renderList] failed to render list:', err);
      }
    });
  },

  _removeOne(kind, who) {
    if (!who) return;
    const arr = REV._store(kind);
    const i = QKEY.indexOf(arr, who);
    if (i > -1) {
      const item = arr[i];
      arr.splice(i, 1);
      _save(REV._lsKey(kind), arr);
      REV.renderList(kind);
      if (typeof HOME !== 'undefined') HOME.updateBadges();
      if (kind === 'wr' && typeof PROGRESS_RESET !== 'undefined') {
        REV._noteRemoved(item);
        toastUndo('Removed from wrong bank', () => {
          if (QKEY.has(S.wr, item)) return;
          S.wr.push({ ...item, _addedAt: Date.now() });
          _save(LS.WR, S.wr);
          REV.renderList('wr');
          if (typeof HOME !== 'undefined') HOME.updateBadges();
          if (typeof PSYNC !== 'undefined') PSYNC.scheduleSync();
        });
      }
    }
  },

  clearAll(kind) {
    const prev = JSON.parse(JSON.stringify(REV._store(kind)));
    if (kind === 'bk') { S.bk = []; _save(LS.BK, []); }
    else if (kind === 'fl') { S.fl = []; _save(LS.FL, []); }
    else { S.wr = []; _save(LS.WR, []); }
    const clearedAt = (kind === 'wr' && typeof PROGRESS_RESET !== 'undefined') ? PROGRESS_RESET.noteWrongCleared() : 0;
    REV.renderList(kind);
    if (typeof HOME !== 'undefined') HOME.updateBadges();
    toastUndo('🗑 List cleared', () => {
      if (kind === 'bk') { S.bk = prev; _save(LS.BK, prev); }
      else if (kind === 'fl') { S.fl = prev; _save(LS.FL, prev); }
      else {
        S.wr = prev; _save(LS.WR, prev);
        if (clearedAt) PROGRESS_RESET.lift([clearedAt]);
        if (typeof PSYNC !== 'undefined') PSYNC.scheduleSync();
      }
      REV.renderList(kind);
      if (typeof HOME !== 'undefined') HOME.updateBadges();
      toast(REV_T('↩️ Restored'));
    });
  },

  start(kind, mode, dueOnly) {
    let arr = [...REV._store(kind)].filter(x => x && !x._withdrawn);
    if (kind === 'wr' && dueOnly) arr = REV.dueWrong();
    if (!arr.length) { toast(dueOnly ? REV_T('Nothing due for review right now 🎉') : REV_T('Nothing to study here yet')); return; }
    QUIZ.startWith(shuf(arr), mode, kind === 'bk' ? '⭐ Bookmarks' : kind === 'fl' ? '🚩 Flagged' : (dueOnly ? '🔁 Wrong Bank (Due Today)' : '❌ Wrong Bank'),
      { sessionKind: 'review' });
  },

  /* Adaptive weak-topic drill: prioritizes due wrong-bank items, repeat misses /
     confident misses, then fills up to `limit` from flagged questions or the
     weakest high-mark chapters in MARKS_MAP. */
  async adaptiveCandidates(limit) {
    const cap = Math.max(1, Math.min(30, Number(limit) || 10));
    const picked = [];
    const seen = new Set();
    const pushQ = (q) => {
      if (!q || q._withdrawn || picked.length >= cap) return false;
      const k = (typeof QKEY !== 'undefined' && QKEY.of) ? QKEY.of(q) : String(q.uid || q.qid || q.q || '');
      if (!k || seen.has(k)) return false;
      seen.add(k);
      picked.push(q);
      return true;
    };

    const scoreMiss = (q) => {
      const mc = (typeof WRONGBY !== 'undefined' && WRONGBY.missCount) ? (WRONGBY.missCount(q) || 0) : 1;
      const confBoost = q._reason === 'careless' || q._misconception ? 2 : 0;
      return mc * 2 + confBoost;
    };

    const due = REV.dueWrong().slice().sort((a, b) => scoreMiss(b) - scoreMiss(a) || (a._nextDue || 0) - (b._nextDue || 0));
    for (const q of due) { if (!pushQ(q) && picked.length >= cap) break; }

    if (picked.length < cap) {
      const restWrong = REV._store('wr').filter(x => x && !x._withdrawn).slice().sort((a, b) => scoreMiss(b) - scoreMiss(a));
      for (const q of restWrong) { if (!pushQ(q) && picked.length >= cap) break; }
    }

    if (picked.length < cap) {
      for (const q of REV._store('fl')) { if (!pushQ(q) && picked.length >= cap) break; }
    }

    if (picked.length < cap && typeof MARKS_MAP !== 'undefined' && typeof MARKS_MAP.rows === 'function' && typeof ChapterData !== 'undefined') {
      try {
        const weakRows = MARKS_MAP._sortRows(MARKS_MAP.rows().filter(r => r && r.marks > 0)).slice(0, 3);
        const refs = ChapterData.allFileRefs ? (ChapterData.allFileRefs() || []) : [];
        for (const r of weakRows) {
          if (picked.length >= cap) break;
          const matchingFids = refs.filter(f => f.lv === r.lv && f.ch === r.ch).map(f => f.fid).filter(Boolean);
          for (const fid of matchingFids.slice(0, 2)) {
            if (picked.length >= cap) break;
            if (typeof QUIZ !== 'undefined' && typeof QUIZ._fetch === 'function') {
              try {
                const raw = await QUIZ._fetch(fid);
                const list = Array.isArray(raw) ? raw : [];
                const shuffled = typeof shuf === 'function' ? shuf(list.slice()) : list;
                for (const q of shuffled) { if (!pushQ(q) && picked.length >= cap) break; }
              } catch (e) { /* offline / uncached chapter file skipped gracefully */ }
            }
          }
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/features/review.js', e); }
    }

    return picked;
  },

  async startAdaptiveDrill(limit) {
    const cap = Math.max(1, Math.min(30, Number(limit) || 10));
    const picked = await REV.adaptiveCandidates(cap);
    if (!picked.length) {
      toast(REV_T('Complete a few practice questions or add weak spots first to unlock an adaptive drill.'));
      return false;
    }
    if (typeof QUIZ !== 'undefined' && QUIZ.startWith) {
      QUIZ.startWith(picked, 'flashcard', REV_T('🎯 Adaptive weak-topic drill'), { sessionKind: 'drill', adaptive: true });
      return true;
    }
    return false;
  }
};

window.REV = REV;