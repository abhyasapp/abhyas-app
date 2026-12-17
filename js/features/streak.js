// js/features/streak.js — study days, streak current/longest, 7-day bar.

const STREAK = {
  markToday(){
    const t = today();
    if(!S.stk.days) S.stk.days = [];
    if(!Array.isArray(S.stk.days)) S.stk.days = [];
    if(!S.stk.days.includes(t)) S.stk.days.push(t);
    S.stk.last = t;
    if(S.stk.days.length>400) S.stk.days = S.stk.days.slice(-400);
    _save(LS.STK, S.stk);
    if (typeof HOME !== 'undefined') HOME.render();
  },
  _validDays(){
    const days = Array.isArray(S.stk && S.stk.days) ? S.stk.days : [];
    return [...new Set(days.filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
  },
  analyze(){
    const validDays = STREAK._validDays();
    const earned = Math.min(3, Math.floor(validDays.length / 7));
    const rem = validDays.length % 7;
    const nextInDays = earned >= 3 ? 0 : (7 - rem);
    if(!validDays.length){
      return { current: 0, longest: 0, earned, used: 0, available: earned, max: 3, nextInDays, protectedDates: [] };
    }
    const set = new Set(validDays);
    const hasToday = set.has(today());
    const hasYesterday = set.has(localDateOffset(new Date(), -1));

    // Confirm there is at least one active day within the grace (1) + earned shields window.
    let firstActive = -1;
    const maxStartGap = 2 + earned;
    if (hasToday) firstActive = 0;
    else if (hasYesterday) firstActive = 1;
    else {
      for (let k = 2; k <= maxStartGap; k++) {
        if (set.has(localDateOffset(new Date(), -k))) { firstActive = k; break; }
      }
    }

    let current = 0;
    let freezeUsed = 0;
    const protectedDates = [];
    if (firstActive !== -1) {
      let offset = hasToday ? 0 : 1;
      let graceLeft = 1;
      let shieldsLeft = earned;
      let pendingGrace = 0;
      const pendingShieldDates = [];

      while (offset <= 420) {
        const ds = localDateOffset(new Date(), -offset);
        if (set.has(ds)) {
          // Commit any pending grace/shield bridges now that an active day connects them.
          if (pendingShieldDates.length) {
            freezeUsed += pendingShieldDates.length;
            protectedDates.push(...pendingShieldDates);
            pendingShieldDates.length = 0;
          }
          pendingGrace = 0;
          current++;
          offset++;
          continue;
        }
        if (graceLeft > 0) {
          graceLeft--;
          pendingGrace++;
          offset++;
          continue;
        }
        if (shieldsLeft > 0) {
          shieldsLeft--;
          pendingShieldDates.push(ds);
          offset++;
          continue;
        }
        break;
      }
    }

    return {
      current,
      longest: STREAK.longest(),
      earned,
      used: freezeUsed,
      available: Math.max(0, earned - freezeUsed),
      max: 3,
      nextInDays,
      protectedDates
    };
  },
  currentStreak(){
    return STREAK.analyze().current;
  },
  shields(){
    const a = STREAK.analyze();
    return {
      available: a.available,
      earned: a.earned,
      used: a.used,
      max: a.max,
      nextInDays: a.nextInDays,
      protectedDates: a.protectedDates
    };
  },
  current(){ return STREAK.currentStreak(); },
  longest(){
    const validDays = STREAK._validDays();
    if(!validDays.length) return 0;
    let longest = 1, cur = 1;
    for(let i=1;i<validDays.length;i++){
      const prev = new Date(validDays[i-1] + 'T12:00:00');
      const curD = new Date(validDays[i] + 'T12:00:00');
      if (isNaN(prev.getTime()) || isNaN(curD.getTime())) continue;
      const diffDays = Math.round((curD-prev)/(24*60*60*1000));
      if(diffDays===1){ cur++; longest=Math.max(longest,cur); }
      else cur = 1;
    }
    return longest;
  },
  /* Every streak card is painted here: Home's rail (sk-bar/stk-tag) and
     Progress's card (sk-bar-2/stk-tag-2). Only the first pair used to be
     written, so Progress kept the "0 days" its HTML ships with while Home
     showed a number — and Home counted study days, not the streak. */
  _paint(barId, tagId){
    const el = document.getElementById(barId);
    if(!el) return;
    const days = Array.isArray(S.stk && S.stk.days) ? S.stk.days : [];
    const info = STREAK.analyze();
    const freezeSet = new Set(info.protectedDates || []);
    const week = [];
    const d = new Date();
    for(let i=6;i>=0;i--) week.push(localDateOffset(d,-i));
    const done = week.filter(ds => days.includes(ds)).length;
    el.innerHTML = week.map(ds=>{
      const isDone = days.includes(ds);
      const isFreeze = !isDone && freezeSet.has(ds);
      const isToday = ds===today();
      const [yy,mm,dd] = ds.split('-').map(Number);
      const labelDate = new Date(yy,mm-1,dd);
      const label = isNaN(labelDate.getTime()) ? '?' : fmtDate(labelDate,{weekday:'short'})[0];
      const title = isFreeze ? ' title="Protected by Streak Shield"' : '';
      return `<div class="sk-d ${isDone?'done':isFreeze?'freeze':''} ${isToday?'today':''}"${title}>${label}</div>`;
    }).join('');
    /* Seven coloured squares mean nothing read aloud, so the strip describes
       itself: five of the last seven days, and the streak it adds up to. */
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label',
      `${done} of the last 7 days studied · ${info.current} day streak` +
      (info.available > 0 ? ` · ${info.available} streak shield${info.available === 1 ? '' : 's'} ready` : ''));
    const tag = document.getElementById(tagId);
    if(tag) tag.textContent = `🔥 ${info.current} day streak`;

    let shieldRow = document.getElementById(barId + '-shield');
    if(!shieldRow && el.parentNode){
      shieldRow = document.createElement('div');
      shieldRow.id = barId + '-shield';
      shieldRow.className = 'stk-shield-row';
      el.after(shieldRow);
    }
    if(shieldRow){
      const msg = info.available > 0
        ? `${info.available}/${info.max} streak shield${info.available === 1 ? '' : 's'} ready` + (info.used ? ` · ${info.used} protecting gap` : '')
        : info.used > 0
          ? `Shield active — protecting your streak · next in ${info.nextInDays} study day${info.nextInDays === 1 ? '' : 's'}`
          : `Earn a streak shield in ${info.nextInDays} study day${info.nextInDays === 1 ? '' : 's'}`;
      shieldRow.innerHTML = `<i class="ph ph-shield-check" aria-hidden="true"></i><span>${esc(msg)}</span>`;
    }
  },
  renderBar(){
    STREAK._paint('sk-bar', 'stk-tag');
    STREAK._paint('sk-bar-2', 'stk-tag-2');
    const pill = document.getElementById('tb-streak');
    const txt = document.getElementById('tb-streak-txt');
    if (pill && txt) {
      const n = STREAK.currentStreak();
      const focus = document.documentElement.classList.contains('focus-mode');
      pill.hidden = !(n > 0) || focus;
      txt.textContent = n + 'd';
      pill.title = n + ' day streak';
      pill.setAttribute('aria-label', n + ' day streak — open progress');
    }
  }
};

window.STREAK = STREAK;