/* ═══════════════════════════════════════════════════════════════════════
   report/userreport.js — the student side of the reporting system.

   Loaded by user.html after the core scripts. Classic script, no
   modules. Exposes window.USER_REPORT and installs compatibility shims
   on QUIZ so callers that still say QUIZ._reportX keep working.

   Absorbs:
     • QUIZ._openReport / _submitReport / _queueReport / flushReports
     • the CORRECTIONS poller — now USER_REPORT.checkCorrections()
       (both used to live in the old js/app/ loader shims, since removed)

   Uses from report-shared.js:  reportSection, reportQueueAdd,
     reportQueueRemove, REPORT_QUEUE_KEY, REPORT_REASON_LABELS,
     REPORT_REASONS
   Uses from report-matching.js: applyCorrectionsToList
   Uses from the app: S, _load, _save, toast, openMod, closeMod,
     netFetch, APPS, QUIZ, esc, REV, HOME, UI, PSYNC, APP_VERSION,
     ChapterData, WEEKLY, QDB, normQ, LS.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';

const $ = id => document.getElementById(id);

/* ── the sheet ─────────────────────────────────────────────────────── */

let _rep = null;
let _submitting = false;

function _openSheet(q, ctx) {
  if (!q) { toast('No question to report.'); return; }
  if ((!q.uid && !q.qid) || q.fileId === 'local' || String(q.uid || '').indexOf('local_') === 0) {
    toast('Questions from your own question bank cannot be reported.');
    return;
  }
  _rep = {
    q: q,
    section: (ctx && ctx.section) || 'other',
    chosen: (ctx && ctx.chosen != null) ? ctx.chosen : null
  };
  const reasons = REPORT_REASONS.map(r =>
    '<option value="' + r + '">' + esc(REPORT_REASON_LABELS[r] || r) + '</option>'
  ).join('');
      const prior = _rqLoad().filter(x => x && QKEY.same(x, q));
  const priorNote = prior.length
    ? '<div class="banner banner-warning mb3" style="align-items:flex-start"><i class="ph ph-info"></i><span>' +
        'You already reported this question on this device' +
        (prior.length === 1 ? ' (' + esc(REPORT_REASON_LABELS[prior[0].reason] || prior[0].reason) + ')' : ' (' + prior.length + ' reports)') +
        '. Sending again adds a separate note for your teacher.' +
      '</span></div>'
    : '';
  openMod('Report an issue',
    '<div class="t-foot mb2" style="max-height:4.5em;overflow:hidden">' +
      esc(String(q.q || '').slice(0, 160)) +
    '</div>' +
    priorNote +
    '<div class="sf"><label for="qr-reason">What\'s wrong?</label>' +
      '<select id="qr-reason">' + reasons + '</select>' +
    '</div>' +
    '<div class="sf"><label for="qr-note">Details (optional)</label>' +
      '<textarea id="qr-note" rows="3" maxlength="500" ' +
        'placeholder="Anything that would help, e.g. which option you think is correct">' +
      '</textarea>' +
    '</div>' +
    '<button type="button" class="btn" id="qr-send-btn">Send Report</button>'
  );
  const b = $('qr-send-btn');
  if (b) b.onclick = () => _submit();
}

function _body(rep, reason, note) {
  const q = rep.q;
  return {
    action: 'reportQuestion',
    username: S.user.username, token: S.user.token,
    /* Identity, strongest first: non-public id (nid), public number (pqn), position
       (uid). qid is the primary of those, kept for the backend that already reads
       it. The server should match a report by nid, then pqn, and only then uid. */
    uid: q.uid,
    qid: q.qid != null ? q.qid : '',
    nid: q.nid != null ? q.nid : '',
    pqn: q.pqn || '',
    reason: reason,
    note: note,
    questionSnapshot: (q.q || '').slice(0, 1000),
    optionsSnapshot: (q.options || []).slice(0, 6),
    correctIndex: isNaN(Number(q.correct)) ? '' : Number(q.correct),
    chosenIndex: rep.chosen == null ? '' : rep.chosen,
    section: rep.section,
    appVersion: (typeof APP_VERSION !== 'undefined') ? APP_VERSION : ''
  };
}

