// js/core/i18n.js — Nepali localization layer.
//
// The layer, not a half-translated app: everything else keeps working in
// English, and a string becomes bilingual the moment it is wrapped.
//
//   Static markup   <label data-i18n>Password</label>
//                   <input data-i18n-ph placeholder="Your password">
//                   <button data-i18n-aria aria-label="Show password">
//                   <div data-i18n-title title="Switch theme">
//
//   Generated text  I18N.t('Sign in')
//                   I18N.t('{n} to go · about {m}', { n: 10, m: '9m' })
//
// Keys are the English source text. That keeps call sites readable, means a
// missing translation degrades to English instead of a raw key, and lets
// data-i18n work without inventing an id for every sentence.
//
// The choice persists in localStorage and survives an offline session; it
// also sets <html lang> so screen readers and the browser's own UI agree.
(function () {
  'use strict';

  const LANG_KEY = 'abhyas_lang';
  const LANGS = { en: 'English', ne: 'नेपाली' };

  /* Every Nepali string the app currently uses. Add a line here, then add
     data-i18n="<English>" (or I18N.t) where it is shown. */
  const NE = {
    /* ── PWA update bar ─────────────────────────────────────────── */
    'A new version of Abhyas is ready.': 'अभ्यासको नयाँ संस्करण तयार छ।',
    'Reload': 'पुनः लोड गर्नुहोस्',
    'Dismiss': 'बन्द गर्नुहोस्',
    'No repeated misses yet — keep going': 'अझै दोहोरिएर छुटेका प्रश्न छैनन् — जारी राख्नुहोस्',
    /* ── day-granular review + confidence report (2.93) ──────────── */
    'Due now': 'अहिले दोहोर्याउने',
    'Due tomorrow': 'भोलि दोहोर्याउने',
    'Due in {n}d': '{n} दिनमा दोहोर्याउने',
    'Confidence check': 'आत्मविश्वास जाँच',
    '{n} tagged': '{n} चिन्हित',
    'How sure you felt, against how often you were right.': 'तपाईंलाई कति पक्का लाग्यो, र कति पटक सही भयो।',
    'Sure': 'पक्का',
    'Not sure': 'पक्का होइन',
    'Guessed': 'अनुमान',
    'You are often sure and wrong — slow down on familiar-looking questions.': 'तपाईं प्रायः पक्का हुनुहुन्छ तर गल्ती गर्नुहुन्छ — चिनेजस्ता प्रश्नमा ढिलो गर्नुहोस्।',
    "You know more than you think — trust your 'not sure' answers.": 'तपाईंले सोचेभन्दा बढी जान्नुहुन्छ — “पक्का होइन” भनेका उत्तरमा भरोसा गर्नुहोस्।',
    'Your confidence matches your answers well.': 'तपाईंको आत्मविश्वास र उत्तरहरू मिल्छन्।',
    'Answer a few more questions with a confidence tap to see a verdict.': 'नतिजा हेर्न अझै केही प्रश्नमा आत्मविश्वास छान्नुहोस्।',
    'Review confident misses': 'पक्का भएर छुटेका दोहोर्याउनुहोस्',
    'Take a practice set': 'अभ्यास सेट गर्नुहोस्',
    'Last {n} sessions': 'पछिल्ला {n} सत्र',
    'Last {n} session': 'पछिल्लो {n} सत्र',
    /* ── exam-day rehearsal (2.94) ───────────────────────── */
    'Exam-day rehearsal': 'परीक्षा-दिनको अभ्यास',
    'Sit a full paper': 'पूरा पेपर बस्नुहोस्',
    'marks': 'अंक',
    'min': 'मिनेट',
    'correct': 'सही',
    'wrong': 'गलत',
    'skipped': 'छाडिएको',
    'Loksewa scoring:': 'लोकसेवा अंकन:',
    'The full paper at the real length and clock, on demand and from every group. A reload or a closed tab resumes where you left off.': 'वास्तविक लम्बाइ र घडीसहितको पूरा पेपर — जहिले पनि, हरेक समूहबाट। पुनः लोड वा बन्द ट्याबले छाडेको ठाउँबाट जारी गर्छ।',
    'Finish or submit the paper you are already sitting first.': 'पहिले अहिले बसिरहेको पेपर सक्नुहोस् वा बुझाउनुहोस्।',
    'Building your exam-day paper…': 'तपाईंको परीक्षा-दिनको पेपर बनाइँदैछ…',
    'No chapters cached yet. Open a few chapters first, then sit the paper offline.': 'अझै कुनै अध्याय सुरक्षित छैन। पहिले केही अध्याय खोल्नुहोस्, त्यसपछि अफलाइन पेपर बस्नुहोस्।',
    'Short of questions for {names}. Open those chapters first.': '{names} का लागि प्रश्न पुगेन। ती अध्याय पहिले खोल्नुहोस्।',
    'This is not a full paper yet': 'यो अझै पूरा पेपर होइन',
    'You have {got} of {total} questions cached, short of: {names}. A shorter paper makes the {mins}-minute clock and the cut-off look easier than the exam.': 'तपाईंसँग {total} मध्ये {got} प्रश्न सुरक्षित छन्, {names} पुगेन। छोटो पेपरले {mins} मिनेटको घडी र कट-अफ परीक्षाभन्दा सजिलो देखाउँछ।',
    'Sit {n} anyway': 'जे भए पनि {n} बस्नुहोस्',
    '📝 Exam day — {n}-mark paper': '📝 परीक्षा दिन — {n} अंकको पेपर',
    '⏳ {n} minutes on the clock. Every answer is saved, so a reload resumes.': '⏳ घडीमा {n} मिनेट। हरेक उत्तर सुरक्षित हुन्छ, पुनः लोड गर्दा फेरि जारी हुन्छ।',
    'Negative marking cost you {n} marks.': 'ऋणात्मक अंकनले {n} अंक घटायो।',
    '({w} wrong, {s} blank)': '({w} गलत, {s} खाली)',
    /* ── offline subject packs (2.95) ─────────────────────── */
    'Subject packs': 'विषय प्याकहरू',
    '{n} of {m} sets saved': '{m} मध्ये {n} सेट सुरक्षित',
    'Nothing saved yet': 'अझै केही सुरक्षित छैन',
    'Not saved': 'सुरक्षित छैन',
    '{size} on this device': 'यो उपकरणमा {size}',
    '{size} for everything': 'सबैका लागि {size}',
    'Sizes appear after the first download': 'पहिलो डाउनलोडपछि आकार देखिन्छ',
    '{n} of {m} saved': '{m} मध्ये {n} सुरक्षित',
    '{size} on device': 'उपकरणमा {size}',
    '{size} when complete': 'पूरा हुँदा {size}',
    'size shown after download': 'आकार डाउनलोडपछि देखिन्छ',
    '{size} to download': 'डाउनलोड गर्न {size}',
    '{size} to download everything': 'सबै डाउनलोड गर्न {size}',
    '{n} sets': '{n} सेट',
    'Download {n}': '{n} डाउनलोड गर्नुहोस्',
    'Check for updates': 'अद्यावधिक जाँच्नुहोस्',
    'Take a whole subject with you: download it once, and each later visit only fetches what is missing and replaces sets that changed.': 'एकै विषय पूरै साथमा लैजानुहोस्: एकपटक डाउनलोड गर्नुहोस्, त्यसपछि हरेक पटक छुटेका मात्र ल्याइन्छ र परिवर्तन भएका सेट मात्र बदलिन्छ।',
    'Connect to the internet to download a pack.': 'प्याक डाउनलोड गर्न इन्टरनेट जोड्नुहोस्।',
    'Checking {name}…': '{name} जाँचिँदैछ…',
    'Checking {n} sets…': '{n} सेट जाँचिँदैछन्…',
    '{name} · {done} of {total}': '{name} · {total} मध्ये {done}',
    '{done} of {total} checked': '{total} मध्ये {done} जाँचियो',
    '{n} new set': 'नयाँ {n} सेट',
    '{n} new sets': 'नयाँ {n} सेट',
    '{n} updated': '{n} अद्यावधिक',
    'already up to date': 'पहिले नै अद्यावधिक',
    '{n} could not be saved': '{n} सुरक्षित हुन सकेन',
    '{name}: {summary}.': '{name}: {summary}।',
    'Nothing from this pack is saved on this device': 'यो प्याकको केही पनि यो उपकरणमा सुरक्षित छैन',
    'Remove {name}?': '{name} हटाउने?',
    'This frees space by removing {n} saved sets from this device. Your progress stays. You can download the pack again any time.': 'यो उपकरणबाट {n} सुरक्षित सेट हटाएर ठाउँ खाली गर्छ। तपाईंको प्रगति रहिरहन्छ। जहिले पनि फेरि डाउनलोड गर्न सक्नुहुन्छ।',
    '🗑 Removed {n} sets from {name}': '🗑 {name} बाट {n} सेट हटाइयो',
    '📦 {msg}': '📦 {msg}',
    /* ── landing + auth ─────────────────────────────────────────── */
    'Skip to sign in': 'साइन इनमा जानुहोस्',
    'Switch theme': 'रङ बदल्नुहोस्',
    'Your path to mastery': 'तपाईंको सफलताको बाटो',
    'Loksewa Civil Engineering practice — online or offline': 'लोकसेवा सिभिल इन्जिनियरिङ अभ्यास — अनलाइन वा अफलाइन',
    'The Abhyas Loksewa app for Civil Engineering': 'सिभिल इन्जिनियरिङका लागि अभ्यास लोकसेवा एप',
    'Level 7 chapter practice, written answers and offline study — online or offline': 'लेभल ७ अध्याय अभ्यास, लिखित उत्तर र अफलाइन अध्ययन — अनलाइन वा अफलाइन',
    'Nepal · Level 7 Civil Engineering': 'नेपाल · तह ७ सिभिल इन्जिनियरिङ',
    'Offline first': 'अफलाइन पहिले',
    'Human marked': 'मानिसद्वारा जाँचिएको',
    'Built for phones': 'फोनका लागि बनाइएको',
    'Secure sign-in · Your progress stays private': 'सुरक्षित साइन इन · तपाईंको प्रगति निजी रहन्छ',
    'How it works': 'यो कसरी काम गर्छ',
    'A simple loop, built around the way exam preparation actually happens: pick up your phone, answer a few questions, and come back to what you missed.': 'परीक्षा तयारीको वास्तविक तरिकामा आधारित सरल चक्र: फोन उठाउनुहोस्, केही प्रश्नको उत्तर दिनुहोस्, र छुटेका कुरामा फर्केर आउनुहोस्।',
    'Pick a chapter': 'अध्याय छान्नुहोस्',
    'Start with the subject you are covering today, or let the 30-minute session choose for you.': 'आज पढ्ने विषयबाट सुरु गर्नुहोस्, वा ३० मिनेटको सत्रले तपाईंका लागि छान्न दिनुहोस्।',
    'Practice anywhere': 'जहाँ पनि अभ्यास गर्नुहोस्',
    'Open a chapter once. Your questions stay on your phone, ready for the bus or a power cut.': 'अध्याय एकपटक खोल्नुहोस्। तपाईंका प्रश्न फोनमै रहन्छन् — बसको यात्रा वा लोडसेडिङका लागि तयार।',
    'Review what matters': 'महत्त्वपूर्ण कुरा दोहोर्याउनुहोस्',
    'Missed questions return on a spaced schedule, with the most urgent ones first.': 'छुटेका प्रश्नहरू अन्तरालमा फर्केर आउँछन्, सबैभन्दा जरुरी पहिले।',
    "It keeps working when the power doesn't": 'बिजुली गए पनि चलिरहन्छ',
    'Open a chapter once while you have signal and its questions are saved to your phone. After that it opens during load-shedding, on the bus, or anywhere with no connection at all. New chapters need a connection the first time.': 'एकपटक इन्टरनेट हुँदा अध्याय खोल्नुहोस् — प्रश्नहरू फोनमा सुरक्षित हुन्छन्। त्यसपछि लोडसेडिङ, बसको यात्रा वा इन्टरनेट नभएको ठाउँमा पनि खुल्छ। नयाँ अध्यायका लागि पहिलो पटक इन्टरनेट चाहिन्छ।',
    'It tells you what to revise next': 'अब के दोहोर्याउने भनेर बताउँछ',
    "Accuracy per chapter, a daily streak, and a miss list that brings questions back on a spacing schedule until you've got them right four times, days apart. Your progress follows you to any device you sign in on.": 'अध्यायअनुसार शुद्धता, दैनिक स्ट्रिक र छुटेका प्रश्नको सूची — सही नभएसम्म केही दिनको अन्तरालमा प्रश्न फर्केर आउँछ। तपाईंले साइन इन गर्ने हरेक उपकरणमा प्रगति सँगै जान्छ।',
    'Written answers, marked by a person': 'लेखित उत्तर, व्यक्तिद्वारा जाँचिएको',
    'A timed question every day and full 100-mark papers on demand. Write on paper, photograph it, upload one PDF, and an admin marks it and sends feedback.': 'हरेक दिन समयबद्ध प्रश्न र आवश्यक परे १०० अंकको पूरा पत्र। कागजमा लेख्नुहोस्, फोटो खिच्नुहोस्, एउटा PDF अपलोड गर्नुहोस् — प्रशासकले जाँचेर प्रतिक्रिया पठाउँछन्।',
    'Free to try first': 'पहिले निःशुल्क प्रयास गर्नुहोस्',
    "Every new account gets a trial period with everything unlocked. Pay only once you know it's useful.": 'नयाँ खातामा सबै सुविधा खुला हुने परीक्षण अवधि पाइन्छ। उपयोगी लागेपछि मात्र भुक्तानी गर्नुहोस्।',
    'Start small. Stay consistent.': 'सानैबाट सुरु गर्नुहोस्। निरन्तर रहनुहोस्।',
    'One question is enough to begin.': 'सुरु गर्न एक प्रश्न नै पर्याप्त छ।',
    'Try a real Loksewa question without an account, then keep your progress across every device you study on.': 'खाता बिना नै वास्तविक लोकसेवा प्रश्न प्रयास गर्नुहोस्, त्यसपछि हरेक उपकरणमा आफ्नो प्रगति सुरक्षित राख्नुहोस्।',
    'Create a free account': 'निःशुल्क खाता खोल्नुहोस्',
    'Try a question': 'प्रश्न प्रयास गर्नुहोस्',
    'Simple pricing': 'सरल शुल्क',
    'Start with the full trial. If it helps, pay once and keep access.': 'पूर्ण परीक्षणबाट सुरु गर्नुहोस्। उपयोगी लागे एकपटक तिर्नुहोस् र पहुँच राख्नुहोस्।',
    'one-time': 'एकपटक',
    'No subscription and no automatic renewal. The amount shown here is the same amount on the payment screen.': 'सदस्यता वा स्वचालित नवीकरण छैन। यहाँ देखाइएको रकम भुक्तानी स्क्रिनमा पनि त्यही हुन्छ।',
    'Full access during the free trial': 'निःशुल्क परीक्षण अवधिभर पूर्ण पहुँच',
    'One payment, no subscription': 'एकपटक भुक्तानी, सदस्यता छैन',
    'Written answers marked by a person': 'लेखित उत्तर, व्यक्तिद्वारा जाँचिएको',
    'Downloaded chapters keep working offline': 'डाउनलोड गरिएका अध्याय अफलाइन पनि चल्छन्',
    'Checking the connection…': 'इन्टरनेट जाँच गर्दै…',
    'Welcome back': 'स्वागत छ',
    '— opening your dashboard.': '— तपाईंको ड्यासबोर्ड खोल्दै।',
    'Not you? Log out': 'तपाईं होइन? लगआउट गर्नुहोस्',
    'Checking your session…': 'तपाईंको सेसन जाँच गर्दै…',
    'Sign in': 'साइन इन',
    'Create account': 'खाता खोल्नुहोस्',
    'Username, email or mobile': 'प्रयोगकर्ता नाम, इमेल वा मोबाइल',
    'Password': 'पासवर्ड',
    'Your password': 'तपाईंको पासवर्ड',
    'Forgot your password?': 'पासवर्ड बिर्सनुभयो?',
    "Enter your username or the email on your account. If it matches, we'll email you a reset code.":
      'तपाईंको प्रयोगकर्ता नाम वा खाताको इमेल लेख्नुहोस्। मिलेमा पासवर्ड रिसेट कोड इमेल गरिनेछ।',
    'Username or email': 'प्रयोगकर्ता नाम वा इमेल',
    'Email me a code': 'कोड इमेल गर्नुहोस्',
    'Back to sign in': 'साइन इनमा फर्कनुहोस्',
    'Paste the code from your email, then choose a new password.': 'इमेलमा आएको कोड टाँस्नुहोस्, त्यसपछि नयाँ पासवर्ड राख्नुहोस्।',
    'Reset code': 'रिसेट कोड',
    'Paste the code': 'कोड टाँस्नुहोस्',
    'New password': 'नयाँ पासवर्ड',
    'At least 8 characters': 'कम्तीमा ८ अक्षर',
    'Set the new password': 'नयाँ पासवर्ड राख्नुहोस्',
    'Create my account': 'मेरो खाता खोल्नुहोस्',
    'Full name': 'पूरा नाम',
    'Your name': 'तपाईंको नाम',
    'Mobile': 'मोबाइल',
    'Email': 'इमेल',
    'you@example.com': 'you@example.com',
    'Username': 'प्रयोगकर्ता नाम',
    'Pick a username': 'प्रयोगकर्ता नाम छान्नुहोस्',
    'Letters, numbers, dots, dashes and underscores. At least 3 characters.':
      'अक्षर, अंक, डट, ड्यास र अन्डरस्कोर। कम्तीमा ३ अक्षर।',
    'Repeat password': 'पासवर्ड दोहोर्याउनुहोस्',
    'Type it again': 'फेरि टाइप गर्नुहोस्',
    'Show password': 'पासवर्ड देखाउनुहोस्',
    'Hide password': 'पासवर्ड लुकाउनुहोस्',

    /* ── student navigation (js/core/nav.js) ────────────────────── */
    'Home': 'गृहपृष्ठ',
    'Practice': 'अभ्यास',
    'Written answers': 'लेखन उत्तर',
    'Review': 'दोहोर्याउने',
    'Progress & plan': 'प्रगति र योजना',
    'Tools': 'औजार',
    'Streak': 'लगातार दिन',
    'Jump into practice': 'अभ्यासमा होमिनुहोस्',
    'Every chapter, by level': 'हरेक अध्याय, तह अनुसार',
    'Questions from everywhere': 'सबै विषयका प्रश्नहरू',
    'Timed test': 'समयबद्ध परीक्षा',
    'Under exam conditions': 'परीक्षाको वातावरणमा',
    'See all progress': 'सबै प्रगति हेर्नुहोस्',
    'sessions this week': 'यो हप्ताका सत्र',
    'Share my progress': 'मेरो प्रगति बाँड्नुहोस्',
    'Export my notes': 'मेरा नोटहरू निर्यात गर्नुहोस्',
    'Set up your dashboard': 'ड्यासबोर्ड तयार पार्नुहोस्',
    'Two steps and Home fills in: your exam date shapes the pace, and your first chapter gives you something to continue.': 'दुई कदममै गृहपृष्ठ भरिन्छ: परीक्षा मितिले गतिलाई आकार दिन्छ, र पहिलो अध्यायले अगाडि बढ्ने आधार दिन्छ।',
    'Set your exam date': 'परीक्षा मिति राख्नुहोस्',
    'Open your first chapter': 'पहिलो अध्याय खोल्नुहोस्',
    '1 day to exam': 'परीक्षामा १ दिन बाँकी',
    '{n} days to exam': 'परीक्षामा {n} दिन बाँकी',
    'Review & progress': 'दोहोर्याउने र प्रगति',
    'Model answers & notes': 'नमुना उत्तर र नोट',
    'Weekly test': 'साप्ताहिक परीक्षा',
    'Hourly challenge': 'घण्टाको चुनौती',
    'Question of the day': 'आजको प्रश्न',
    'My submissions': 'मेरा पेस',
    'Full paper': 'पूरा पत्र',
    'Browse questions': 'प्रश्न हेर्नुहोस्',
    'Chapters': 'अध्याय',
    '60-day sprint': '६० दिने अभियान',
    'Open a file': 'फाइल खोल्नुहोस्',
    'Mixed practice': 'मिश्रित अभ्यास',
    'Saved': 'सुरक्षित',
    'Weak spots': 'कमजोर पक्ष',
    'My reports': 'मेरा रिपोर्टहरू',
    'Your progress': 'तपाईंको प्रगति',
    'Downloads': 'डाउनलोड',
    'Backup': 'ब्याकअप',
    'Study plan': 'अध्ययन योजना',
    'How this works': 'यो कसरी काम गर्छ',

    /* ── sprint page (js/features/sprint.js + user.html) ────────── */
    'Today': 'आज',
    "Today's targets": 'आजका लक्ष्यहरू',
    "Today's list": 'आजको सूची',
    'This week': 'यो हप्ता',
    '60-day journey': '६० दिने यात्रा',
    'Take today off': 'आज विश्राम लिनुहोस्',
    'Learn': 'सिकाइ',
    'Mock': 'मोक',
    'New': 'नयाँ',
    'Reviews': 'दोहोर्याउने',
    'Drill': 'अभ्यास',
    'Time': 'समय',
    'New questions': 'नयाँ प्रश्न',
    'Done': 'सकियो',
    /* ── Data & backup: display and storage cards (js/features/settings-ui.js) ── */
    'Theme': 'थिम',
    'Automatic follows your device.': 'स्वचालितले तपाईंको उपकरणको सेटिङ पछ्याउँछ।',
    'Light': 'उज्यालो',
    'Dark': 'अँध्यारो',
    'Automatic': 'स्वचालित',
    'Text size': 'अक्षरको आकार',
    'Makes questions and explanations easier to read.': 'प्रश्न र व्याख्या पढ्न सजिलो बनाउँछ।',
    'Normal': 'सामान्य',
    'Large': 'ठूलो',
    'Extra large': 'धेरै ठूलो',
    'Language': 'भाषा',
    'Menus and buttons. Questions stay in English.': 'मेनु र बटनहरू। प्रश्नहरू अङ्ग्रेजीमै रहन्छन्।',
    'Reduce motion': 'गति कम गर्नुहोस्',
    'Turns off animations and transitions.': 'एनिमेसन र संक्रमण बन्द गर्छ।',
    'Focus mode': 'फोकस मोड',
    'Hides streaks and badges while you study.': 'पढ्दा स्ट्रिक र ब्याज लुकाउँछ।',
    'On': 'चालू',
    'Off': 'बन्द',
    'Saved progress and notes': 'सुरक्षित प्रगति र नोट',
    'Progress, notes and settings': 'प्रगति, नोट र सेटिङ',
    '{a} of about {b} ({n}%)': '{b} मध्ये लगभग {a} ({n}%)',
    'Getting full. Download a backup. Nothing is ever deleted automatically.': 'भरिँदै छ। ब्याकअप डाउनलोड गर्नुहोस्। केही पनि आफैँ मेटिँदैन।',
    'Downloaded question sets': 'डाउनलोड गरिएका प्रश्न सेट',
    '{a} of {b} sets are saved for offline study.': 'अफलाइन अध्ययनका लागि {b} मध्ये {a} सेट सुरक्षित छन्।',
    '{a} sets are saved for offline study.': 'अफलाइन अध्ययनका लागि {a} सेट सुरक्षित छन्।',
    'Manage downloads': 'डाउनलोड व्यवस्थापन',
    'Used on this device': 'यस उपकरणमा प्रयोग भएको',
    '{a} of {b} available to Abhyas.': 'अभ्यासलाई उपलब्ध {b} मध्ये {a}।',
    'Protect my data': 'मेरो डेटा जोगाउनुहोस्',
    'Your browser will not clear Abhyas data when the device runs low on space.': 'उपकरणमा ठाउँ कम हुँदा ब्राउजरले अभ्यासको डेटा हटाउँदैन।',
    'Ask the browser not to clear Abhyas data when the device runs low on space.': 'उपकरणमा ठाउँ कम हुँदा ब्राउजरले अभ्यासको डेटा नहटाओस् भनी अनुरोध गर्नुहोस्।',
    'Protected': 'सुरक्षित',
    'Protect': 'जोगाउनुहोस्',
    'Download backup': 'ब्याकअप डाउनलोड',
    'Remove downloaded sets': 'डाउनलोड गरिएका सेट हटाउनुहोस्',
    'Your data is now protected.': 'तपाईंको डेटा अब सुरक्षित छ।',
    'The browser did not allow it. Installing Abhyas to your home screen usually helps.': 'ब्राउजरले अनुमति दिएन। अभ्यास होम स्क्रिनमा इन्स्टल गर्दा प्रायः मद्दत हुन्छ।',
    'Review due': 'दोहोर्याउन बाँकी',
    'Start': 'सुरु',
    'Continue': 'जारी राख्नुहोस्',
    'Open': 'खोल्नुहोस्',
    'All caught up ✓': 'सबै सकियो ✓',
    'Drill target met ✓': 'अभ्यास लक्ष्य पूरा भयो ✓',
    'Target met ✓ — extra practice is optional': 'लक्ष्य पूरा भयो ✓ — थप अभ्यास ऐच्छिक',
    '{n} to go · about {m}': '{n} बाँकी · करिब {m}',
    '{n} question · spaced repetition': '{n} प्रश्न · दोहोर्याइएको अभ्यास',
    '{n} questions · spaced repetition': '{n} प्रश्न · दोहोर्याइएको अभ्यास',
    '{n} from your weak chapters': 'कमजोर अध्यायबाट {n}',

    /* ── chapter grid mastery filter (js/features/chapter-nav.js) ─ */
    'All': 'सबै',
    'Not started': 'सुरु नभएको',
    'Practising': 'अभ्यास भइरहेको',
    'Strong': 'बलियो',
    'Coming soon': 'छिट्टै आउँदै',
    'Filter chapters by mastery': 'दक्षता अनुसार अध्याय छान्नुहोस्',
    'Show all chapters': 'सबै अध्याय देखाउनुहोस्',
    'Search chapters': 'अध्याय खोज्नुहोस्',
    'No chapters match your search.': 'तपाईंको खोजसँग मिल्ने अध्याय छैन।',
    'Clear search': 'खोज खाली गर्नुहोस्',
    'No chapters in this list yet.': 'यो सूचीमा अहिलेसम्म कुनै अध्याय छैन।',
    'Every chapter here is untouched. Pick one and start — your first answer moves it to Practising.':
      'यहाँका सबै अध्याय अझै सुरु भएका छैनन्। एउटा छानेर सुरु गर्नुहोस् — पहिलो उत्तरले यसलाई अभ्यास भइरहेको बनाउँछ।',
    'Nothing here yet. Work through a chapter and it joins this list.':
      'यहाँ अहिलेसम्म केही छैन। एउटा अध्याय पूरा गर्नुहोस्, त्यसपछि यो सूचीमा थपिन्छ।',
    'No strong chapters yet. Answer 85% or more of a chapter with nothing left in your wrong bank and it lands here.':
      'अहिलेसम्म कुनै बलियो अध्याय छैन। एउटा अध्यायको ८५% भन्दा बढी सही उत्तर दिनुहोस् र गलत बाँकी नरहनुहोस् — त्यसो भए यो यहाँ आउँछ।',
    'Ahead of schedule': 'तालिकाभन्दा अगाडि',
    'Behind schedule': 'तालिकाभन्दा पछाडि',
    'On track for exam day': 'परीक्षाको दिनसम्म ठीक बाटोमा',
    'Rest day': 'विश्राम दिन',
    'Nothing due': 'दोहोर्याउन केही बाँकी छैन',
    'You are all caught up for today.': 'आजको लागि सबै पूरा भयो।',
    'No new questions today. The plan has spread them over the other days.': 'आज नयाँ प्रश्न छैनन्। योजनाले तिनलाई अन्य दिनमा बाँडेको छ।',
    'Chapters appear here once your syllabus is counted.': 'पाठ्यक्रम गणना भएपछि अध्यायहरू यहाँ देखिन्छन्।',
    'Your daily reports appear here after your first day.': 'पहिलो दिनपछि तपाईंको दैनिक रिपोर्ट यहाँ देखिन्छ।',
    'No rest days planned.': 'कुनै विश्राम दिन तय गरिएको छैन।',
    'Nothing due for review right now 🎉': 'अहिले दोहोर्याउन केही बाँकी छैन 🎉',
    'Report copied. Paste it anywhere to share.': 'रिपोर्ट कपी भयो। जहाँसुकै टाँसेर साझा गर्नुहोस्।',
    'Pick a date first.': 'पहिले मिति छान्नुहोस्।',
    'Pick a date after today.': 'आजपछिको मिति छान्नुहोस्।',
    'Pick a valid exam date.': 'मान्य परीक्षा मिति छान्नुहोस्।',
    'That is too far away.': 'त्यो मिति धेरै टाढा छ।',
    'Exam date saved. Your plan has been re-spread.': 'परीक्षा मिति सुरक्षित भयो। तपाईंको योजना पुनः बाँडिएको छ।',
    'Syllabus counted. Your daily plan is ready.': 'पाठ्यक्रम गणना भयो। तपाईंको दैनिक योजना तयार छ।',
    'Count your syllabus first so a mock can be built.': 'मक बनाउन पहिले पाठ्यक्रम गणना गर्नुहोस्।',
    'Building your mock test…': 'तपाईंको मक परीक्षा बनाउँदै…',
    'Could not build a mock. Check your connection and try again.': 'मक बनाउन सकिएन। इन्टरनेट जाँचेर फेरि प्रयास गर्नुहोस्।',
    'Could not copy. Select the report and copy it manually.': 'कपी गर्न सकिएन। रिपोर्ट छानेर आफैँ कपी गर्नुहोस्।',
    'Count your syllabus first — there is no plan to export yet.': 'पहिले पाठ्यक्रम गणना गर्नुहोस् — निर्यात गर्न योजना छैन।',
    'Calendar downloaded. Import it into Google Calendar, Apple Calendar or Outlook.': 'क्यालेन्डर डाउनलोड भयो। यसलाई Google Calendar, Apple Calendar वा Outlook मा आयात गर्नुहोस्।',
    'Could not create the calendar file. Try again.': 'क्यालेन्डर फाइल बनाउन सकिएन। फेरि प्रयास गर्नुहोस्।',
    'Could not load this set. Open it once while online, then it works offline.': 'यो सेट लोड गर्न सकिएन। एकपटक अनलाइन हुँदा खोल्नुहोस्, त्यसपछि अफलाइन पनि चल्छ।',
    'That set is not available.': 'त्यो सेट उपलब्ध छैन।',
    'Nothing new is left in this set.': 'यो सेटमा अब नयाँ केही बाँकी छैन।',
    'Opening today’s questions…': 'आजका प्रश्नहरू खोल्दै…',
    'Every Level 7 and GK question has been seen.': 'लेभल ७ र सामान्य ज्ञानका सबै प्रश्न हेरिसकियो।',
    'Every Level 7 and GK question has been seen. Time to sharpen.': 'लेभल ७ र सामान्य ज्ञानका सबै प्रश्न हेरिसकियो। अब अभ्यास तिखार्ने बेला।',
    'Every question in your focus has been seen.': 'तपाईंले छानेका सबै विषयका प्रश्न हेरिसकियो।',
    'Every question in your focus has been seen. Time to sharpen.': 'तपाईंले छानेका सबै विषयका प्रश्न हेरिसकियो। अब अभ्यास तिखार्ने बेला।',
    'All Level 7 + GK topics': 'सबै लेभल ७ + सामान्य ज्ञान विषय',
    'Focus topics': 'फोकस विषय',
    'Add to calendar': 'क्यालेन्डरमा थप्नुहोस्',
    'Choose topics': 'विषय छान्नुहोस्',
    'No topics selected': 'कुनै विषय छानिएको छैन',
    'No topics are available yet. Open a chapter once while online.': 'अझै कुनै विषय उपलब्ध छैन। अनलाइन हुँदा एकपटक अध्याय खोल्नुहोस्।',
    'Choose the topics you want the plan to cover. You can mix Level 7, Level 5 and GK.': 'योजनामा समेट्न चाहेका विषय छान्नुहोस्। लेभल ७, लेभल ५ र सामान्य ज्ञान मिसाउन सकिन्छ।',
    'All levels': 'सबै लेभल',
    'Level 7 + GK': 'लेभल ७ + सामान्य ज्ञान',
    'Search topics…': 'विषय खोज्नुहोस्…',
    'Select all topics in this level': 'यो लेभलका सबै विषय छान्नुहोस्',
    '~{m} left today': 'आज अझै ~{m} बाँकी',
    'All targets done': 'सबै लक्ष्य पूरा भयो',
    'Start all': 'सबै सुरु गर्नुहोस्',
    'Expected': 'अपेक्षित',
    'Actual': 'वास्तविक',
    'Projected': 'अनुमानित',
    'Q/day': 'प्रश्न/दिन',
    'Today’s new questions': 'आजका नयाँ प्रश्नहरू',
    'Clear': 'खाली गर्नुहोस्',
    'topics': 'विषय',
    'Use these topics': 'यी विषय प्रयोग गर्नुहोस्',
    'topics selected': 'विषय छानियो',
    'Choose at least one topic.': 'कम्तीमा एउटा विषय छान्नुहोस्।',
    'Focus saved. Daily targets now cover only these topics.': 'फोकस सुरक्षित भयो। दैनिक लक्ष्यले अब यी विषय मात्र समेट्छ।',
    'Catch up today': 'आजको छुटेको पूरा गर्नुहोस्',
    'Catch up': 'छुटेको पूरा गर्नुहोस्',
    'Nothing new left to catch up on today.': 'आज पूरा गर्न नयाँ प्रश्न बाँकी छैन।',
    'Building your catch-up block…': 'तपाईंको क्याच-अप ब्लक बनाउँदै…',
    'Could not load today’s chapters. Try again.': 'आजका अध्याय लोड गर्न सकिएन। फेरि प्रयास गर्नुहोस्।',
    'Sprint catch-up': 'स्प्रिन्ट क्याच-अप',
    'Your drill appears once you have a few missed questions. Keep practising.': 'केही गलत प्रश्न भएपछि तपाईंको ड्रिल देखिन्छ। अभ्यास जारी राख्नुहोस्।',
    'Nothing scheduled yet.': 'अहिलेसम्म केही तालिकामा छैन।',
    'Set up your syllabus': 'पाठ्यक्रम सेटअप गर्नुहोस्',
    'Set up': 'सेटअप',
    'Set up your syllabus to get daily chapters': 'दैनिक अध्यायहरू पाउन पाठ्यक्रम सेटअप गर्नुहोस्',
    'Count the questions so every chapter gets a day': 'हरेक अध्यायले आफ्नो दिन पाओस् भनेर प्रश्न गणना गर्नुहोस्',
    'Connect to the internet once to count your syllabus.': 'पाठ्यक्रम गणना गर्न एकपटक इन्टरनेटमा जोडिनुहोस्।',
    'Syllabus complete': 'पाठ्यक्रम पूरा',
    'Syllabus still unfinished': 'पाठ्यक्रम अझै अधुरो',
    'Needs the most work': 'सबैभन्दा बढी मेहनत चाहिने',
    'In progress': 'जारी छ',
    'No practice': 'अभ्यास भएन',
    'Not used': 'प्रयोग भएन',
    'Starts after your first session': 'पहिलो सत्रपछि सुरु हुन्छ',
    'Mock test': 'मक परीक्षा',
    'Timed mock test': 'समयबद्ध मक परीक्षा',
    'Sprint mock test': 'स्प्रिन्ट मक परीक्षा',
    'Drill your weak spots': 'कमजोर क्षेत्रमा अभ्यास गर्नुहोस्',
    'New questions for today': 'आजका नयाँ प्रश्नहरू',
    'Resets at midnight': 'मध्यरातमा रिसेट हुन्छ',
    'Refresh questions': 'प्रश्नहरू रिफ्रेस गर्नुहोस्',
    'Refresh everything': 'सबै रिफ्रेस गर्नुहोस्',
    'Refresh chapters and questions': 'अध्याय र प्रश्नहरू रिफ्रेस गर्नुहोस्',
    'Checks for new chapters and a new app version, fetches the newest question files, backs up your progress and clears broken files. Not available during a quiz.': 'नयाँ अध्याय र एपको नयाँ संस्करण जाँच्छ, प्रश्नका नयाँ फाइल ल्याउँछ, तपाईंको प्रगति ब्याकअप गर्छ र बिग्रिएका फाइल हटाउँछ। क्विजको बेला उपलब्ध हुँदैन।',
    'Out of date?': 'पुरानो भयो?',
    'Questions out of date? Fetch the newest copy.': 'प्रश्नहरू पुराना भए? नयाँ प्रतिलिपि ल्याउनुहोस्।',
    'Data tools': 'डाटा उपकरण',
    'Download all question sets': 'सबै प्रश्न सेट डाउनलोड गर्नुहोस्',
    'Download all sets': 'सबै सेट डाउनलोड गर्नुहोस्',
    'Download': 'डाउनलोड',
    'Remove downloads': 'डाउनलोड हटाउनुहोस्',
    'Download all': 'सबै डाउनलोड',
    'All saved': 'सबै सुरक्षित',
    'Refresh': 'रिफ्रेस',
    'Clean up cache': 'क्यास सफा गर्नुहोस्',
    'Clean up': 'सफा गर्नुहोस्',
    'Remove': 'हटाउनुहोस्',
    'Fetches the newest copy of every question file. Not available during a quiz.': 'हरेक प्रश्न फाइलको नयाँ प्रतिलिपि ल्याउँछ। क्विज चलिरहेको बेला उपलब्ध हुँदैन।',
    'Removes broken and out-of-date cached files only. Progress and notes stay.': 'बिग्रिएका र पुराना क्यास फाइल मात्र हटाउँछ। प्रगति र नोटहरू रहन्छन्।',
    'Frees space by removing saved question sets. They can be downloaded again.': 'सुरक्षित प्रश्न सेट हटाएर ठाउँ खाली गर्छ। फेरि डाउनलोड गर्न सकिन्छ।',
    'Saves every question set on this device for offline study.': 'अफलाइन अध्ययनका लागि सबै प्रश्न सेट यही यन्त्रमा सुरक्षित गर्छ।',
    '{a} of {b} sets are saved. This saves the rest for offline study.': '{b} मध्ये {a} सेट सुरक्षित छन्। बाँकी अफलाइनका लागि सुरक्षित गर्छ।',
    'Everything here asks first, or only touches cached files': 'यहाँको हरेक काम पहिले सोध्छ, वा क्यास फाइल मात्र छुन्छ',
    'Cleaned up: {list}{freed}': 'सफा भयो: {list}{freed}',
    'Nothing to clean up — the cache is already tidy.': 'सफा गर्न केही छैन — क्यास पहिले नै व्यवस्थित छ।',
    'broken': 'बिग्रिएका',
    'no longer in the course': 'पाठ्यक्रममा नभएका',
    'old caches': 'पुराना क्यास',
    'Connect to the internet to download sets.': 'सेट डाउनलोड गर्न इन्टरनेटमा जोडिनुहोस्।',
    'Today is a rest day. The other days carry a little more.': 'आज विश्राम दिन हो। अन्य दिनमा अलि बढी पर्छ।',
    'none due ✓': 'दोहोर्याउन बाँकी छैन ✓',
    'Counting your syllabus…': 'पाठ्यक्रम गणना गर्दै…',
    'Count now': 'अहिले गणना गर्नुहोस्',
    'Sprint grade': 'स्प्रिन्ट ग्रेड',
    'Active days': 'सक्रिय दिन',
    'All covered — raise accuracy to 85%': 'सबै समेटियो — शुद्धता ८५% पुर्‍याउनुहोस्',
    'Accuracy goal': 'शुद्धता लक्ष्य',
    'No accuracy data yet': 'अहिलेसम्म शुद्धताको तथ्याङ्क छैन',
    'Accuracy is {a}%. Bring every chapter to {g}% to finish.': 'शुद्धता {a}% छ। सिध्याउन हरेक अध्याय {g}% पुर्‍याउनुहोस्।',
    'Reset chapter progress': 'अध्यायको प्रगति रिसेट गर्नुहोस्',
    'Reset chapter progress?': 'अध्यायको प्रगति रिसेट गर्ने?',
    'Reset is not available right now.': 'रिसेट अहिले उपलब्ध छैन।',
    'Reset': 'रिसेट',
    'Clear all practice progress for {chapter}? This removes its sessions, accuracy, coverage and missed questions. Bookmarks, flags and notes are kept.': '{chapter} को सबै अभ्यास प्रगति मेट्ने? यसले यसका सत्र, शुद्धता, कभरेज र छुटेका प्रश्नहरू हटाउँछ। बुकमार्क, झन्डा र नोटहरू सुरक्षित रहन्छन्।',
    'Nothing to reset in this chapter.': 'यो अध्यायमा रिसेट गर्न केही छैन।',
    'Chapter progress reset': 'अध्यायको प्रगति रिसेट भयो',
    'Sessions: {sessions} · Answered: {answered} · Missed: {missed}.': 'सत्र: {sessions} · उत्तर दिइएका: {answered} · छुटेका: {missed}।',
    'Reset this set': 'यो सेट रिसेट गर्नुहोस्',
    'Reset set progress?': 'सेटको प्रगति रिसेट गर्ने?',
    'Clear progress for {set}? This removes its coverage, missed questions and the answers it recorded inside chapter sessions. Bookmarks, flags and notes are kept.': 'सेट {set}को प्रगति मेट्ने? यसले यसको कभरेज, छुटेका प्रश्न र अध्याय सत्रभित्र यसले रेकर्ड गरेका उत्तरहरू हटाउँछ। बुकमार्क, फ्ल्याग र नोटहरू रहिरहन्छन्।',
    'Nothing to reset in this set.': 'यो सेटमा रिसेट गर्न केही छैन।',
    'Set progress reset': 'सेटको प्रगति रिसेट भयो',

    /* ── full landing page ─────────────────────────────────────── */
    'Why students choose Abhyas': 'विद्यार्थीले अभ्यास किन रोज्छन्',
    'Cookie notice': 'कुकी सूचना',
    'Abhyas keeps you signed in and saves your progress on this device. No ads, no tracking.': 'अभ्यासले तपाईंलाई साइन इन राख्छ र यही उपकरणमा प्रगति सुरक्षित गर्छ। विज्ञापन छैन, ट्र्याकिङ छैन।',
    'Privacy': 'गोपनीयता',
    'Terms': 'सर्तहरू',
    'Got it': 'बुझें',
    'No account needed. Here is the kind of practice you get.': 'खाता आवश्यक छैन। तपाईंले पाउने अभ्यासको नमुना यही हो।',
    'Another question': 'अर्को प्रश्न',
    'The minimum grade of concrete for reinforced cement concrete work as per IS 456:2000 is:': 'IS 456:2000 अनुसार प्रबलित सिमेन्ट कंक्रिट (RCC) कार्यका लागि कंक्रिटको न्यूनतम ग्रेड कुन हो?',
    'IS 456 mandates M20 as the minimum grade for RCC work in general, to ensure adequate durability and strength.': 'IS 456 ले सामान्यतया RCC कार्यका लागि पर्याप्त टिकाउपन र बल सुनिश्चित गर्न M20 लाई न्यूनतम ग्रेड तोकेको छ।',
    'Which of the following is the unit of dynamic viscosity?': 'तलका मध्ये कुन गतिशील श्यानताको एकाइ हो?',
    'Dynamic viscosity (μ) is measured in pascal-seconds (Pa·s), equivalent to N·s/m².': 'गतिशील श्यानता (μ) पास्कल-सेकेन्ड (Pa·s) मा मापिन्छ, जुन N·s/m² सँग बराबर हुन्छ।',
    'The maximum permissible free fall of concrete during placement is approximately:': 'कंक्रिट राख्दा अनुमत अधिकतम स्वतन्त्र खसाइ करिब कति हुन्छ?',
    'As per IS 456, concrete should not be dropped from a height exceeding 1.5 m to prevent segregation.': 'IS 456 अनुसार कंक्रिट छुट्टिनबाट रोक्न १.५ मिटरभन्दा बढी उचाइबाट खसाल्नु हुँदैन।',
    'What Abhyas is': 'अभ्यास के हो',
    "Abhyas is a Civil Loksewa practice app for Nepal's Lok Sewa Aayog Level 7 Civil Engineering exam. It includes chapter-wise technical questions plus General Knowledge practice alongside them.": 'अभ्यास नेपालको लोक सेवा आयोग तह ७ सिभिल इन्जिनियरिङ परीक्षाका लागि बनाइएको सिभिल लोकसेवा अभ्यास एप हो। यसमा अध्यायअनुसार प्राविधिक प्रश्नहरूसँगै सामान्य ज्ञानको अभ्यास पनि समावेश छ।',
    'Subjects covered': 'समेटिएका विषयहरू',
    'Structural Engineering': 'संरचना इन्जिनियरिङ',
    'Engineering Survey': 'इन्जिनियरिङ सर्वेक्षण',
    'Construction Materials': 'निर्माण सामग्री',
    'Concrete Technology': 'कंक्रिट प्रविधि',
    'Geotechnical Engineering': 'भूप्राविधिक इन्जिनियरिङ',
    'Construction Management': 'निर्माण व्यवस्थापन',
    'Estimating & Costing': 'अनुमान र लागत',
    'Engineering Drawing': 'इन्जिनियरिङ चित्रण',
    'Engineering Economics': 'इन्जिनियरिङ अर्थशास्त्र',
    'Professional Practices': 'व्यावसायिक अभ्यास',
    'General Knowledge': 'सामान्य ज्ञान',
    'The Level 7 Civil Engineering paper': 'तह ७ सिभिल इन्जिनियरिङ पत्र',
    'Abhyas follows the Lok Sewa Aayog Level 7 Civil Engineering syllabus: the technical paper, the objective paper and General Knowledge. For written practice, the 100-mark paper is organised into four groups:': 'अभ्यासले लोक सेवा आयोग तह ७ सिभिल इन्जिनियरिङ पाठ्यक्रम पछ्याउँछ: प्राविधिक पत्र, वस्तुगत पत्र र सामान्य ज्ञान। लेखित अभ्यासका लागि १०० अंकको पत्र चार समूहमा विभाजित छ:',
    'Written-paper groups and marks, as covered in Abhyas': 'लेखित पत्रका समूह र अंक, अभ्यासमा समेटिएअनुसार',
    'Group': 'समूह',
    'Subjects': 'विषयहरू',
    'Marks': 'अंक',
    'Structure and Geotechnical Engineering': 'संरचना र भूप्राविधिक इन्जिनियरिङ',
    'Water Resource and Irrigation': 'जलस्रोत र सिँचाइ',
    'Transportation Engineering': 'यातायात इन्जिनियरिङ',
    'Public Health, Project Management and Professional Practice': 'जनस्वास्थ्य, परियोजना व्यवस्थापन र व्यावसायिक अभ्यास',
    'Topics practised': 'अभ्यास गरिने विषयवस्तु',
    'Reinforced concrete structures': 'प्रबलित कंक्रिट संरचना',
    'Steel and timber structures': 'स्टिल र काठ संरचना',
    'Earthquake-resistant buildings': 'भूकम्प प्रतिरोधी भवन',
    'Structural design of bridges': 'पुलको संरचनात्मक डिजाइन',
    'Soil mechanics': 'माटो यान्त्रिकी',
    'Foundation engineering': 'जग इन्जिनियरिङ',
    'Site investigation': 'स्थल अन्वेषण',
    'Hydrology and sediment': 'जलविज्ञान र तलछट',
    'Hydraulics': 'जलगतिकी',
    'Irrigation': 'सिँचाइ',
    'Hydropower': 'जलविद्युत्',
    'Highway engineering': 'राजमार्ग इन्जिनियरिङ',
    'Airport engineering': 'विमानस्थल इन्जिनियरिङ',
    'Water supply': 'खानेपानी आपूर्ति',
    'Sanitation and sewerage': 'सरसफाइ र ढल',
    'Environment': 'वातावरण',
    'Project management': 'परियोजना व्यवस्थापन',
    'Quantity surveying': 'परिमाण सर्वेक्षण',
    'Ethics and codes': 'नैतिकता र मापदण्ड',
    "Each topic has chapter-wise practice questions, and the written-answer bank uses the same groups. Exam patterns change, so confirm the current year's marks in the notice published by the Lok Sewa Aayog before you rely on any split.": 'प्रत्येक विषयवस्तुमा अध्यायअनुसार अभ्यास प्रश्न छन्, र लेखित उत्तर संग्रहले पनि यही समूह प्रयोग गर्छ। परीक्षाको ढाँचा परिवर्तन हुन सक्छ, त्यसैले कुनै पनि अंक विभाजनमा भर पर्नुअघि लोक सेवा आयोगले प्रकाशित गरेको चालु वर्षको सूचनामा पुष्टि गर्नुहोस्।',
    'Common questions': 'सामान्य प्रश्नहरू',
    'What is Abhyas Civil Loksewa?': 'अभ्यास सिभिल लोकसेवा के हो?',
    "Abhyas is a Civil Loksewa practice app for Nepal's Level 7 Civil Engineering exam. It combines chapter-wise questions, offline study and written-answer practice marked by a person.": 'अभ्यास नेपालको तह ७ सिभिल इन्जिनियरिङ परीक्षाका लागि सिभिल लोकसेवा अभ्यास एप हो। यसले अध्यायअनुसार प्रश्न, अफलाइन अध्ययन र व्यक्तिद्वारा जाँचिने लेखित उत्तर अभ्यासलाई एकै ठाउँमा जोड्छ।',
    'What is Lok Sewa Aayog?': 'लोक सेवा आयोग के हो?',
    "Nepal's Public Service Commission. It runs the civil service examinations, including the Level 7 Civil Engineering exam that Abhyas is built around.": 'नेपालको लोक सेवा आयोग। यसले निजामती सेवा परीक्षाहरू सञ्चालन गर्छ, जसमा अभ्यास केन्द्रित तह ७ सिभिल इन्जिनियरिङ परीक्षा पनि पर्छ।',
    'Can I really use it with no internet?': 'के म इन्टरनेट बिना साँच्चै प्रयोग गर्न सक्छु?',
    "Yes, for anything you've opened before. Once a chapter or subtopic has loaded while you were online, it stays on your device and opens with no connection. You can also download everything at once from the Downloads screen.": 'हो, तपाईंले पहिले खोलिसकेका सामग्रीका लागि। अध्याय वा उपविषय एकपटक अनलाइन हुँदा लोड भएपछि त्यो उपकरणमै रहन्छ र इन्टरनेट बिना खुल्छ। डाउनलोड स्क्रिनबाट सबै एकैपटक डाउनलोड पनि गर्न सक्नुहुन्छ।',
    'What does it cost?': 'यसको शुल्क कति हो?',
    "New accounts start on a free trial with full access. After that there's a one-time payment of": 'नयाँ खातामा पूर्ण पहुँचसहित निःशुल्क परीक्षण सुरु हुन्छ। त्यसपछि एकपटक मात्र तिर्नुपर्ने शुल्क',
    'a small amount': 'सानो रकम',
    '; the QR code is on the payment screen once your trial ends.': '; परीक्षण सकिएपछि भुक्तानी स्क्रिनमा QR कोड देखिन्छ।',
    'Is my progress safe if I change phone?': 'फोन बदल्दा मेरो प्रगति सुरक्षित रहन्छ?',
    "Yes. Progress backs up to your Abhyas account whenever you're online, and you can restore it on a new device by signing in. You can also keep a second copy in your own Google Drive, or export a backup file.": 'हो। अनलाइन हुँदा तपाईंको प्रगति अभ्यास खातामा ब्याकअप हुन्छ, र नयाँ उपकरणमा साइन इन गरेर पुनःस्थापना गर्न सक्नुहुन्छ। आफ्नै Google Drive मा दोस्रो प्रतिलिपि राख्न वा ब्याकअप फाइल निर्यात गर्न पनि सक्नुहुन्छ।',
    'I forgot my password.': 'मैले पासवर्ड बिर्सें।',
    'Use "Forgot your password?" on the sign-in form. If the username or email matches an account, a reset code goes to that account\'s email address.': 'साइन इन फारमको "पासवर्ड बिर्सनुभयो?" प्रयोग गर्नुहोस्। प्रयोगकर्ता नाम वा इमेल कुनै खातासँग मिल्यो भने त्यो खाताको इमेल ठेगानामा रिसेट कोड जान्छ।',
    'Abhyas — Civil Loksewa practice for Nepal': 'अभ्यास — नेपालका लागि सिभिल लोकसेवा अभ्यास',
    'Updated 4 November 2026': 'अद्यावधिक ४ नोभेम्बर २०२६',
    'Updated 13 November 2026': 'अद्यावधिक १३ नोभेम्बर २०२६',

    /* ── access line in the sidebar (core/auth.js) ──────────────── */
    'Access until {d}': 'पहुँच {d} सम्म',
    'Permanent access': 'स्थायी पहुँच',
    'Trial access': 'परीक्षण पहुँच',
    'Your trial ends today': 'तपाईंको परीक्षण आजै सकिन्छ',
    'Your trial has ended': 'तपाईंको परीक्षण सकिएको छ',
    'Trial · 1 day left': 'परीक्षण · १ दिन बाँकी',
    'Trial · {n} days left': 'परीक्षण · {n} दिन बाँकी',
    'Trial ends {d}': 'परीक्षण {d} मा सकिन्छ',
    'Payment under review': 'भुक्तानी समीक्षामा छ',
    'Access expired — renew to continue': 'पहुँच सकियो — जारी राख्न नवीकरण गर्नुहोस्',

    /* ── Backup and Data messages (features/data.js) ────────────── */
    '📥 Backup downloaded': '📥 ब्याकअप डाउनलोड भयो',
    'Choose a backup file first': 'पहिले ब्याकअप फाइल छान्नुहोस्',
    '❌ Invalid backup file': '❌ अमान्य ब्याकअप फाइल',
    '❌ Could not read file': '❌ फाइल पढ्न सकिएन',
    '✅ Backup added to this device. Nothing was removed.': '✅ ब्याकअप यो उपकरणमा थपियो। केही हटाइएको छैन।',
    '✅ That backup had nothing new. Nothing was removed.': '✅ त्यो ब्याकअपमा नयाँ केही थिएन। केही हटाइएको छैन।',
    '❌ Need internet to back up': '❌ ब्याकअप गर्न इन्टरनेट चाहिन्छ',
    'Need internet to check your cloud backup': 'क्लाउड ब्याकअप जाँच्न इन्टरनेट चाहिन्छ',
    '🧹 Question cache cleared': '🧹 प्रश्न क्यास खाली भयो',
    'Finish the quiz first, then refresh.': 'पहिले क्विज सक्नुहोस्, त्यसपछि रिफ्रेस गर्नुहोस्।',
    'Connect to the internet to fetch the latest questions.': 'नयाँ प्रश्न ल्याउन इन्टरनेटमा जोडिनुहोस्।',
    'Questions refreshed from the server.': 'प्रश्नहरू सर्भरबाट रिफ्रेस भए।',
    'All data reset': 'सबै डाटा रिसेट भयो',
    'Log in first': 'पहिले लग इन गर्नुहोस्',
    'Go online first. This also clears your cloud copy.': 'पहिले अनलाइन हुनुहोस्। यसले तपाईंको क्लाउड प्रतिलिपि पनि मेट्छ।',
    'Cancelled. Nothing was changed.': 'रद्द भयो। केही परिवर्तन भएन।',
    'Could not reach the server. Nothing was changed.': 'सर्भरमा पुग्न सकिएन। केही परिवर्तन भएन।',
    'Reset failed': 'रिसेट असफल भयो',
    'Progress reset everywhere. Reloading…': 'सबैतिर प्रगति रिसेट भयो। पुनः लोड हुँदैछ…',
    '❌ Log in first': '❌ पहिले लग इन गर्नुहोस्',
    '❌ Go online first — your account lives on the server': '❌ पहिले अनलाइन हुनुहोस् — तपाईंको खाता सर्भरमा छ',
    'Enter your password first': 'पहिले आफ्नो पासवर्ड हाल्नुहोस्',
    'Type DELETE in the box to confirm': 'पुष्टि गर्न बाकसमा DELETE लेख्नुहोस्',
    '❌ Could not reach the server — nothing was deleted': '❌ सर्भरमा पुग्न सकिएन — केही मेटिएन',
    'Could not delete the account': 'खाता मेट्न सकिएन',
    '✅ Account deleted': '✅ खाता मेटियो',

    /* ── bookmarks, flags and the wrong bank (features/review.js) ── */
    '⭐ Removed bookmark': '⭐ बुकमार्क हटाइयो',
    '🚩 Removed flag': '🚩 फ्ल्याग हटाइयो',
    '⭐ Bookmarked': '⭐ बुकमार्क गरियो',
    '🚩 Flagged': '🚩 फ्ल्याग गरियो',
    'Storage is full, so this question stays in your wrong bank. Free up space in Data.': 'स्टोरेज भरिएको छ, त्यसैले यो प्रश्न तपाईंको गल्ती बैंकमा रहन्छ। डाटा पेजमा ठाउँ खाली गर्नुहोस्।',
    'No mastered questions yet': 'अहिलेसम्म महारत हासिल भएका प्रश्न छैनन्',
    'Brought back {n} mastered question for revision': '{n} महारत भएको प्रश्न दोहोर्‍याउन फर्काइयो',
    'Brought back {n} mastered questions for revision': '{n} महारत भएका प्रश्न दोहोर्‍याउन फर्काइए',
    '↩️ Restored': '↩️ पुनःस्थापित भयो',
    '✅ Your data has been restored.': '✅ तपाईंको डाटा पुनःस्थापित भयो।',
    'Could not restore the safety copy.': 'सुरक्षा प्रतिलिपि पुनःस्थापित गर्न सकिएन।',
    'Safety copy discarded.': 'सुरक्षा प्रतिलिपि हटाइयो।',
    'Question details': 'प्रश्न विवरण',
    'Shows the question ID, set, year and topic on each question.': 'प्रत्येक प्रश्नमा प्रश्न आईडी, सेट, वर्ष र विषय देखाउँछ।',
    'Nothing to study here yet': 'यहाँ अझै अध्ययन गर्न केही छैन',

    /* ── question-note export (features/export-notes.js) ─────────── */
    'You have no question notes yet.': 'तपाईंसँग अझै प्रश्न नोट छैन।',
    'Exported {n} note': '{n} नोट निर्यात भयो',
    'Exported {n} notes': '{n} नोट निर्यात भए',
    'Exported {n} note as text': '{n} नोट पाठको रूपमा निर्यात भयो',
    'Exported {n} notes as text': '{n} नोट पाठको रूपमा निर्यात भए',
    'Could not export notes: {e}': 'नोट निर्यात गर्न सकिएन: {e}',

    /* ── Home hero and greeting (features/home-hero.js, features/home.js) ──
       These nine were passed through T() but had no line here, so Home — the
       first screen — still greeted a Nepali student in English. */
    'Good morning': 'शुभ बिहानी',
    'Good afternoon': 'शुभ दिउँसो',
    'Good evening': 'शुभ सन्ध्या',
    'Good night': 'शुभ रात्री',
    'Still up': 'अझै जागै छ',
    'Pick a chapter and begin': 'एउटा अध्याय छानेर सुरु गर्नुहोस्',
    'day streak': 'दिनको लगातार',
    'accuracy': 'शुद्धता',
    'questions answered': 'प्रश्न हल गरिए',

    /* ── the trial pill and the status actions ──────────────────── */
    'Trial ended': 'परीक्षण सकियो',
    '{n}d left': '{n} दिन बाँकी',
    '{h}h {m}m left': '{h} घण्टा {m} मिनेट बाँकी',
    '{m}m left': '{m} मिनेट बाँकी',
    'Your free trial. Tap to pay and keep your access.': 'तपाईंको नि:शुल्क परीक्षण। पहुँच कायम राख्न ट्याप गरेर भुक्तानी गर्नुहोस्।',
    'Free trial time left. Tap to pay.': 'परीक्षण समय बाँकी। भुक्तानी गर्न ट्याप गर्नुहोस्।',
    'Retry backup': 'ब्याकअप पुनः प्रयास',
    'Connect Drive': 'ड्राइभ जोड्नुहोस्',
    'Open storage': 'स्टोरेज खोल्नुहोस्',

    /* ── the practice session (features/quiz-engine.js) ─────────── */
    '⏳ Server is busy — retrying in {s}s…': '⏳ सर्भर व्यस्त छ — {s} सेकेन्डमा फेरि प्रयास हुँदैछ…',
    '⚠️ Device storage is full — quizzes still work, but new sets won\'t be saved for offline use. Clear some cached sets from the Offline Cache tab to free space.': '⚠️ उपकरणको स्टोरेज भरिएको छ — क्विज चल्नेछ, तर नयाँ सेट अफलाइनका लागि सुरक्षित हुनेछैन। ठाउँ खाली गर्न अफलाइन क्यास ट्याबबाट केही क्यास सेट हटाउनुहोस्।',
    '📦 Loaded from cache (network error)': '📦 क्यासबाट लोड भयो (नेटवर्क त्रुटि)',
    '⚠️ Slow connection — retrying…': '⚠️ ढिलो जडान — फेरि प्रयास हुँदैछ…',
    '⚠️ Device storage is full — quizzes still work, but new sets won\'t be saved for offline use.': '⚠️ उपकरणको स्टोरेज भरिएको छ — क्विज चल्नेछ, तर नयाँ सेट अफलाइनका लागि सुरक्षित हुनेछैन।',
    '❌ No valid questions found in this file. Check the file format.': '❌ यो फाइलमा मान्य प्रश्न भेटिएन। फाइलको ढाँचा जाँच्नुहोस्।',
    'No questions to study': 'अध्ययन गर्न प्रश्न छैन',
    '{mode} — {n} questions · {ch}': '{mode} — {n} प्रश्न · {ch}',
    '{mode} — 1 question · {ch}': '{mode} — १ प्रश्न · {ch}',
    '❌ Could not display this quiz — one of the questions may be malformed. Try a different set.': '❌ यो क्विज देखाउन सकिएन — कुनै प्रश्न बिग्रिएको हुन सक्छ। अर्को सेट प्रयास गर्नुहोस्।',
    'No content configured yet': 'अझै सामग्री मिलाइएको छैन',
    '⏳ Building today\'s challenge…': '⏳ आजको चुनौती तयार हुँदैछ…',
    '❌ Could not load daily challenge — try caching data first': '❌ दैनिक चुनौती लोड गर्न सकिएन — पहिले डाटा क्यास गर्नुहोस्',
    '⚠️ {f} files failed — challenge uses {n} questions': '⚠️ {f} फाइल असफल भए — चुनौतीमा {n} प्रश्न प्रयोग हुँदैछ',
    '⏳ Building your adaptive practice set…': '⏳ तपाईंको अनुकूलित अभ्यास सेट तयार हुँदैछ…',
    'Focusing on the chapters you find hardest.': 'तपाईंलाई सबैभन्दा कठिन लाग्ने अध्यायहरूमा ध्यान दिइँदैछ।',
    '❌ Could not build a practice set — try caching data first': '❌ अभ्यास सेट बनाउन सकिएन — पहिले डाटा क्यास गर्नुहोस्',
    '⚠️ {f} files failed — practice set uses what loaded': '⚠️ {f} फाइल असफल भए — अभ्यास सेटमा लोड भएको मात्र प्रयोग हुँदैछ',
    '⏰ Time\'s up!': '⏰ समय सकियो!',
    '⏰ Your exam timer ran out while you were away — showing your results.': '⏰ तपाईं बाहिर हुँदा परीक्षाको समय सकियो — नतिजा देखाइँदैछ।',
    '▶️ Exam resumed': '▶️ परीक्षा पुनः सुरु भयो',
    '⚠️ Skipped a malformed question': '⚠️ बिग्रिएको प्रश्न छोडियो',
    'No other unanswered questions — finish this one or move on.': 'अरू नबिताएका प्रश्न छैनन् — यसलाई सक्नुहोस् वा अगाडि बढ्नुहोस्।',
    '🎉 Nothing left unanswered': '🎉 नबिताएको प्रश्न छैन',
    '🔒 Weekly sets are one attempt only': '🔒 साप्ताहिक सेटमा एक पटक मात्र प्रयास गर्न पाइन्छ',
    '🎉 Nothing to retry — all correct!': '🎉 पुनः प्रयास गर्न केही छैन — सबै सही!',
    'You answered every question in this set.': 'तपाईंले यो सेटका सबै प्रश्नको उत्तर दिनुभयो।',
    'This is not a weekly result.': 'यो साप्ताहिक नतिजा होइन।',
    'Weekly practice is unavailable.': 'साप्ताहिक अभ्यास उपलब्ध छैन।',
    'No questions were marked for review in this set.': 'यो सेटमा दोहोर्‍याउन कुनै प्रश्न चिन्ह लगाइएको छैन।',
    'This is a recorded review.': 'यो सुरक्षित गरिएको पुनरावलोकन हो।',
    'Nothing to review from this session.': 'यो सत्रबाट दोहोर्‍याउन केही छैन।',
    '🏅 New best on {ch} — {pct}%': '🏅 {ch} मा नयाँ उत्कृष्ट — {pct}%',

    /* ── the weekly test (features/weekly.js) ───────────────────── */
    'Already submitted. Showing your recorded result.': 'पहिले नै बुझाइसकिएको छ। तपाईंको सुरक्षित नतिजा देखाइँदैछ।',
    'The exam window has closed. Viewing answers only.': 'परीक्षाको समय सकियो। उत्तर मात्र हेर्न सकिन्छ।',
    'Time ran out while you were away. Submitting what you had.': 'तपाईं बाहिर हुँदा समय सकियो। जति गर्नुभएको थियो त्यही बुझाइँदैछ।',
    'Continuing your test where you left off.': 'तपाईंले छोडेको ठाउँबाट परीक्षा जारी हुँदैछ।',
    'You started this test earlier without submitting, so your one attempt is used. Showing the answers.': 'तपाईंले यो परीक्षा पहिले सुरु गरेर नबुझाई छोड्नुभयो, त्यसैले एक पटकको प्रयास प्रयोग भयो। उत्तर देखाइँदैछ।',
    'Not unlocked yet.': 'अझै खुला भएको छैन।',
    'This weekly set has no question file attached. Ask your admin to fix it.': 'यो साप्ताहिक सेटसँग प्रश्न फाइल जोडिएको छैन। एडमिनलाई मिलाउन भन्नुहोस्।',
    '🔒 Archived — showing your recorded result ({pct}%)': '🔒 अभिलेख — तपाईंको सुरक्षित नतिजा ({pct}%) देखाइँदैछ',
    '📝 Graded exam — one official attempt. Retests are practice only.': '📝 मूल्याङ्कन हुने परीक्षा — एक पटक मात्र आधिकारिक प्रयास। पुनः परीक्षा अभ्यास मात्र हो।',
    'Not available.': 'उपलब्ध छैन।',
    '🎯 Retest — for practice. Your official score will not change.': '🎯 पुनः परीक्षा — अभ्यासका लागि। तपाईंको आधिकारिक अंक बदलिने छैन।',
    'The saved paper is not on this device — use Retest instead.': 'सुरक्षित गरिएको पत्र यो उपकरणमा छैन — पुनः परीक्षा प्रयोग गर्नुहोस्।',
    'Nothing missed in this attempt — a clean paper.': 'यो प्रयासमा केही छुटेन — सफा पत्र।',
    'Weekly set not found.': 'साप्ताहिक सेट भेटिएन।',
    'The saved paper is not on this device — opening the full review.': 'सुरक्षित गरिएको पत्र यो उपकरणमा छैन — पूरा पुनरावलोकन खोलिँदैछ।',
    'No saved paper on this device and no attached file to review.': 'यो उपकरणमा सुरक्षित पत्र पनि छैन र पुनरावलोकनका लागि जोडिएको फाइल पनि छैन।',
    'ℹ️ This set was already submitted on another device — showing the recorded result.': 'ℹ️ यो सेट अर्को उपकरणबाट पहिले नै बुझाइसकिएको छ — सुरक्षित नतिजा देखाइँदैछ।',

    /* ── weak spots (features/wrong-bank-ui.js) ─────────────────── */
    'Nothing due here right now.': 'यहाँ अहिले दोहोर्‍याउन बाँकी केही छैन।',
    'No missed questions here.': 'यहाँ छुटेका प्रश्न छैनन्।',
    'Notes and Q&A are not available right now.': 'नोट र प्रश्नोत्तर अहिले उपलब्ध छैन।',
    'Notes are not available for this question.': 'यो प्रश्नका लागि नोट उपलब्ध छैन।',
    'That chapter is not available.': 'त्यो अध्याय उपलब्ध छैन।',
    'No missed questions to download here.': 'यहाँ डाउनलोड गर्न छुटेका प्रश्न छैनन्।',
    'Download is not available right now.': 'डाउनलोड अहिले उपलब्ध छैन।',
    'No missed questions to download yet.': 'अझै डाउनलोड गर्न छुटेका प्रश्न छैनन्।',
    'Could not load the chapter.': 'अध्याय लोड गर्न सकिएन।',
    'Not enough questions in this file.': 'यो फाइलमा पर्याप्त प्रश्न छैनन्।',
    'Could not find this question.': 'यो प्रश्न भेटिएन।',
    'No similar questions found in this file.': 'यो फाइलमा मिल्दो प्रश्न भेटिएन।',
    'Nothing to review yet.': 'अझै दोहोर्‍याउन केही छैन।',
    'Nothing to practise here yet.': 'यहाँ अझै अभ्यास गर्न केही छैन।',
    'Nothing is due right now.': 'अहिले दोहोर्‍याउन बाँकी केही छैन।',

    /* ── today's plan (features/today-plan.js) ──────────────────── */
    '🚀 Day 1 of your 60-day sprint. Let’s go!': '🚀 तपाईंको ६० दिने स्प्रिन्टको पहिलो दिन। सुरु गरौँ!',
    'Nothing to review right now.': 'अहिले दोहोर्‍याउन केही छैन।',
    'Mock papers are not available yet.': 'मक पेपर अझै उपलब्ध छैनन्।',
    'Rest day set. The other days will carry a little more.': 'आराम दिन तोकियो। अरू दिनमा अलि बढी काम पर्नेछ।',
    'Rest day cancelled.': 'आराम दिन रद्द भयो।',
    'Exam date saved.': 'परीक्षा मिति सुरक्षित भयो।',
    'Nothing to continue yet — pick a chapter to start.': 'अझै जारी राख्न केही छैन — सुरु गर्न एउटा अध्याय छान्नुहोस्।',
    'That chapter is not available right now.': 'त्यो अध्याय अहिले उपलब्ध छैन।',
    'Loading 5 questions…': '५ प्रश्न लोड हुँदैछन्…',
    'No content available yet.': 'अझै सामग्री उपलब्ध छैन।',
    'Could not load a quick set — try again.': 'छिटो सेट लोड गर्न सकिएन — फेरि प्रयास गर्नुहोस्।',
    'Open a chapter once and the daily set begins tomorrow.': 'एक पटक अध्याय खोल्नुहोस्, दैनिक सेट भोलिदेखि सुरु हुन्छ।',

    /* ── offline downloads (features/cache.js) ──────────────────── */
    '🗑 Removed from offline cache': '🗑 अफलाइन क्यासबाट हटाइयो',
    '🗑 Offline cache cleared': '🗑 अफलाइन क्यास खाली गरियो',
    'Tick Level 5, Level 7 or GK first': 'पहिले तह ५, तह ७ वा सामान्य ज्ञान छान्नुहोस्',
    'A download is already running': 'डाउनलोड पहिले नै चलिरहेको छ',
    'No content configured to cache': 'क्यास गर्ने सामग्री तोकिएको छैन',
    '❌ You need to be online to download the cache': '❌ क्यास डाउनलोड गर्न अनलाइन हुनुपर्छ',
    'Tick a group first': 'पहिले एउटा समूह छान्नुहोस्',
    'Nothing from those groups is saved on this device': 'ती समूहको केही पनि यो यन्त्रमा सुरक्षित छैन',
    '✅ No stale cache entries found': '✅ पुराना क्यास प्रविष्टि भेटिएनन्',
    '✅ Your downloaded sets already match the latest chapter data': '✅ तपाईंले डाउनलोड गरेका सेट पछिल्लो अध्याय डेटासँग मिल्छन्',
    '1 new question set added to your downloads': 'तपाईंको डाउनलोडमा १ नयाँ प्रश्न सेट थपियो',
    '{n} new question sets added to your downloads': 'तपाईंको डाउनलोडमा {n} नयाँ प्रश्न सेट थपिए',
    '1 set was updated for offline use': 'अफलाइन प्रयोगका लागि १ सेट अद्यावधिक भयो',
    '{n} sets were updated for offline use': 'अफलाइन प्रयोगका लागि {n} सेट अद्यावधिक भए',
    '1 removed download cleaned up': 'हटाइएको १ डाउनलोड सफा गरियो',
    '{n} removed downloads cleaned up': 'हटाइएका {n} डाउनलोड सफा गरिए',
    '🔄 {msg}': '🔄 {msg}',

    /* ── Google Drive backup (features/cloud-drive.js) ──────────── */
    'Google Drive connection failed.': 'गुगल ड्राइभमा जोडिन सकिएन।',
    'Connected to Google Drive.': 'गुगल ड्राइभमा जोडियो।',
    'Disconnected from Google Drive.': 'गुगल ड्राइभबाट अलग भयो।',
    'Backing up to Drive…': 'ड्राइभमा ब्याकअप हुँदैछ…',
    '✅ Backup saved to Google Drive.': '✅ ब्याकअप गुगल ड्राइभमा सुरक्षित भयो।',
    '❌ Drive backup failed.': '❌ ड्राइभ ब्याकअप असफल भयो।',
    'Searching Drive…': 'ड्राइभमा खोजिँदैछ…',
    'No backup found in Drive.': 'ड्राइभमा कुनै ब्याकअप भेटिएन।',
    '✅ Restored from Drive.': '✅ ड्राइभबाट पुनर्स्थापित भयो।',
    'Restore failed: {why}': 'पुनर्स्थापना असफल भयो: {why}',
    '❌ Could not restore from Drive.': '❌ ड्राइभबाट पुनर्स्थापित गर्न सकिएन।',

    /* ── study timetable (features/timetable.js) ────────────────── */
    'Fill in all fields': 'सबै फाँट भर्नुहोस्',
    '✅ Session added': '✅ सत्र थपियो',
    'Pick a time': 'समय छान्नुहोस्',
    '❌ Notifications aren\'t supported in this browser': '❌ यो ब्राउजरमा सूचना समर्थित छैन',
    '❌ Notifications blocked — enable them in your browser/site settings': '❌ सूचना रोकिएको छ — ब्राउजर वा साइटको सेटिङमा अनुमति दिनुहोस्',
    '🔔 Reminders on': '🔔 सम्झाउनी सक्रिय',
    '🔕 Reminders off': '🔕 सम्झाउनी बन्द',
    'Add a session to your study plan first.': 'पहिले तपाईंको अध्ययन योजनामा एउटा सत्र थप्नुहोस्।',
    'Open the file to add your study plan to your calendar.': 'अध्ययन योजना क्यालेन्डरमा थप्न फाइल खोल्नुहोस्।',
    '✅ Timetable imported': '✅ समयतालिका आयात भयो',
    '❌ Invalid timetable file': '❌ अमान्य समयतालिका फाइल',
    '❌ Invalid JSON': '❌ अमान्य JSON',

    /* ── printing a sheet or a paper (features/print-q.js) ──────── */
    'Downloaded 1 missed question. Open the file to print or save as PDF.': '१ छुटेको प्रश्न डाउनलोड भयो। छाप्न वा PDF बनाएर सुरक्षित गर्न फाइल खोल्नुहोस्।',
    'Downloaded {n} missed questions. Open the file to print or save as PDF.': '{n} छुटेका प्रश्न डाउनलोड भए। छाप्न वा PDF बनाएर सुरक्षित गर्न फाइल खोल्नुहोस्।',
    'Could not create the download. Try again.': 'डाउनलोड बनाउन सकिएन। फेरि प्रयास गर्नुहोस्।',
    'That chapter is not registered.': 'त्यो अध्याय दर्ता भएको छैन।',
    'Preparing the sheet…': 'सेट तयार हुँदैछ…',
    'Could not load the questions — try again online.': 'प्रश्न लोड गर्न सकिएन — अनलाइन भएर फेरि प्रयास गर्नुहोस्।',
    'No questions to print.': 'छाप्न प्रश्न छैनन्।',
    'Pop-up blocked — the sheet was downloaded instead.': 'पप-अप रोकियो — तर सेट डाउनलोड भयो।',
    'Choose a written chapter first.': 'पहिले लिखित अध्याय छान्नुहोस्।',
    'No written questions to print in this chapter.': 'यो अध्यायमा छाप्न लिखित प्रश्न छैनन्।',
    'Pop-up blocked — the written set was downloaded instead.': 'पप-अप रोकियो — तर लिखित सेट डाउनलोड भयो।',
    'Generate a paper first.': 'पहिले पेपर बनाउनुहोस्।',
    'Pop-up blocked — the full paper was downloaded instead.': 'पप-अप रोकियो — तर पूरा पेपर डाउनलोड भयो।',

    /* ── the full written paper (features/subj-exam.js) ─────────── */
    '⏰ Writing time is up — upload your PDF now. You have {n} minutes.': '⏰ लेख्ने समय सकियो — अब आफ्नो PDF अपलोड गर्नुहोस्। तपाईंसँग {n} मिनेट छ।',
    '⏰ Upload window closed. This paper cannot be submitted.': '⏰ अपलोड गर्ने समय बन्द भयो। यो पेपर बुझाउन सकिँदैन।',
    'Preparing your PDF…': 'तपाईंको PDF तयार हुँदैछ…',
    '❌ {msg}': '❌ {msg}',
    'Could not read that file': 'त्यो फाइल पढ्न सकिएन',
    '❌ PDF too large — max {n} MB': '❌ PDF धेरै ठूलो छ — अधिकतम {n} MB',
    '❌ Only PDF files are accepted': '❌ PDF फाइल मात्र स्वीकार गरिन्छ',
    '❌ Could not read that file': '❌ त्यो फाइल पढ्न सकिएन',
    'Attach the PDF first': 'पहिले PDF जोड्नुहोस्',
    '❌ The upload window for this paper has closed. Start a fresh paper from the Full paper tab.': '❌ यो पेपरको अपलोड समय सकियो। पूरा पेपर ट्याबबाट नयाँ पेपर सुरु गर्नुहोस्।',
    '❌ That paper is too large to queue offline. Reconnect and try again.': '❌ त्यो पेपर अफलाइन कतारमा राख्न धेरै ठूलो छ। जोडिएर फेरि प्रयास गर्नुहोस्।',
    '❌ This device could not save the paper. Reconnect and submit again — your PDF is still selected.': '❌ यो यन्त्रमा पेपर सुरक्षित हुन सकेन। जोडिएर फेरि बुझाउनुहोस् — तपाईंको PDF अझै छानिएको छ।',
    '💾 Saved on this device — it will send automatically when you are back online.': '💾 यो यन्त्रमा सुरक्षित भयो — अनलाइन भएपछि आफैँ पठाइनेछ।',
    'Submit failed': 'बुझाउन सकिएन',
    '✅ Paper submitted for grading': '✅ पेपर जाँचका लागि बुझाइयो',

    /* ── the hourly written question and sprint (features/hourly.js) ── */
    'Still loading the written bank — try again in a moment.': 'लिखित बैंक अझै लोड हुँदैछ — एकछिनपछि फेरि प्रयास गर्नुहोस्।',
    'Write on paper, then upload. {n} minutes on the clock.': 'कागजमा लेख्नुहोस्, त्यसपछि अपलोड गर्नुहोस्। {n} मिनेटको समय छ।',
    'Please sign in again.': 'कृपया फेरि साइन इन गर्नुहोस्।',
    '❌ You are offline. Reconnect to submit.': '❌ तपाईं अफलाइन हुनुहुन्छ। बुझाउन फेरि जोडिनुहोस्।',
    '✅ Submitted — admin will grade it.': '✅ बुझाइयो — प्रशासकले जाँच गर्नेछ।',
    'Could not submit.': 'बुझाउन सकिएन।',
    'No chapters for this level yet.': 'यो तहका लागि अझै अध्याय छैनन्।',
    'Not enough questions at this level for a sprint.': 'यो तहमा स्प्रिन्टका लागि पर्याप्त प्रश्न छैनन्।',
    'Running a {n}-question sprint — the full 50 aren\'t available at this level.': '{n} प्रश्नको स्प्रिन्ट चल्दैछ — यो तहमा पूरा ५० प्रश्न उपलब्ध छैनन्।',
    'Could not start the sprint.': 'स्प्रिन्ट सुरु गर्न सकिएन।',
    'This hour\'s hourly state has been cleared.': 'यो घण्टाको अवस्था खाली गरियो।',

    /* ── weak-topic heatmap & drills (features/chapter-nav.js) ──── */
    'Drill 10': '१० प्रश्न अभ्यास',
    'Weak-topic heatmap': 'कमजोर विषयको तापचित्र',
    'weak': 'कमजोर',
    'strong': 'बलियो',
    'No chapters match this filter.': 'यो फिल्टरसँग मिल्ने अध्याय भेटिएन।',
    'No questions found in this chapter.': 'यो अध्यायमा प्रश्न भेटिएनन्।',
    'Building chapter drill…': 'अध्याय अभ्यास तयार हुँदैछ…',
    'Download this chapter first to drill offline.': 'अफलाइन अभ्यास गर्न पहिले यो अध्याय डाउनलोड गर्नुहोस्।',

    /* ── sectioned mock & quiz shortcuts (features/quiz-engine.js) ─ */
    'Finish section': 'खण्ड समाप्त गर्नुहोस्',
    'Lock this section and move on?': 'यो खण्ड लक गरी अगाडि बढ्ने हो?',
    '{n} questions in {name} are still unanswered. Locked sections cannot be reopened.': '{name} का {n} प्रश्न अझै अनुत्तरित छन्। लक गरिएका खण्ड फेरि खोल्न मिल्दैन।',
    'Move to the next section now? Locked sections cannot be reopened.': 'अर्को खण्डमा जाने हो? लक गरिएका खण्ड फेरि खोल्न मिल्दैन।',
    'Next section': 'अर्को खण्ड',
    'Section performance': 'खण्डगत प्रदर्शन',
    'Quiz keyboard shortcuts': 'प्रश्नोत्तर किबोर्ड सर्टकट',
    'Time up for {prev} — started {next}.': '{prev} को समय सकियो — {next} सुरु भयो।',
    'Started {next}.': '{next} सुरु भयो।',

    /* ── interactive landing question topics & sample 4 ─────────── */
    'Concrete Technology · IS 456:2000': 'कंक्रीट प्रविधि · IS 456:2000',
    'Hydraulics · Fluid Properties': 'हाइड्रोलिक्स · तरल पदार्थका गुण',
    'Concrete Construction · Placement': 'कंक्रीट निर्माण · खन्याइ',
    'Soil Mechanics · Compaction': 'माटो यान्त्रिकी · कम्पेक्सन',
    'Standard Proctor compaction test drops a 2.5 kg hammer from a height of:': 'स्ट्यान्डर्ड प्रोक्टर कम्पेक्सन परीक्षणमा २.५ केजीको ह्यामर कति उचाइबाट खसालिन्छ?',
    'Standard Proctor uses a 2.5 kg (5.5 lb) rammer falling 305 mm (12 inches) in 3 layers with 25 blows per layer.': 'स्ट्यान्डर्ड प्रोक्टर परीक्षणमा ३ तहमा प्रति तह २५ प्रहारसहित २.५ केजीको र‍्यामर ३०५ मिमी (१२ इन्च) उचाइबाट खसालिन्छ।',

    /* ── dashboard weak-topic heatmap & readiness score ─────────── */
    'Baseline needed': 'आधारभूत अभ्यास आवश्यक',
    'Exam ready': 'परीक्षाका लागि तयार',
    'Building readiness': 'तयारी बढ्दैछ',
    'Needs focused practice': 'केन्द्रित अभ्यास आवश्यक',
    'Quick 5 check': 'छिटो ५ प्रश्न जाँच',
    'Accuracy': 'शुद्धता',
    'Syllabus coverage': 'पाठ्यक्रम समेटाइ',
    'Review health': 'पुनरावलोकन अवस्था',
    '14-day pace': '१४-दिने गति',
    'Provisional': 'प्रारम्भिक',
    'Answer 5 questions in any chapter to see your readiness score.': 'आफ्नो तयारी अंक हेर्न कुनै पनि अध्यायका ५ प्रश्नको उत्तर दिनुहोस्।',
    'Weak': 'कमजोर',
    'Needs work': 'सुधार आवश्यक',
    'Unstarted': 'सुरु नभएको',
    'Show top 12': 'शीर्ष १२ देखाउनुहोस्',
    'Show all': 'सबै देखाउनुहोस्',
    'Full trends': 'पूर्ण प्रवृत्ति',
    'Exam readiness': 'परीक्षा तयारी',
    'Weakest first': 'सबैभन्दा कमजोर पहिले',
    'Syllabus order': 'पाठ्यक्रम क्रम'
  };

  const DICTS = { en: null, ne: NE };

  function storedLang() {
    try {
      const v = localStorage.getItem(LANG_KEY);
      if (v === 'en' || v === 'ne') return v;
    } catch (e) { window.warnCaught && window.warnCaught('js/core/i18n.js', e); }
    return null;
  }

  function detectLang() {
    const saved = storedLang();
    if (saved) return saved;
    try {
      const nav = String(navigator.language || '');
      if (/^ne\b/i.test(nav)) return 'ne';
    } catch (e) { window.warnCaught && window.warnCaught('js/core/i18n.js', e); }
    return 'en';
  }

  function applyDocumentLang(lang) {
    try { document.documentElement.setAttribute('lang', lang === 'ne' ? 'ne-NP' : 'en-NP'); } catch (e) { window.warnCaught && window.warnCaught('js/core/i18n.js', e); }
  }

  const I18N = {
    LANGS,
    lang: 'en',

    t(key, vars) {
      const dict = DICTS[this.lang];
      let out = (dict && dict[key]) || key;
      if (vars) {
        out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m));
      }
      return out;
    },

    /* Translate the current DOM. Safe to call repeatedly: the English text
       of each node is snapshotted on the first pass, so switching back to
       English restores the original markup instead of the translation. */
    applyStatic(root) {
      const scope = root || document;
      scope.querySelectorAll('[data-i18n]').forEach(el => {
        if (el.dataset.i18nSrc == null) el.dataset.i18nSrc = el.textContent;
        const english = el.getAttribute('data-i18n') || el.dataset.i18nSrc;
        el.textContent = this.t(english);
      });
      scope.querySelectorAll('[data-i18n-ph]').forEach(el => {
        if (el.dataset.i18nPhSrc == null) el.dataset.i18nPhSrc = el.getAttribute('placeholder') || '';
        el.setAttribute('placeholder', this.t(el.getAttribute('data-i18n-ph') || el.dataset.i18nPhSrc));
      });
      scope.querySelectorAll('[data-i18n-aria]').forEach(el => {
        if (el.dataset.i18nAriaSrc == null) el.dataset.i18nAriaSrc = el.getAttribute('aria-label') || '';
        el.setAttribute('aria-label', this.t(el.getAttribute('data-i18n-aria') || el.dataset.i18nAriaSrc));
      });
      scope.querySelectorAll('[data-i18n-title]').forEach(el => {
        const src = el.getAttribute('data-i18n-title');
        if (src) el.setAttribute('title', this.t(src));
      });
      /* The switcher always names the language you would switch TO. */
      document.querySelectorAll('[data-lang-label]').forEach(el => {
        const to = this.lang === 'ne' ? 'en' : 'ne';
        el.textContent = LANGS[to];
        el.setAttribute('lang', to);   /* screen readers pronounce the label in its own language */
      });
    },

    setLang(lang, opts) {
      const next = lang === 'ne' ? 'ne' : 'en';
      this.lang = next;
      try { localStorage.setItem(LANG_KEY, next); } catch (e) { window.warnCaught && window.warnCaught('js/core/i18n.js', e); }
      applyDocumentLang(next);
      this.applyStatic(document);
      /* Navigation is built from English data on purpose — re-render it so
         the sidebar, page headers and phone sheet follow the switch. */
      try { if (window.NAV) { NAV.renderSidebar(); NAV.renderHeads(); } } catch (e) { window.warnCaught && window.warnCaught('js/core/i18n.js', e); }
      try {
        document.dispatchEvent(new CustomEvent('abhyas:lang', { detail: { lang: next } }));
      } catch (e) { window.warnCaught && window.warnCaught('js/core/i18n.js', e); }
      if (!(opts && opts.silent) && typeof toast === 'function') {
        toast(next === 'ne' ? 'भाषा नेपालीमा बदलियो' : 'Language set to English');
      }
      return next;
    },

    toggleLang() {
      return this.setLang(this.lang === 'ne' ? 'en' : 'ne');
    }
  };

  I18N.lang = detectLang();
  applyDocumentLang(I18N.lang);

  window.I18N = I18N;

  function boot() { I18N.applyStatic(document); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
