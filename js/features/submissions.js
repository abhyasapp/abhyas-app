// js/features/submissions.js — my submissions list, email verify, custom
// paper builder.
// MUST load AFTER: core/state.js (S), core/dom.js ($, set), core/text.js
// (esc, escAttrJs), core/toast.js (toast), core/scope.js (fidFromUid),
// core/study-docs.js (studyDocsForChapter, subjChapterName, STUDYDOC_LABELS),
// core/net.js (netFetch), core/config.js (ABHYAS_CONFIG),
// features/study-docs.js (STUDYDOCS).

const SUBM_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);

window.MY_SUBJ = {
  _loading: false,
  _loaded: false,
  _items: [],

  _user(){
    try { return (typeof S !== 'undefined' && S.user) ? S.user : null; }
    catch(e){ return null; }
  },
  _online(){
    try { return !!(typeof S !== 'undefined' && S.online && !S.forcedOffline); }
    catch(e){ return navigator.onLine; }
  },

  async load(force){
    const box = $('subj-mine-body');
    if (!box) return;
    if (this._loaded && !force) { this.render(); this.refreshHint(); return; }
    if (this._loading) return;
    this._loading = true;

    box.innerHTML = this._queueCard() + `<div class="card">
      <div class="skel w80"></div><div class="skel w60"></div><div class="skel w100"></div>
    </div>`;

    const user = this._user();

    if (!user || !user.token) {
      box.innerHTML = '<div class="card"><div class="empty">' +
        '<div class="empty-i"><i class="ph ph-user"></i></div>' +
        '<p>Not signed in</p>' +
        '<p>Sign in to see your submissions.</p>' +
        '</div></div>';
      this._loading = false;
      return;
    }

    if (!this._online()) {
      box.innerHTML = this._queueCard() + '<div class="card"><div class="banner banner-warning">' +
        '<i class="ph ph-wifi-slash"></i>' +
        '<span>You are offline. Your saved answers above are still on this device; connect to see marked submissions.</span>' +
        '</div></div>';
      this.refreshHint();
      this._loading = false;
      return;
    }

    try {
      const r = await netFetch(ABHYAS_CONFIG.SUPABASE_URL, {
        method:'POST', headers:{ 'Content-Type':'text/plain' },
        body: JSON.stringify({
          action:'getMySubjectiveSubmissions',
          username:user.username,
          token:user.token
        })
      }, 15000);
      if (!r.ok) throw new Error('The server replied with HTTP ' + r.status + '.');
      const res = await r.json();
      if (!res || !res.success) throw new Error((res && res.error) || 'Could not load your submissions.');
      
      this._items = (res.submissions || []).slice().sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0));
      this._loaded = true;
      this.render();
      this.refreshHint();
    } catch(e){
      box.innerHTML = this._queueCard() + '<div class="card"><div class="banner banner-danger">' +
        '<i class="ph ph-warning-circle"></i>' +
        '<span>' + esc(e.message || 'Could not load.') +
        ' <button type="button" class="btn btn-sm btn-quiet" data-on-click="MY_SUBJ.load(true)">Try again</button></span>' +
        '</div></div>';
    }
    this._loading = false;
    this.refreshHint();
  },

  _queueItems(){
    const user = this._user();
    if (!user || typeof SUBJ_QUEUE === 'undefined') return [];
    try { return SUBJ_QUEUE.forUser(user.username); } catch (e) { return []; }
  },

  _queueCard(){
    const items = this._queueItems();
    if (!items.length) return '';
    const failed = items.filter(x => x.failed).length;
    const rows = items.map(item => {
      const kind = item.kind === 'exam' ? 'Full 100-mark paper' : 'Question of the day';
      const when = item.queuedAt ? fmtDateTime(item.queuedAt) : '—';
      const q = String(item.questionText || '').replace(/\s+/g, ' ').trim();
      const preview = q.length > 150 ? q.slice(0, 147) + '…' : q;
      const error = item.failed && item.lastError ? '<div style="font-size:.68rem;color:var(--ros);margin-top:.2rem">' + esc(item.lastError) + '</div>' : '';
      return '<div style="padding:.75rem 0;border-top:1px solid var(--sep)">' +
        '<div class="flex between" style="gap:var(--sp-3);align-items:flex-start">' +
          '<div style="min-width:0">' +
            '<div style="font-weight:700;font-size:.8rem;color:var(--ink)">' + kind + '</div>' +
            '<div style="font-size:.72rem;color:var(--ink-2);line-height:1.5;margin-top:.15rem">' + esc(preview || 'No question text saved.') + '</div>' +
            '<div style="font-size:.66rem;color:var(--ink-3);margin-top:.25rem">Saved ' + esc(when) + ' · ' + (item.attempts || 0) + ' send attempt' + ((item.attempts || 0) === 1 ? '' : 's') + '</div>' +
            error +
          '</div>' +
          '<span class="badge ' + (item.failed ? 'badge--failed' : 'badge--pending') + '">' + (item.failed ? 'Not sent' : 'Waiting') + '</span>' +
        '</div>' +
        '<div class="bg" style="margin-top:.55rem">' +
          '<button type="button" class="btn btn-sm btn-a" data-on-click="SUBJ_QUEUE.retry(\'' + escAttrJs(item.kind) + '\',\'' + escAttrJs(item.questionId) + '\')"><i class="ph ph-paper-plane-tilt"></i> Retry</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="SUBJ_QUEUE.discard(\'' + escAttrJs(item.kind) + '\',\'' + escAttrJs(item.questionId) + '\')">Discard</button>' +
        '</div>' +
      '</div>';
    }).join('');
    return '<div class="card" style="margin-bottom:var(--sp-3);border-color:' + (failed ? 'var(--danger-line)' : 'var(--accent-line)') + '">' +
      '<div class="card-hd"><h3><i class="ph ph-cloud-arrow-up"></i> Saved on this device</h3>' +
        '<span class="ctag ' + (failed ? 'tr' : 'tw') + '">' + items.length + '</span></div>' +
      '<p style="font-size:.74rem;color:var(--ink-2);line-height:1.55;margin:0 0 .35rem">' +
        (failed
          ? '<b>' + failed + ' saved answer' + (failed === 1 ? '' : 's') + ' could not be sent.</b> They are still here — retry while online, or discard only if you no longer need them.'
          : 'These answers are waiting to reach the server. They send automatically when you are online, and you can send one now without waiting.') +
      '</p>' +
      '<div class="bg" style="margin-bottom:.2rem">' +
        '<button type="button" class="btn btn-sm btn-a" data-on-click="SUBJ_QUEUE.retryAll()"><i class="ph ph-paper-plane-tilt"></i> Retry all</button>' +
        '<button type="button" class="btn btn-sm btn-quiet" data-on-click="SUBJ_QUEUE.discardAll()">Discard all</button>' +
      '</div>' +
      rows +
    '</div>';
  },

  refreshHint(){
    const n = this._items.length;
    const pending = this._items.filter(s => s.status !== 'graded').length;
    const unsent = this._queueItems().length;
    const total = pending + unsent;
    const badge = $('subj-mine-badge');
    const hint = $('subj-mine-hint');
    if (badge) {
      badge.hidden = total === 0;
      badge.textContent = total > 99 ? '99+' : total;
    }
    if (hint) {
      hint.textContent = unsent > 0 ? unsent + ' saved answer' + (unsent === 1 ? '' : 's') + ' waiting'
        : n === 0 ? 'Nothing submitted yet'
        : pending > 0 ? pending + ' awaiting marking'
        : n === 1 ? '1 marked' : n + ' marked';
    }
  },

  render(){
    const box = $('subj-mine-body');
    if (!box) return;
    const queue = this._queueCard();
    if (!this._items.length) {
      box.innerHTML = queue + '<div class="card"><div class="empty">' +
        '<div class="empty-i"><i class="ph ph-file-text"></i></div>' +
        '<p>No submissions yet</p>' +
        '<p>Send in a written answer and it will show up here with the PDF you uploaded.</p>' +
        '<div class="bg" style="justify-content:center;margin-top:var(--sp-4)">' +
          '<button type="button" class="btn btn-a" data-on-click="UI.go(\'subj-qotd\')"><i class="ph ph-sun-horizon"></i> Today\'s question</button>' +
          '<button type="button" class="btn btn-quiet" data-on-click="UI.go(\'subj-list\')"><i class="ph ph-list-dashes"></i> Browse written questions</button>' +
        '</div>' +
        '</div></div>';
      return;
    }
    
    requestAnimationFrame(() => {
      box.innerHTML = queue + this._items.map(s => this._renderCard(s)).join('');
      if (!this._modelChecked && typeof STUDYDOCS !== 'undefined' && this._items.some(s => s.chapterId)) {
        this._modelChecked = true;
        STUDYDOCS.ensureLoaded().then(() => { if (STUDYDOCS.docs.length) this.render(); });
      }
    });
  },

  _renderCard(s){
    const graded = s.status === 'graded';
    const cls = graded ? 'graded' : s.status === 'rejected' ? 'rejected' : 'pending';
    const kind = (s.kind === 'exam') ? 'Full paper' : 'Question of the day';
    const marks = s.questionMarks || (s.kind === 'exam' ? 100 : 10);
    const when = s.submittedAt ? fmtDateTime(s.submittedAt) : '—';

    const marked = !!s.pdfReplacedAt;
    const pdfBtn = s.pdfUrl
      ? '<button type="button" class="subm-pdf-btn" data-on-click="MY_SUBJ.openPdf(\'' + escAttrJs(s.id) + '\',\'' + escAttrJs(kind) + '\')">' +
          '<i class="ph ph-file-pdf"></i> ' + (marked ? 'Open the marked paper' : 'Open my answer') + '</button>' +
        (marked ? '<span class="ctag tc"><i class="ph ph-highlighter-circle"></i> Marked by hand</span>' : '')
      : '<span class="t-cap">No PDF attached</span>';

    /* One status grammar everywhere: pending · marked · returned. */
    const statusChip = graded
      ? '<span class="badge badge--marked">Marked</span>'
      : s.status === 'rejected'
        ? '<span class="badge badge--returned">Returned</span>'
        : '<span class="badge badge--pending">Awaiting marking</span>';

    const gradeBlock = graded
      ? '<div class="subm-grade">' +
          '<span class="v">' + (s.score != null ? s.score : '—') + '</span>' +
          '<span class="out">/ ' + marks + '</span>' +
          '<span class="lbl">' + (s.gradedBy ? 'marked by ' + esc(s.gradedBy) : '') + '</span>' +
        '</div>'
      : '';

    const parsedRubric = this.parseRubric(s.feedback || '');
    const critPills = parsedRubric.criteria.length
      ? '<div class="rubric-pill-row">' + parsedRubric.criteria.map(c => {
          const lv = String(c.level || '').toLowerCase();
          const tc = lv === 'good' ? 'tg' : lv === 'fair' ? 'ta' : lv === 'fix' ? 'tr' : '';
          return '<span class="ctag ' + tc + '">' + esc(c.name) + ': ' + esc(c.level) + '</span>';
        }).join('') + '</div>'
      : '';
    const feedbackBlock = (graded && (parsedRubric.plainFeedback || parsedRubric.criteria.length))
      ? '<div class="subm-feedback">' +
          (parsedRubric.plainFeedback ? '<div><strong>Feedback:</strong> ' + esc(parsedRubric.plainFeedback) + '</div>' : '') +
          critPills +
        '</div>'
      : '';

    const qText = s.questionText
      ? '<div class="subm-q">' + esc(s.questionText) + '</div>'
      : '';

    const modelDocs = (typeof STUDYDOCS !== 'undefined' && s.chapterId) ? studyDocsForChapter(STUDYDOCS.docs, s.chapterId) : [];
    const compareBtn = (graded || modelDocs.length || s.feedback)
      ? '<button type="button" class="subm-pdf-btn" data-on-click="MY_SUBJ.compare(\'' + escAttrJs(s.id) + '\')">' +
          '<i class="ph ph-columns"></i> Compare &amp; rubric</button>'
      : '';
    const modelBtn = (modelDocs.length || compareBtn)
      ? '<div class="subm-pdf-row">' +
          compareBtn +
          (modelDocs.length
            ? '<button type="button" class="subm-pdf-btn" data-on-click="STUDYDOCS.showChapter(\'' + escAttrJs(s.chapterId) + '\')">' +
                '<i class="ph ph-book-open-text"></i> ' + (modelDocs.length === 1 ? 'Read the model answer' : 'Model answers for ' + esc(subjChapterName(s.chapterId) || 'this chapter') + ' (' + modelDocs.length + ')') + '</button>'
            : '') +
        '</div>'
      : '';

    return '<div class="subm-card ' + cls + '">' +
      '<div class="subm-top">' +
        '<div>' +
          '<div class="subm-kind">' + kind + '</div>' +
          '<div class="subm-meta">' +
            '<span>' + esc(when) + '</span>' +
            '<span>' + marks + ' marks</span>' +
            (s.solveSec ? '<span>' + Math.round(s.solveSec / 60) + ' min spent</span>' : '') +
          '</div>' +
        '</div>' +
        statusChip +
      '</div>' +
      qText +
      '<div class="subm-pdf-row">' + pdfBtn + '</div>' +
      gradeBlock +
      feedbackBlock +
      modelBtn +
    '</div>';
  },

  parseRubric(feedback){
    const raw = String(feedback || '').trim();
    const criteria = [];
    const m = raw.match(/\[Rubric:\s*([^\]]*)\]/i);
    if (m && m[1]) {
      m[1].split(';').forEach(part => {
        const kv = part.split('=');
        if (kv.length === 2) {
          const name = kv[0].trim();
          const level = kv[1].trim();
          if (name && level) criteria.push({ name, level });
        }
      });
    }
    const plainFeedback = raw.replace(/\s*\[Rubric:\s*[^\]]*\]/gi, '').trim();
    return { criteria, plainFeedback };
  },

  async compare(id){
    const s = (this._items || []).find(x => String(x.id) === String(id));
    if (!s) { toast(SUBM_T('Submission not found.')); return; }
    if (typeof STUDYDOCS !== 'undefined' && typeof STUDYDOCS.ensureLoaded === 'function' && (!STUDYDOCS.docs || !STUDYDOCS.docs.length)) {
      try { await STUDYDOCS.ensureLoaded(); } catch (e) { /* best-effort model list */ }
    }
    const graded = s.status === 'graded';
    const marks = s.questionMarks || (s.kind === 'exam' ? 100 : 10);
    const kind = (s.kind === 'exam') ? 'Full paper' : 'Question of the day';
    const when = s.submittedAt ? fmtDateTime(s.submittedAt) : '—';
    const parsed = this.parseRubric(s.feedback || '');
    const modelDocs = (typeof STUDYDOCS !== 'undefined' && s.chapterId) ? studyDocsForChapter(STUDYDOCS.docs || [], s.chapterId) : [];

    const pillars = ['Concept', 'Steps', 'Units & Diagram', 'Presentation'];
    const byName = new Map(parsed.criteria.map(c => [c.name.toLowerCase(), c]));
    const criteriaRows = pillars.map(name => {
      const hit = byName.get(name.toLowerCase());
      const level = hit ? hit.level : (graded ? 'Reviewed' : 'Pending');
      const lv = level.toLowerCase();
      const tc = lv === 'good' ? 'tg' : lv === 'fair' ? 'ta' : lv === 'fix' ? 'tr' : '';
      return '<div class="rubric-crit-row">' +
        '<span>' + esc(name) + '</span>' +
        '<span class="ctag ' + tc + '">' + esc(level) + '</span>' +
      '</div>';
    }).join('');

    const modelHtml = modelDocs.length
      ? modelDocs.map(d =>
          '<div class="rubric-model-row">' +
            '<div class="grow">' +
              '<div class="rubric-model-t">' + esc(d.title) + '</div>' +
              '<div class="t-cap">' + esc((typeof STUDYDOC_LABELS !== 'undefined' && STUDYDOC_LABELS[d.category]) || 'Model answer') + '</div>' +
            '</div>' +
            '<button type="button" class="btn btn-sm btn-solid" data-on-click="STUDYDOCS.open(\'' + escAttrJs(d.id) + '\')"><i class="ph ph-book-open"></i> Open PDF</button>' +
          '</div>'
        ).join('')
      : '<p class="t-foot">' + (s.chapterId ? 'No chapter model answer PDF linked yet.' : 'Linked chapter notes or model PDFs appear here when tagged to a chapter.') + '</p>';

    const leftPane =
      '<div class="rubric-pane">' +
        '<div class="rubric-pane-hd">' +
          '<h4><i class="ph ph-file-text"></i> Your answer</h4>' +
          (graded ? '<span class="ctag tg">' + (s.score != null ? s.score : '—') + ' / ' + marks + '</span>' : '<span class="ctag ta">Awaiting marking</span>') +
        '</div>' +
        '<div class="t-cap">' + esc(kind) + ' · ' + esc(when) + (s.solveSec ? ' · ' + Math.round(s.solveSec / 60) + 'm' : '') + '</div>' +
        (s.questionText ? '<div class="subm-q">' + esc(s.questionText) + '</div>' : '') +
        (s.pdfUrl
          ? '<div class="bg">' +
              '<button type="button" class="btn btn-sm btn-solid" data-on-click="MY_SUBJ.openPdf(\'' + escAttrJs(s.id) + '\',\'' + escAttrJs(kind) + '\')"><i class="ph ph-file-pdf"></i> Open PDF reader</button>' +
              '<button type="button" class="btn btn-sm btn-quiet" id="rubric-inline-btn" data-on-click="MY_SUBJ.loadComparePdf(\'' + escAttrJs(s.id) + '\')"><i class="ph ph-eye"></i> Preview inline</button>' +
            '</div>' +
            '<div id="rubric-stu-pdf" class="rubric-stu-pdf"></div>'
          : '<p class="t-foot">No PDF was uploaded with this submission.</p>') +
      '</div>';

    const rightPane =
      '<div class="rubric-pane">' +
        '<div class="rubric-pane-hd">' +
          '<h4><i class="ph ph-list-checks"></i> Rubric &amp; model answer</h4>' +
          (s.gradedBy ? '<span class="t-cap">by ' + esc(s.gradedBy) + '</span>' : '') +
        '</div>' +
        '<div class="rubric-bars">' + criteriaRows + '</div>' +
        (parsed.plainFeedback
          ? '<div class="subm-feedback"><strong>Marker remarks:</strong> ' + esc(parsed.plainFeedback) + '</div>'
          : '<p class="t-foot">' + (graded ? 'No written remarks left by the marker.' : 'Detailed remarks and scores appear here once marked.') + '</p>') +
        '<div class="rubric-subhd"><i class="ph ph-book-open-text"></i> Reference &amp; model answers</div>' +
        modelHtml +
      '</div>';

    const html = '<div class="rubric-compare-grid">' + leftPane + rightPane + '</div>';
    if (typeof openMod === 'function') openMod('Model answer & rubric', html, { wide: true });
    else if (typeof MODAL !== 'undefined' && MODAL.sheet) MODAL.sheet('Model answer & rubric', html, { wide: true });
  },

  async loadComparePdf(id){
    const slot = $('rubric-stu-pdf');
    const btn = $('rubric-inline-btn');
    if (!slot) return;
    const user = this._user();
    if (!user || !user.token) { toast(SUBM_T('Please log in again.')); return; }
    if (!this._online()) { toast(SUBM_T('Connect to load the inline PDF preview.')); return; }
    if (btn) btn.disabled = true;
    slot.innerHTML = '<div class="t-foot">Loading inline preview…</div>';
    try {
      const r = await netFetch(ABHYAS_CONFIG.SUPABASE_URL, {
        method:'POST', headers:{ 'Content-Type':'text/plain' },
        body: JSON.stringify({ action:'getMySubmissionPdf', username:user.username, token:user.token, id })
      }, 15000);
      const res = await r.json();
      if (!res || !res.success) throw new Error((res && res.error) || 'Could not load PDF.');
      let blobUrl = res.url || '';
      if (!blobUrl && res.base64) {
        const chars = atob(res.base64);
        const bytes = new Uint8Array(chars.length);
        for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
        blobUrl = URL.createObjectURL(new Blob([bytes], { type: res.mimeType || 'application/pdf' }));
      }
      if (!blobUrl) throw new Error('No PDF preview URL returned.');
      slot.innerHTML = '<iframe class="rubric-stu-frame" title="Your submitted answer PDF" src="' + esc(blobUrl) + '"></iframe>';
    } catch (e) {
      slot.innerHTML = '<div class="t-foot">' + esc(e.message || 'Could not preview inline — use Open PDF reader above.') + '</div>';
      if (btn) btn.disabled = false;
    }
  },

  async openPdf(id, label){
    const user = this._user();
    if (!user || !user.token) { toast(SUBM_T('Please log in again.')); return; }
    if (!this._online()) { toast(SUBM_T('You are offline. Connect to open your submitted PDF.')); return; }

    /* Supabase returns a signed URL; the viewer needs base64. Fetch once,
       re-encode, hand back the shape PDFVIEW.open expects. */
    const fetchPdf = async () => {
      const r = await netFetch(ABHYAS_CONFIG.SUPABASE_URL, {
        method:'POST', headers:{ 'Content-Type':'text/plain' },
        body: JSON.stringify({
          action:'getMySubmissionPdf',
          username:user.username,
          token:user.token,
          id
        })
      }, 15000);
      if (!r.ok) throw new Error('The server replied with an error (' + r.status + ').');
      const res = await r.json();
      if (!res || !res.success) throw new Error((res && res.error) || 'Could not load that PDF.');
      if (res.base64) return res;                    /* legacy GAS shape */
      if (!res.url) throw new Error('The server did not return a PDF URL.');
      const blob = await fetch(res.url).then(rr => {
        if (!rr.ok) throw new Error('The signed URL replied with HTTP ' + rr.status + '.');
        return rr.blob();
      });
      const base64 = await new Promise((ok, bad) => {
        const fr = new FileReader();
        fr.onload = () => ok(String(fr.result).split(',')[1]);
        fr.onerror = () => bad(new Error('Could not read the PDF.'));
        fr.readAsDataURL(blob);
      });
      return { base64, filename: res.filename || 'submission.pdf', mimeType: 'application/pdf' };
    };

    if (window.PDFVIEW) {
      PDFVIEW.open({
        title: label || 'My answer paper',
        resumeKey: 'submission:' + String(label || 'paper'),
        load: fetchPdf
      });
      return;
    }

    toast(SUBM_T('Loading your PDF…'));
    try {
      const res = await fetchPdf();
      const chars = atob(res.base64);
      const bytes = new Uint8Array(chars.length);
      for (let i = 0; i < chars.length; i++) bytes[i] = chars.charCodeAt(i);
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: res.mimeType || 'application/pdf' }));
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = res.filename || 'answer.pdf';
      document.body.appendChild(a); a.click(); a.remove();
      toast(SUBM_T('PDF downloaded.'));
      setTimeout(() => URL.revokeObjectURL(blobUrl), 300000);
    } catch(e){
      toast(e.message || 'Could not open that PDF.', 5000);
    }
  }
};

