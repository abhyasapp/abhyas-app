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
    ] },
    { version: '2.94', date: '2026-12-02', title: 'Sit the full paper whenever you want, and see exactly what negative marking cost', items: [
      { icon: 'ph-hourglass-medium', title: 'An exam-day rehearsal, on demand', text: 'The full paper at the real length and clock \u2014 75 marks in 60 minutes, Loksewa scoring \u2014 drawn fresh each time from every group you have cached. Before this you could sit the one paper the day gave you; now you can rehearse as often as you like. A reload or a closed tab resumes where you left off, and the timer still submits for you at zero.' },
      { icon: 'ph-warning-circle', title: 'A short cache is named, not hidden', text: 'If a chapter you have never opened leaves the paper short, the app says which group is missing and how many questions it got, and asks before starting a shorter paper. A quietly shortened paper makes the clock and the 40% cut-off look easier than the exam.' },
      { icon: 'ph-calculator', title: 'Negative marking, itemised', text: 'The results card now shows what the \u22120.2 rule actually cost: the marks lost, the wrong answers that caused them and how many you left blank. A paper with three confident wrong answers reads differently from one with three blanks, and the card now makes that difference visible.' }
    ] },
    { version: '2.93', date: '2026-12-02', title: 'Reviews unlock at midnight, and a report that shows whether you really know what you think you know', items: [
      { icon: 'ph-calendar-check', title: 'A review is due on its day, not at its hour', text: 'Spaced review used to schedule the exact minute you answered, so a question missed at 11pm came back at 11pm and one due \u201ctoday\u201d could stay hidden until late afternoon. Every review now unlocks at the start of its day: the queue you see in the morning is the whole day\u2019s work, and an answer at any hour books the next review for the following morning. Records saved by older builds move onto the same rule on their own.' },
      { icon: 'ph-target', title: 'A confidence report', text: 'Progress now breaks your answers down by how sure you felt: how often \u201csure\u201d answers were right, how often \u201cnot sure\u201d ones were, and how often a guess landed. If you are confident and wrong it says to slow down on familiar-looking questions; if you know more than you credit yourself for, it says so. The verdict waits for ten tagged answers instead of guessing from a handful, and the rows always show even before then.' }
    ] },
    { version: '2.92', date: '2026-12-01', title: 'Reviews you can plan around: forecasts, repeated misses and self-healing progress', items: [
      { icon: 'ph-calendar', title: 'Review forecast', text: 'Home now shows how many questions come back tomorrow and this week, so the daily queue is no longer a surprise.' },
      { icon: 'ph-warning', title: 'Repeated misses get attention', text: 'Questions you have missed four or more times are flagged in your wrong bank and can be practised on their own.' },
      { icon: 'ph-wrench', title: 'Progress repairs itself', text: 'A bad sync or an old build can no longer hide a question: malformed due dates and streaks are repaired automatically.' },
      { icon: 'ph-translate', title: 'Update notice in Nepali', text: 'The "new version ready" bar now follows your language like the rest of the app.' }
    ] },
    { version: '2.91', date: '2026-12-01', title: 'A new build now actually reaches you, and the service worker can no longer lag behind', items: [
      { icon: 'ph-arrows-clockwise', title: 'The service worker is versioned with the app', text: 'The browser only installs a new service worker when the file itself changes. The build marker that tells it to update was stuck at 2.70, so an installed app could keep running an old shell no matter how many releases shipped. That marker is now tied to the app version and checked by the build, so every release changes it.' },
      { icon: 'ph-shield-check', title: 'The update path is verified', text: 'A test now proves that a new worker reaching the page shows the update bar and reloads, and that the build refuses to ship a service worker whose marker disagrees with the app version.' }
    ] },
    { version: '2.90', date: '2026-12-01', title: 'Missed questions now come back on a schedule, and a broken due date can no longer hide them', items: [
      { icon: 'ph-arrow-counter-clockwise', title: 'Missed questions return on a 1/3/7/14-day schedule', text: 'A question you miss is added to your wrong bank and comes back for review the next day, then after three, seven and fourteen days. Each correct answer moves it one step up the ladder; five correct answers graduate it out of the bank. A guessed-correct answer does not buy a holiday. The due queue is what Home and the Wrong Bank show you each day.' },
      { icon: 'ph-calendar-check', title: 'Due items surface every day', text: 'Home shows how many questions are ready again and starts the smart review; the Wrong Bank opens on the Due tab with a ranked queue. Items that are not due yet stay out of the queue until their day comes.' },
      { icon: 'ph-shield-check', title: 'A missing or bad due date can no longer hide a question', text: 'If a question\u2019s due date was missing or damaged in storage or sync, it used to be treated as "not due yet" and stayed hidden forever. It is now treated as due, so it reappears for review.' }
    ] },
    { version: '2.89', date: '2026-12-01', title: 'The offline and paper screens answer in Nepali, and the APK cannot ship a stale copy', items: [
      { icon: 'ph-translate', title: 'Seventy-two more messages speak Nepali', text: 'The screens around your work are translated now: downloading chapters for offline study, the Google Drive backup, your study timetable and its reminders, printing a revision sheet or a paper, the three-hour written paper and its upload window, and the hourly written question with its sprint. Each says the same thing it said in English, and a message with no Nepali line still falls back to English instead of showing a raw key.' },
      { icon: 'ph-package', title: 'The Android build refuses a stale copy', text: 'The APK is packed from a copy of the web app, and a copy made before the version bump used to ship silently under the new name. The build now stops if that copy, the Android version and the app version disagree, so an APK can no longer be newer on the outside than on the inside.' },
      { icon: 'ph-list-checks', title: 'The untranslated list is down to 147', text: 'This pass took the English backlog from 219 to 147, and the number the build enforces was lowered with it. What is left sits mostly in the question-report sheet, the daily written question, the sync and offline layer, and a few single messages on individual screens.' }
    ] },
    { version: '2.88', date: '2026-12-01', title: 'The practice session answers in Nepali', items: [
      { icon: 'ph-translate', title: 'Eighty messages from a session, translated', text: 'The screens you use while practising were the last big block still in English with \u0928\u0947\u092a\u093e\u0932\u0940 selected: the quiz engine (\u201cTime\u2019s up!\u201d, \u201cExam resumed\u201d, a full device, loaded from cache, building today\u2019s challenge), the weekly test (already submitted, the window has closed, retest, archived), the weak-spots views, and today\u2019s plan (a rest day, the exam date, a quick set). Each says the same thing in Nepali now.' },
      { icon: 'ph-check-circle', title: 'One rule, counted: the English backlog can only fall', text: 'The gate added in 2.86 recorded 299 messages that bypassed the translation layer. This pass took it to 219, and the file that records the number was lowered with it \u2014 so the count is a promise rather than a target: another message cannot be added in English without the build failing.' },
      { icon: 'ph-pencil-simple', title: 'Wording kept, so nothing new to learn', text: 'Every string says what it said before \u2014 the same terse, honest sentences the English uses \u2014 rather than a shortened translation. Numerals inside a message stay as they were, and a message with no line at all still falls back to English instead of showing a raw key.' }
    ] },
    { version: '2.87', date: '2026-12-01', title: 'Dates in your language, and a handle on every status', items: [
      { icon: 'ph-calendar-blank', title: 'Dates follow the language you picked', text: 'The words were translated but the dates were coming from the phone, so a Nepali screen said "\u092a\u0930\u0940\u0915\u094d\u0937\u0923 \u00b7 \u0969 \u0926\u093f\u0928 \u092c\u093e\u0901\u0915\u0940" beside 12/3/2026 \u2014 and a printed revision sheet carried an English date underneath a Nepali heading. Every date the app shows now goes through one formatter: in Nepali it reads \u0968\u0966\u0968\u096c \u0921\u093f\u0938\u0947\u092e\u094d\u092c\u0930 \u0967, the weekday bar starts \u092e\u0919\u094d\u0917\u0932, and a browser without Nepali date data falls back to its own format instead of English text.' },
      { icon: 'ph-house-line', title: 'Home greets you in the language you chose', text: 'Nine labels \u2014 \u201cGood morning\u201d, \u201cday streak\u201d, \u201caccuracy\u201d, \u201cquestions answered\u201d and the rest of the hero \u2014 were written to be translated but had no Nepali line, so the first screen a student sees stayed English. They are translated, and a new check fails the build when a label is wrapped for translation without a line behind it.' },
      { icon: 'ph-hourglass', title: 'A trial that is running out looks like it', text: 'The trial pill in the top bar already took you to the payment page; it never said how long was left in your language, and looked identical on the first day and the last. It now counts down in Nepali or English and turns warning ink in the last three days.' },
      { icon: 'ph-cursor-click', title: 'Every status can be acted on', text: 'Two lines told you something was wrong and offered no way to fix it: the backup board said \u201cFailed\u201d with the retry button two rows below, and an expired account said \u201crenew to continue\u201d as plain text. Each backup row now carries its own button (Retry, Connect Drive, Open storage), and the expired line in the sidebar is a link to the payment page.' }
    ] },
    { version: '2.86', date: '2026-12-01', title: 'Your plan says how long is left, and the app answers in Nepali', items: [
      { icon: 'ph-hourglass-medium', title: 'A trial says how many days are left', text: 'The line under your name used to be an emoji and a full timestamp \u2014 "\u23f3 Trial until 12/3/2026, 4:15:00 PM" \u2014 which said neither the one number that matters nor anything in Nepali. It now reads "Trial \u00b7 3 days left", turns to warning ink in the last three days, and keeps the exact moment in a tooltip. A yearly licence shows its last day the same way, a payment waiting for approval no longer looks like an expired account, and an expired one asks you to renew instead of leaving you guessing.' },
      { icon: 'ph-translate', title: 'Backup, Data and Review speak Nepali', text: 'Thirty-eight messages from the screens you use to keep your work safe \u2014 downloading and loading a backup, clearing the cache, resetting, deleting an account, bookmarking, the wrong bank and the notes export \u2014 were hard-coded English even with \u0928\u0947\u092a\u093e\u0932\u0940 selected. Each one is translated now, and a message with no translation still falls back to English rather than showing a raw key.' },
      { icon: 'ph-list-checks', title: 'The rest of them can only shrink', text: 'There are still about 300 messages in the app that bypass the translation layer, so \u201cfinish Nepali\u201d cannot be checked by eye. A new gate in npm run verify records how many are left and fails when anyone adds another \u2014 so new work is translated as it lands, and the list can only get shorter.' }
    ] },
    { version: '2.85', date: '2026-12-01', title: 'One top bar for Backup, and one answer to "is my work safe?"', items: [
      { icon: 'ph-tabs', title: 'Backup uses the same top bar as Progress', text: 'The page was four collapsible sections, so one of them always hid the thing you came for. Backup, Display, Storage and Recover are now tabs in the same bar Progress uses: one tab stop, arrow keys inside it, the tab you used last remembered, and a link such as #backup/storage opens Storage directly.' },
      { icon: 'ph-shield-check', title: 'Backup at a glance', text: 'A single panel at the top of Backup says where each group of your work stands \u2014 progress and practice, notes and saved questions, downloaded question files \u2014 with Backed up, In progress, Waiting, Offline, Failed or This device next to each one. It never claims a backup that has not happened.' },
      { icon: 'ph-books', title: 'How far through each paper group you are', text: 'Progress \u203a Chapters now leads with the groups your paper is marked on, with their marks and how many of their questions you have answered, instead of only Level 7 and GK. The by-level breakdown stays underneath.' },
      { icon: 'ph-list-dashes', title: 'The sidebar leads with what you left open', text: 'When a run is half-finished, the item that continues it moves to the top of its group with an "In progress" chip, so the first thing in the list is the thing you were doing.' },
      { icon: 'ph-text-align-left', title: 'A long chapter name fits', text: 'The primary button on Home now wraps its label inside the card instead of pushing the row past it, and the refresh report keeps its own surface so scrolled content never shows through it.' }
    ] },
    { version: '2.84', date: '2026-11-30', title: 'Where your next marks are, and how fast you answer', items: [
      { icon: 'ph-target', title: 'The next chapter is the one worth the most marks', text: 'Home\u2019s button used to end at \u201cpick a chapter\u201d once there was nothing to resume. It now names the chapter with the most marks at stake in your paper \u2014 the marks that group carries in the scheme, times the gap in your accuracy \u2014 and starts it. Progress \u203a Trends shows the whole ranking, which you can sort by best gap or weakest first.' },
      { icon: 'ph-scales', title: 'A single wrong answer no longer tops the list', text: 'Accuracy is now adjusted for how little evidence stands behind it, so a chapter you tried once is not ranked as if you had failed it forty times, and a chapter nobody has opened counts as half its marks at stake rather than all of them.' },
      { icon: 'ph-timer', title: 'Your pace, in seconds a question', text: 'A timed test in Abhyas allows 90 seconds a question, and Progress \u203a Trends now says how much of that clock you actually use, whether the speed is buying accuracy or costing it, and which chapters take the longest. A paper is lost to pacing as often as to knowledge, so the card gives one sentence of advice instead of a chart.' },
      { icon: 'ph-bug', title: 'Quiet failures now reach the log', text: 'Errors that were caught and swallowed, and requests that failed on every server, used to vanish. Both now send one deduplicated line each \u2014 the file, the message and the app version, never your answers or anything you typed \u2014 so a screen that breaks for everybody is found in hours instead of releases.' }
    ] },
    { version: '2.83', date: '2026-11-30', title: 'An honest forecast, and a shorter Home', items: [
      { icon: 'ph-target', title: 'A prediction needs a timed test', text: 'Practice on its own can describe how you practise, not how you would score in the exam. Until you take one timed test, Progress shows your practice accuracy and a button to take it, instead of a score you have never earned. The \u00b1 range now widens when there is little to go on, and confidence is never better than the number of sessions allows.' },
      { icon: 'ph-books', title: 'A new account sees one way to start', text: 'An empty Progress page used to show four zeros above a locked score. It now shows one card that says what appears here and a button to open the first chapter.' },
      { icon: 'ph-device-mobile', title: 'Less to scroll on a phone', text: 'On a phone Home no longer repeats the doorway card once you have work in progress, and the rail fits more cards per screen — Home is about a screen and a quarter instead of two.' },
      { icon: 'ph-layout', title: 'Home stays on Home', text: 'A layout rule kept the whole Home dashboard on the page underneath Progress, Sprint and Settings, so every screen opened with Home above it. Each screen now shows only itself.' },
      { icon: 'ph-keyboard', title: 'Keyboard and screen-reader fixes', text: 'The Progress tabs are one tab stop, with arrow keys, Home and End moving between them. The seven-day streak bar now says how many days you studied and names the streak, and the hero\u2019s primary button is described by the line under it.' },
      { icon: 'ph-cloud-arrow-down', title: 'An old run stays closed', text: 'A run saved on another device is only picked up if it is newer than the practice you have finished here, so a chapter you have since worked through no longer reopens behind you.' }
    ] },
    { version: '2.82', date: '2026-11-30', title: 'One streak, and Progress that remembers', items: [
      { icon: 'ph-fire', title: 'The same streak on both screens', text: 'Home counted every day you had ever studied and called it a streak, while Progress showed a card that was never filled in. Both now show the real consecutive-run length from one calculation, and the seven-day bar fills in on both cards.' },
      { icon: 'ph-tabs', title: 'Progress opens where you left it', text: 'The Overview, Trends and Chapters tabs are remembered, the address bar shows which one you are on, and a link such as #progress/coverage opens that tab directly — the \'See all progress\' link on Home is one.' }
    ] },
    { version: '2.81', date: '2026-11-30', title: 'Your unfinished run follows you', items: [
      { icon: 'ph-arrow-clockwise', title: 'Start on one device, continue on another', text: 'The app now asks the cloud for an unfinished practice run once each time it opens, so a run started on your phone continues at the same question on a laptop — not only when the two copies collide.' },
      { icon: 'ph-device-mobile', title: 'One promise, three places', text: 'The button on Home, the banner on Practice and the dot on the tab are drawn from one answer, so they can no longer point at different runs. If you finished the run, or it expired, none of them mentions it.' }
    ] },
    { version: '2.80', date: '2026-11-30', title: 'One next step, one progress card', items: [
      { icon: 'ph-play-circle', title: 'One button that knows where you stopped', text: 'The hero now carries the single next action — an unfinished exam, an unfinished run, a page you were reading or the chapter you opened last — so Home no longer offers a Continue button above a card that says something different.' },
      { icon: 'ph-chart-bar', title: 'Progress lives in one place', text: 'Streak, accuracy and this week stay on Home; your pace, achievements and the weekly board moved to Progress, where the rest of your numbers already are. The rail is shorter and the same number is never reported twice.' },
      { icon: 'ph-flag', title: 'A dashboard from day one', text: 'A new account now gets two steps — set your exam date, open a first chapter — instead of an empty page, and the exam date shows as a countdown beside the day.' },
      { icon: 'ph-devices', title: 'Pick up on either device', text: 'An unfinished practice run now travels with your progress, so starting it on the phone and opening the site on a laptop continues the same question.' }
    ] },
    { version: '2.70', date: '2026-11-29', title: 'A calmer Home, arranged like a dashboard', items: [
      { icon: 'ph-layout', title: 'Work on the left, progress on the right', text: 'Home is now one dashboard instead of a long stack: the greeting and your next action at the top, the work you came to do beside it, and streak, forecast, achievements and tools in a rail on the right. On a phone the rail folds underneath.' },
      { icon: 'ph-broom', title: 'No more saying the same thing twice', text: 'The duplicate greeting card, the two layout toggles at the bottom and the empty hidden blocks are gone. The card, heading and page spacing are one system, so every other screen is calmer too.' }
    ] },
    { version: '2.69', date: '2026-11-29', title: 'The Practice tab finishes what the dot starts', items: [
      { icon: 'ph-play', title: 'Continue right from Practice', text: 'Tapping the dot on the Practice tab now opens the same continue card you see on Home, at the top of the Practice screen — one tap and you are back on your question. It also disappears the moment you finish, submit or discard the run.' }
    ] },
    { version: '2.68', date: '2026-11-29', title: 'A dot says a run is waiting', items: [
      { icon: 'ph-circle', title: 'A dot on the Practice tab', text: 'While an unfinished practice run or a timed exam is waiting, the Practice tab in the bottom bar carries a small dot, so you can see it from any screen. The Home card still says exactly where you stopped, and the dot goes away when you finish or discard the run.' }
    ] },
    { version: '2.67', date: '2026-11-29', title: 'Back goes back, and links open the right screen', items: [
      { icon: 'ph-arrow-u-up-left', title: 'The Back button now works', text: 'Browser Back, the Android Back gesture and the phone key all return to the screen you came from instead of leaving the app. Coming back keeps your place on that screen.' },
      { icon: 'ph-link', title: 'Every screen has a link', text: 'The address bar shows the screen you are on (for example #offline), so you can reopen it, bookmark it or send it. Short names like #chapters and #written still work.' }
    ] },
    { version: '2.66', date: '2026-11-29', title: 'One place to pick up, and one box to search', items: [
      { icon: 'ph-arrow-clockwise', title: 'One “Next up” card on Home', text: 'An unfinished exam, then unfinished practice, then a reading position, then the chapter you opened last — one card, one button, instead of three competing continue chips. An exam now comes back on the question that was on screen, not at question 1.' },
      { icon: 'ph-house', title: 'The bottom bar takes you straight there', text: 'Practice, Written and Progress now open their main screen on the first tap; tap the tab you are already on to see everything else in that section.' },
      { icon: 'ph-magnifying-glass', title: 'One search box', text: 'The top-bar search now finds screens, actions and, as you type, the questions themselves. The hosted question bank is saved on your device after the first visit, so those chapters open with no connection.' }
    ] },
    { version: '2.65', date: '2026-11-23', title: 'One Refresh for everything', items: [
      { icon: 'ph-arrows-clockwise', title: 'Refresh everything, from the Home screen or the More menu', text: 'One tap checks for new chapters and a new app version, fetches the newest question files, backs up your progress and clears broken files. Each step is shown in place, with no loading screen, and it is not available during a quiz.' },
      { icon: 'ph-cell-signal-low', title: 'Works on a slow connection too', text: 'A Refresh you tap yourself no longer skips itself on mobile data, data saver or a slow network.' },
      { icon: 'ph-shield-check', title: 'Safer downloads', text: 'Refreshing can no longer remove downloaded study documents or the written-answer bank, and a damaged chapter list can no longer wipe your saved question sets.' }
    ] },
    { version: '2.64', date: '2026-11-23', title: 'One portal, one system', items: [
      { icon: 'ph-layout', title: 'Every screen on the same grid', text: 'Nineteen screens now share one page header, one card, one row and one set of controls — so a button, a label or a progress bar sits in the same place wherever you meet it.' },
      { icon: 'ph-books', title: 'A library with one voice', text: 'My library no longer says its name three times: one header, its two actions, a segmented filter and one clear empty state.' },
      { icon: 'ph-cards', title: 'A calmer question card', text: 'The quiz, the options and the explanation use the same surfaces as the rest of the app, with larger answer rows and a clearer right/wrong state.' }
    ] },
    { version: '2.63', date: '2026-11-22', title: 'A calmer home, and data tools you can trust', items: [
      { icon: 'ph-house', title: 'Home greets you', text: 'Your name, the date, your streak and your accuracy at the top of Home, with one button that puts you back where you left off.' },
      { icon: 'ph-paint-brush', title: 'A quieter, clearer app', text: 'A calmer top bar, a floating tab bar, roomier cards and larger tap targets — the same screens, easier to read and to reach.' },
      { icon: 'ph-broom', title: 'Download all, refresh, clean up', text: 'Settings can now save every question set at once, fetch the newest copy of the questions, and remove only the broken or out-of-date cached files. Progress and notes are never touched.' }
    ] },
    { version: '2.62', date: '2026-11-22', title: 'Notes you can read, and a What\u2019s new section', items: [
      { icon: 'ph-note', title: 'Export notes that say which question they are about', text: 'The exported file now lists the QN number and the question for every note, and there is a plain-text version you can print or show a teacher.' },
      { icon: 'ph-hash', title: 'The QN number on your saved questions too', text: 'My library cards carry the same QN chip as the quiz, review, print sheets and search.' },
      { icon: 'ph-sparkle', title: 'This section', text: 'After an update the app tells you what changed, once. The full list lives here in Settings.' }
    ] },
    { version: '2.61', date: '2026-11-21', title: 'Chapters load faster and more reliably', items: [
      { icon: 'ph-lightning', title: 'A blocked or slow server no longer holds the app up', text: 'The app tries several sources at once and uses the first good answer, instead of waiting out each one.' },
      { icon: 'ph-arrows-clockwise', title: 'Check for new chapters now', text: 'Settings shows where your chapters came from and when the server was last asked, with a button to check right away.' },
      { icon: 'ph-warning-circle', title: 'Clear messages when something fails', text: 'The retry screen names the source that failed and why, so a problem can be fixed instead of guessed at.' }
    ] },
    { version: '2.60', date: '2026-11-20', title: 'Always the latest questions', items: [
      { icon: 'ph-cloud-arrow-down', title: 'Online, the current question file is always fetched', text: 'A correction shows the next time you open the chapter. Offline, your saved questions are used.' },
      { icon: 'ph-gauge', title: 'Faster first open', text: 'The published site is built into far fewer files, about a third quicker on a slow connection.' }
    ] },
    { version: '2.59', date: '2026-11-19', title: 'Updates without a hard reload', items: [
      { icon: 'ph-arrow-counter-clockwise', title: 'Opening the app is enough', text: 'New chapters, corrected questions and new app versions arrive on a normal open or reload.' }
    ] },
    { version: '2.58', date: '2026-11-18', title: 'Every question tracked by its id', items: [
      { icon: 'ph-fingerprint', title: 'Your progress follows the question, not its position', text: 'Saved items, missed questions, notes, chapter coverage and reports use the question\u2019s id, so re-ordering a chapter never mixes them up.' },
      { icon: 'ph-lock-key', title: 'PIN lock for shared phones', text: 'Optional. Turn it on in Settings.' },
      { icon: 'ph-cloud-check', title: 'Backup status in plain words', text: 'The results screen says whether your work is only on this phone or safely backed up.' }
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
