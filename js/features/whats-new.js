// js/features/whats-new.js — the "What's new" section.
//
// Two parts:
//   * a card in Settings ("What's new") with the latest release open and the earlier
//     ones one tap away;
//   * a one-time bar the first time the app opens after an update ("Abhyas updated to
//     v2.62"), so a student learns what changed without hunting for it. A brand-new
//     install never sees it, and dismissing it (or opening the card) marks the version seen.
//
// RELEASES is the single list to edit when shipping: newest first. tests/whats-new.test.js
// fails if the newest entry is not the running APP_VERSION, so it cannot be forgotten.
const WHATS_NEW = {
  SEEN_KEY: 'abhyas_seen_version',

  RELEASES: [
    { version: '3.11', date: '2026-12-14', title: 'Objective Q&As became Objective Notes', items: [
      { icon: 'ph-note-pencil', title: 'A clean shelf for objective notes', text: 'The objective section no longer lists MCQs and mixed Q&A sets. It holds only the objective notes you upload, filed by level and chapter.' }
    ] },
    { version: '3.10', date: '2026-12-14', title: 'Long written questions now show in full', items: [
      { icon: 'ph-text-aa', title: 'No more cut questions', text: 'Long questions used to stop mid-word in the written-answer list. Each card now shows the whole question, with its marks and repetition.' }
    ] },
    { version: '3.09', date: '2026-12-14', title: 'Written answers now show how often each question is asked', items: [
      { icon: 'ph-list-numbers', title: 'Numbered questions in every topic', text: 'Each topic counts its questions from 1, so you always know where you are.' },
      { icon: 'ph-repeat', title: 'Marks and repetition on every card', text: 'Every question shows its marks and the number of papers that asked it, so you can study the questions that repeat most.' }
    ] },
    { version: '3.08', date: '2026-12-14', title: 'Written answers filed by the official syllabus', items: [
      { icon: 'ph-list-dashes', title: 'Topics follow the PPSC Paper II syllabus', text: 'Written answers are now filed under the syllabus headings: Structure, Geotechnical, Water Resource, Transportation and Public Health. Highway is split into planning, geometric design, materials, pavement and so on, so you can find a topic in one tap.' },
      { icon: 'ph-stack', title: '194 solved subjective questions', text: 'Every chapter now carries question-and-answer sheets with marks, in the same layout as before.' }
    ] },
    { version: '3.07', date: '2026-12-11', title: 'Instant cached chapters, Guided Daily Loop & Reference Drawer', items: [
      { icon: 'ph-lightning', title: 'Instant cache-first chapter loading', text: 'Chapters saved on your device now open straight from local cache with zero waiting spinner, while checking quietly in the background for updated questions.' },
      { icon: 'ph-path', title: 'Guided 4-step daily study loop', text: 'Home now guides you through Warm up, Clear due reviews, your weakest high-mark chapter, and Today\u2019s 100-mark paper or written answer.' },
      { icon: 'ph-book-open-text', title: '3-tab Reference Drawer & composer checks', text: 'Access Formulas, matching Chapter PDFs, and your personal question note from practice or Results, plus see live pool coverage in the custom paper builder.' }
    ] },
    { version: '3.06', date: '2026-12-11', title: 'Focused cockpit, collapsible rail & Gandaki Civil First updates', items: [
      { icon: 'ph-sidebar-simple', title: 'Collapsible rail & 4 structured hubs', text: 'Collapse the desktop sidebar to icon-only mode, switch smoothly across Practice, Today & Written, Review & Progress, and Data & Settings, or jump anywhere with Ctrl+K.' },
      { icon: 'ph-exam', title: 'Gandaki Civil First Paper I + IQ drills', text: 'Full IQ chapter support, quick 5-minute cross-level checks, chapter offline bundles (MCQs + PDFs), and a unified 60-Day Sprint + Weekly Timetable workspace.' },
      { icon: 'ph-cloud-check', title: 'Selective backups, safety snapshots & faster sync', text: 'Choose exact backup parts, roll back across 7 daily Drive copies, and auto-connect Drive seamlessly in the background.' }
    ] },
    { version: '3.05', date: '2026-12-11', title: 'The day’s paper makes its own Drive copy', items: [
      { icon: 'ph-cloud-check', title: 'No button to press', text: 'When you submit the 100-mark paper and the newest copy on Drive is from an earlier day, the app saves today\u2019s copy by itself. A second paper on the same day does not save a second copy.' },
      { icon: 'ph-plugs', title: 'It needs a sign-in, and it stays quiet', text: 'This works when you signed in to Google Drive and the automatic backup switch is on. If you are signed out or offline, nothing happens and no message appears.' }
    ] },
    { version: '3.04', date: '2026-12-11', title: 'Seven days of Drive copies, and a way back', items: [
      { icon: 'ph-cloud-arrow-up', title: 'A copy for each day', text: 'A Drive backup now saves a file named with the date, and keeps the last seven. A mistake saved today does not replace a good copy from yesterday any more.' },
      { icon: 'ph-clock-counter-clockwise', title: 'Restore an older day', text: 'The Drive panel lists the copies on your Drive, newest first. Tap Restore on any of them to put that day\u2019s progress back on this device.' }
    ] },
    { version: '3.02', date: '2026-12-11', title: 'Your daily paper, marked and broken down', items: [
      { icon: 'ph-chart-line', title: 'Every day\u2019s mark is kept', text: 'After you submit the 100-mark paper, its mark is saved. The Progress screen lists your last ten papers with right, wrong and blank counts, your average and your best, and marks each one against the pass mark of 40.' },
      { icon: 'ph-stack', title: 'See which subject cost you marks', text: 'The same screen adds up your marks by subject across all your papers and puts the weakest first. Tap Practise 20 on a subject to get a short drill from its chapters, so you can work on the part that is pulling the total down.' }
    ] },
    { version: '3.01', date: '2026-12-11', title: 'The day\u2019s paper opens at once', items: [
      { icon: 'ph-file-text', title: 'One file for the paper of the day', text: 'The 100-mark Loksewa paper is now built once a day and saved as a single file, so it opens straight away. Before this the app had to read hundreds of chapter files to put 100 questions together, which could take a long time on a phone. The paper is kept on your phone after the first download, so it works offline too.' },
      { icon: 'ph-squares-four', title: 'One paper card instead of two', text: 'The exam-day card and the daily-paper card did the same thing. There is now one card: Today\u2019s 100-mark Loksewa paper.' }
    ] },
    { version: '3.00', date: '2026-12-10', title: 'A lighter first download', items: [
      { icon: 'ph-feather', title: 'About half the install size', text: 'Installing Abhyas used to save about 5 MB of files on your phone. The PDF reader and the maths libraries are now fetched only when a screen needs them, so a fresh install saves about 2.6 MB instead, and every later update is smaller too.' },
      { icon: 'ph-cloud-arrow-down', title: 'The same features, on first use', text: 'Opening a PDF or a formula the first time downloads only that library. It is then kept on your phone and works offline like before.' }
    ] },
    { version: '2.99', date: '2026-12-09', title: 'Safety copies, Drive backup and a version bump', items: [
      { icon: 'ph-shield-check', title: 'Automatic safety copy', text: 'Your progress is saved to a local safety copy every few minutes and before the page closes. You can restore it from the Recover tab if something looks wrong.' },
      { icon: 'ph-cloud-arrow-up', title: 'Drive connects after Google sign-in', text: 'Signing in with Google now offers to connect Google Drive for backup on the next app load.' },
      { icon: 'ph-arrows-clockwise', title: 'Version bump', text: 'The app version and service worker build were bumped together so clients pick up the latest shell.' }
    ] },
    { version: '2.98', date: '2026-12-02', title: 'A subject update check is one small request instead of re-reading every set', items: [
      { icon: 'ph-list-checks', title: 'One request, not one per set', text: 'The content list now carries a fingerprint and a size for every question set, so checking a downloaded subject asks for that single small list and compares it with what is on your phone. Before this, the check re-read all nine, or all forty, sets just to discover they had not changed.' },
      { icon: 'ph-database', title: 'No data spent learning nothing changed', text: 'A subject with 40 sets used to cost about a megabyte of downloads before it could say \u201calready up to date\u201d. It now costs about a tenth of that, and the sets that did change are still fetched one by one \u2014 only those.' },
      { icon: 'ph-ruler', title: 'The size is real before you download', text: 'A pack you have not downloaded still shows roughly what it will take, now taken from the published size of each set rather than a guessed average. It is still marked as approximate, because the space used on the device is measured after the download.' }
    ] },
    { version: '2.97', date: '2026-12-02', title: 'Download a whole subject for the exam, see its size first, and update only what changed', items: [
      { icon: 'ph-package', title: 'Subject packs', text: 'Offline used to mean opening chapters one at a time and hoping you had them all. Every subject now has a pack: all its question sets in one download, grouped by level, in the same order as the syllabus. Take Soil Mechanics to the exam centre in one tap.' },
      { icon: 'ph-gauge', title: 'The size is on screen before you start', text: 'Each pack shows what it already uses on this device and roughly what it will take when complete, measured from the sets actually saved rather than guessed. A pack that has never been downloaded says so instead of inventing a number, and the whole collection has a total at the top.' },
      { icon: 'ph-arrows-clockwise', title: 'A delta, not a re-download', text: 'Downloading a pack fetches only the sets you are missing. Checking later re-reads what you already have and replaces only the sets whose content actually changed; a set that cannot be reached keeps the copy on your phone. Neither action touches another subject.' }
    ] }
  ],

  current() { return (typeof APP_VERSION !== 'undefined') ? APP_VERSION : ''; },
  _seen() { try { return localStorage.getItem(this.SEEN_KEY) || ''; } catch (e) { return ''; } },
  _markSeen() { try { localStorage.setItem(this.SEEN_KEY, this.current()); } catch (e) { window.warnCaught && window.warnCaught('js/features/whats-new.js', e); } },

  /* The Settings card. */
  render() {
    const box = document.getElementById('whats-new-list');
    if (!box) return;
    box.textContent = '';
    this.RELEASES.forEach((r, i) => {
      const d = document.createElement('details');
      d.className = 'wn-rel';
      if (i === 0) d.open = true;
      const sum = document.createElement('summary');
      sum.style.cssText = 'cursor:pointer;min-height:44px;display:flex;align-items:center;gap:.5rem;font-weight:650;font-size:.85rem';
      const v = document.createElement('span'); v.className = 'ctag ta'; v.textContent = 'v' + r.version;
      const t = document.createElement('span'); t.textContent = r.title;
      sum.append(v, t);
      if (i === 0) { const n = document.createElement('span'); n.className = 'ctag tg'; n.textContent = 'New'; sum.append(n); }
      d.appendChild(sum);
      const ul = document.createElement('ul');
      ul.style.cssText = 'list-style:none;margin:0 0 .6rem;padding:0;display:grid;gap:.55rem';
      r.items.forEach(it => {
        const li = document.createElement('li');
        li.style.cssText = 'display:flex;gap:.6rem;align-items:flex-start';
        const ic = document.createElement('i'); ic.className = 'ph ' + it.icon; ic.setAttribute('aria-hidden', 'true');
        ic.style.cssText = 'color:var(--accent);margin-top:.15rem';
        const col = document.createElement('div');
        const h = document.createElement('div'); h.style.cssText = 'font-weight:650;font-size:.82rem'; h.textContent = it.title;
        const p = document.createElement('div'); p.className = 't-foot'; p.textContent = it.text;
        col.append(h, p); li.append(ic, col); ul.appendChild(li);
      });
      d.appendChild(ul);
      box.appendChild(d);
    });
    const dt = document.getElementById('whats-new-version');
    if (dt) dt.textContent = 'v' + this.current();
  },

  /* The one-time bar after an update. */
  _showBar() {
    if (document.getElementById('wn-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'wn-bar'; bar.setAttribute('role', 'status');
    bar.style.cssText = 'position:fixed;left:.75rem;right:.75rem;bottom:calc(var(--safe-b,0px) + 4.2rem);z-index:9997;display:flex;align-items:center;gap:.6rem;'
      + 'background:var(--surface,#fff);color:var(--ink,#111);border:1px solid var(--accent-line,var(--sep,#ccc));border-radius:12px;padding:.55rem .8rem;box-shadow:var(--sh-3,0 6px 20px rgba(0,0,0,.18))';
    const t = document.createElement('div'); t.style.cssText = 'flex:1;font-size:.8rem;line-height:1.35';
    const latest = this.RELEASES[0];
    t.textContent = 'Abhyas updated to v' + this.current() + (latest && latest.version === this.current() ? ': ' + latest.title : '');
    const go = document.createElement('button'); go.type = 'button'; go.textContent = 'See what\u2019s new';
    go.style.cssText = 'min-height:44px;padding:0 .9rem;border:none;border-radius:10px;background:var(--accent,#1E7A4C);color:var(--on-accent,#fff);font-weight:700;font-size:.78rem;cursor:pointer;font-family:inherit';
    go.addEventListener('click', () => { bar.remove(); WHATS_NEW.open(); });
    const x = document.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.textContent = '\u00d7';
    x.style.cssText = 'min-width:44px;min-height:44px;border:none;background:none;color:var(--ink-3,#555);font-size:1.2rem;cursor:pointer';
    x.addEventListener('click', () => { bar.remove(); WHATS_NEW._markSeen(); });
    bar.append(t, go, x);
    document.body.appendChild(bar);
  },

  open() {
    this._markSeen();
    try {
      if (typeof UI !== 'undefined' && UI.go) UI.go('data');
      if (typeof BACKUP_TABS !== 'undefined' && BACKUP_TABS.show) BACKUP_TABS.show('security');
    } catch (e) { window.warnCaught && window.warnCaught('js/features/whats-new.js', e); }
    setTimeout(() => {
      try { if (typeof BACKUP_TABS !== 'undefined' && BACKUP_TABS.show) BACKUP_TABS.show('security'); } catch (e) { /* already shown */ }
      const c = document.getElementById('whats-new-card');
      if (c && c.scrollIntoView) c.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 180);
  },

  init() {
    if (this._wired) return;
    this._wired = true;
    this.render();
    const seen = this._seen();
    if (!seen) { this._markSeen(); return; }                       // a new install: nothing has changed for them
    if (seen === this.current()) return;                           // already told
    /* Wait until the student is actually in the app (signed in, no quiz running). */
    const tryShow = () => {
      const inQuiz = (typeof S !== 'undefined') && S.quiz && S.quiz.active;
      const signedIn = (typeof S !== 'undefined') && S.user && S.user.token;
      if (signedIn && !inQuiz && !document.querySelector('.mbg.show, #applock')) { this._showBar(); return true; }
      return false;
    };
    let n = 0;
    const iv = setInterval(() => { if (tryShow() || ++n > 40) clearInterval(iv); }, 1500);
  }
};
window.WHATS_NEW = WHATS_NEW;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => WHATS_NEW.init());
else WHATS_NEW.init();