window.VERIFY = {
  KEY: 'abhyas_verify_hidden',

  _unverified(){
    try {
      if (typeof S !== 'undefined' && S.user && S.user.emailVerified === false) return true;
      const raw = JSON.parse(localStorage.getItem('abhyas_session') || 'null');
      return !!(raw && raw.emailVerified === false);
    } catch(e){ return false; }
  },
  _hidden(){
    try { return Number(localStorage.getItem(this.KEY) || 0) > Date.now(); } catch(e){ return false; }
  },
  render(){
    const el = $('verify-banner');
    if (!el) return;
    el.hidden = !(this._unverified() && !this._hidden());
  },
  dismiss(){
    try { localStorage.setItem(this.KEY, String(Date.now() + 7 * 24 * 3600 * 1000)); } catch (e) { window.warnCaught && window.warnCaught('js/features/submissions.js', e); }
    this.render();
  },
  _mark(){
    try {
      if (typeof S !== 'undefined' && S.user) S.user.emailVerified = true;
      const raw = JSON.parse(localStorage.getItem('abhyas_session') || 'null');
      if (raw) { raw.emailVerified = true; localStorage.setItem('abhyas_session', JSON.stringify(raw)); }
    } catch (e) { window.warnCaught && window.warnCaught('js/features/submissions.js', e); }
  },
  async resend(){
    /* resendVerification is one of the four SMTP actions that stays on GAS
       (per config.js DRIVE_ACTIONS). Route it explicitly. */
    let user = null, url = '';
    try { user = (typeof S !== 'undefined' && S.user) ? S.user : null; } catch (e) { window.warnCaught && window.warnCaught('js/features/submissions.js', e); }
    try { url = (typeof ABHYAS_CONFIG !== 'undefined' && ABHYAS_CONFIG.GAS_URL) || ''; } catch (e) { window.warnCaught && window.warnCaught('js/features/submissions.js', e); }
    if (!user || !user.token || !url) return toast(SUBM_T('Please sign in again.'));
    const btn = $('verify-resend');
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    try {
      const targetUrl = (typeof abhyasProxyUrl === 'function') ? abhyasProxyUrl(url) : url;
      const r = await fetch(targetUrl, {
        method:'POST', headers:{ 'Content-Type':'text/plain' },
        body: JSON.stringify({ action:'resendVerification', username:user.username, token:user.token })
      });
      const res = await r.json();
      if (!res || !res.success) throw new Error((res && res.error) || 'Could not send that email.');
      if (res.alreadyVerified) { this._mark(); this.render(); toast(SUBM_T('Your email is already confirmed.')); }
      else toast(SUBM_T('Sent — open the link in your inbox.'), 5000);
    } catch(e){
      toast(e.message || 'Could not send that email right now.', 5000);
    }
    if (btn) { btn.disabled = false; btn.textContent = 'Send the link again'; }
  }
};