async function _submit() {
  if (_submitting) return;
  _submitting = true;
  try {
    const rep = _rep;
    const q = rep && rep.q;
    if (!q) { closeMod(); return; }
    const reason = ($('qr-reason') && $('qr-reason').value) || 'other';
    const note = (($('qr-note') && $('qr-note').value) || '').trim().slice(0, 500);

    /* Offline-first: the report is committed to this device before any
       network call. A failed request, a closed tab, or a dead connection can
       no longer lose it; _flush sends it now or on the next online/visible
       moment. Keep the sheet open if even the local write fails. */
    if (!_queue(rep, reason, note, true)) {
      toast('\u274c Could not save this report on the device. Free some storage and try again.');
      return;
    }
    closeMod();
    if (!S.user || !S.user.username || !S.user.token) {
      toast('Saved on this device. Sign in and your report will be sent.', 5000);
      return;
    }
    if (!S.online || S.forcedOffline) {
      toast('Saved on this device. It will be sent when you are back online.', 5000);
      return;
    }
    toast('Report saved. Sending\u2026');
    _flush();
  } finally {
    _submitting = false;
  }
}

/* ── offline queue ─────────────────────────────────────────────────── */

function _rqLoad() {
  try {
    const v = JSON.parse(localStorage.getItem(REPORT_QUEUE_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}
function _rqSave(list) {
  try { localStorage.setItem(REPORT_QUEUE_KEY, JSON.stringify(list)); return true; }
  catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); return false; }
}

function _histLoad() {
  try {
    const v = JSON.parse(localStorage.getItem(REPORT_HISTORY_KEY) || '[]');
    return Array.isArray(v) ? v : [];
  } catch (e) { return []; }
}
function _histSave(list) {
  try { localStorage.setItem(REPORT_HISTORY_KEY, JSON.stringify(list)); return true; }
  catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); return false; }
}
/* `who` is the queued report (or question): the permanent id decides which
   history row to update; a bare string still works for older callers. */
function _histMark(who, reason, patch) {
  _histSave(reportHistoryUpdate(_histLoad(), who, reason, patch));
}
function _histMarkQid(who, reason, patch) {
  _histSave(reportHistoryUpdateQid(_histLoad(), who, reason, patch));
}

function _queue(rep, reason, note, quiet) {
  const q = rep.q;
  const item = {
    uid: q.uid, qid: q.qid, nid: q.nid, pqn: q.pqn, reason: reason, note: note,
    section: rep.section, chosen: rep.chosen,
    q: (q.q || '').slice(0, 1000),
    options: (q.options || []).slice(0, 6),
    correct: (isNaN(Number(q.correct)) ? '' : Number(q.correct))
  };
  const queued = _rqLoad();
  if (reportQueueIsFull(queued, item)) {
    toast('\u274c ' + REPORT_QUEUE_MAX + ' reports are already waiting to be sent. Connect to the internet and they will go out; then report this one.', 6000);
    return false;
  }
  const saved = _rqSave(reportQueueAdd(queued, item, Date.now()));
  if (saved) {
    _histSave(reportHistoryAddQid(_histLoad(), {
      uid: q.uid, qid: q.qid, nid: q.nid, pqn: q.pqn, reason: reason, note: note,
      question: (q.q || '').slice(0, 1000),
      section: rep.section,
      reportedAt: Date.now(), status: 'queued'
    }, Date.now()));
  }
  if (saved && !quiet) toast('Saved. Your report will be sent when you are back online.', 5000);
  return saved;
}

let _flushBusy = false;
let _retryTimer = null;
/* A long offline session can leave up to 100 reports. They are sent one at a
   time (the server limits how fast reports may arrive). If the connection
   drops or the server asks us to slow down, the rest stay queued and a retry
   is scheduled, so nothing waits for the student to reopen the app. */
