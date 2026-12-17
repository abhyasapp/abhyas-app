// js/features/progress.js — running totals + weighted prediction + progress view.

const PROG = {
  track(correct){
    { const _d = today(); if(!S._tc || S._tc.d !== _d) S._tc = { d: _d, n: 0 }; S._tc.n++; if(S._tc.n === 5) STREAK.markToday(); }
    S.prog.total = (S.prog.total || 0) + 1;
    if(correct) S.prog.correct = (S.prog.correct || 0) + 1;
    PROG._saveSoon();
    PROG._paintHomeSoon();
  },

  /* Every answer used to repaint the Home counters and recompute due counts.
     One paint per frame keeps the same feedback without the repeated work. */
  _homePaint: 0,
  _paintHomeSoon(){
    if(PROG._homePaint) return;
    const run = () => {
      PROG._homePaint = 0;
      if (typeof HOME !== 'undefined') HOME.updateBadges();
    };
    PROG._homePaint = (typeof requestAnimationFrame === 'function')
      ? requestAnimationFrame(run)
      : setTimeout(run, 16);
  },

  /* Longest run of correct answers is a personal best across every practice
     session. Kept small and persisted with the rest of progress so it syncs. */
  noteRun(n){
    const run = Math.max(0, Math.floor(Number(n) || 0));
    if(!S.prog || typeof S.prog !== 'object') S.prog = { total: 0, correct: 0, sessions: [] };
    const prev = Math.max(0, Math.floor(Number(S.prog.bestRun) || 0));
    if(run > prev){ S.prog.bestRun = run; PROG._saveSoon(); return { bestRun: run, isBest: true, previous: prev }; }
    return { bestRun: prev, isBest: false, previous: prev };
  },

  _st: null,
  _saveSoon(){
    if(PROG._st) clearTimeout(PROG._st);
    PROG._st = setTimeout(() => { PROG._st = null; _save(LS.PROG, S.prog); }, 150);
  },
  flushNow(){
    if(PROG._st){ clearTimeout(PROG._st); PROG._st = null; _save(LS.PROG, S.prog); }
  },

  /* History is never thrown away. This used to keep only the newest 50 sessions and drop the rest
     on every save. Now the newest DETAIL_KEEP sessions keep their per-question results (qres, used
     for "times missed" and question history); older ones keep their summary line (date, chapter,
     score, time, kind) and lose only that bulky per-question list. Totals are unaffected. */
  DETAIL_KEEP: 300,
  _compact(){
    const a = S.prog.sessions;
    for (let i = PROG.DETAIL_KEEP; i < a.length; i++) {
      const x = a[i];
      if (x && x.qres) { const { qres, ...summary } = x; a[i] = summary; }  
    }
  },

  recordSession(sess){
    if (!sess) return;
    if(!Array.isArray(S.prog.sessions)) S.prog.sessions = [];
    S.prog.sessions.unshift(sess);
    PROG._compact();
    _save(LS.PROG, S.prog);

    try { if (typeof WRONGBY !== 'undefined') WRONGBY._missCache = null; } catch (e) { window.warnCaught && window.warnCaught('js/features/progress.js', e); }
    try { if (typeof QHIST !== 'undefined') QHIST._cache = null; } catch (e) { window.warnCaught && window.warnCaught('js/features/progress.js', e); }

    if (typeof HOME !== 'undefined') HOME.render();
    /* The day's paper card reads these sessions, so it repaints when one lands. */
    try { document.dispatchEvent(new CustomEvent('abhyas:progress-updated')); } catch (e) { /* old browser */ }

    /* The day's paper makes its own Drive copy, once the results have painted.
       afterPaper() looks at Drive first, so a second paper in the day costs
       nothing and a signed-out student is left alone. */
    if (sess.dailyPaper && typeof CLOUD_UI !== 'undefined' && CLOUD_UI.afterPaper) {
      setTimeout(() => { try { CLOUD_UI.afterPaper().catch(() => {}); } catch (e) { /* Drive is optional */ } }, 1500);
    }
  },

  /* A prediction is a claim about an exam, so it is only made from exam-mode
     practice and only as precise as the number of sessions allows. Three
     practice runs used to be shown as "72% ± 3%" — a precision the data never
     had, and no timed test at all was still called a predicted exam score. */
  predict(){
    const sessions = (S.prog.sessions||[]).filter(s => s && s.total > 0).slice(0,20);
    if(sessions.length < 3) return null;
    let wSum = 0, vSum = 0;
    sessions.forEach((s,i)=>{
      const recencyW = 1 - (i/sessions.length)*0.5;
      const modeW = s.mode==='exam' ? 1.5 : 1.0;
      const w = recencyW * modeW;
      vSum += (Number(s.pct) || 0) * w;
      wSum += w;
    });
    if (wSum <= 0) return null;
    
    const predicted = Math.round(vSum/wSum);
    if (!isFinite(predicted)) return null;
    
    const pcts = sessions.map(s=>Number(s.pct) || 0);
    const mean = pcts.reduce((a,b)=>a+b,0)/pcts.length;
    const variance = pcts.reduce((a,b)=>a+(b-mean)**2,0)/pcts.length;
    const stdDev = Math.round(Math.sqrt(variance)) || 0;
    const examSessions = sessions.filter(s => s.mode === 'exam').length;
    const n = sessions.length;
    /* Confidence is a statement about the sample, so it can never be better
       than the sample size allows. */
    const confidence = (n >= 20 && examSessions >= 2 && stdDev <= 12) ? 'High'
      : (n >= 10 && stdDev <= 18) ? 'Medium'
      : 'Low';
    /* A ±3% band on four sessions is noise dressed as precision: the floor
       widens with every session still missing. */
    const floor = n >= 20 ? 5 : n >= 10 ? 8 : 12;
    return {
      predicted, margin: Math.max(floor, stdDev), confidence,
      sampleSize: n, examSessions,
      /* No timed test yet: the number is the student's practice accuracy, not
         an exam prediction, and the card says so. */
      provisional: examSessions === 0
    };
  },

  /* Aggregate the compact calibration record saved with each session. Older
     sessions simply have no record, so this never invents confidence data. */
  calibration(){
    const sessions = (S.prog && Array.isArray(S.prog.sessions) ? S.prog.sessions : [])
      .filter(s => s && s.calibration && Number(s.calibration.tagged) > 0)
      .slice(0, 20);
    if(!sessions.length) return null;
    const sum = (key) => sessions.reduce((n, s) => n + (Number(s.calibration[key]) || 0), 0);
    const sure = sum('sure'), sureCorrect = sum('sureCorrect');
    const unsure = sum('unsure'), unsureCorrect = sum('unsureCorrect');
    const guessed = sum('guessed'), guessedCorrect = sum('guessedCorrect');
    const tagged = sum('tagged');
    const surePct = sure ? Math.round((sureCorrect / sure) * 100) : null;
    const unsurePct = unsure ? Math.round((unsureCorrect / unsure) * 100) : null;
    const guessPct = guessed ? Math.round((guessedCorrect / guessed) * 100) : null;
    /* A verdict needs enough signal to mean anything: a handful of "sure"
       answers can be all right, or all lucky. Below the threshold the report
       shows the rows and says the verdict is still waiting. */
    const enough = tagged >= 10;
    const verdict = !enough ? 'sample'
      : (surePct !== null && sure >= 3 && surePct < 70) ? 'overconfident'
      : (guessPct !== null && guessed >= 3 && guessPct >= 50) ? 'underconfident'
      : 'calibrated';
    return {
      sessions: sessions.length,
      tagged, sure, sureCorrect, surePct,
      unsure, unsureCorrect, unsurePct,
      guessed, guessedCorrect, guessPct,
      confidentMisses: sum('confidentMisses'),
      enough, verdict
    };
  },

  /* The calibration report: how sure the learner felt against how often they
     were actually right. It is the one number that separates "I know it" from
     "I have seen it", and it is built only from the compact record each
     session saves — older sessions simply contribute nothing. */
  renderCalibration(){
    const el = document.getElementById('calibration-card');
    if (!el) return;
    const c = PROG.calibration();
    if (!c || !c.tagged) { el.hidden = true; el.innerHTML = ''; return; }
    el.hidden = false;
    const T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);
    const color = p => p >= 85 ? 'var(--grn)' : p >= 60 ? 'var(--amb)' : 'var(--ros)';
    const row = (label, n, correct, pct) => {
      if (!n || pct === null) return '';
      return `<div class="pb-w">
        <div class="pb-l">
          <span style="font-size:.78rem">${esc(label)}</span>
          <div style="display:flex;align-items:center;gap:.35rem">
            <span style="font-size:.68rem;color:var(--t3)">${correct} of ${n} right</span>
            <span class="ctag t${pct >= 85 ? 'g' : pct >= 60 ? 'a' : 'r'}" style="font-size:.65rem">${pct}%</span>
          </div>
        </div>
        <div class="pb"><div class="pb-f" style="width:${pct}%;background:${color(pct)};transition:width .5s"></div></div>
      </div>`;
    };
    const verdict = {
      overconfident: { icon: 'ph-warning-circle', text: T('You are often sure and wrong — slow down on familiar-looking questions.') },
      underconfident: { icon: 'ph-lightbulb', text: T("You know more than you think — trust your 'not sure' answers.") },
      calibrated: { icon: 'ph-check-circle', text: T('Your confidence matches your answers well.') },
      sample: { icon: 'ph-hourglass', text: T('Answer a few more questions with a confidence tap to see a verdict.') }
    }[c.verdict] || { icon: 'ph-target', text: '' };
    const action = c.verdict === 'overconfident'
      ? { go: 'MISCONCEPTIONS.start()', icon: 'ph-target', label: T('Review confident misses') }
      : c.verdict === 'underconfident'
      ? { go: 'QUIZ.daily()', icon: 'ph-play', label: T('Take a practice set') }
      : null;
    el.innerHTML = `<div class="card">
      <div class="card-hd"><h3><i class="ph ph-target"></i> ${esc(T('Confidence check'))}</h3><span class="ctag">${esc(T('{n} tagged', { n: c.tagged }))}</span></div>
      <p class="t-foot" style="margin:0 0 .6rem;line-height:1.5">${esc(T('How sure you felt, against how often you were right.'))}</p>
      ${row(T('Sure'), c.sure, c.sureCorrect, c.surePct)}
      ${row(T('Not sure'), c.unsure, c.unsureCorrect, c.unsurePct)}
      ${row(T('Guessed'), c.guessed, c.guessedCorrect, c.guessPct)}
      <div class="t-cap" style="margin-top:.55rem;color:var(--ink-2);display:flex;gap:.35rem;align-items:flex-start">
        <i class="ph ${verdict.icon}"></i><span>${esc(verdict.text)}</span>
      </div>
      ${action ? `<button class="btn btn-sm btn-quiet" type="button" data-on-click="${action.go}" style="margin-top:var(--sp-2)"><i class="ph ${action.icon}"></i> ${esc(action.label)}</button>` : ''}
      <div class="t-foot" style="margin-top:.45rem">${esc(c.sessions === 1 ? T('Last {n} session', { n: 1 }) : T('Last {n} sessions', { n: c.sessions }))}</div>
    </div>`;
  },

  renderPredict(){
    const els = [
      document.getElementById('predict-card-2'),
      document.getElementById('predict-card')
    ].filter(Boolean);
    if (!els.length) return;

    const p = PROG.predict();
    const total = Number(S.prog && S.prog.total) || 0;
    let html;
    if(!p){
      /* A brand-new account gets one card that says how to begin, not four
         zeros above a locked score. */
      const done = (S.prog.sessions || []).filter(s => s && s.total > 0).length;
      const left = Math.max(1, 3 - done);
      html = total
        ? `<div class="card"><div class="card-hd"><h3><i class="ph ph-target"></i> Predicted Exam Score</h3></div>
            <div class="empty"><div class="empty-i"><i class="ph ph-target"></i></div><p>${left} more quiz${left === 1 ? ' unlocks' : 'zes unlock'} a prediction</p><p>A timed test counts most, because it is the only run that looks like the exam.</p></div></div>`
        : `<div class="card"><div class="card-hd"><h3><i class="ph ph-books"></i> Nothing recorded yet</h3></div>
            <div class="empty"><div class="empty-i"><i class="ph ph-books"></i></div>
              <p>Start with one chapter</p>
              <p>Accuracy, trends, chapter coverage and a predicted score all appear here after your first questions.</p>
              <button class="btn btn-solid" type="button" data-on-click="UI.go('online')" style="margin-top:var(--sp-3)"><i class="ph ph-books" aria-hidden="true"></i> Start practising</button>
            </div></div>`;
    } else if (p.provisional){
      /* Practice alone never took an exam, so it can describe practice but not
         predict an exam score. */
      html = `<div class="card">
        <div class="card-hd"><h3><i class="ph ph-target"></i> Predicted Exam Score</h3><span class="ctag ta">No timed test yet</span></div>
        <div style="display:flex;align-items:baseline;gap:.5rem;margin:.3rem 0 .5rem">
          <span style="font-size:2rem;font-weight:800;color:var(--t1);font-family:var(--fd)">${p.predicted}%</span>
          <span style="font-size:.76rem;color:var(--t3)">practice accuracy over ${p.sampleSize} session${p.sampleSize!==1?'s':''}</span>
        </div>
        <p class="t-foot" style="line-height:1.5">Practice questions are untimed and often hinted, so this is not an exam score. One timed test — same clock, no hints — turns it into a prediction.</p>
        <button class="btn btn-solid" type="button" data-on-click="ON.start('exam')" style="margin-top:var(--sp-2)"><i class="ph ph-note-pencil" aria-hidden="true"></i> Take a timed test</button>
      </div>`;
    } else {
      const barColor = p.predicted>=70?'var(--grn)':p.predicted>=50?'var(--amb)':'var(--ros)';
      const confColor = p.confidence==='High'?'tg':p.confidence==='Medium'?'ta':'tr';
      html = `<div class="card">
        <div class="card-hd"><h3><i class="ph ph-target"></i> Predicted Exam Score</h3><span class="ctag ${confColor}">${p.confidence} confidence</span></div>
        <div style="display:flex;align-items:baseline;gap:.5rem;margin:.3rem 0 .5rem">
          <span style="font-size:2rem;font-weight:800;color:var(--t1);font-family:var(--fd)">${p.predicted}%</span>
          <span style="font-size:.76rem;color:var(--t3)">± ${p.margin}% · last ${p.sampleSize} session${p.sampleSize!==1?'s':''}, ${p.examSessions} timed</span>
        </div>
        <div class="pb"><div class="pb-f" style="width:${p.predicted}%;background:${barColor};transition:width 0.6s ease-out"></div></div>
        <div style="font-size:.7rem;color:var(--t3);margin-top:.55rem">Recent and exam-mode sessions count more. Not a guarantee — use it to gauge where you stand.</div>
        ${(function(){ const c = PROG.calibration(); if(!c || c.sure < 5) return ''; const cls = c.surePct >= 85 ? 'var(--success)' : c.surePct < 70 ? 'var(--warning)' : 'var(--ink-2)'; const msg = c.surePct >= 85 ? 'Confidence is tracking your answers well.' : c.surePct < 70 ? 'You are often sure and wrong — slow down on familiar-looking questions.' : 'Your confidence is reasonably calibrated.'; return '<div class="t-cap" style="margin-top:.55rem;color:' + cls + ';display:flex;gap:.35rem;align-items:flex-start"><i class="ph ph-target"></i><span><b>' + c.sureCorrect + '/' + c.sure + '</b> sure answers right · ' + msg + '</span></div>'; })()}
      </div>`;
    }
    els.forEach(el => { el.innerHTML = html; });
  },

  /* ── Weekly goal: a small target the student chooses, with a real plan ── */
  _goalChoices: [70, 140, 210, 350, 500],
  _goalKey(){
    let u = 'guest';
    try { u = (S.user && S.user.username) || 'guest'; } catch (e) {}
    return 'abhyas_weekly_goal_' + u;
  },
  weeklyGoal(){
    try {
      const v = Number(localStorage.getItem(this._goalKey()));
      if (this._goalChoices.indexOf(v) !== -1) return v;
    } catch (e) {}
    return 140;
  },
  setWeeklyGoal(v){
    const n = Number(v);
    if (this._goalChoices.indexOf(n) === -1) return;
    try { localStorage.setItem(this._goalKey(), String(n)); } catch (e) { window.warnCaught && window.warnCaught('js/features/progress.js', e); }
    PROG.renderWeeklyGoal();
    if (typeof INSIGHTS !== 'undefined' && INSIGHTS.render) INSIGHTS.render();
  },
  weekStats(nowDate){
    const now = nowDate ? new Date(nowDate) : new Date();
    const dayIdx = (now.getDay() + 6) % 7;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dayIdx).getTime();
    const end = start + 7 * 86400000;
    let q = 0, correct = 0;
    const days = {};
    const sessions = (S.prog && Array.isArray(S.prog.sessions)) ? S.prog.sessions : [];
    sessions.forEach(s => {
      if (!s) return;
      const at = Number(s.at) || 0;
      if (at < start || at >= end) return;
      q += Number(s.total) || 0;
      correct += Number(s.correct) || 0;
      const dt = new Date(at);
      days[dt.getFullYear() + '-' + (dt.getMonth() + 1) + '-' + dt.getDate()] = 1;
    });
    return {
      q, correct, pct: q ? Math.round(correct * 100 / q) : 0,
      activeDays: Object.keys(days).length,
      daysLeft: 7 - dayIdx, start, end,
      goal: this.weeklyGoal()
    };
  },
  renderWeeklyGoal(){
    const box = document.getElementById('weekly-goal-card');
    if (!box) return;
    const T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);
    const st = this.weekStats();
    const goal = st.goal;
    const pct = goal ? Math.min(100, Math.round(st.q / goal * 100)) : 0;
    const remain = Math.max(0, goal - st.q);
    const perDay = remain > 0 ? Math.ceil(remain / Math.max(1, st.daysLeft)) : 0;
    const opts = this._goalChoices.map(n => '<option value="' + n + '"' + (n === goal ? ' selected' : '') + '>' + n + ' ' + esc(T('questions')) + '</option>').join('');
    const plan = remain > 0
      ? T('{n} to go · about {p} questions a day for {d} day{s} left', { n: remain, p: perDay, d: st.daysLeft, s: st.daysLeft === 1 ? '' : 's' })
      : T('Goal met · {d} day{s} left this week', { d: st.daysLeft, s: st.daysLeft === 1 ? '' : 's' });
    box.innerHTML =
      '<section class="card wgoal-card">' +
        '<div class="card-hd"><h3><i class="ph ph-flag"></i> ' + esc(T('Weekly goal')) + '</h3>' +
          '<span class="ctag ' + (remain > 0 ? 'ta' : 'tg') + '">' + esc(st.q + ' / ' + goal) + '</span></div>' +
        '<div class="wgoal-top"><span class="wgoal-val">' + st.q + '</span><span class="t-foot">' + esc(T('questions this week')) + '</span></div>' +
        '<div class="pb" role="progressbar" aria-valuemin="0" aria-valuemax="' + goal + '" aria-valuenow="' + Math.min(st.q, goal) + '" aria-label="' + esc(T('Weekly goal progress')) + '"><div class="pb-f" style="width:' + pct + '%;background:' + (remain > 0 ? 'var(--accent)' : 'var(--success)') + ';transition:width .4s"></div></div>' +
        '<p class="t-foot wgoal-plan" role="status">' + esc(plan) + '</p>' +
        '<div class="wgoal-row"><label class="t-foot" for="weekly-goal-sel">' + esc(T('Change weekly goal')) + '</label>' +
          '<select id="weekly-goal-sel" class="input input-sm" data-on-change="PROG.setWeeklyGoal(this.value)" aria-label="' + esc(T('Weekly goal')) + '">' + opts + '</select>' +
          '<button type="button" class="btn btn-sm btn-solid" data-on-click="SHARECARD.weeklyCard()"><i class="ph ph-share-network" aria-hidden="true"></i> ' + esc(T('Share this week')) + '</button></div>' +
      '</section>';
  },

  render(){
    if (typeof READINESS !== 'undefined') READINESS.render();
    PROG.renderPredict();
    PROG.renderCalibration();
    PROG.renderWeeklyGoal();

    const total = S.prog.total || 0, correct = S.prog.correct || 0, wrong = total - correct;
    const pct = total ? Math.round((correct/total)*100) : 0;

    const statsEl = document.getElementById('prog-stats');
    if(statsEl){
      /* Four zeros read as failure, and the empty card below already explains
         what to do, so the grid only appears once there is a number in it. */
      statsEl.style.display = total ? '' : 'none';
      statsEl.innerHTML = `
        <div class="sc"><div class="sv tcy">${total}</div><div class="stat-lbl">Answered</div></div>
        <div class="sc"><div class="sv tc2">${correct}</div><div class="stat-lbl">Correct</div></div>
        <div class="sc"><div class="sv tb2">${wrong}</div><div class="stat-lbl">Wrong</div></div>
        <div class="sc"><div class="sv ta2">${pct}%</div><div class="stat-lbl">Accuracy</div></div>
      `;
    }

    const chapEl = document.getElementById('chap-acc');
    if(chapEl){
      let entries = [];
      try { entries = CHAPSTATS.entries(); } catch (e) { window.warnCaught && window.warnCaught('js/features/progress.js', e); }
      
      if(!entries.length){
        const byChap = {};
        (S.prog.sessions||[]).forEach(s=>{
          if (!s) return;
          const k = s.chapter||'Unknown';
          if(!byChap[k]) byChap[k] = {correct:0,total:0,sessions:0,lastAt:0};
          byChap[k].correct += Number(s.correct) || 0;
          byChap[k].total += Number(s.total) || 0;
          byChap[k].sessions++;
          if((Number(s.at) || 0) > byChap[k].lastAt) byChap[k].lastAt = Number(s.at) || 0;
        });
        entries = Object.entries(byChap)
          .map(([chapter,d])=>({chapter, attempted:d.total, correct:d.correct, accuracy:d.total?Math.round((d.correct/d.total)*100):0, sessions:d.sessions, lastAt:d.lastAt}))
          .sort((a,b)=>b.lastAt-a.lastAt);
      }

      if(!entries.length){
        const T = (s) => (typeof I18N !== 'undefined' ? I18N.t(s) : s);
        chapEl.innerHTML = '<div class="empty"><div class="empty-i"><i class="ph ph-chart-bar"></i></div>' +
          '<p>' + esc(T('Complete a quiz to see chapter breakdowns')) + '</p>' +
          '<p>' + esc(T('Your chapter accuracy and weak-topic pointers build automatically after your first practice set.')) + '</p>' +
          '<div class="empty-actions"><button type="button" class="btn btn-sm btn-solid" data-on-click="UI.go(\'online\')"><i class="ph ph-books" aria-hidden="true"></i> ' + esc(T('Start a chapter')) + '</button></div>' +
        '</div>';
      } else {
        const weak = entries.filter(e=> e.attempted>=5 && e.accuracy<60);
        const weakHtml = weak.length ? `
          <div style="background:var(--bad-bg);border:1px solid var(--bad-bd);border-radius:var(--r2);padding:.75rem 1rem;margin-bottom:.8rem">
            <div style="font-size:.72rem;font-weight:800;color:var(--ros);text-transform:uppercase;letter-spacing:.5px;margin-bottom:.4rem"><i class="ph ph-warning"></i> Weak Topics — needs attention</div>
            ${weak.map(e=>`<div style="display:flex;justify-content:space-between;align-items:center;padding:.2rem 0;font-size:.76rem"><span style="color:var(--t2)">${esc(e.chapter)}</span><span class="ctag tr">${e.accuracy}%</span></div>`).join('')}
            <div style="margin-top:.5rem;font-size:.7rem;color:var(--t3)">Next step: tap <b>Practise</b> on a weak chapter below, or open <button type="button" class="btn btn-xs btn-quiet" data-on-click="UI.go('wrong')"><i class="ph ph-target"></i> Weak spots</button></div>
          </div>` : '';
        
        /* A chapter can be reset from here too, not only from its sheet.
           The rows are keyed "chapter" or "chapter — book" depending on how
           the session started, so index both. */
        let resetLabel = 'Reset chapter progress';
        try { if(typeof I18N !== 'undefined') resetLabel = I18N.t(resetLabel); } catch (e) { window.warnCaught && window.warnCaught('js/features/progress.js', e); }
        const refByChapter = {};
        try {
          if(typeof ChapterData !== 'undefined'){
            (ChapterData.allFileRefs() || []).forEach(r => {
              const name = ChapterData.chapterName(r.lv, r.ch);
              if(name && !refByChapter[name]) refByChapter[name] = r;
              const label = name + ' — ' + r.book;
              if(label && !refByChapter[label]) refByChapter[label] = r;
            });
          }
        } catch (e) { window.warnCaught && window.warnCaught('js/features/progress.js', e); }
        const canReset = (typeof CH_GRID !== 'undefined');

        requestAnimationFrame(() => {
          chapEl.innerHTML = weakHtml + entries.map(e=>{
            const p = e.accuracy;
            const barColor = p>=70?'var(--grn)':p>=50?'var(--amb)':'var(--ros)';
            const ref = refByChapter[e.chapter];
            const reset = (canReset && ref)
              ? `<button class="btn btn-sm btn-quiet" type="button" title="${esc(resetLabel)}" aria-label="${esc(resetLabel + ': ' + e.chapter)}" data-on-click="CH_GRID.resetChapter('${escAttrJs(ref.lv)}','${escAttrJs(ref.ch)}')"><i class="ph ph-trash"></i></button>`
              : '';
            const next = p < 60
              ? `<div class="chap-next"><i class="ph ph-arrow-right" aria-hidden="true"></i><span>Next step: practise 10 questions from this chapter</span>` +
                (ref && canReset
                  ? `<button class="btn btn-xs btn-quiet" type="button" data-on-click="CH_GRID.open('${escAttrJs(ref.lv)}','${escAttrJs(ref.ch)}')"><i class="ph ph-target"></i> Practise</button>`
                  : `<button class="btn btn-xs btn-quiet" type="button" data-on-click="UI.go('wrong')"><i class="ph ph-target"></i> Open Weak spots</button>`) + `</div>`
              : '';
            return `<div class="pb-w">
              <div class="pb-l">
                <span style="font-size:.78rem">${esc(e.chapter)}</span>
                <div style="display:flex;align-items:center;gap:.35rem">
                  <span style="font-size:.68rem;color:var(--t3)">${e.sessions} session${e.sessions!==1?'s':''} · ${e.correct}/${e.attempted}</span>
                  <span class="ctag t${p>=70?'g':p>=50?'a':'r'}" style="font-size:.65rem">${p}%</span>${reset}
                </div>
              </div>
              <div class="pb"><div class="pb-f" style="width:${p}%;background:${barColor};transition:width 0.5s ease-out"></div></div>
              ${next}
            </div>`;
          }).join('');
        });
      }
    }
  }
};

document.addEventListener('visibilitychange', () => { if(document.visibilityState === 'hidden') PROG.flushNow(); });
window.addEventListener('pagehide', () => PROG.flushNow());

window.PROG = PROG;