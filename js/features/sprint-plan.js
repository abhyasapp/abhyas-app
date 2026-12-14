/* ===================================================================
 * js/features/sprint-plan.js — the 60-day sprint planner. PURE: no DOM, no storage,
 * no globals read. Everything comes in as arguments, so it is fully unit-tested.
 *
 * Promise it keeps: every unseen Level 7 + GK objective question is scheduled on a
 * specific day, and the whole syllabus is finished by the last Learn day. Miss a day
 * and the next call simply re-spreads what is left over the days that remain, so the
 * plan always ends on time (and tells the student honestly when that needs more per day).
 * =================================================================== */
(function () {
  'use strict';

  const MS = 86400000;
  const pad = (n) => String(n).padStart(2, '0');
  // Calendar arithmetic on UTC midnights: immune to DST and the device time zone.
  const parse = (iso) => { const p = String(iso).split('-').map(Number); return Date.UTC(p[0], p[1] - 1, p[2]); };
  const fmt = (ms) => { const d = new Date(ms); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
  const addDays = (iso, n) => fmt(parse(iso) + n * MS);
  const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / MS);   // b - a
  const validIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

  /** How a sprint of N days is split. N = 60 gives Learn 35 / Drill 17 / Mock 8 (the original design). */
  function phaseSplit(N) {
    N = Math.max(1, Math.floor(N) || 1);
    let learn = Math.round(N * 35 / 60);
    if (N >= 3) learn = Math.max(1, learn);
    learn = Math.min(learn, N);
    const drill = Math.min(Math.round(N * 17 / 60), N - learn);
    return { learn, drill, mock: N - learn - drill };
  }

  function phaseOf(dayNum, N) {
    const sp = phaseSplit(N);
    if (dayNum <= sp.learn) return 'Learn';
    if (dayNum <= sp.learn + sp.drill) return 'Drill';
    return 'Mock';
  }

  /** Largest-remainder split of `amount` over buckets, never giving a bucket more than its cap. */
  function splitBy(amount, caps) {
    const total = caps.reduce((a, b) => a + b, 0);
    const out = caps.map(() => 0);
    if (amount <= 0 || total <= 0) return out;
    amount = Math.min(amount, total);
    const ideal = caps.map((c) => amount * c / total);
    caps.forEach((c, i) => { out[i] = Math.min(c, Math.floor(ideal[i])); });
    let left = amount - out.reduce((a, b) => a + b, 0);
    const order = caps.map((c, i) => i).sort((a, b) => (ideal[b] - Math.floor(ideal[b])) - (ideal[a] - Math.floor(ideal[a])));
    for (let guard = 0; left > 0 && guard < 4 * caps.length + 8; guard++) {
      let moved = false;
      for (const i of order) { if (left > 0 && out[i] < caps[i]) { out[i]++; left--; moved = true; } }
      if (!moved) break;
    }
    return out;
  }

  const groupOf = (u) => levelGroupOf(u && u.lv);
  const groupOrder = (units) => LEVEL_GROUPS.filter((g) => units.some((u) => groupOf(u) === g));

  const SLICE_GROUP_RANK = { gk: 0, iq: 1, l7: 2, level5: 3 };
  const sortDaySlices = (slices) => slices.slice().sort((a, b) => {
    const ra = SLICE_GROUP_RANK[groupOf(a)];
    const rb = SLICE_GROUP_RANK[groupOf(b)];
    return (ra == null ? 9 : ra) - (rb == null ? 9 : rb);
  });

  /**
   * @param {Object} o
   * @param {Array}  o.units          [{fid, lv, ch, book, name, n, seen}] eligible question files, in syllabus order
   * @param {string} o.today          'YYYY-MM-DD'
   * @param {string} o.start          sprint start
   * @param {string} o.exam           exam date
   * @param {string[]} [o.rest]       planned rest days
   * @param {string[]} [o.off]        days the student took off
   * @param {number} [o.newDoneToday] unseen questions already covered today
   * @param {number} [o.baselineSeen] questions already seen when the sprint began
   * @param {number} [o.dailyCap]     optional max new questions per study day (0 = auto)
   * @param {string[]} [o.deferFids]  file ids skipped for today only
   */
  function buildPlan(o) {
    const units = (o.units || []).map((u, i) => ({
      order: i, fid: u.fid, lv: u.lv || '', ch: u.ch || '', book: u.book || '', name: u.name || u.fid,
      n: Math.max(0, Math.floor(Number(u.n)) || 0), seen: Math.max(0, Math.floor(Number(u.seen)) || 0),
      priority: Number.isFinite(Number(u.priority)) ? Number(u.priority) : 100,
    })).map((u) => Object.assign(u, { seen: Math.min(u.seen, u.n), rem: Math.max(0, u.n - Math.min(u.seen, u.n)) }));

    const start = validIso(o.start) ? o.start : o.today;
    const exam = validIso(o.exam) && o.exam >= start ? o.exam : addDays(start, 59);
    const today = validIso(o.today) ? o.today : start;
    const restSet = new Set(o.rest || []), offSet = new Set(o.off || []);
    const studyDay = (iso) => !restSet.has(iso) && !offSet.has(iso);
    const dailyCap = Math.max(0, Math.floor(Number(o.dailyCap)) || 0);
    const deferSet = new Set(Array.isArray(o.deferFids) ? o.deferFids.map(String) : []);

    const N = diffDays(start, exam) + 1;
    const sp = phaseSplit(N);
    const learnEnd = addDays(start, sp.learn - 1);
    const mockStart = addDays(start, sp.learn + sp.drill);
    const lastNewDay = sp.mock > 0 ? addDays(mockStart, -1) : exam;
    const eToday = today < start ? start : today;
    const dayNum = Math.max(1, Math.min(N, diffDays(start, eToday) + 1));
    const phase = phaseOf(dayNum, N);
    const daysToExam = Math.max(0, diffDays(eToday, exam));
    const examPassed = today > exam;

    const totalAll = units.reduce((a, u) => a + u.n, 0);
    const seenAll = units.reduce((a, u) => a + u.seen, 0);
    const remaining = totalAll - seenAll;
    const doneToday = Math.max(0, Math.min(Math.floor(Number(o.newDoneToday)) || 0, totalAll));

    // Keep the last two study days of Learn free for consolidation: new questions finish there,
    // and those days carry reviews/drills instead of fresh material. On a short sprint the buffer
    // shrinks rather than stealing the only study day.
    const bufferDays = 2;
    let contentEnd = learnEnd;
    for (let i = 0; i < bufferDays; i++) {
      let d = addDays(contentEnd, -1);
      while (d >= start && !studyDay(d)) d = addDays(d, -1);
      if (d < start) break;
      contentEnd = d;
    }

    // Horizon: normally the last content day. If the student is already past it, finish as early as
    // the remaining Drill days allow (flagged "compressed") and never run into exam day itself.
    let horizonEnd = contentEnd;
    let compressed = false;
    if (eToday > contentEnd && remaining > 0) {
      compressed = true;
      horizonEnd = eToday <= lastNewDay ? lastNewDay : (eToday < exam ? addDays(exam, -1) : eToday);
    }

    const availDays = [];
    for (let d = eToday; d <= horizonEnd && availDays.length < 400; d = addDays(d, 1)) if (studyDay(d)) availDays.push(d);
    if (dailyCap > 0 && remaining > dailyCap * availDays.length) {
      const capLimit = eToday <= lastNewDay ? lastNewDay : (eToday < exam ? addDays(exam, -1) : eToday);
      if (capLimit > horizonEnd) {
        for (let d = addDays(horizonEnd, 1); d <= capLimit && availDays.length < 400; d = addDays(d, 1)) {
          if (studyDay(d)) availDays.push(d);
        }
        horizonEnd = capLimit;
      }
    }
    let noStudyDays = false;
    if (!availDays.length && remaining > 0) { availDays.push(eToday); noStudyDays = true; }
    const K = availDays.length;
    const todayAvail = K > 0 && availDays[0] === eToday;

    // Even spread (differences of at most 1) of the start-of-today backlog over the available days.
    const adjTotal = remaining + (todayAvail ? doneToday : 0);
    let capOverflow = false;
    let capOverflowCount = 0;
    const shares = [];
    if (dailyCap > 0 && K > 0) {
      const maxFit = dailyCap * K;
      const spreadTotal = Math.min(adjTotal, maxFit);
      capOverflow = adjTotal > maxFit;
      capOverflowCount = Math.max(0, adjTotal - maxFit);
      for (let k = 0, prev = 0; k < K; k++) {
        const cum = Math.round((k + 1) * spreadTotal / K);
        shares.push(Math.min(dailyCap, cum - prev));
        prev = cum;
      }
    } else {
      for (let k = 0, prev = 0; k < K; k++) {
        const cum = Math.round((k + 1) * adjTotal / K);
        shares.push(cum - prev); prev = cum;
      }
    }
    const quotaToday = todayAvail && K ? shares[0] : 0;
    const todayRemaining = todayAvail ? Math.max(0, quotaToday - doneToday) : 0;

    // One queue per selected level (Level 7, Level 5, GK, IQ). Consumed in proportion to
    // what each has left so every level finishes together; within a day, slices are ordered
    // GK -> IQ -> Technical (Level 7 -> Level 5).
    const groups = groupOrder(units);
    const queues = {};
    groups.forEach((g) => { queues[g] = []; });
    units.filter((u) => u.rem > 0)
      .slice()
      .sort((a, b) => a.priority - b.priority || a.order - b.order)
      .forEach((u) => queues[groupOf(u)].push({ u, left: u.rem }));
    const qRem = (q, allowDeferred) => q.reduce((a, x) => a + (allowDeferred || !deferSet.has(x.u.fid) ? x.left : 0), 0);
    const take = (q, count, allowDeferred) => {
      const slices = [];
      let idx = 0;
      while (count > 0 && idx < q.length) {
        const head = q[idx];
        if (!allowDeferred && deferSet.has(head.u.fid)) { idx++; continue; }
        const t = Math.min(count, head.left);
        if (t > 0) {
          slices.push({ fid: head.u.fid, lv: head.u.lv, ch: head.u.ch, book: head.u.book, name: head.u.name, count: t });
          head.left -= t; count -= t;
        }
        if (head.left <= 0) q.splice(idx, 1);
        else idx++;
      }
      return slices;
    };

    const schedule = [];
    for (let k = 0; k < K; k++) {
      const allowDeferred = k > 0 || !deferSet.size;
      const amount = k === 0 && todayAvail ? todayRemaining : shares[k];
      const availReqs = groups.map((g) => qRem(queues[g], allowDeferred));
      const amounts = splitBy(amount, availReqs);
      const rawSlices = groups.reduce((out, g, i) => out.concat(take(queues[g], amounts[i], allowDeferred)), []);
      const slices = sortDaySlices(rawSlices);
      const iso = availDays[k];
      schedule.push({
        iso, dayNum: diffDays(start, iso) + 1, phase: phaseOf(Math.max(1, Math.min(N, diffDays(start, iso) + 1)), N),
        newTarget: k === 0 && todayAvail ? quotaToday : shares[k],
        remainingTarget: amount, slices,
      });
    }

    // Coverage views for the report.
    const perUnit = units.map((u) => ({
      fid: u.fid, lv: u.lv, ch: u.ch, book: u.book, name: u.name, n: u.n, seen: u.seen,
      pct: u.n ? Math.round(u.seen / u.n * 100) : 100,
    }));
    const level = (g) => {
      const us = units.filter((u) => groupOf(u) === g);
      const n = us.reduce((a, u) => a + u.n, 0), s = us.reduce((a, u) => a + u.seen, 0);
      return { total: n, seen: s, pct: n ? Math.round(s / n * 100) : 100 };
    };
    const levelList = groups.map((g) => Object.assign({ id: g }, level(g)));
    const emptyLevel = { total: 0, seen: 0, pct: 100 };
    const levels = { l7: level('l7'), gk: level('gk') };
    if (groups.indexOf('level5') !== -1) levels.level5 = level('level5');
    if (groups.indexOf('iq') !== -1) levels.iq = level('iq');
    if (!levelList.length) { levels.l7 = emptyLevel; levels.gk = emptyLevel; }

    // Honest pace: where should the student be at the START of today, and where are they?
    const sdCount = (from, to) => { let c = 0; for (let d = from; d <= to; d = addDays(d, 1)) if (studyDay(d)) c++; return c; };
    const availTotal = Math.max(1, sdCount(start, learnEnd));
    const elapsedTo = eToday > learnEnd ? learnEnd : addDays(eToday, -1);   // study days that were available BEFORE today
    const availElapsed = eToday > start ? sdCount(start, elapsedTo) : 0;
    const baseline = Math.max(0, Math.min(Number(o.baselineSeen) || 0, totalAll));
    const idealAtStart = baseline + (totalAll - baseline) * Math.min(1, availElapsed / availTotal);
    const expectedPct = totalAll ? Math.round(idealAtStart / totalAll * 100) : 100;
    const seenAtStart = seenAll - doneToday;
    const delta = Math.round(seenAtStart - idealAtStart);                // + ahead, − behind
    const coveragePct = totalAll ? Math.round(seenAll / totalAll * 100) : 100;
    const ref = Math.max(1, quotaToday || Math.ceil(remaining / Math.max(1, K)));
    let status = 'on-track';
    if (remaining === 0) status = 'complete';
    else if (compressed) status = 'compressed';
    else if (delta >= ref) status = 'ahead';
    else if (delta <= -ref) status = 'behind';

    return {
      start, exam, today: eToday, N, split: sp, learnEnd, contentEnd, bufferDays, mockStart, lastNewDay,
      dayNum, phase, daysToExam, examPassed,
      totalAll, seenAll, remaining, coveragePct, expectedPct,
      studyDaysLeft: K, noStudyDays, compressed, dailyCap, capOverflow, capOverflowCount,
      quotaToday, todayRemaining, doneToday, requiredPerDay: K ? Math.ceil(adjTotal / K) : 0,
      todaySlices: schedule.length && todayAvail ? schedule[0].slices : [],
      schedule, perUnit, levels, levelList,
      status, behindBy: Math.max(0, -delta), aheadBy: Math.max(0, delta),
      finishesOn: schedule.length ? schedule[schedule.length - 1].iso : null,
    };
  }

  /** Average NEW questions per study day over the last `window` calendar days (missed study days count as 0). */
  function recentRate(days, today, rest, off, window) {
    window = window || 7;
    const restSet = new Set(rest || []), offSet = new Set(off || []);
    let sum = 0, n = 0;
    for (let i = 0; i < window; i++) {
      const iso = addDays(today, -i);
      if (restSet.has(iso) || offSet.has(iso)) continue;
      n++; sum += Math.max(0, Number(days && days[iso] && days[iso].newSeen) || 0);
    }
    return n ? sum / n : 0;
  }

  /** Escape a value for an iCalendar text field. */
  function _icsEsc(value) {
    return String(value == null ? '' : value)
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }

  /** RFC 5545 says a content line is folded at 75 octets. Most calendar apps are
      forgiving, but folding keeps Google Calendar and Outlook happy with long
      chapter lists. */
  function _icsFold(line) {
    const s = String(line);
    const out = [];
    let at = 0;
    while (at < s.length) {
      const take = at === 0 ? 73 : 72;
      out.push((at === 0 ? '' : ' ') + s.slice(at, at + take));
      at += take;
    }
    return out.join('\r\n');
  }

  /** The 60-day plan as an .ics calendar: one all-day event per study day,
      plus the exam date. Pure — the caller turns the text into a Blob. */
  function calendarText(plan, opts) {
    const stamp = (opts && opts.now ? new Date(opts.now) : new Date())
      .toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const rows = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Abhyas//60-day plan//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:Abhyas 60-day plan',
      'X-WR-TIMEZONE:Asia/Kathmandu'
    ];
    const add = (line) => rows.push(_icsFold(line));
    const days = (plan && Array.isArray(plan.schedule)) ? plan.schedule : [];
    days.forEach((day, i) => {
      const slices = Array.isArray(day && day.slices) ? day.slices.filter((s) => s && s.count > 0) : [];
      if (!slices.length) return;
      const names = slices.map((s) => s.name).filter(Boolean);
      const summary = names.length > 2 ? names.slice(0, 2).join(', ') + ' +' + (names.length - 2) + ' more' : names.join(', ');
      const desc = slices.map((s) => s.name + ': ' + s.count + ' new question' + (s.count === 1 ? '' : 's')).join('\n');
      add('BEGIN:VEVENT');
      add('UID:abhyas-plan-' + day.iso + '-' + i + '@app.mku.name.np');
      add('DTSTAMP:' + stamp);
      add('DTSTART;VALUE=DATE:' + String(day.iso).replace(/-/g, ''));
      add('DTEND;VALUE=DATE:' + addDays(day.iso, 1).replace(/-/g, ''));
      add('SUMMARY:' + _icsEsc('Abhyas: ' + (summary || 'Study day')));
      add('DESCRIPTION:' + _icsEsc(desc));
      add('TRANSP:TRANSPARENT');
      add('END:VEVENT');
    });
    const exam = plan && plan.cfg && plan.cfg.examDate;
    if (validIso(exam)) {
      add('BEGIN:VEVENT');
      add('UID:abhyas-exam-' + exam + '@app.mku.name.np');
      add('DTSTAMP:' + stamp);
      add('DTSTART;VALUE=DATE:' + exam.replace(/-/g, ''));
      add('DTEND;VALUE=DATE:' + addDays(exam, 1).replace(/-/g, ''));
      add('SUMMARY:' + _icsEsc('Loksewa exam'));
      add('DESCRIPTION:' + _icsEsc('Target date from your Abhyas 60-day plan.'));
      add('TRANSP:TRANSPARENT');
      add('END:VEVENT');
    }
    rows.push('END:VCALENDAR');
    return rows.join('\r\n');
  }

  /** Date the syllabus would be finished at a given pace (study days only). null if it never would be. */
  function projectFinish(remaining, perDay, today, rest, off) {
    if (remaining <= 0) return today;
    if (!(perDay > 0)) return null;
    const restSet = new Set(rest || []), offSet = new Set(off || []);
    let left = remaining, d = today;
    for (let i = 0; i < 730; i++, d = addDays(d, 1)) {
      if (restSet.has(d) || offSet.has(d)) continue;
      left -= perDay;
      if (left <= 0) return d;
    }
    return null;
  }

  window.SPRINT_PLAN = { buildPlan, phaseSplit, phaseOf, recentRate, projectFinish, calendarText, addDays, diffDays, parse, fmt, validIso, splitBy };
})();