function _scheduleRetry(ms) {
  if (_retryTimer) return;
  _retryTimer = setTimeout(() => {
    _retryTimer = null;
    try { _flush(true); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
  }, ms);
}
async function _flush(quiet) {
  if (_flushBusy) return;
  if (!S.user || !S.user.username || !S.user.token) return;
  if (!S.online || S.forcedOffline) return;
  let list = _rqLoad();
  if (!list.length) return;
  _flushBusy = true;
  let sent = 0;
  let failed = 0;
  try {
    const total = list.length;
    let done = 0;
    for (const it of list.slice()) {
      if (total > 20 && done > 0 && done % 20 === 0) toast('Sending reports\u2026 ' + done + ' of ' + total, 2500);
      done++;
      const rep = {
        q: { uid: it.uid, qid: it.qid, nid: it.nid, pqn: it.pqn, q: it.q, options: it.options, correct: it.correct },
        chosen: it.chosen, section: it.section
      };
      try {
        const r = await netFetch(APPS, {
          method: 'POST', headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify(_body(rep, it.reason, it.note))
        }, 15000);
        const res = await r.json();
        const resErr = String((res && res.error) || '');
        if (res.success || /invalid|already|missing/i.test(resErr)) {
          /* Reload the queue before removing, so a report submitted while
             this flush was in flight is not overwritten by an older copy. */
          _rqSave(reportQueueRemove(_rqLoad(), it));
          if (res.success || /already/i.test(resErr)) {
            _histMarkQid(it, it.reason, {
              status: 'sent', sentAt: Date.now(),
              reportId: (res && (res.reportId || res.id)) || ''
            });
            if (res.success) sent++;
          } else {
            _histMarkQid(it, it.reason, { status: 'failed', error: resErr || 'The server rejected this report.' });
          }
        } else {
          failed++;
          if (/too many/i.test(resErr)) { _scheduleRetry(90 * 1000); break; }
        }
      } catch (e) { failed++; _scheduleRetry(45 * 1000); break; }
    }
  } finally {
    _flushBusy = false;
  }
  if (sent) {
    toast('\u2705 ' + sent + ' queued report' +
      (sent === 1 ? '' : 's') + ' sent. Thank you.');
  }
  if (failed && !quiet) {
    toast('Report saved on this device \u2014 it will retry automatically.', 5000);
  }
  return { sent, failed };
}

/* ── corrections polling ─────────────────────────────────────────────
   The student's device learns about every corrected file, then fetches
   the fresh copy first, then swaps the cache and rewrites the saved
   lists. Fetch-first-then-swap so a mid-poll network drop never leaves
   the student with no cache and no new copy.
   ─────────────────────────────────────────────────────────────────── */

const _CORR_SEEN      = 'abhyas_corr_seen';
const _CORR_CHECKED   = 'abhyas_corr_checked';
const _CORR_MIN_GAP   = 10 * 60 * 1000;        /* server-side floor */
const _CORR_FIRST_WIN = 30 * 24 * 60 * 60 * 1000;
let _corrRunning = false;

function _corrNum(k) { try { return Number(localStorage.getItem(k)) || 0; } catch (e) { return 0; } }
function _corrSet(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); } }

async function _keysFor(fid) {
  const keys = new Set();
  try {
    ChapterData.allFileRefs().forEach(r => {
      if (r.fid === fid && r.key) keys.add(r.key);
    });
  } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
  try {
    (WEEKLY.sets || []).forEach(s => {
      if (s.fileId === fid) {
        keys.add('weekly_' + s.id);
        keys.add('weekly_' + s.id + '_retake');
      }
    });
  } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
  try {
    (await QDB.keys()).forEach(k => {
      if (String(k).indexOf(fid) !== -1) keys.add(k);
    });
  } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
  return [...keys];
}

/* Fetch the fresh file FIRST. Only if that succeeds do we purge the
   sibling caches and rewrite the saved lists. If the fetch fails, we
   leave the old cache in place and let the next poll retry. */