window.SUBJ_BUILDER = {
  _populated: false,
  _populate(){
    if (this._populated) { this.updateSummary(); return; }
    const box = $('exam-builder-chapters');
    if (!box) return;
    const refs = (window.SUBJECTIVE_FILE_REFS || []).filter(r => r.fileId && !/^REPLACE_WITH/.test(r.fileId));
    if (!refs.length) {
      box.innerHTML = '<p class="t-foot" style="padding:.4rem .5rem">No chapters are set up yet.</p>';
      this._populated = true;
      this.updateSummary();
      return;
    }

    const paint = () => {
      const byGroup = {};
      refs.forEach(r => { const g = r.group || 'A'; (byGroup[g] = byGroup[g] || []).push(r); });
      box.innerHTML = Object.keys(byGroup).sort().map(gk =>
        '<div class="t-cap" style="font-weight:700;padding:.35rem .5rem .1rem">Group ' + esc(gk) + '</div>' +
        byGroup[gk].map(r =>
          '<label class="ch-item" style="cursor:pointer">' +
            '<input type="checkbox" class="eb-ch" value="' + window.escAttrJs(r.chapterId) + '" checked data-on-change="SUBJ_BUILDER.updateSummary()">' +
            '<span class="ch-name" style="color:var(--ink)">' + esc(r.name) + '</span>' +
          '</label>'
        ).join('')
      ).join('');
      this._populated = true;
      this.updateSummary();
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(paint);
    else paint();
  },
  _updateCooldownUI(){
    const btn = $('exam-builder-go');
    const note = $('exam-builder-note');
    if (btn && typeof SUBJ !== 'undefined' && typeof SUBJ.customExamIsLocked === 'function') {
      const locked = SUBJ.customExamIsLocked();
      btn.disabled = locked;
      btn.innerHTML = locked
        ? '<i class="ph ph-clock"></i> Available again in ' + SUBJ.customExamCooldownLabel()
        : '<i class="ph ph-shuffle"></i> Build the paper';
      if (note) note.textContent = locked ? 'You can build one custom paper every six hours.' : '';
    }
    this.updateSummary();
  },
  updateSummary(){
    const el = $('exam-builder-summary');
    if (!el) return;
    const checked = [...document.querySelectorAll('#exam-builder-chapters input.eb-ch:checked')].map(c => c.value);
    const marksEl = $('exam-builder-marks');
    const modeEl = $('exam-builder-mode');
    const targetMarks = parseInt(marksEl ? marksEl.value : '100', 10) || 100;
    const mode = modeEl ? modeEl.value : 'both';

    if (!checked.length) {
      el.innerHTML = '<div class="eb-warn"><i class="ph ph-warning"></i><span>Select at least one chapter to see available questions and marks.</span></div>';
      return;
    }

    const refs = (window.SUBJECTIVE_FILE_REFS || []);
    const groupCounts = {};
    checked.forEach(id => {
      const ref = refs.find(r => r.chapterId === id);
      const gk = (ref && ref.group) || 'A';
      groupCounts[gk] = (groupCounts[gk] || 0) + 1;
    });
    const groupLine = Object.keys(groupCounts).sort().map(g => 'Group ' + esc(g) + ': ' + groupCounts[g] + ' ch').join(' · ');

    const all = (typeof _allQuestions === 'function') ? _allQuestions() : [];
    if (!all || !all.length) {
      el.innerHTML = '<div class="eb-row"><b>' + checked.length + ' chapters selected</b><span>' + groupLine + '</span></div>' +
        '<div class="eb-meta">Target: ' + targetMarks + ' marks · Question counts update once the bank loads.</div>';
      return;
    }

    const chosenSet = new Set(checked);
    let pool = all.filter(q => chosenSet.has(q.chapterId));
    if (mode === '2.5') pool = pool.filter(q => q.marks === 2.5);
    else if (mode === '5') pool = pool.filter(q => q.marks === 5);
    else if (mode === '10') pool = pool.filter(q => q.marks === 10);

    let m25 = 0, m5 = 0, m10 = 0, poolMarks = 0;
    pool.forEach(q => {
      const m = Number(q.marks) || 0;
      poolMarks += m;
      if (m === 2.5) m25++;
      else if (m === 5) m5++;
      else if (m === 10) m10++;
    });

    const warn = poolMarks < targetMarks
      ? '<div class="eb-warn"><i class="ph ph-warning"></i><span>Matching pool has ' + poolMarks + ' marks across ' + pool.length + ' questions (target is ' + targetMarks + '). Add chapters, allow Any size, or lower Total marks.</span></div>'
      : '';

    el.innerHTML =
      '<div class="eb-row"><b>' + checked.length + ' chapters · ' + pool.length + ' Qs (' + poolMarks + ' marks)</b><span>' + groupLine + '</span></div>' +
      '<div class="eb-meta">Pool split: 2.5m: ' + m25 + ' · 5m: ' + m5 + ' · 10m: ' + m10 + ' · Target: ' + targetMarks + ' marks</div>' +
      warn;
  },
  selectAll(){ document.querySelectorAll('#exam-builder-chapters input.eb-ch').forEach(c => c.checked = true); this.updateSummary(); },
  clear(){ document.querySelectorAll('#exam-builder-chapters input.eb-ch').forEach(c => c.checked = false); this.updateSummary(); },
  generate(){
    const ids = [...document.querySelectorAll('#exam-builder-chapters input.eb-ch:checked')].map(c => c.value);
    if (!ids.length) return toast(SUBM_T('Choose at least one chapter.'));
    const marks = parseInt($('exam-builder-marks').value, 10) || 100;
    const mode = $('exam-builder-mode').value;
    if (typeof SUBJ === 'undefined' || typeof SUBJ._buildCustomExam !== 'function') {
      return toast(SUBM_T('The question bank is still loading — try again in a moment.'));
    }
    SUBJ._buildCustomExam(ids, marks, mode);
  }
};