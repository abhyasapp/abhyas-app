// js/features/insights.js — charts, pace, readiness, badges, leaderboard, per-file coverage.

const INSIGHTS_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

window.INSIGHTS = {
  GOAL: 40,
  _metric: 'q',

  _safeMax(arr, fallback) {
    let m = fallback;
    for (let i = 0; i < arr.length; i++) { if (arr[i] > m) m = arr[i]; }
    return m;
  },

  setMetric(m){
    this._metric = (m === 'acc' || m === 'mins') ? m : 'q';
    this.render();
  },

  _bars(days, metric){
    const W = 320, H = 124, padL = 4, padB = 18, padT = 10, n = days.length;
    const m = metric || this._metric || 'q';
    const target = m === 'acc' ? 70 : m === 'mins' ? 30 : this.GOAL;
    const vals = days.map(d => {
      if (m === 'acc') return d.q ? Math.round((Number(d.correct) || 0) / Number(d.q) * 100) : 0;
      if (m === 'mins') return Number(d.mins) || 0;
      return Number(d.q) || 0;
    });
    const max = m === 'acc' ? 100 : this._safeMax(vals, target);
    const bw = (W - padL * 2) / Math.max(n, 1), plotH = H - padB - padT;
    const y = v => padT + plotH - (v / max) * plotH;

    const bars = days.map((d, i) => {
      const v = vals[i];
      const hasData = m === 'acc' ? (Number(d.q) || 0) > 0 : v > 0;
      const h = hasData ? Math.max(3, (v / max) * plotH) : 0;
      const x = padL + i * bw + 2;
      const col = v >= target ? 'var(--grn)' : hasData ? 'var(--accent)' : 'transparent';
      const unit = m === 'acc' ? '%' : m === 'mins' ? 'm' : ' Q';
      const tip = d.date + ': ' + (hasData ? v + unit : '0');
      return `<rect x="${x.toFixed(1)}" y="${(padT + plotH - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${col}"${d.isToday ? ' opacity="1"' : ' opacity=".85"'}><title>${esc(tip)}</title></rect>` +
        `<text x="${(x + (bw - 4) / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" font-size="8" fill="var(--t3)"${d.isToday ? ' font-weight="700"' : ''}>${String(d.label || '').charAt(0)}</text>`;
    }).join('');

    const gy = y(target).toFixed(1);
    const targetLbl = m === 'acc' ? '70% target' : m === 'mins' ? '30m goal' : 'goal ' + this.GOAL;
    const aria = m === 'acc' ? 'Accuracy per day for the last 14 days, dashed line at 70 percent target' : m === 'mins' ? 'Study minutes per day for the last 14 days, dashed line at 30 minute goal' : 'Questions per day for the last 14 days, dashed line at goal ' + this.GOAL;
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${aria}" style="overflow:visible">` +
      `<line x1="0" x2="${W}" y1="${gy}" y2="${gy}" stroke="var(--t3)" stroke-width=".8" stroke-dasharray="3 3" opacity=".6"></line>` +
      `<text x="${W - 2}" y="${Number(gy) - 3}" text-anchor="end" font-size="8" fill="var(--t3)">${targetLbl}</text>` +
      bars + `</svg>`;
  },

  _line(points){
    if (points.length < 2) return '';
    const W = 320, H = 110, p = 10, n = points.length;
    const x = i => p + (i / (n - 1)) * (W - p * 2), y = v => p + (1 - v / 100) * (H - p * 2);
    const path = points.map((pt, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(pt.pct).toFixed(1)).join(' ');
    const dots = points.map((pt, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(pt.pct).toFixed(1)}" r="${i === n - 1 ? 4 : 2.5}" fill="${pt.pct >= 70 ? 'var(--grn)' : pt.pct >= 50 ? 'var(--amb)' : 'var(--ros)'}"><title>Session ${i + 1}: ${pt.pct}%${pt.at ? ' · ' + fmtDate(pt.at, { day: 'numeric', month: 'short' }) : ''}</title></circle>`).join('');
    const py = y(70).toFixed(1);
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Score trend: accuracy of your last ${n} sessions, dashed line at 70 percent target" style="overflow:visible">` +
      `<line x1="${p}" x2="${W - p}" y1="${py}" y2="${py}" stroke="var(--grn)" stroke-width=".8" stroke-dasharray="3 3" opacity=".6"></line>` +
      `<text x="${W - p}" y="${Number(py) - 3}" text-anchor="end" font-size="8" fill="var(--t3)">70% target</text>` +
      `<path d="${path}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"></path>` + dots + `</svg>`;
  },

  _strip(cells){
    const cols = 12, size = 14, gap = 3, W = cols * (size + gap), H = 7 * (size + gap);
    const out = cells.map((c, i) => {
      const col = Math.floor(i / 7), row = i % 7;
      const q = Number(c.q) || 0;
      const fill = c.active ? (q >= this.GOAL ? 'var(--grn)' : 'var(--accent)') : 'var(--t3)';
      return `<rect x="${col * (size + gap)}" y="${row * (size + gap)}" width="${size}" height="${size}" rx="3" fill="${fill}" opacity="${c.active ? '1' : '.18'}"><title>${c.date}${c.active ? ' \u2713' : ''}</title></rect>`;
    }).join('');
    const active = cells.filter(c => c.active).length;
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:260px" role="img" aria-label="Study days over the last 12 weeks: ${active} active days, filled when goal ${this.GOAL} questions is met">${out}</svg>`;
  },

  _delta(label, cur, prev, unit){
    if (prev === null || cur === null) return `<div class="ins-stat"><span class="t-cap">${label}</span><b>${cur === null ? '\u2014' : cur + unit}</b></div>`;
    const d = cur - prev, cls = d > 0 ? 'ok' : d < 0 ? 'low' : 'mid', arrow = d > 0 ? '\u25B2' : d < 0 ? '\u25BC' : '\u25AC';
    return `<div class="ins-stat"><span class="t-cap">${label}</span><b>${cur}${unit} <span class="pct ${cls}">${arrow} ${Math.abs(d)}${unit}</span></b></div>`;
  },

  render(){
    const box = $('insights-card');
    if (!box) return;
    const d = insightsData((S.prog && S.prog.sessions) || [], (S.stk && S.stk.days) || [], new Date());

    if (!d.recent.length && !d.activeDays12w) {
      box.innerHTML = `<div class="card-hd"><h3><i class="ph ph-chart-line-up"></i> Insights</h3></div>` +
        `<div class="empty"><p>Finish a quiz and your daily activity, score trend and study streak will appear here.</p></div>`;
      return;
    }

    const m = this._metric || 'q';
    const subTitle = m === 'acc' ? 'Accuracy per day' : m === 'mins' ? 'Study minutes per day' : 'Questions per day';
    const tabs = [
      ['q', 'Questions'],
      ['acc', 'Accuracy'],
      ['mins', 'Minutes']
    ].map(([id, lbl]) =>
      `<button type="button" class="mtab${m === id ? ' active' : ''}" aria-pressed="${m === id}" data-on-click="INSIGHTS.setMetric('${id}')">${esc(INSIGHTS_T(lbl))}</button>`
    ).join('');

    const timeFmt = d.weekMinutes >= 60 ? Math.floor(d.weekMinutes / 60) + ' h ' + (d.weekMinutes % 60) + 'm' : d.weekMinutes + 'm';

    requestAnimationFrame(() => {
      box.innerHTML =
        `<div class="card-hd"><h3><i class="ph ph-chart-line-up"></i> Insights</h3>` +
          `<div class="mtabs" role="group" aria-label="14-day chart metric">${tabs}</div></div>` +
        `<div class="t-cap ins-sub"><b>${esc(INSIGHTS_T(subTitle))}</b> · ${esc(INSIGHTS_T('last 14 days'))}</div>` + this._bars(d.last14, m) +
        `<div class="ins-legend t-cap"><span><i class="ins-sw is-bar"></i>${esc(INSIGHTS_T('Bar'))} = ${esc(INSIGHTS_T(subTitle))}</span><span><i class="ins-sw is-target"></i>${esc(INSIGHTS_T('Dashed line'))} = ${esc(INSIGHTS_T(m === 'acc' ? '70% target' : m === 'mins' ? '30m goal' : 'goal ' + this.GOAL))}</span></div>` +
        `<div class="ins-week-row">` +
          this._delta('This week Qs', d.weekQuestions, d.prevWeekQuestions, '') +
          this._delta('Accuracy', d.accWeek, d.accPrev, '%') +
          `<div class="ins-stat"><span class="t-cap">Study time</span><b>${timeFmt}</b></div>` +
        `</div>` +
        (d.recent.length > 1 ? `<div class="t-cap ins-sub"><b>Score trend</b> · last ${d.recent.length} sessions</div>` + this._line(d.recent) +
          `<div class="ins-legend t-cap"><span><i class="ins-sw is-line"></i>${esc(INSIGHTS_T('Dot'))} = session score</span><span><i class="ins-sw is-target"></i>${esc(INSIGHTS_T('Dashed line'))} = 70% target</span></div>` : '') +
        `<div class="t-cap ins-sub"><b>Consistency</b> · ${d.activeDays12w} study days in 12 weeks${d.streak ? ' · ' + d.streak + '-day streak' : ''}</div>` + this._strip(d.cells) +
        `<div class="ins-legend t-cap"><span><i class="ins-sw is-active"></i>${esc(INSIGHTS_T('Filled day'))} = goal met (${this.GOAL} Q)</span><span><i class="ins-sw is-empty"></i>${esc(INSIGHTS_T('Faded day'))} = below goal or no study</span></div>`;
    });
  }
};

/* ── Pace ────────────────────────────────────────────────────────────────────
   A timed test in this app allows 90 seconds a question
   (js/features/quiz-engine.js), and every session already stores how long it
   took, so the app can say how much of that clock you use and whether the
   speed is costing accuracy. Loksewa papers are lost to pacing as often as to
   knowledge, and until now no screen mentioned time at all.
   Timed tests are the only honest figure for this: practice time runs through
   reading the explanation, so it would understate how fast you answer. */
window.PACE = {
  BUDGET: 90,
  WINDOW_DAYS: 90,
  MIN_SEC: 20,
  MIN_TOTAL: 5,

  _list(examOnly){
    const since = Date.now() - this.WINDOW_DAYS * 86400000;
    const sessions = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
    return sessions.filter(s =>
      s && (Number(s.at) || 0) >= since &&
      (Number(s.durationSec) || 0) >= this.MIN_SEC &&
      (Number(s.total) || 0) >= this.MIN_TOTAL &&
      (!examOnly || s.mode === 'exam'));
  },

  _sum(list){
    let q = 0, sec = 0, cor = 0;
    list.forEach(s => {
      q += Number(s.total) || 0;
      sec += Number(s.durationSec) || 0;
      cor += Number(s.correct) || 0;
    });
    return { q, sec, cor };
  },

  data(){
    const exam = this._list(true);
    const all = this._list(false);
    const timed = exam.length >= 2;
    const base = timed ? exam : all;
    const t = this._sum(base);
    if (!t.q || !t.sec) return { kind: 'none', sessions: all.length, timed: exam.length, q: 0 };
    const perQ = Math.round(t.sec / t.q);
    const share = t.sec / (t.q * this.BUDGET);
    const accuracy = Math.round((t.cor / t.q) * 100);
    return {
      kind: timed ? 'timed' : 'practice', sessions: all.length, timed: exam.length,
      q: t.q, perQ, share, accuracy,
      verdict: this.verdict({ timed, perQ, share, accuracy })
    };
  },

  /* Four honest readings of speed against accuracy, because "slow" is only a
     problem when it buys accuracy and "fast" only a problem when it does not. */
  verdict(d){
    const sharePct = Math.round(d.share * 100);
    if (!d.timed) {
      return 'Practice time includes reading the answer, so it overstates how long a question takes. A timed test measures your real pace \u2014 your accuracy is ' + d.accuracy + '%.';
    }
    const right = d.accuracy >= 60, quick = d.share <= 0.8;
    if (right && quick)  return 'Right and quick: ' + d.accuracy + '% right using ' + sharePct + '% of the clock. Hold this pace.';
    if (right && !quick) return 'Right but slow: ' + sharePct + '% of the clock for ' + d.accuracy + '% right, so a longer paper would run you out of time. Practise this chapter against the clock.';
    if (!right && quick) return 'Quick but wrong: ' + sharePct + '% of the clock and ' + d.accuracy + '% right. One more read of the question is cheaper than a wrong answer.';
    return 'Rushed: ' + d.accuracy + '% right using ' + sharePct + '% of the clock. Slow down until accuracy clears 60% before pushing the pace.';
  },

  /* The chapters where the clock goes, so the advice is "this chapter", not "go
     faster". Only chapters with a real number of questions appear. */
  slowest(n){
    const exam = this._list(true);
    const list = exam.length >= 2 ? exam : this._list(false);
    const map = {};
    list.forEach(s => {
      const name = s.chapterKey || s.chapter;
      if (!name) return;
      const r = map[name] || (map[name] = { name: name, q: 0, sec: 0, cor: 0 });
      r.q += Number(s.total) || 0;
      r.sec += Number(s.durationSec) || 0;
      r.cor += Number(s.correct) || 0;
    });
    return Object.keys(map).map(k => map[k])
      .filter(r => r.q >= 10 && r.sec > 0)
      .map(r => ({ name: r.name, perQ: Math.round(r.sec / r.q), accuracy: Math.round((r.cor / r.q) * 100) }))
      .sort((a, b) => b.perQ - a.perQ)
      .slice(0, (n || 3));
  },

  render(){
    const box = document.getElementById('pace-card');
    if (!box) return;
    const d = this.data();
    if (d.kind === 'none') {
      box.innerHTML = (S.prog && S.prog.total)
        ? '<section class="card"><div class="card-hd"><h3><i class="ph ph-timer"></i> Your pace</h3></div>' +
            '<p class="t-foot" style="margin-bottom:var(--sp-3);line-height:1.5">Nothing has been timed yet, so there is no pace to show. A timed test records how long each paper takes you.</p>' +
            '<button class="btn btn-secondary" type="button" data-on-click="ON.start(\'exam\')"><i class="ph ph-timer"></i> Take a timed test</button></section>'
        : '';
      return;
    }
    const used = Math.max(2, Math.min(100, Math.round(d.share * 100)));
    const barColor = d.share > 0.95 ? 'var(--danger)' : d.share > 0.8 ? 'var(--warning)' : 'var(--success)';
    const rows = this.slowest(3);

    box.innerHTML =
        '<section class="card">' +
          '<div class="card-hd"><h3><i class="ph ph-timer"></i> Your pace</h3>' +
            '<span class="ctag ta">' + (d.kind === 'timed' ? d.timed + ' timed test' + (d.timed === 1 ? '' : 's') : 'practice only') + '</span></div>' +
          '<div class="stats-row" style="margin-bottom:var(--sp-3)">' +
            '<div class="scard"><div class="sv ta2">' + d.perQ + 's</div><div class="stat-lbl">Per question</div></div>' +
            '<div class="scard"><div class="sv">' + Math.round(d.share * 100) + '%</div><div class="stat-lbl">Of the clock</div></div>' +
            '<div class="scard"><div class="sv ' + (d.accuracy >= 60 ? 'tc2' : 'tb2') + '">' + d.accuracy + '%</div><div class="stat-lbl">Right</div></div>' +
          '</div>' +
          '<div class="pb" title="' + used + '% of the ' + this.BUDGET + ' seconds a question"><div class="pb-f" style="width:' + used + '%;background:' + barColor + '"></div></div>' +
          '<p class="t-foot" style="margin-top:var(--sp-2);line-height:1.5">' + esc(d.verdict) + '</p>' +
          (rows.length
            ? '<div class="rows" style="margin-top:var(--sp-2)">' + rows.map(r =>
                '<div class="row" style="padding:.45rem 0;border-top:1px solid var(--sep-soft)">' +
                  '<span class="grow" style="font-size:.8rem;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(r.name) + '</span>' +
                  '<span class="mono" style="font-size:.75rem;color:var(--ink-2)">' + r.perQ + 's \u00b7 ' + r.accuracy + '%</span>' +
                '</div>').join('') + '</div>'
            : '') +
          (d.kind !== 'timed'
            ? '<button class="btn btn-secondary" style="margin-top:var(--sp-3)" type="button" data-on-click="ON.start(\'exam\')"><i class="ph ph-timer"></i> Take a timed test</button>'
            : '') +
        '</section>';
  }
};

window.READINESS = {
  _subjectAcc(fallbackAcc){
    const buckets = { gk: { a: 0, c: 0 }, iq: { a: 0, c: 0 }, tech: { a: 0, c: 0 } };
    const add = (lv, a, c) => {
      const l = String(lv || '').toLowerCase();
      const k = l === 'gk' ? 'gk' : l === 'iq' ? 'iq' : 'tech';
      buckets[k].a += Number(a) || 0;
      buckets[k].c += Number(c) || 0;
    };
    try {
      const refs = typeof ChapterData !== 'undefined' && ChapterData.allFileRefs ? ChapterData.allFileRefs() : [];
      const cov = (typeof S !== 'undefined' && S.cov) || {};
      refs.forEach(r => {
        const rec = cov[r.fid];
        if (!rec) return;
        let a = 0, c = 0;
        if (rec.p && typeof rec.p === 'string') {
          for (let i = 0; i < rec.p.length; i++) {
            const ch = rec.p[i];
            if (ch === '1') { a++; c++; }
            else if (ch === '2') { a++; }
          }
        }
        if (!a && Number(rec.a) > 0) {
          a = Number(rec.a) || 0;
          c = Number(rec.c) || 0;
        }
        if (a > 0) add(r.lv, a, c);
      });
    } catch (e) { /* ignore */ }

    const sessions = (typeof S !== 'undefined' && S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
    sessions.forEach(s => {
      if (!s) return;
      if (Array.isArray(s.qres) && s.qres.length) {
        s.qres.forEach(q => {
          if (!q) return;
          let lv = q.lv || s.lv || '';
          if (!lv && q.uid && typeof fidFromUid === 'function' && typeof chapterRef === 'function') {
            try { const ref = chapterRef(fidFromUid(q.uid)); if (ref) lv = ref.lv; } catch (e) { /* ignore */ }
          }
          if (lv) {
            const lk = String(lv).toLowerCase() === 'gk' ? 'gk' : String(lv).toLowerCase() === 'iq' ? 'iq' : 'tech';
            if (buckets[lk].a === 0) add(lv, 1, q.ok ? 1 : 0);
          }
        });
      } else if (s.lv && Number(s.total) > 0) {
        const lk = String(s.lv).toLowerCase() === 'gk' ? 'gk' : String(s.lv).toLowerCase() === 'iq' ? 'iq' : 'tech';
        if (buckets[lk].a === 0) add(s.lv, Number(s.total) || 0, Number(s.correct) || 0);
      }
    });

    const trackId = (typeof getReadinessTrack === 'function') ? getReadinessTrack() : 'koshi';
    const trackDef = (typeof READINESS_TRACKS !== 'undefined' && READINESS_TRACKS[trackId])
      ? READINESS_TRACKS[trackId]
      : {
          id: 'koshi',
          title: 'Koshi Paper I projection',
          passMark: 40,
          parts: [
            { key: 'tech', label: 'Tech', marks: 90 },
            { key: 'gk', label: 'GK', marks: 10 }
          ]
        };

    const calc = (k, maxMarks) => {
      const b = buckets[k];
      const hasData = b.a > 0;
      const pct = hasData ? Math.round((b.c / b.a) * 100) : Math.round(fallbackAcc);
      const r = Math.max(0, Math.min(1, pct / 100));
      const negRatio = (typeof LOKSEWA_NEGATIVE === 'number') ? LOKSEWA_NEGATIVE : 0.2;
      const netRate = Math.max(0, r - (1 - r) * negRatio);
      const marks = Math.round(maxMarks * netRate * 10) / 10;
      return { acc: pct, marks, max: maxMarks, attempted: b.a, hasData };
    };

    const breakdown = {};
    const parts = (trackDef.parts || []).map(part => {
      const item = calc(part.key, part.marks);
      breakdown[part.key] = item;
      return Object.assign({ key: part.key, label: part.label }, item);
    });
    const projectedMark = Math.max(0, Math.min(100, Math.round(parts.reduce((sum, p) => sum + p.marks, 0) * 10) / 10));
    const totalMax = parts.reduce((sum, p) => sum + p.max, 0) || 100;
    const weightedAcc = Math.round(parts.reduce((sum, p) => sum + p.acc * (p.max / totalMax), 0));
    const passMark = Number(trackDef.passMark) || 40;
    return {
      trackId: trackDef.id,
      trackTitle: trackDef.title,
      projectedMark,
      weightedAcc,
      passMark,
      passed: projectedMark >= passMark,
      gap: Math.round((projectedMark - passMark) * 10) / 10,
      parts,
      breakdown
    };
  },

  setTrack(trackId){
    if (typeof setReadinessTrack === 'function') setReadinessTrack(trackId);
    this.render();
  },

  compute(){
    let p = null;
    try { p = (typeof PROG !== 'undefined' && PROG.predict) ? PROG.predict() : null; } catch (e) { window.warnCaught && window.warnCaught('js/features/insights.js', e); }
    const total = Number(S.prog && S.prog.total) || 0;
    if (!p && total < 5) return null;

    const acc = p && typeof p.predicted === 'number' && !isNaN(p.predicted)
      ? Math.max(0, Math.min(100, p.predicted))
      : Math.round(((Number(S.prog && S.prog.correct) || 0) / Math.max(1, total)) * 100);
    const provisional = !p || !!p.provisional || (p.examSessions || 0) < 2;

    // Coverage across known question files
    let covPct = 0;
    try {
      const refs = typeof ChapterData !== 'undefined' ? ChapterData.allFileRefs() : [];
      const cov = S.cov || {};
      const started = refs.filter(r => cov[r.fid] && Number(cov[r.fid].a) > 0).length;
      covPct = refs.length ? Math.round((started / refs.length) * 100) : 0;
    } catch (e) { window.warnCaught && window.warnCaught('js/features/insights.js', e); }

    // SRS & review health
    const wrLen = (S.wr || []).filter(q => q && !q._withdrawn).length;
    const due = (typeof REV !== 'undefined' && REV.dueCount) ? REV.dueCount() : 0;
    const srsPct = wrLen === 0 ? (total >= 20 ? 90 : 60) : Math.max(10, Math.round((1 - Math.min(1, due / Math.max(8, wrLen))) * 100));

    // Recent 14-day study consistency
    let pacePct = 0;
    try {
      const ins = typeof insightsData === 'function' ? insightsData((S.prog && S.prog.sessions) || [], (S.stk && S.stk.days) || [], new Date()) : null;
      const active14 = ins ? ins.last14.filter(d => d.q > 0).length : 0;
      pacePct = Math.min(100, Math.round((active14 / 10) * 100));
    } catch (e) { window.warnCaught && window.warnCaught('js/features/insights.js', e); }

    const proj = this._subjectAcc(acc);
    const effAcc = Math.round(acc * 0.4 + proj.weightedAcc * 0.6);
    const score = Math.max(0, Math.min(100, Math.round(effAcc * 0.45 + covPct * 0.25 + srsPct * 0.15 + pacePct * 0.15)));
    return {
      score, acc, covPct, srsPct, pacePct, provisional,
      trackId: proj.trackId,
      trackTitle: proj.trackTitle,
      projectedMark: proj.projectedMark,
      weightedAcc: proj.weightedAcc,
      passMark: proj.passMark,
      passed: proj.passed,
      gap: proj.gap,
      parts: proj.parts,
      breakdown: proj.breakdown,
      confidence: p ? (p.confidence || 'Low') : 'Low',
      margin: p ? (p.margin || 12) : 15
    };
  },
  render(){
    const card = $('readiness-card');
    if (!card) return;
    const r = this.compute();
    if (!r) { card.hidden = true; return; }
    card.hidden = false;
    const v = r.score;
    const cls = v >= 70 ? '' : v >= 50 ? 'warn' : 'low';
    const weakest = (typeof TODAY_PLAN !== 'undefined' && TODAY_PLAN._weakest) ? TODAY_PLAN._weakest(2) : [];
    const weakBtn = weakest.length && typeof HEATMAP !== 'undefined' && typeof ChapterData !== 'undefined'
      ? (() => {
          const allRefs = ChapterData.allFileRefs();
          const match = allRefs.find(ref => ChapterData.chapterName(ref.lv, ref.ch) === weakest[0].chapter);
          return match
            ? `<button type="button" class="btn btn-sm btn-solid" data-on-click="HEATMAP.drillChapter('${escAttrJs(match.lv)}','${escAttrJs(match.ch)}')"><i class="ph ph-target"></i> Drill ${esc(weakest[0].chapter)}</button>`
            : '';
        })()
      : '';

    const factor = (label, val) =>
      `<div class="rd-factor">` +
        `<div class="rd-f-top"><span>${esc(INSIGHTS_T(label))}</span><span class="mono">${val}%</span></div>` +
        `<div class="pb"><div class="pb-f" style="width:${val}%;background:${val >= 70 ? 'var(--success)' : val >= 45 ? 'var(--accent)' : 'var(--warning)'}"></div></div>` +
      `</div>`;

    const tracks = [['koshi', 'Koshi'], ['sangh', 'Sangh'], ['gandaki', 'Gandaki']];
    const trackSwitch =
      `<div class="rd-track-seg" role="group" aria-label="${esc(INSIGHTS_T('Exam readiness track'))}">` +
        tracks.map(([id, lbl]) =>
          `<button type="button" class="rd-track-btn${r.trackId === id ? ' on' : ''}" aria-pressed="${r.trackId === id ? 'true' : 'false'}" data-on-click="READINESS.setTrack('${id}')">${esc(lbl)}</button>`
        ).join('') +
      `</div>`;

    const projBadge = r.passed
      ? `<span class="rd-pass ok">+${r.gap} above ${r.passMark} pass</span>`
      : `<span class="rd-pass low">${Math.abs(r.gap)} below ${r.passMark} pass</span>`;
    const subjLine = (r.parts && r.parts.length)
      ? `<div class="rd-gandaki">` +
          `<div class="rd-g-top"><span><i class="ph ph-exam"></i> ${esc(INSIGHTS_T(r.trackTitle))}: <b class="mono">${r.projectedMark} / 100</b> <span class="t-cap">(with −0.2 negative marking)</span></span>${projBadge}</div>` +
          `<div class="rd-g-row">` +
            `<div class="rd-g-parts">` +
              r.parts.map(pt =>
                `<span>${esc(pt.label)} (${pt.max}%): <b class="mono">${pt.marks}/${pt.max}</b>${pt.hasData ? ' · ' + pt.acc + '%' : ''}</span>`
              ).join('') +
            `</div>` +
            trackSwitch +
          `</div>` +
        `</div>`
      : '';

    card.innerHTML =
      `<div class="card-hd"><h3><i class="ph ph-gauge"></i> ${esc(INSIGHTS_T('Exam readiness'))}</h3>` +
        `<span class="ctag ${r.provisional ? 'ta' : 'tg'}" id="readiness-conf">${esc(r.provisional ? INSIGHTS_T('Provisional · take 2 timed tests') : (r.confidence + ' confidence · ± ' + r.margin + '%'))}</span>` +
      `</div>` +
      `<div class="rd-hero">` +
        `<div class="readiness-val ${cls}" id="readiness-val">${v}%</div>` +
        `<div class="rd-hero-bar"><div class="pb"><div class="pb-f" id="readiness-fill" style="width:${v}%;background:${v >= 70 ? 'var(--success)' : v >= 50 ? 'var(--warning)' : 'var(--danger)'}"></div></div>` +
        `<p class="t-foot rd-detail" id="readiness-detail">${weakest.length ? 'Focus next on: ' + weakest.map(w => '<b>' + esc(w.chapter) + '</b> (' + w.accuracy + '%)').join(' · ') : esc(INSIGHTS_T('Balanced across chapters so far. Keep timed tests weekly.'))}</p></div>` +
      `</div>` +
      subjLine +
      `<div class="rd-factors">` +
        factor('Accuracy', r.acc) +
        factor('Syllabus coverage', r.covPct) +
        factor('Review health', r.srsPct) +
        factor('14-day pace', r.pacePct) +
      `</div>` +
      (weakBtn || r.provisional
        ? `<div class="bg rd-actions">${weakBtn}${r.provisional ? '<button type="button" class="btn btn-sm btn-quiet" data-on-click="ON.start(\'exam\')"><i class="ph ph-timer"></i> ' + esc(INSIGHTS_T('Take a timed test')) + '</button>' : ''}</div>`
        : '');
  }
};

window.BADGES_UI = {
  _booted: false,
  DEFS: [
    { id:'first_100',   icon:'ph-plant',         name:'First 100',     need:s => (s.prog.total||0) >= 100,   prog:s => [Math.min(100, s.prog.total||0), 100, 'Q'] },
    { id:'half_500',    icon:'ph-books',         name:'500 answered',  need:s => (s.prog.total||0) >= 500,   prog:s => [Math.min(500, s.prog.total||0), 500, 'Q'] },
    { id:'master_1k',   icon:'ph-crown',         name:'1,000 Club',    need:s => (s.prog.total||0) >= 1000,  prog:s => [Math.min(1000, s.prog.total||0), 1000, 'Q'] },
    { id:'streak_7',    icon:'ph-fire',          name:'7-day streak',  need:() => STREAK.currentStreak() >= 7,  prog:() => [Math.min(7, STREAK.currentStreak()), 7, 'd'] },
    { id:'streak_30',   icon:'ph-mountains',     name:'30-day streak', need:() => STREAK.currentStreak() >= 30, prog:() => [Math.min(30, STREAK.currentStreak()), 30, 'd'] },
    { id:'timed_80',    icon:'ph-timer',         name:'Mock Pro',      need:s => (s.prog.sessions||[]).some(x => x && x.mode==='exam' && (x.pct||0)>=80) },
    { id:'perfect_exam',icon:'ph-medal',         name:'Perfect paper', need:s => (s.prog.sessions||[]).some(x => x && x.mode==='exam' && x.pct===100) },
    { id:'bookmark_50', icon:'ph-star',          name:'50 saved',      need:s => (s.bk||[]).length >= 50,      prog:s => [Math.min(50, (s.bk||[]).length), 50, ''] },
    { id:'due_clear',   icon:'ph-target',        name:'Caught up',     need:() => S.wr && S.wr.length > 20 && REV.dueCount() === 0 }
  ],
  render(){
    /* Home's rail no longer carries the badges; Progress paints its own copy. */
    const slot = $('badges-strip-2') || $('badges-strip');
    if (!slot) return;
    if (!S.prog.badges) S.prog.badges = {};
    let changed = false;
    const newlyUnlocked = [];
    this.DEFS.forEach(d => {
      try {
        if (!S.prog.badges[d.id] && d.need(S)) {
          S.prog.badges[d.id] = new Date().toISOString().slice(0,10);
          changed = true;
          newlyUnlocked.push(d.name);
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/features/insights.js', e); }
    });
    if (changed) {
      _save(LS.PROG, S.prog);
      if (this._booted && typeof toast === 'function' && newlyUnlocked.length) {
        toast(INSIGHTS_T('Milestone unlocked: {name}', { name: newlyUnlocked[0] }));
      }
    }
    this._booted = true;

    const earned = this.DEFS.filter(d => S.prog.badges[d.id]).length;
    if (!earned && this.DEFS.length === 0) { slot.innerHTML = ''; return; }

    // Next quantitative milestone closest to completion
    let nextHTML = '';
    const pending = this.DEFS
      .filter(d => !S.prog.badges[d.id] && typeof d.prog === 'function')
      .map(d => {
        const [cur, tgt, unit] = d.prog(S);
        return { d, cur, tgt, unit, pct: Math.min(99, Math.round((cur / Math.max(1, tgt)) * 100)) };
      })
      .sort((a, b) => b.pct - a.pct);
    if (pending.length) {
      const n = pending[0];
      nextHTML =
        `<div class="badge-next">` +
          `<div class="badge-next-hd"><span class="t-cap"><b>${esc(INSIGHTS_T('Next milestone'))}:</b> ${esc(n.d.name)}</span>` +
          `<span class="t-cap mono">${n.cur}/${n.tgt}${n.unit}</span></div>` +
          `<div class="pb"><div class="pb-f" style="width:${Math.max(4, n.pct)}%;background:var(--accent)"></div></div>` +
        `</div>`;
    }

    requestAnimationFrame(() => {
      slot.innerHTML =
        '<div class="card"><div class="card-hd"><h3><i class="ph ph-medal"></i> Achievements</h3>' +
          '<span class="t-cap mono">' + earned + ' / ' + this.DEFS.length + '</span></div>' +
          '<div class="badge-grid" role="group" aria-label="Achievements">' +
            this.DEFS.map(d => {
              const got = !!S.prog.badges[d.id];
              return '<div class="badge-cell' + (got ? ' is-got' : '') + '" title="' + esc(d.name) + (got ? ' (' + S.prog.badges[d.id] + ')' : ' (locked)') + '">' +
                '<i class="ph ' + d.icon + '" aria-hidden="true"></i>' +
                '<span class="t-cap">' + esc(d.name) + '</span>' +
              '</div>';
            }).join('') +
          '</div>' + nextHTML + '</div>';
    });
  }
};

window.WEEKLY_BOARD = {
  _cache: {},
  async _fetch(id){
    if (this._cache[id] !== undefined) return this._cache[id];
    if (!S.online || S.forcedOffline || !S.user || !S.user.token) {
      this._cache[id] = null;
      return null;
    }
    try {
      const r = await netFetch(APPS, {
        method:'POST', headers:{'Content-Type':'text/plain'},
        body: JSON.stringify({ action:'getWeeklyStanding',
          username:S.user.username, token:S.user.token, weeklyId:id })
      }, 15000);
      const res = await r.json();
      const val = (res && res.success && res.ready && res.attempted) ? res : null;
      this._cache[id] = val;
      return val;
    } catch(e){ this._cache[id] = null; return null; }
  },
  async render(){
    const slot = $('weekly-board-slot-2') || $('weekly-board-slot');
    if (!slot) return;
    slot.innerHTML = '';
    if (typeof WEEKLY === 'undefined') return;

    const sets = WEEKLY.sets || [];
    const attempts = WEEKLY.attempts || {};
    const closed = sets.filter(s => s && s.released && !WEEKLY.examOpen(s) && attempts[s.id]);
    if (!closed.length) return;

    closed.sort((a,b) =>
      (attempts[b.id].submittedAt || 0) - (attempts[a.id].submittedAt || 0));
    const s = closed[0];
    const a = attempts[s.id];
    const st = a.standing || await this._fetch(s.id);
    if (!st || !st.rank) return;

    const pct = st.percentile || 0;
    const icon = pct >= 90 ? 'ph-trophy' : pct >= 75 ? 'ph-target' : pct >= 50 ? 'ph-thumbs-up' : 'ph-trend-up';
    const topPct = Math.max(1, 100 - pct);
    const beat = Math.max(0, st.total - st.rank);

    requestAnimationFrame(() => {
      slot.innerHTML =
        '<section class="card" style="border-color:var(--accent-line)">' +
          '<div class="card-hd"><h3><i class="ph ' + icon + '"></i> Weekly leaderboard</h3>' +
            '<span class="ctag ta">' + esc(s.title) + '</span></div>' +
          '<div class="stats-row" style="margin-bottom:var(--sp-3)">' +
            '<div class="scard"><div class="sv ta2">' + st.rank + '</div><div class="stat-lbl">Your rank</div></div>' +
            '<div class="scard"><div class="sv">' + st.total + '</div><div class="stat-lbl">Attempts</div></div>' +
            '<div class="scard"><div class="sv tcy">' + (a.pct || 0) + '%</div><div class="stat-lbl">Your score</div></div>' +
            '<div class="scard"><div class="sv">' + (st.avgPct || 0) + '%</div><div class="stat-lbl">Average</div></div>' +
          '</div>' +
          '<p class="t-foot">Top ' + topPct + '% of students. You beat ' + beat + ' of them.</p>' +
        '</section>';
    });
  }
};

window.SERVER_PROG = {
  _loaded:false, _loading:false, _sort:'most', _rows:[],

  SORT_LABEL:{ most:'Most done first', least:'Least done first', name:'A to Z' },

  toggleSort(){
    this._sort = this._sort === 'most' ? 'least' : this._sort === 'least' ? 'name' : 'most';
    const el = $('srv-sort-label'); if (el) el.textContent = this.SORT_LABEL[this._sort];
    this.render();
  },

  async load(force){
    const listEl = $('srv-list');
    if (!listEl) return;
    if (this._loaded && !force) { this.render(); return; }
    if (this._loading) return;
    this._loading = true;

    listEl.innerHTML = '<div class="sk-block"><div class="skeleton sk-80"></div><div class="skeleton sk-60"></div><div class="skeleton sk-100"></div></div>';

    let online = true;
    try { online = (typeof S !== 'undefined' && S.online && !S.forcedOffline); } catch (e) { window.warnCaught && window.warnCaught('js/features/insights.js', e); }
    if (!online) {
      listEl.innerHTML = '<div class="empty"><div class="empty-i"><i class="ph ph-wifi-slash"></i></div>' +
        '<p>You are offline</p><p>This screen reads from your account, so it needs a connection.</p></div>';
      this._loading = false;
      return;
    }

    let backendUrl = '';
    try {
      if (typeof ABHYAS_CONFIG !== 'undefined') {
        backendUrl = (typeof abhyasEndpointFor === 'function' && abhyasEndpointFor('getProgress') === 'supabase')
          ? (ABHYAS_CONFIG.SUPABASE_URL || '')
          : (ABHYAS_CONFIG.GAS_URL || '');
      }
      if (!backendUrl && typeof APPS !== 'undefined') backendUrl = APPS;
    } catch (e) { window.warnCaught && window.warnCaught('js/features/insights.js', e); }
    if (!backendUrl) {
      listEl.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>The backend address is not configured.</span></div>';
      this._loading = false;
      return;
    }

    try {
      const targetUrl = (typeof abhyasProxyUrl === 'function') ? abhyasProxyUrl(backendUrl) : backendUrl;
      const r = await fetch(targetUrl, {
        method:'POST', headers:{ 'Content-Type':'text/plain' },
        body: JSON.stringify({ action:'getProgress', username:S.user.username, token:S.user.token })
      });
      const res = await r.json();
      if (!res || !res.success || !res.data) {
        listEl.innerHTML = '<div class="empty"><div class="empty-i"><i class="ph ph-tray"></i></div>' +
          '<p>Nothing recorded yet</p><p>Finish a quiz and your per-file coverage shows up here.</p></div>';
        this._loaded = true; this._loading = false;
        return;
      }
      /* Large progress records are gzipped by syncEncode; small ones are
         still plain JSON. Always use the shared decoder here — JSON.parse
         alone fails on the gz1: payload and prints the compressed bytes. */
      const payload = (typeof res.data === 'string')
        ? (typeof syncDecode === 'function' ? await syncDecode(res.data) : JSON.parse(res.data))
        : res.data;
      this._compute(payload);
      this._loaded = true;
    } catch(e){
      listEl.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' +
        esc(/JSON|token|Unexpected/i.test(e.message || '')
          ? 'Your server progress could not be decoded. Your local progress is still safe; try again.'
          : (e.message || 'Could not load your coverage.')) +
        ' <button type="button" class="btn btn-sm btn-quiet" data-on-click="SERVER_PROG.load(true)">Try again</button></span></div>';
      this._loading = false;
      return;
    }
    this._loading = false;
    this.render();
  },

  _compute(data){
    const sessions = (data && data.prog && Array.isArray(data.prog.sessions)) ? data.prog.sessions : [];
    const byFile = new Map();
    sessions.forEach(sess => {
      if (!sess) return;
      (Array.isArray(sess.qres) ? sess.qres : []).forEach(q => {
        if (!q || !q.uid) return;
        const fid = typeof fidFromUid === 'function' ? fidFromUid(q.uid) : String(q.uid).replace(/_\d+$/, '');
        if (!byFile.has(fid)) byFile.set(fid, { fid, attempted:0, correct:0, wrong:0, practised:new Set() });
        const rec = byFile.get(fid);
        rec.attempted++;
        if (q.ok) rec.correct++; else rec.wrong++;
        rec.practised.add(q.uid);
      });
    });

    if (data && data.cov && typeof data.cov === 'object') {
      Object.keys(data.cov).forEach(fid => {
        const c = data.cov[fid];
        if (!c || typeof c !== 'object') return;
        const practised = new Set();
        String(c.p || '').split('').forEach((ch, i) => { if (ch !== '0') practised.add(fid + '_' + i); });
        const att = Number(c.a) || 0, cor = Number(c.c) || 0;
        byFile.set(fid, { fid, attempted: att, correct: cor, wrong: Math.max(0, att - cor), practised });
      });
    }
    const refMap = new Map();
    if (typeof ChapterData !== 'undefined') {
      ChapterData.allFileRefs().forEach(r => refMap.set(r.fid, r));
    }

    const rows = [];
    byFile.forEach(rec => {
      const found = refMap.get(rec.fid);
      const meta = found
        ? { lv:found.lv, ch:found.ch, book:found.book, subtopic:found.subtopic,
            name: ChapterData.chapterName(found.lv, found.ch) + ' — ' + found.book + ' — ' + found.subtopic }
        : { lv:'', ch:'', book:'', subtopic:'', name:rec.fid };
      const total = (typeof S !== 'undefined' && S.fcount && S.fcount[rec.fid]) || null;
      const practised = rec.practised.size;
      rows.push({ ...rec, practised, total, pct: total ? Math.round((practised / total) * 100) : null, ...meta });
    });
    this._rows = rows;
  },

  render(){
    const listEl = $('srv-list'), summaryEl = $('srv-summary'), levelSel = $('srv-filter-level');
    if (!listEl || !summaryEl) return;

    if (!this._rows.length) {
      listEl.innerHTML = '<div class="empty"><div class="empty-i"><i class="ph ph-tray"></i></div>' +
        '<p>Nothing recorded yet</p><p>Finish a quiz and your per-file coverage shows up here.</p></div>';
      summaryEl.innerHTML = '';
      return;
    }

    if (levelSel && levelSel.options.length <= 1 && typeof ChapterData !== 'undefined') {
      [...new Set(this._rows.map(r => r.lv).filter(Boolean))].sort().forEach(lv => {
        const o = document.createElement('option');
        o.value = lv; o.textContent = ChapterData.levelLabel(lv);
        levelSel.appendChild(o);
      });
    }

    const lvFilter = levelSel ? levelSel.value : '';
    const search = (($('srv-search') || {}).value || '').toLowerCase().trim();
    const onlyStarted = ($('srv-only-started') || {}).checked;

    let rows = this._rows.slice();
    if (lvFilter)    rows = rows.filter(r => r.lv === lvFilter);
    if (search)      rows = rows.filter(r => (r.name || '').toLowerCase().includes(search));
    if (onlyStarted) rows = rows.filter(r => r.practised > 0);

    if (this._sort === 'most')       rows.sort((a,b) => (b.pct ?? -1) - (a.pct ?? -1) || b.practised - a.practised);
    else if (this._sort === 'least') rows.sort((a,b) => (a.pct ?? 999) - (b.pct ?? 999) || a.practised - b.practised);
    else                             rows.sort((a,b) => (a.name || '').localeCompare(b.name || ''));

    const totalFiles = this._rows.length;
    const started = this._rows.filter(r => r.practised > 0).length;
    const done = this._rows.filter(r => r.pct !== null && r.pct >= 100).length;
    summaryEl.innerHTML =
      '<div class="sc"><div class="sv tcy">' + totalFiles + '</div><div class="stat-lbl">Files seen</div></div>' +
      '<div class="sc"><div class="sv ta2">' + started + '</div><div class="stat-lbl">Started</div></div>' +
      '<div class="sc"><div class="sv tc2">' + done + '</div><div class="stat-lbl">Finished</div></div>';

    if (!rows.length) {
      listEl.innerHTML = '<div class="empty"><div class="empty-i"><i class="ph ph-magnifying-glass"></i></div>' +
        '<p>Nothing matches</p><p>Try a shorter search, or clear the level filter.</p></div>';
      return;
    }

    requestAnimationFrame(() => {
      listEl.innerHTML = rows.map(r => {
        const pct = r.pct;
        const barColor = pct === null ? 'var(--sep-strong)' : pct >= 75 ? 'var(--success)' : pct >= 40 ? 'var(--accent)' : 'var(--info)';
        const acc = r.attempted ? Math.round((r.correct / r.attempted) * 100) : 0;
        const chapter = r.ch && typeof ChapterData !== 'undefined' ? ChapterData.chapterName(r.lv, r.ch) : r.ch;
        return '<div class="srv-row">' +
          '<div class="srv-row-top">' +
            '<div class="grow">' +
              '<div class="srv-name">' + esc(r.subtopic || r.fid) + '</div>' +
              '<div class="srv-sub">' + esc(r.book || '') + (chapter ? ' · ' + esc(chapter) : '') + '</div>' +
            '</div>' +
            '<div class="right" style="flex-shrink:0">' +
              (pct === null
                ? '<span class="mono t-foot">' + r.practised + ' done</span>'
                : '<span class="mono" style="font-size:var(--fs-t3);font-weight:700">' + pct + '%</span>' +
                  '<div class="t-cap mono">' + r.practised + '/' + r.total + '</div>') +
            '</div>' +
          '</div>' +
          '<div class="pb"><div class="pb-f" style="width:' + (pct ?? Math.min(100, r.practised)) + '%;background:' + barColor + ';transition:width 0.4s ease-out"></div></div>' +
          '<div class="srv-meta">' +
            '<span>' + r.attempted + ' attempts</span>' +
            '<span style="color:var(--success)">' + r.correct + ' correct</span>' +
            '<span style="color:var(--danger)">' + r.wrong + ' missed</span>' +
            (r.attempted ? '<span>' + acc + '% accuracy</span>' : '') +
          '</div>' +
        '</div>';
      }).join('');
    });
  }
};

window.FORECAST = {
  render(){
    const box = document.getElementById('forecast-slot-2') || document.getElementById('forecast-slot');
    if (!box) return;
    const sessions = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
    const since = Date.now() - 14 * 86400000;
    const recent = sessions.filter(s => s && (Number(s.at) || 0) >= since);
    if (recent.length < 3){ box.innerHTML = ''; return; }
    const total = recent.reduce((n, s) => n + (Number(s.total) || 0), 0);
    const perDay = total / 14;
    if (perDay < 1){ box.innerHTML = ''; return; }
    const allRefs = (typeof ChapterData !== 'undefined') ? ChapterData.allFileRefs() : [];
    const cov = S.cov || {}, fcount = S.fcount || {};
    const _fcLabels = { level7:'Level 7', level5:'Level 5', gk:'GK', iq:'IQ' };
    const levels = LEVELS.map(lv => [lv, _fcLabels[lv] || LEVEL_LABELS[lv] || lv]);
    const lines = [];
    for (const entry of levels){
      const lv = entry[0], label = entry[1];
      const refs = allRefs.filter(r => r.lv === lv);
      if (!refs.length) continue;
      let totalQ = 0, seen = 0, missing = 0;
      refs.forEach(r => {
        const n = fcount[r.fid];
        if (n == null){ missing++; return; }
        totalQ += n;
        const c = cov[r.fid];
        if (c && c.p) for (let i = 0; i < c.p.length; i++) if (c.p[i] !== '0') seen++;
      });
      if (missing > 0 || totalQ === 0) continue;
      const remaining = Math.max(0, totalQ - seen);
      const days = Math.ceil(remaining / perDay);
      if (!isFinite(days)) continue;
      lines.push({ label: label, seen: seen, totalQ: totalQ, remaining: remaining, days: days, target: new Date(Date.now() + days * 86400000) });
    }
    if (!lines.length){ box.innerHTML = ''; return; }
    
    requestAnimationFrame(() => {
      /* One line per level: what is left and when it lands. The old copy put a
         count, a projection and a raw date in a sentence nobody scanned. */
      const short = (d) => fmtDate(d, { day: 'numeric', month: 'short' });
      box.innerHTML =
        '<div class="card">' +
          '<div class="card-hd"><h3><i class="ph ph-trend-up"></i> At this pace</h3></div>' +
          '<p class="t-foot" style="margin-bottom:var(--sp-3);line-height:1.5">About <b>' + perDay.toFixed(1) + ' questions a day</b> over the last two weeks.</p>' +
          '<div class="fc-lines">' +
            lines.map(function(l){
              return '<div class="fc-line"><b>' + esc(l.label) + '</b>' +
                '<span>' + l.seen + '/' + l.totalQ + '</span>' +
                (l.remaining === 0
                  ? '<em class="fc-done">Done</em>'
                  : '<em>' + short(l.target) + '</em>') + '</div>';
            }).join('') +
          '</div>' +
        '</div>';
    });
  }
};

window.DIGEST = {
  render(){
    const boxes = [
      document.getElementById('digest-slot-2'),
      document.getElementById('digest-slot')
    ].filter(Boolean);
    if (!boxes.length) return;

    const sessions = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
    const since = Date.now() - 7 * 86400000;
    const recent = sessions.filter(s => s && (Number(s.at) || 0) >= since);

    if (recent.length < 2){
      boxes.forEach(b => { b.innerHTML = ''; });
      return;
    }

    let answered = 0, correct = 0;
    const dayCount = {}, chapMiss = {};
    recent.forEach(function(s){
      answered += Number(s.total) || 0;
      correct += Number(s.correct) || 0;
      const k = new Date(s.at).toDateString();
      dayCount[k] = (dayCount[k] || 0) + (Number(s.total) || 0);
      const c = s.chapter || 'Other';
      chapMiss[c] = (chapMiss[c] || 0) + ((Number(s.total) || 0) - (Number(s.correct) || 0));
    });
    const pct = answered ? Math.round((correct / answered) * 100) : 0;
    const bestDay = Object.entries(dayCount).sort((a, b) => b[1] - a[1])[0];
    const worstChapter = Object.entries(chapMiss).sort((a, b) => b[1] - a[1])[0];

    requestAnimationFrame(() => {
      const html =
        '<div class="card">' +
          '<div class="card-hd"><h3><i class="ph ph-chart-bar"></i> This week</h3>' +
            '<span class="ctag ta">last 7 days</span></div>' +
          '<div class="g4" style="margin-bottom:var(--sp-3)">' +
            '<div class="sc"><div class="sv tcy">' + answered + '</div><div class="stat-lbl">Answered</div></div>' +
            '<div class="sc"><div class="sv ' + (pct >= 70 ? 'tc2' : pct >= 50 ? 'ta2' : 'tb2') + '">' + pct + '%</div><div class="stat-lbl">Accuracy</div></div>' +
            '<div class="sc"><div class="sv">' + recent.length + '</div><div class="stat-lbl">Sessions</div></div>' +
            '<div class="sc"><div class="sv">' + Object.keys(dayCount).length + '</div><div class="stat-lbl">Active days</div></div>' +
          '</div>' +
          (bestDay ? '<div class="t-foot">Best day: <b>' + esc(bestDay[0]) + '</b> (' + bestDay[1] + ' answered)</div>' : '') +
          (worstChapter && worstChapter[1] > 0 ? '<div class="t-foot" style="margin-top:2px">Needs work: <b>' + esc(worstChapter[0]) + '</b> (' + worstChapter[1] + ' missed)</div>' : '') +
        '</div>';

      boxes.forEach(b => { b.innerHTML = html; });
    });
  }
};

window.HARDEST20 = {
  COUNT: 20,
  async build(){
    if (!QSEARCH._index) await QSEARCH._build();
    const list = QSEARCH._index || [];
    if (!list.length) return [];
    const scored = [];
    for (let i = 0; i < list.length; i++){
      const q = list[i];
      const hist = QHIST.forUid(q);
      if (!hist || hist.seen < 2) continue;
      const rate = hist.correct / hist.seen;
      if (rate >= 0.7) continue;
      scored.push({ q: q, miss: WRONGBY.missCount(q), rate: rate });
    }
    scored.sort(function(a, b){
      if (b.miss !== a.miss) return b.miss - a.miss;
      return a.rate - b.rate;
    });
    return scored.slice(0, this.COUNT).map(function(x){ return x.q; });
  },
  async start(){
    QUIZ._showLoader('Finding your hardest questions\u2026');
    let picked = [];
    try { picked = await this.build(); } catch (e) { window.warnCaught && window.warnCaught('js/features/insights.js', e); }
    QUIZ._hideLoader();
    if (!picked.length){ toast(typeof I18N !== 'undefined' ? I18N.t('Practice a few chapters first — then this drills the ones you keep missing.') : 'Practice a few chapters first — then this drills the ones you keep missing.', 5000); return; }
    QUIZ.startWith(picked, 'flashcard', '\ud83c\udfaf Your hardest ' + picked.length, { sessionKind: 'drill' });
  }
};