async function _applyCorrections(fid) {
  const out = { updated: 0, moved: 0, merged: 0, withdrawn: 0 };
  const keys = await _keysFor(fid);
  const primaryKey = keys[0] || fid;

  const isMine = it => it && (it.fileId === fid ||
    String(it.uid || '').indexOf(fid + '_') === 0);
  const weeklySets = (typeof WEEKLY !== 'undefined' ? (WEEKLY.sets || []) : [])
    .filter(s => s.fileId === fid);
  const hasSaved = [S.wr, S.bk, S.fl].some(l => (l || []).some(isMine));
  const hasPaper = weeklySets.some(s => {
    try { return !!WEEKLY._loadPaper(s.id); } catch (e) { return false; }
  });

  /* 1. fetch first. */
  let fresh;
  try {
    /* 'fresh' = straight from Apps Script (not the CDN, not the saved copy) and never the old copy on error, so a failed
       download is a real failure and the correction is retried. */
    const raw = await QUIZ._fetch(fid, primaryKey, 1, 'fresh');
    fresh = normQ(raw, fid);
    if (!fresh.length) throw new Error('empty');
  } catch (e) {
    /* No fresh copy: if nothing depends on this file, still drop the
       stale cache so the next open re-fetches. Otherwise leave it. */
    if (!hasSaved && !hasPaper) {
      const stamps = _load('abhyas_qts', {});
      for (const k of keys) {
        try { await QDB.del(k); } catch (e2) { window.warnCaught && window.warnCaught('js/report/userreport.js', e2); }
        delete stamps[k];
      }
      _save('abhyas_qts', stamps);
    }
    throw e;
  }

  const now = Date.now();

  /* 2. purge sibling keys and clear "checked recently" stamps so the
     next open re-verifies every variant of this file. The primaryKey
     already holds the fresh copy. */
  const stamps = _load('abhyas_qts', {});
  for (const k of keys) {
    if (k !== primaryKey) { try { await QDB.del(k); } catch (e2) { window.warnCaught && window.warnCaught('js/report/userreport.js', e2); } }
    delete stamps[k];
  }
  _save('abhyas_qts', stamps);

  /* 3a. rewrite saved copies. */
  [['wr', LS.WR], ['bk', LS.BK], ['fl', LS.FL]].forEach(([kind, lsKey]) => {
    const r = applyCorrectionsToList(S[kind], fid, fresh, now);
    if (r.updated || r.moved || r.merged || r.withdrawn) {
      S[kind] = r.list;
      _save(lsKey, S[kind]);
    }
    /* Notes follow the question to its new id (see QNOTE.rekey). */
    if (r.rekeys && r.rekeys.length && typeof QNOTE !== 'undefined' && QNOTE.rekey) {
      r.rekeys.forEach(k => { try { QNOTE.rekey(k.from, k.to); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); } });
    }
    out.updated += r.updated;
    out.moved += r.moved;
    out.merged += r.merged;
    out.withdrawn += r.withdrawn;
  });

  /* 3b. rewrite weekly papers kept for review. */
  if (hasPaper) {
    try {
      const all = _load(WEEKLY.LS_PAPERS, {}) || {};
      let changed = false;
      weeklySets.forEach(s => {
        const p = all[s.id];
        if (!p || !Array.isArray(p.qs)) return;
        const r = applyCorrectionsToList(p.qs, fid, fresh, now, { keepAll: true });
        if (r.updated || r.moved || r.withdrawn) {
          p.qs = r.list; changed = true; out.updated += r.updated;
        }
      });
      if (changed) localStorage.setItem(WEEKLY.LS_PAPERS, JSON.stringify(all));
    } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
  }

  if (out.updated || out.moved || out.merged || out.withdrawn) {
    try {
      ['wrong', 'library', 'flagged'].forEach(v => {
        if (UI.cur === v) {
          REV.renderList(v === 'wrong' ? 'wr' : v === 'library' ? 'bk' : 'fl');
        }
      });
    } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
    try { HOME.updateBadges(); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
    try { PSYNC.scheduleSync(); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
  }
  return out;
}

async function _checkCorrections(force) {
  if (_corrRunning) return;
  if (!S.user || !S.user.token || !S.online || S.forcedOffline) return;
  if (!force && Date.now() - _corrNum(_CORR_CHECKED) < _CORR_MIN_GAP) return;
  _corrRunning = true;
  try {
    const since = _corrNum(_CORR_SEEN) || (Date.now() - _CORR_FIRST_WIN);
    const r = await netFetch(APPS, {
      method: 'POST', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        action: 'getCorrections',
        username: S.user.username, token: S.user.token, since: since
      })
    }, 15000);
    const res = await r.json();
    if (!res || !res.success) return;
    const tot = { purged: 0, updated: 0, moved: 0, merged: 0, withdrawn: 0 };
    let failed = false;
    for (const fid of Object.keys(res.files || {})) {
      try {
        const o = await _applyCorrections(fid);
        Object.keys(tot).forEach(k => { tot[k] += (o[k] || 0); });
      } catch (e) { failed = true; }
    }
    _corrSet(_CORR_CHECKED, Date.now());
    if (!failed) _corrSet(_CORR_SEEN, res.now || Date.now());
    if (tot.updated || tot.moved) {
      toast('\u2705 ' + (tot.updated || tot.moved) + ' saved question' +
        ((tot.updated || tot.moved) === 1 ? '' : 's') + ' updated: your teacher corrected ' +
        ((tot.updated || tot.moved) === 1 ? 'it' : 'them') + '.', 5000);
    }
    if (tot.withdrawn) {
      toast(tot.withdrawn + ' saved question' +
        (tot.withdrawn === 1 ? ' was' : 's were') +
        ' withdrawn from the question bank.', 5000);
    }
    /* resolvedMine includes reports an admin closed as "no change needed".
       Only correctedMine may be described as corrected; older backends do not
       send it, so their resolved list remains the fallback. A reviewed-only
       closure gets its own honest wording instead of being called a fix. */
    const correctedList = Array.isArray(res.correctedMine) ? res.correctedMine : (res.resolvedMine || []);
    const mine = correctedList.length;
    const reviewed = Array.isArray(res.correctedMine) && Array.isArray(res.resolvedMine)
      ? res.resolvedMine.filter(x => x && x.corrected === false).length : 0;
    if (mine || reviewed) {
      let msg = '\u2705 Thanks! ';
      if (mine) msg += mine + ' question' + (mine === 1 ? ' you reported was' : 's you reported were') + ' corrected.';
      if (reviewed) msg += (mine ? ' ' : '') + reviewed + ' question' +
        (reviewed === 1 ? ' was' : 's were') + ' reviewed; no change was needed.';
      toast(msg, 7000);
    }
  } catch (e) {
    /* offline or busy: tried again later */
  } finally {
    _corrRunning = false;
  }
}

/* ── public module ─────────────────────────────────────────────────── */

const USER_REPORT = {
  openSheet: _openSheet,
  submit:    _submit,
  flush:     _flush,
  checkCorrections: _checkCorrections,

  /* Newest first. Sent, waiting and rejected reports are all kept here. */
  history() {
    const list = _histLoad().slice();
    _rqLoad().forEach(it => {
      if (!list.some(x => reportSameQuestionReason(x, it))) {
        list.push({
          uid: it.uid, qid: it.qid, nid: it.nid, pqn: it.pqn, reason: it.reason, note: it.note,
          question: it.q, section: it.section,
          reportedAt: it.queuedAt || Date.now(), status: 'queued'
        });
      }
    });
    return list.sort((a, b) => (Number(b.reportedAt) || 0) - (Number(a.reportedAt) || 0));
  },

  current() {
    if (!S.quiz || !S.quiz.qs) return;
    const q = S.quiz.qs[S.quiz.idx];
    const pick = S.quiz.ans ? S.quiz.ans[S.quiz.idx] : null;
    _openSheet(q, {
      section: reportSection(S.quiz.scope, S.quiz.mode),
      chosen: (typeof pick === 'number') ? pick : null
    });
  },
  exam(qi) {
    if (!S.quiz || !S.quiz.qs) return;
    const q = S.quiz.qs[qi];
    const pick = S.quiz.ans ? S.quiz.ans[qi] : null;
    _openSheet(q, {
      section: reportSection(S.quiz.scope, S.quiz.mode),
      chosen: (typeof pick === 'number') ? pick : null
    });
  },
  result(i) {
    if (!S.quiz || !S.quiz.qs) return;
    const q = S.quiz.qs[i];
    const pick = S.quiz.ans ? S.quiz.ans[i] : null;
    _openSheet(q, {
      section: reportSection(S.quiz.scope, S.quiz.mode, 'results'),
      chosen: (typeof pick === 'number') ? pick : null
    });
  },
  reportList(kind, uid) {
    const store = kind === 'bk' ? S.bk : kind === 'fl' ? S.fl : S.wr;
    const q = QKEY.find(store, uid);
    if (!q) return;
    _openSheet(q, {
      section: kind === 'bk' ? 'review-saved'
             : kind === 'fl' ? 'review-flagged'
             : 'review-missed',
      chosen: null
    });
  }
};
window.USER_REPORT = USER_REPORT;


/* ── lifecycle: the three triggers ─────────────────────────────────
   Every screen entry that can show a question, plus a 3-minute timer
   for a student who never leaves the screen they are on, plus tab
   visibility. The 10-minute floor inside _checkCorrections keeps the
   server load low; the extra triggers only widen the moments at which
   the check is *considered*.
   ─────────────────────────────────────────────────────────────────── */

/* 1. Every screen that can show a question. */
const _QUESTION_VIEWS = [
  'home', 'online', 'psycho', 'weekly', 'hourly',
  'subj-qotd', 'subj-exam', 'subj-list', 'wrong', 'bookmarks'
];
if (typeof UI !== 'undefined' && UI.onEnter) {
  _QUESTION_VIEWS.forEach(v => {
    UI.onEnter(v, () => { try { _checkCorrections(); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); } });
  });
}

/* 2. Periodic timer. Fires every 3 minutes while the tab is visible, and
   quietly retries any report that is still waiting. */
setInterval(() => {
  if (document.visibilityState !== 'hidden') {
    try { _checkCorrections(); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
    try { _flush(true); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
  }
}, 3 * 60 * 1000);

/* 3. Tab becomes visible again. */
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    try { _checkCorrections(); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
    setTimeout(() => { try { _flush(true); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); } }, 600);
  }
});

/* 4. Back online. */
window.addEventListener('online', () => {
  setTimeout(() => {
    try { _checkCorrections(true); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
    try { _flush(true); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
  }, 2500);
});

/* 5. As soon as the session is restored, so the first paint is on fresh
   data when possible. AUTH._enter runs on login and on saved-session
   restore, so this covers both. */
if (typeof AUTH !== 'undefined' && AUTH._enter && !AUTH._enter._reportWrapped) {
  const _origEnter = AUTH._enter.bind(AUTH);
  AUTH._enter = function (u) {
    const r = _origEnter(u);
    setTimeout(() => {
      try { _checkCorrections(true); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
      try { _flush(true); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); }
    }, 800);
    return r;
  };
  AUTH._enter._reportWrapped = true;
}

/* 6. First boot, after everything else has settled. */
setTimeout(() => { try { _checkCorrections(true); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); } }, 6000);

/* 7. Flush any queued offline reports shortly after boot; an explicit submit
   calls _flush immediately, so this is only the restart/reconnect path. */
setTimeout(() => { try { _flush(true); } catch (e) { window.warnCaught && window.warnCaught('js/report/userreport.js', e); } }, 3000);

})();