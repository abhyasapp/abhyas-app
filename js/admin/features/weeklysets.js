// js/admin/features/weeklysets.js — schedule a weekly test, view results.
// MUST load AFTER: core.js (ADMIN, $, esc, escAttrJs, badge, fullTime, relTime,
// plural, MODAL, CONFIRM, BUSY, TOAST).

const WEEKLYSETS = {
  list: [], uploadedFileId: '', _lastResults: null, _pendingFile: null, _localQs: null,
  _edList: [], _edIdx: 0, _edCtx: null,

  _b64Utf8(str){
    if (typeof TextEncoder !== 'undefined') {
      const bytes = new TextEncoder().encode(String(str || ''));
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
      }
      return btoa(bin);
    }
    return btoa(unescape(encodeURIComponent(String(str || ''))));
  },

  sampleTemplate(){
    return [
      {
        q: 'For a singly reinforced rectangular RC beam, what is the maximum depth of neutral axis ratio (xu,max/d) for Fe 415 steel as per IS 456?',
        options: ['0.53', '0.48', '0.46', '0.44'],
        correct: 1,
        explanation: 'For Fe 415, xu,max / d = 700 / (1100 + 0.87 * 415) = 0.48.',
        group: 'Technical',
        lv: 'level7',
        chapter: 'Structural engineering'
      },
      {
        q: 'Which river basin covers the largest catchment area inside Nepal?',
        options: ['Koshi', 'Gandaki', 'Karnali', 'Mahakali'],
        correct: 0,
        explanation: 'The Koshi basin drains eastern Nepal and is the largest river system by basin volume.',
        group: 'GK',
        lv: 'gk',
        chapter: 'Geography of Nepal'
      },
      {
        q: 'Find the next number in the series: 3, 7, 15, 31, ?',
        options: ['57', '61', '63', '65'],
        correct: 2,
        explanation: 'Each term follows 2n + 1: 31 * 2 + 1 = 63.',
        group: 'IQ',
        lv: 'iq',
        chapter: 'Number series'
      }
    ];
  },

  downloadSample(){
    const json = JSON.stringify(this.sampleTemplate(), null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'weekly-test-sample.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  },

  downloadSampleCsv(){
    const rows = [
      ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Answer', 'Explanation', 'Group'],
      ...this.sampleTemplate().map(q => [
        q.q, q.options[0] || '', q.options[1] || '', q.options[2] || '', q.options[3] || '',
        String.fromCharCode(65 + Number(q.correct || 0)), q.explanation || '', q.group || ''
      ])
    ];
    const csvCell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const csv = rows.map(r => r.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'weekly-test-sample.csv';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  },

  _parseDelimitedRows(text, delim){
    const rows = [];
    let row = [], cell = '', inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === '"') {
          if (text[i + 1] === '"') { cell += '"'; i++; }
          else inQuotes = false;
        } else {
          cell += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delim) {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cell.trim());
        if (row.some(c => c !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    row.push(cell.trim());
    if (row.some(c => c !== '')) rows.push(row);
    return rows;
  },

  parseBulkMcqs(rawText){
    const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
    const warnings = [];
    if (!text) return { questions: [], warnings: ['Paste or upload MCQs first.'], skipped: 0, format: 'empty' };

    const resolveKey = (rawKey, opts, zeroBasedDigits) => {
      const s = String(rawKey == null ? '' : rawKey).trim();
      if (!s) return -1;
      const letterMatch = s.match(/^([A-Fa-f])(?:[.)\s]|$)/);
      if (letterMatch) {
        const idx = letterMatch[1].toUpperCase().charCodeAt(0) - 65;
        return idx >= 0 && idx < opts.length ? idx : -1;
      }
      if (/^\d+$/.test(s)) {
        const n = Number(s);
        const idx = zeroBasedDigits ? n : (n - 1);
        return idx >= 0 && idx < opts.length ? idx : -1;
      }
      const norm = s.toLowerCase();
      return opts.findIndex(o => String(o || '').trim().toLowerCase() === norm);
    };

    const normalizeItem = (item, rowLabel, zeroBasedDigits) => {
      if (!item || typeof item !== 'object') { warnings.push(rowLabel + ': invalid item'); return null; }
      const q = String(item.q || item.question || item.stem || '').trim();
      const rawOpts = item.options || item.opts || item.choices || [item.a, item.b, item.c, item.d, item.e, item.f];
      const opts = (Array.isArray(rawOpts) ? rawOpts : []).map(o => String(o == null ? '' : o).trim()).filter(Boolean);
      if (!q) { warnings.push(rowLabel + ': missing question text'); return null; }
      if (opts.length < 2) { warnings.push(rowLabel + ': needs at least 2 options'); return null; }
      let corr = typeof item.correct === 'number' ? item.correct : resolveKey(item.correct ?? item.answer ?? item.ans, opts, zeroBasedDigits);
      if (typeof item.correct === 'number' && !zeroBasedDigits && (item.correct < 0 || item.correct >= opts.length)) corr = -1;
      if (corr < 0 || corr >= opts.length) { warnings.push(rowLabel + ': invalid answer key'); return null; }
      const out = { q, options: opts, correct: corr };
      const expl = String(item.explanation || item.exp || item.rationale || '').trim();
      if (expl) out.explanation = expl;
      if (item.group) out.group = String(item.group).trim();
      if (item.lv) out.lv = String(item.lv).trim();
      if (item.chapter) out.chapter = String(item.chapter).trim();
      if (item.img && typeof item.img === 'string') out.img = item.img.trim();
      if (item.imgCaption && typeof item.imgCaption === 'string') out.imgCaption = item.imgCaption.trim();
      return out;
    };

    if (/^[[{]/.test(text)) {
      const parsed = JSON.parse(text);
      const rawList = this.extractQuestions(parsed);
      const questions = [];
      rawList.forEach((it, idx) => {
        const q = normalizeItem(it, 'JSON #' + (idx + 1), true);
        if (q) questions.push(q);
      });
      return { questions, warnings, skipped: rawList.length - questions.length, format: 'json' };
    }

    const lines = text.split(/\r?\n/);
    const hasOptionLines = lines.some(l => /^\s*\(?[A-Da-d][).:]\s+/.test(l)) &&
      lines.some(l => /^\s*(?:ans(?:wer)?|correct|key)\s*[:=-]/i.test(l));
    if (hasOptionLines) {
      const blocks = [];
      let cur = null;
      const pushCur = () => { if (cur && cur.q) blocks.push(cur); cur = null; };
      lines.forEach(rawLine => {
        const line = rawLine.trim();
        if (!line) return;
        const optM = line.match(/^\(?([A-Fa-f])[).:]\s+(.+)$/);
        const ansM = line.match(/^(?:ans(?:wer)?|correct|key)\s*[:=-]\s*(.+)$/i);
        const expM = line.match(/^(?:expl(?:anation)?|rationale|note)\s*[:=-]\s*(.+)$/i);
        const grpM = line.match(/^(?:group|subject|topic)\s*[:=-]\s*(.+)$/i);
        if (optM && cur) {
          cur.options.push(optM[2].trim());
        } else if (ansM && cur) {
          cur.answer = ansM[1].trim();
        } else if (expM && cur) {
          cur.explanation = (cur.explanation ? cur.explanation + ' ' : '') + expM[1].trim();
        } else if (grpM && cur) {
          cur.group = grpM[1].trim();
        } else {
          const qStart = line.match(/^(?:Q\s*)?\d+[).:-]\s*(.+)$/i);
          if (qStart || !cur || cur.options.length > 0) {
            pushCur();
            cur = { q: (qStart ? qStart[1] : line).trim(), options: [], answer: '', explanation: '', group: '' };
          } else {
            cur.q += ' ' + line;
          }
        }
      });
      pushCur();
      const hasZero = blocks.some(b => String(b.answer || '').trim() === '0');
      const questions = [];
      blocks.forEach((b, idx) => {
        const q = normalizeItem(b, 'Block #' + (idx + 1), hasZero);
        if (q) questions.push(q);
      });
      return { questions, warnings, skipped: blocks.length - questions.length, format: 'text' };
    }

    const firstLine = lines.find(l => l.trim()) || '';
    const tabCount = (firstLine.match(/\t/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    const delim = tabCount >= commaCount && tabCount > 0 ? '\t' : ',';
    const rows = this._parseDelimitedRows(text, delim);
    if (!rows.length) return { questions: [], warnings: ['No rows detected.'], skipped: 0, format: 'csv' };

    const hdr = rows[0].map(h => String(h || '').toLowerCase().trim());
    const looksLikeHeader = hdr.some(h => /^(q|question|stem)$/.test(h)) &&
      hdr.some(h => /^(a|opt\s*a|option\s*a|ans|answer|correct)$/.test(h));
    let idxMap = { q: 0, opts: [1, 2, 3, 4], ans: 5, expl: 6, group: 7 };
    const dataRows = looksLikeHeader ? rows.slice(1) : rows;
    if (looksLikeHeader) {
      const findCol = re => hdr.findIndex(h => re.test(h));
      const qi = findCol(/^(q|question|stem)$/);
      const ai = findCol(/^(ans|answer|correct|key|correct_index)$/);
      const ei = findCol(/^(expl|explanation|rationale|solution)$/);
      const gi = findCol(/^(group|subject|section|lv)$/);
      const optCols = [];
      ['a', 'b', 'c', 'd', 'e', 'f'].forEach(ch => {
        const ci = hdr.findIndex(h => h === ch || h === 'option ' + ch || h === 'option_' + ch || h === 'opt ' + ch || h === 'opt_' + ch);
        if (ci >= 0) optCols.push(ci);
      });
      idxMap = {
        q: qi >= 0 ? qi : 0,
        opts: optCols.length >= 2 ? optCols : [1, 2, 3, 4],
        ans: ai >= 0 ? ai : (optCols.length ? Math.max(...optCols) + 1 : 5),
        expl: ei,
        group: gi
      };
    }

    const hasZero = dataRows.some(r => String(r[idxMap.ans] || '').trim() === '0');
    const questions = [];
    dataRows.forEach((r, idx) => {
      const rowNum = (looksLikeHeader ? idx + 2 : idx + 1);
      const item = {
        q: r[idxMap.q] || '',
        options: idxMap.opts.map(ci => (ci >= 0 && r[ci] != null) ? r[ci] : ''),
        answer: idxMap.ans >= 0 ? (r[idxMap.ans] || '') : '',
        explanation: idxMap.expl >= 0 ? (r[idxMap.expl] || '') : '',
        group: idxMap.group >= 0 ? (r[idxMap.group] || '') : ''
      };
      const q = normalizeItem(item, 'Row ' + rowNum, hasZero);
      if (q) questions.push(q);
    });
    return { questions, warnings, skipped: dataRows.length - questions.length, format: delim === '\t' ? 'tsv' : 'csv' };
  },

  openCreate(){
    /* Clear any stale uploaded file ID from a previous attempt. */
    this.uploadedFileId = '';
    this._pendingFile = null;
    this._localQs = null;
    MODAL.sheet('Schedule a weekly set',
      '<div class="field"><label for="ws-title">Title</label>' +
        '<input class="input" type="text" id="ws-title" placeholder="Week 12 — Structural analysis"></div>' +
      '<div class="field"><div class="flex between center mb1 wrap g2"><span class="field-label">Question file</span>' +
        '<div class="flex g2">' +
          '<button type="button" class="btn btn-quiet btn-sm" data-on-click="WEEKLYSETS.downloadSampleCsv()"><i class="ph ph-file-csv"></i> Sample .csv</button>' +
          '<button type="button" class="btn btn-quiet btn-sm" data-on-click="WEEKLYSETS.downloadSample()"><i class="ph ph-download-simple"></i> Sample .json</button>' +
        '</div></div>' +
        '<label class="file-drop" for="ws-file">' +
          '<input type="file" id="ws-file" accept=".json,.csv,.tsv,.txt,application/json,text/csv,text/plain" data-on-change="WEEKLYSETS.onFilePicked()">' +
          '<i class="ph ph-file-arrow-up fd-icon"></i>' +
          '<span class="fd-main" id="ws-file-name">Drop a .json, .csv, or .txt MCQ file here, or choose file</span>' +
          '<span class="fd-sub">Auto-converts CSV / TSV / JSON &amp; validates before upload · under 4 MB</span>' +
        '</label>' +
        '<div class="t-foot mt2" id="ws-upload-status" aria-live="polite"></div>' +
        '<div class="mt2" id="ws-health" aria-live="polite"></div>' +
      '</div>' +
      '<details class="mb3" id="ws-paste-wrap"><summary class="t-foot" style="cursor:pointer;font-weight:600"><i class="ph ph-clipboard-text"></i> Or paste CSV / Excel rows / numbered MCQs (live preview)</summary>' +
        '<textarea class="input mt2" id="ws-paste" rows="5" placeholder="Paste CSV (Q,A,B,C,D,Answer,Explanation,Group), TSV from Excel, JSON array, or numbered text:&#10;1. For Fe 415 beam, xu,max/d is?&#10;A) 0.53&#10;B) 0.48&#10;C) 0.46&#10;D) 0.44&#10;Answer: B"></textarea>' +
        '<div class="flex g2 mt2 wrap center">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-on-click="WEEKLYSETS.parsePasted()"><i class="ph ph-magic-wand"></i> Validate &amp; upload pasted MCQs</button>' +
          '<span class="t-cap" id="ws-paste-status" aria-live="polite"></span>' +
        '</div>' +
      '</details>' +
      '<details class="mb4"><summary class="t-foot" style="cursor:pointer">Already on Drive? Paste the file ID instead</summary>' +
        '<input class="input mt2" type="text" id="ws-fileid" placeholder="Drive file ID"></details>' +
      '<div class="field"><label for="ws-chapter">Chapter label <span class="dim">(optional)</span></label>' +
        '<input class="input" type="text" id="ws-chapter" placeholder="Structural engineering"></div>' +
      '<div class="field"><label for="ws-release">Unlocks at</label>' +
        '<input class="input" type="datetime-local" id="ws-release">' +
        '<button type="button" class="btn btn-quiet btn-sm mt2" style="align-self:flex-start" data-on-click="WEEKLYSETS.fillNextWednesday()"><i class="ph ph-calendar-plus"></i> Next Wednesday, 8 am</button></div>' +
      '<div class="flex g2 mt4 wrap">' +
        '<button type="button" class="btn btn-secondary" data-on-click="WEEKLYSETS.openVisualEditor(WEEKLYSETS._localQs || [])"><i class="ph ph-sliders"></i> Visual MCQ Editor</button>' +
        '<button type="button" class="btn btn-secondary" data-on-click="WEEKLYSETS.preview(document.getElementById(\'ws-fileid\').value.trim(), document.getElementById(\'ws-title\').value.trim())"><i class="ph ph-eye"></i> Preview questions</button>' +
        '<button type="button" class="btn btn-primary grow" id="ws-create" data-on-click="WEEKLYSETS.create()">Schedule set</button>' +
      '</div>'
    );
  },

  async _compressImgFile(file, maxSide = 900, quality = 0.78){
    if (!file) throw new Error('No image selected.');
    const readUrl = () => new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result || ''));
      fr.onerror = () => rej(new Error('Could not read image.'));
      fr.readAsDataURL(file);
    });
    const rawUrl = await readUrl();
    if (typeof Image === 'undefined' || typeof document === 'undefined') return rawUrl;
    try {
      const img = await new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => rej(new Error('Unsupported image format.'));
        im.src = rawUrl;
      });
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if (!w || !h) return rawUrl;
      const scale = Math.min(1, maxSide / Math.max(w, h));
      const tw = Math.max(1, Math.round(w * scale));
      const th = Math.max(1, Math.round(h * scale));
      const cv = document.createElement('canvas');
      cv.width = tw; cv.height = th;
      const ctx = cv.getContext && cv.getContext('2d');
      if (!ctx) return rawUrl;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, tw, th);
      ctx.drawImage(img, 0, 0, tw, th);
      const out = cv.toDataURL('image/jpeg', quality);
      return out && out.startsWith('data:image/') ? out : rawUrl;
    } catch (e) {
      return rawUrl;
    }
  },

  _cleanEditorList(){
    return (this._edList || []).map(q => {
      const opts = (Array.isArray(q.options) ? q.options : ['', '', '', ''])
        .map(o => String(o == null ? '' : o).trim());
      const nonEmptyOpts = opts.filter(Boolean);
      const out = {
        q: String(q.q || '').trim(),
        options: nonEmptyOpts.length >= 2 ? nonEmptyOpts : opts.slice(0, 4),
        correct: Math.max(0, Math.min(Math.max(0, (nonEmptyOpts.length || 4) - 1), Number(q.correct) || 0))
      };
      const expl = String(q.explanation || '').trim();
      if (expl) out.explanation = expl;
      if (q.group) out.group = String(q.group).trim();
      if (q.lv) out.lv = String(q.lv).trim();
      if (q.chapter) out.chapter = String(q.chapter).trim();
      if (q.img) out.img = String(q.img).trim();
      if (q.imgCaption) out.imgCaption = String(q.imgCaption).trim();
      return out;
    }).filter(q => q.q && q.options.filter(Boolean).length >= 2);
  },

  openVisualEditor(qs, ctx){
    const src = Array.isArray(qs) && qs.length ? qs : [{ q: '', options: ['', '', '', ''], correct: 0, explanation: '', group: 'Technical' }];
    this._edCtx = ctx || { mode: 'draft', title: (($('ws-title') || {}).value || '').trim() };
    this._edList = src.map(item => {
      const rawOpts = item.options || item.opts || item.choices || [];
      const opts = Array.isArray(rawOpts) ? rawOpts.slice(0, 5).map(o => String(o == null ? '' : o)) : ['', '', '', ''];
      while (opts.length < 4) opts.push('');
      return {
        q: String(item.q || item.question || item.stem || ''),
        options: opts,
        correct: Math.max(0, Number(item.correct) || 0),
        explanation: String(item.explanation || item.exp || item.rationale || ''),
        group: String(item.group || ''),
        lv: String(item.lv || ''),
        chapter: String(item.chapter || ''),
        img: String(item.img || ''),
        imgCaption: String(item.imgCaption || '')
      };
    });
    this._edIdx = 0;
    const isEditSet = this._edCtx && this._edCtx.mode === 'edit-set';
    const heading = isEditSet ? ('Edit questions: ' + (this._edCtx.title || 'Weekly set')) : 'Visual MCQ Editor';
    MODAL.sheet(heading,
      '<div id="ws-ed-wrap" class="ws-ed-wrap">' +
        '<div class="ws-ed-bar">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-on-click="WEEKLYSETS.edAdd()"><i class="ph ph-plus"></i> Add question</button>' +
          '<span class="t-cap">Tip: click any card and press <b>Ctrl+V</b> to paste a diagram image directly</span>' +
          '<button type="button" class="btn btn-quiet btn-sm spacer" data-on-click="WEEKLYSETS.edDownloadJson()"><i class="ph ph-download-simple"></i> Download JSON</button>' +
        '</div>' +
        '<div id="ws-ed-health" class="mt2 mb2"></div>' +
        '<div id="ws-ed-cards" class="ws-ed-cards"></div>' +
        '<div class="t-foot mt2" id="ws-ed-status" aria-live="polite"></div>' +
        '<div class="flex g2 mt4 wrap">' +
          '<button type="button" class="btn btn-quiet" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
          '<button type="button" class="btn btn-primary grow" id="ws-ed-save" data-on-click="WEEKLYSETS.edSaveUpload()">' +
            '<i class="ph ph-cloud-arrow-up"></i> ' + (isEditSet ? 'Save & update weekly set' : 'Save & attach to weekly set') +
          '</button>' +
        '</div>' +
      '</div>',
      { wide: true }
    );
    const wrap = $('ws-ed-wrap');
    if (wrap && !wrap._pasteBound) {
      wrap._pasteBound = true;
      wrap.addEventListener('paste', e => {
        const items = e.clipboardData && e.clipboardData.items ? Array.from(e.clipboardData.items) : [];
        const imgItem = items.find(it => it.type && it.type.indexOf('image/') === 0);
        if (!imgItem) return;
        const file = imgItem.getAsFile && imgItem.getAsFile();
        if (!file) return;
        e.preventDefault();
        this.edAttachImgFile(this._edIdx || 0, file);
      });
    }
    this._paintEditor();
  },

  _paintEditor(){
    const cardsEl = $('ws-ed-cards');
    const healthEl = $('ws-ed-health');
    if (healthEl) healthEl.innerHTML = this.renderHealthHtml(this.analyzeBank(this._edList));
    if (!cardsEl) return;
    cardsEl.innerHTML = this._edList.map((q, i) => {
      const opts = q.options || ['', '', '', ''];
      const optIndices = opts.length > 4 || opts[4] ? [0, 1, 2, 3, 4] : [0, 1, 2, 3];
      const active = i === this._edIdx ? ' is-active' : '';
      return '<div class="ws-ed-card' + active + '" data-ed-idx="' + i + '" data-on-click="WEEKLYSETS.edFocus(' + i + ')">' +
        '<div class="ws-ed-card-hd">' +
          '<span class="ws-ed-num">Q' + (i + 1) + (q.img ? ' · <i class="ph ph-image"></i> Figure' : '') + '</span>' +
          '<div class="flex g1 wrap">' +
            (i > 0 ? '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.edMove(' + i + ',-1);return false" aria-label="Move question up" title="Move up"><i class="ph ph-arrow-up"></i></button>' : '') +
            (i < this._edList.length - 1 ? '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.edMove(' + i + ',1);return false" aria-label="Move question down" title="Move down"><i class="ph ph-arrow-down"></i></button>' : '') +
            '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.edDuplicate(' + i + ');return false" aria-label="Duplicate question" title="Duplicate"><i class="ph ph-copy"></i></button>' +
            (this._edList.length > 1 ? '<button type="button" class="icon-btn sm danger" data-on-click="WEEKLYSETS.edRemove(' + i + ');return false" aria-label="Remove question" title="Delete"><i class="ph ph-trash"></i></button>' : '') +
          '</div>' +
        '</div>' +
        '<textarea class="input" rows="2" placeholder="Enter question stem…" data-on-focus="WEEKLYSETS.edFocus(' + i + ')" data-on-input="WEEKLYSETS.edSet(' + i + ',\'q\',this.value)">' + esc(q.q || '') + '</textarea>' +
        '<div class="ws-ed-opts mt2">' +
          optIndices.map(oi => '<input class="input" type="text" placeholder="Option ' + String.fromCharCode(65 + oi) + (oi === 4 ? ' (optional)' : '') + '" value="' + esc(opts[oi] || '') + '" data-on-focus="WEEKLYSETS.edFocus(' + i + ')" data-on-input="WEEKLYSETS.edSetOpt(' + i + ',' + oi + ',this.value)">').join('') +
        '</div>' +
        '<div class="fld-row mt2">' +
          '<div class="sf"><label>Answer key</label><select class="select" data-on-focus="WEEKLYSETS.edFocus(' + i + ')" data-on-change="WEEKLYSETS.edSet(' + i + ',\'correct\',this.value)">' +
            optIndices.map(oi => '<option value="' + oi + '"' + (Number(q.correct) === oi ? ' selected' : '') + '>' + String.fromCharCode(65 + oi) + '</option>').join('') +
          '</select></div>' +
          '<div class="sf"><label>Group</label><select class="select" data-on-focus="WEEKLYSETS.edFocus(' + i + ')" data-on-change="WEEKLYSETS.edSet(' + i + ',\'group\',this.value)">' +
            ['', 'Technical', 'GK', 'IQ', 'Other'].map(g => '<option value="' + esc(g) + '"' + (q.group === g ? ' selected' : '') + '>' + (g || 'Auto') + '</option>').join('') +
          '</select></div>' +
          '<div class="sf"><label>Chapter <span class="dim">(opt)</span></label><input class="input" type="text" placeholder="e.g. Structural" value="' + esc(q.chapter || '') + '" data-on-focus="WEEKLYSETS.edFocus(' + i + ')" data-on-input="WEEKLYSETS.edSet(' + i + ',\'chapter\',this.value)"></div>' +
        '</div>' +
        '<div class="sf mt2" style="margin-bottom:0"><label>Explanation <span class="dim">(optional)</span></label>' +
          '<input class="input" type="text" placeholder="Brief formula or justification…" value="' + esc(q.explanation || '') + '" data-on-focus="WEEKLYSETS.edFocus(' + i + ')" data-on-input="WEEKLYSETS.edSet(' + i + ',\'explanation\',this.value)">' +
        '</div>' +
        '<div class="ws-ed-fig mt2">' +
          '<label class="btn btn-quiet btn-sm"><i class="ph ph-image"></i> ' + (q.img ? 'Replace diagram' : 'Attach diagram') +
            '<input type="file" accept="image/*" hidden data-on-change="WEEKLYSETS.edPickImg(' + i + ',this)">' +
          '</label>' +
          (q.img
            ? '<img class="ws-ed-thumb" src="' + esc(q.img) + '" alt="Question ' + (i + 1) + ' figure">' +
              '<input class="input ws-ed-cap" type="text" placeholder="Figure caption (optional)" value="' + esc(q.imgCaption || '') + '" data-on-input="WEEKLYSETS.edSet(' + i + ',\'imgCaption\',this.value)">' +
              '<button type="button" class="btn btn-quiet btn-sm" data-on-click="WEEKLYSETS.edClearImg(' + i + ');return false">Clear</button>'
            : '<span class="t-cap">No diagram attached</span>') +
        '</div>' +
      '</div>';
    }).join('');
  },

  edFocus(i){
    const idx = Math.max(0, Math.min(this._edList.length - 1, Number(i) || 0));
    if (this._edIdx === idx) return;
    this._edIdx = idx;
    const cards = $('ws-ed-cards');
    if (!cards) return;
    Array.from(cards.children).forEach((el, k) => el.classList.toggle('is-active', k === idx));
  },
  edSet(i, field, val){
    const q = this._edList[Number(i)];
    if (!q) return;
    q[field] = field === 'correct' ? (Number(val) || 0) : String(val || '');
    const healthEl = $('ws-ed-health');
    if (healthEl && (field === 'q' || field === 'correct' || field === 'explanation' || field === 'group')) {
      healthEl.innerHTML = this.renderHealthHtml(this.analyzeBank(this._edList));
    }
  },
  edSetOpt(i, oi, val){
    const q = this._edList[Number(i)];
    if (!q) return;
    if (!Array.isArray(q.options)) q.options = ['', '', '', ''];
    q.options[Number(oi)] = String(val || '');
  },
  edAdd(){
    this._edList.push({ q: '', options: ['', '', '', ''], correct: 0, explanation: '', group: 'Technical', lv: '', chapter: '', img: '', imgCaption: '' });
    this._edIdx = this._edList.length - 1;
    this._paintEditor();
  },
  edDuplicate(i){
    const src = this._edList[Number(i)];
    if (!src) return;
    const copy = Object.assign({}, src, { options: (src.options || []).slice() });
    this._edList.splice(Number(i) + 1, 0, copy);
    this._edIdx = Number(i) + 1;
    this._paintEditor();
  },
  edMove(i, dir){
    const from = Number(i), to = from + Number(dir);
    if (to < 0 || to >= this._edList.length) return;
    const [item] = this._edList.splice(from, 1);
    this._edList.splice(to, 0, item);
    this._edIdx = to;
    this._paintEditor();
  },
  edRemove(i){
    if (this._edList.length <= 1) return;
    this._edList.splice(Number(i), 1);
    this._edIdx = Math.max(0, Math.min(this._edIdx, this._edList.length - 1));
    this._paintEditor();
  },
  async edPickImg(i, input){
    const file = input && input.files && input.files[0];
    if (!file) return;
    await this.edAttachImgFile(i, file);
  },
  async edAttachImgFile(i, file){
    const idx = Math.max(0, Math.min(this._edList.length - 1, Number(i) || 0));
    const q = this._edList[idx];
    if (!q || !file) return;
    const st = $('ws-ed-status');
    if (st) st.innerHTML = '<span class="inline-loader">Compressing diagram for Q' + (idx + 1) + '…</span>';
    try {
      const dataUrl = await this._compressImgFile(file);
      q.img = dataUrl;
      this._edIdx = idx;
      this._paintEditor();
      const stAfter = $('ws-ed-status');
      if (stAfter) stAfter.textContent = 'Diagram attached to Q' + (idx + 1) + '.';
    } catch (e) {
      if (st) st.innerHTML = '<span style="color:var(--danger)">' + esc(e.message || 'Could not read diagram.') + '</span>';
    }
  },
  edClearImg(i){
    const q = this._edList[Number(i)];
    if (!q) return;
    q.img = ''; q.imgCaption = '';
    this._paintEditor();
  },
  edDownloadJson(){
    const clean = this._cleanEditorList();
    if (!clean.length) return TOAST.show('Add at least one complete MCQ first', 'warning');
    const json = JSON.stringify(clean, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'weekly-set-edited.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  },
  async edSaveUpload(){
    const clean = this._cleanEditorList();
    if (!clean.length) return TOAST.show('Enter at least one question with 2+ options', 'warning');
    const st = $('ws-ed-status');
    const btn = $('ws-ed-save');
    if (btn) btn.classList.add('loading');
    if (st) st.innerHTML = '<span class="inline-loader">Uploading ' + clean.length + ' questions…</span>';
    try {
      const json = JSON.stringify(clean, null, 2);
      const rawTitle = (this._edCtx && this._edCtx.title) || (($('ws-title') || {}).value || '').trim() || 'weekly-set';
      const fname = rawTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.json';
      const fileData = 'data:application/json;base64,' + this._b64Utf8(json);
      const timeoutMs = (typeof RETRY_CONFIG !== 'undefined' && RETRY_CONFIG.timeouts && RETRY_CONFIG.timeouts.upload) || 45000;
      const r = await ADMIN.post('adminUploadWeeklySetFile', { fileData, filename: fname }, { timeoutMs, fallback: false });
      if (!r.success) throw new Error(r.error || 'Upload failed.');
      this._localQs = clean;
      this.uploadedFileId = r.fileId;
      if (this._edCtx && this._edCtx.mode === 'edit-set' && this._edCtx.id) {
        const up = await ADMIN.post('adminUpdateWeeklySet', { id: this._edCtx.id, fileId: r.fileId }, { fallback: false });
        if (!up.success) throw new Error(up.error || 'Saved file, but could not link it to the set.');
        MODAL.close('sheet');
        TOAST.show('Updated ' + clean.length + ' questions in "' + (this._edCtx.title || 'Weekly set') + '"', 'success');
        ADMIN.refresh(['weeklysets']);
        return;
      }
      MODAL.close('sheet');
      this.openCreate();
      const titleEl = $('ws-title'); if (titleEl && rawTitle && rawTitle !== 'weekly-set') titleEl.value = rawTitle;
      const fileIdEl = $('ws-fileid'); if (fileIdEl) fileIdEl.value = r.fileId;
      const statusEl = $('ws-upload-status');
      if (statusEl) statusEl.innerHTML = '<span style="color:var(--success)">Uploaded ' + clean.length + ' edited questions · file ID ' + esc(r.fileId) + '</span>';
      const healthEl = $('ws-health');
      if (healthEl) healthEl.innerHTML = this.renderHealthHtml(this.analyzeBank(clean));
      TOAST.show('Question bank ready — choose unlock time and schedule', 'success');
    } catch (e) {
      if (st) st.innerHTML = '<span style="color:var(--danger)">' + esc(e && e.message ? e.message : 'Save failed.') + '</span>';
      TOAST.show(e && e.message || 'Save failed', 'error');
    } finally {
      if (btn) btn.classList.remove('loading');
    }
  },

  async editSetQuestions(id){
    const s = (this.list || []).find(x => x.id === id);
    if (!s) return TOAST.show('Weekly set not found', 'warning');
    if (!s.fileId) return this.openVisualEditor([], { mode: 'edit-set', id, title: s.title });
    BUSY.start();
    try {
      const res = await ADMIN.post('getFile', { fileId: s.fileId });
      if (!res.success) throw new Error(res.error || 'Could not load that question file.');
      const qs = this.extractQuestions(this._unwrap(res));
      BUSY.stop();
      this.openVisualEditor(qs, { mode: 'edit-set', id, title: s.title });
    } catch (e) {
      BUSY.stop();
      TOAST.show(e && e.message || 'Could not open set questions', 'error');
    }
  },

  async cloneSet(id){
    const s = (this.list || []).find(x => x.id === id);
    if (!s) return TOAST.show('Weekly set not found', 'warning');
    this.openCreate();
    const titleEl = $('ws-title');
    if (titleEl) titleEl.value = (s.title || 'Weekly set') + ' (Copy)';
    const chEl = $('ws-chapter');
    if (chEl && s.chapterLabel) chEl.value = s.chapterLabel;
    this.uploadedFileId = s.fileId || '';
    const fileIdEl = $('ws-fileid');
    if (fileIdEl && s.fileId) fileIdEl.value = s.fileId;
    this.fillNextWednesday();
    const status = $('ws-upload-status');
    if (status && s.fileId) {
      status.innerHTML = '<span style="color:var(--success)">Cloned source bank · file ID ' + esc(s.fileId) + ' (edit in Visual MCQ Editor or upload a new file to customize)</span>';
    }
    if (s.fileId) {
      try {
        const res = await ADMIN.post('getFile', { fileId: s.fileId });
        if (res && res.success) {
          const qs = this.extractQuestions(this._unwrap(res));
          if (qs.length) {
            this._localQs = qs;
            const healthEl = $('ws-health');
            if (healthEl) healthEl.innerHTML = this.renderHealthHtml(this.analyzeBank(qs));
          }
        }
      } catch (e) { /* keep cloned fileId even if background preview fails */ }
    }
  },

  async parsePasted(){
    const ta = $('ws-paste'), pStat = $('ws-paste-status'), status = $('ws-upload-status'), healthEl = $('ws-health');
    const rawText = ta ? ta.value : '';
    let parsed;
    try {
      parsed = this.parseBulkMcqs(rawText);
    } catch (err) {
      if (pStat) pStat.innerHTML = '<span style="color:var(--danger)">' + esc(err && err.message || 'Parse failed') + '</span>';
      return;
    }
    if (!parsed.questions.length) {
      if (healthEl) healthEl.innerHTML = '';
      if (pStat) pStat.innerHTML = '<span style="color:var(--danger)">' + esc(parsed.warnings[0] || 'No valid MCQs found.') + '</span>';
      return;
    }
    this._localQs = parsed.questions;
    if (healthEl) healthEl.innerHTML = this.renderHealthHtml(this.analyzeBank(parsed.questions));
    const warnNote = parsed.skipped ? ' (' + parsed.skipped + ' skipped: ' + parsed.warnings.slice(0, 2).join('; ') + ')' : '';
    if (pStat) pStat.innerHTML = '<span style="color:var(--success)">Parsed ' + parsed.questions.length + ' MCQs (' + esc(parsed.format.toUpperCase()) + ')' + esc(warnNote) + '</span>';

    const cleanText = JSON.stringify(parsed.questions, null, 2);
    const titleVal = (($('ws-title') || {}).value || '').trim();
    const fname = (titleVal ? titleVal.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') : 'pasted-weekly-set') + '.json';
    if (status) status.innerHTML = '<span class="inline-loader">Uploading ' + parsed.questions.length + ' pasted questions…</span>';
    try {
      const fileData = 'data:application/json;base64,' + this._b64Utf8(cleanText);
      const timeoutMs = (typeof RETRY_CONFIG !== 'undefined' && RETRY_CONFIG.timeouts && RETRY_CONFIG.timeouts.upload) || 45000;
      const r = await ADMIN.post('adminUploadWeeklySetFile', { fileData, filename: fname }, { timeoutMs, fallback: false });
      if (!r.success) throw new Error(r.error || 'Upload failed.');
      this.uploadedFileId = r.fileId;
      const fileIdEl = $('ws-fileid'); if (fileIdEl) fileIdEl.value = r.fileId;
      if (status) status.innerHTML = '<span style="color:var(--success)">Uploaded ' + parsed.questions.length + ' questions · file ID ' + esc(r.fileId) + '</span>';
    } catch (e) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">' + esc(e && e.message ? e.message : 'Upload failed.') + '</span>';
    }
  },

  fillNextWednesday(){
    const now = new Date();
    let days = (3 - now.getDay() + 7) % 7;
    if (days === 0) days = 7;
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 8, 0, 0);
    const p = n => String(n).padStart(2, '0');
    const el = $('ws-release');
    if (el) el.value = t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate()) + 'T' + p(t.getHours()) + ':' + p(t.getMinutes());
  },

  extractQuestions(raw){
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === 'object') {
      const list = raw.questions || raw.data || raw.quiz || raw.items;
      if (Array.isArray(list)) return list;
    }
    return [];
  },

  analyzeBank(qs){
    const list = Array.isArray(qs) ? qs : [];
    const seen = new Set();
    let duplicates = 0, missingKey = 0, missingExpl = 0;
    const groups = { GK: 0, IQ: 0, Technical: 0, Other: 0 };

    list.forEach(q => {
      if (!q || typeof q !== 'object') return;
      const stem = String(q.q || q.question || q.stem || '').toLowerCase().replace(/\s+/g, ' ').trim();
      if (stem) {
        if (seen.has(stem)) duplicates++;
        else seen.add(stem);
      }
      const opts = q.options || q.opts || q.choices || [];
      const corr = q.correct;
      const cNum = Number(corr);
      if (corr == null || corr === '' || !isFinite(cNum) || cNum < 0 || (Array.isArray(opts) && opts.length && cNum >= opts.length)) {
        missingKey++;
      }
      const expl = String(q.explanation || q.exp || q.rationale || '').trim();
      if (!expl) missingExpl++;

      const tag = String(q.group || q.lv || q.subject || q.chapter || '').trim();
      if (/^gk\b|general\s*awareness|loksewa\s*gk/i.test(tag)) groups.GK++;
      else if (/^iq\b|aptitude|reasoning|verbal|numerical/i.test(tag)) groups.IQ++;
      else if (tag && /^(lv?\d|l\d|civil|struct|hydraul|soil|geotech|survey|estimat|highway|water|sanitar|irriga|manage|draw|mech|arch)/i.test(tag)) groups.Technical++;
      else if (q.chapter || q.lv) groups.Technical++;
      else groups.Other++;
    });

    return { total: list.length, duplicates, missingKey, missingExpl, groups };
  },

  renderHealthHtml(rep){
    if (!rep || !rep.total) {
      return '<div class="banner banner-warning"><i class="ph ph-warning"></i><span>No valid question array detected in this file.</span></div>';
    }
    const gParts = ['GK', 'IQ', 'Technical', 'Other']
      .filter(k => rep.groups[k] > 0)
      .map(k => k + ': ' + rep.groups[k]);
    const hasHardIssue = rep.duplicates > 0 || rep.missingKey > 0;
    const tone = hasHardIssue ? 'banner-warning' : 'banner-accent';
    const icon = hasHardIssue ? 'ph-warning' : 'ph-check-circle';
    const checks = [];
    if (rep.duplicates) checks.push(rep.duplicates + ' duplicate stem' + (rep.duplicates === 1 ? '' : 's'));
    if (rep.missingKey) checks.push(rep.missingKey + ' missing answer key' + (rep.missingKey === 1 ? '' : 's'));
    if (rep.missingExpl) checks.push(rep.missingExpl + ' without explanation');
    const summary = checks.length ? checks.join(' · ') : 'All keys and explanations present, zero duplicates';

    return '<div class="ws-health">' +
      '<div class="ws-health-top"><b>' + rep.total + ' questions</b>' +
        (gParts.length ? '<span class="t-cap">' + esc(gParts.join(' · ')) + '</span>' : '') +
      '</div>' +
      '<div class="banner ' + tone + '" style="margin:0"><i class="ph ' + icon + '"></i><span>' + esc(summary) + '</span></div>' +
    '</div>';
  },

  async retryUpload(){
    if (!this._pendingFile) return TOAST.show('Choose a .json file first', 'warning');
    return this.onFilePicked(this._pendingFile);
  },

  async onFilePicked(overrideFile){
    const input = $('ws-file'), status = $('ws-upload-status'), nameEl = $('ws-file-name'), healthEl = $('ws-health');
    const file = overrideFile || (input && input.files && input.files[0]) || (input && input._droppedFile);
    if (input) input._droppedFile = null;
    if (!file) return;
    if (nameEl) nameEl.textContent = file.name;
    if (healthEl) healthEl.innerHTML = '';
    this._localQs = null;
    if (file.size > 4 * 1024 * 1024) {
      this._pendingFile = null;
      if (status) status.innerHTML = '<span style="color:var(--danger)">That file is ' + (file.size / 1048576).toFixed(1) + ' MB — keep it under 4 MB.</span>';
      if (input) input.value = '';
      if (nameEl) nameEl.textContent = 'Drop a .json question bank here, or choose a file';
      return;
    }
    if (status) status.innerHTML = '<span class="inline-loader">Validating question bank…</span>';
    let cleanText, qs, uploadName = file.name;
    try {
      const rawText = typeof file.text === 'function'
        ? await file.text()
        : await new Promise((res, rej) => {
            const r = new FileReader();
            r.onload = () => res(String(r.result || ''));
            r.onerror = () => rej(new Error('Could not read that file.'));
            r.readAsText(file);
          });
      const stripped = String(rawText || '').replace(/^\uFEFF/, '').trim();
      if (/^[[{]/.test(stripped)) {
        cleanText = stripped;
        const parsed = JSON.parse(cleanText);
        qs = this.extractQuestions(parsed);
      } else {
        const bulk = this.parseBulkMcqs(stripped);
        qs = bulk.questions;
        cleanText = JSON.stringify(qs, null, 2);
        uploadName = file.name.replace(/\.(csv|tsv|txt)$/i, '') + '.json';
        if (bulk.skipped && status) {
          status.innerHTML = '<span style="color:var(--warning)">Imported ' + qs.length + ' (' + bulk.skipped + ' skipped). Uploading…</span>';
        }
      }
      if (healthEl) healthEl.innerHTML = this.renderHealthHtml(this.analyzeBank(qs));
      if (!qs.length) {
        if (status) status.innerHTML = '<span style="color:var(--danger)">No valid MCQs found in this file.</span>';
        return;
      }
      this._localQs = qs;
      this._pendingFile = file;
      const titleEl = $('ws-title');
      if (titleEl && !titleEl.value.trim()) {
        titleEl.value = file.name.replace(/\.(json|csv|tsv|txt)$/i, '').replace(/[_-]+/g, ' ').trim();
      }
    } catch (jsonErr) {
      this._pendingFile = null;
      if (healthEl) healthEl.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>Parse error: ' + esc(jsonErr && jsonErr.message || 'Invalid file') + '</span></div>';
      if (status) status.innerHTML = '<span style="color:var(--danger)">Fix the format error above before uploading.</span>';
      return;
    }

    if (status) status.innerHTML = '<span class="inline-loader">Uploading ' + qs.length + ' questions…</span>';
    try {
      const fileData = 'data:application/json;base64,' + this._b64Utf8(cleanText);
      const timeoutMs = (typeof RETRY_CONFIG !== 'undefined' && RETRY_CONFIG.timeouts && RETRY_CONFIG.timeouts.upload) || 45000;
      const r = await ADMIN.post('adminUploadWeeklySetFile', { fileData, filename: uploadName }, { timeoutMs, fallback: false });
      if (!r.success) throw new Error(r.error || 'Upload failed.');
      this.uploadedFileId = r.fileId;
      const fileIdEl = $('ws-fileid'); if (fileIdEl) fileIdEl.value = r.fileId;
      if (status) status.innerHTML = '<span style="color:var(--success)">Uploaded ' + qs.length + ' questions · file ID ' + esc(r.fileId) + '</span>';
    } catch (e) {
      if (status) status.innerHTML = '<span style="color:var(--danger)">' + esc(e && e.message ? e.message : 'Upload failed.') + '</span> ' +
        '<button type="button" class="btn btn-quiet btn-sm" data-on-click="WEEKLYSETS.retryUpload()"><i class="ph ph-arrow-clockwise"></i> Retry upload</button>';
    }
  },

  render(sets){
    this.list = sets || [];
    const box = $('weeklysets-list');
    if (!box) return;
    const trunc = $('ws-trunc');
    if (trunc) trunc.innerHTML = ADMIN.data.weeklysetsTruncated
      ? '<div class="banner banner-warning"><i class="ph ph-warning"></i><span>Showing ' + this.list.length + ' of ' + ADMIN.data.weeklysetsTotalCount + ' sets.</span></div>' : '';

    if (!this.list.length) {
      box.innerHTML = '<div class="empty"><i class="ph ph-calendar-blank"></i><div class="t">No weekly sets yet</div>' +
        '<div class="d">Schedule one and it unlocks for every student at the time you choose.</div>' +
        '<div class="a"><button type="button" class="btn btn-primary" data-perm="weeklysets_manage" data-on-click="WEEKLYSETS.openCreate()">Schedule a set</button></div></div>';
      if (typeof ADMIN._applyPermissions === 'function') ADMIN._applyPermissions();
      return;
    }
    const now = Date.now();
    const canManage = ADMIN.can('weeklysets_manage');
    box.innerHTML = '<div class="rows">' + this.list.map(s => {
      const rel = new Date(s.releaseAt).getTime();
      const released = !isNaN(rel) && now >= rel;
      const archived = s.status === 'archived';
      const st = archived ? 'archived' : (released ? 'live' : 'scheduled');
      return '<div class="row">' +
        '<div class="row-main"><div class="row-title">' + esc(s.title || '(untitled)') + badge(st) + '</div>' +
        '<div class="row-sub">' + (s.chapterLabel ? esc(s.chapterLabel) + ' · ' : '') +
          (released ? 'Released ' : 'Unlocks ') + esc(fullTime(s.releaseAt)) + '</div></div>' +
        '<div class="row-actions">' +
          '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.showResults(\'' + escAttrJs(s.id) + '\',\'' + escAttrJs(s.title || '') + '\')" aria-label="Results for ' + esc(s.title || '') + '" title="Results"><i class="ph ph-chart-bar"></i></button>' +
          '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.preview(\'' + escAttrJs(s.fileId || '') + '\',\'' + escAttrJs(s.title || '') + '\')" aria-label="Preview ' + esc(s.title || '') + '" title="Preview"><i class="ph ph-eye"></i></button>' +
          (canManage ? '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.editSetQuestions(\'' + escAttrJs(s.id) + '\')" aria-label="Edit questions for ' + esc(s.title || '') + '" title="Edit questions"><i class="ph ph-sliders"></i></button>' : '') +
          (canManage ? '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.cloneSet(\'' + escAttrJs(s.id) + '\')" aria-label="Clone ' + esc(s.title || '') + '" title="Clone set"><i class="ph ph-copy"></i></button>' : '') +
          (canManage ? '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.openEdit(\'' + escAttrJs(s.id) + '\')" aria-label="Edit ' + esc(s.title || '') + '" title="Edit schedule"><i class="ph ph-pencil-simple"></i></button>' : '') +
          (canManage ? (archived
            ? '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.setStatus(\'' + escAttrJs(s.id) + '\',\'active\')" aria-label="Restore" title="Restore"><i class="ph ph-arrow-counter-clockwise"></i></button>'
            : '<button type="button" class="icon-btn sm" data-on-click="WEEKLYSETS.setStatus(\'' + escAttrJs(s.id) + '\',\'archived\')" aria-label="Archive" title="Archive"><i class="ph ph-archive"></i></button>') : '') +
          (canManage ? '<button type="button" class="icon-btn sm danger" data-on-click="WEEKLYSETS.del(\'' + escAttrJs(s.id) + '\',\'' + escAttrJs(s.title || '') + '\')" aria-label="Delete ' + esc(s.title || '') + '" title="Delete"><i class="ph ph-trash"></i></button>' : '') +
        '</div></div>';
    }).join('') + '</div>';
  },

  /* getFile normalization: ADMIN.post already unwraps Supabase's
     { success:true, content:"<json>" } into res.result. Read whichever
     shape actually came back. */
  _unwrap(res) {
    if (!res || !res.success) return null;
    if (res.result !== undefined && res.result !== null) return res.result;
    if (typeof res.content === 'string') {
      try { return JSON.parse(res.content); } catch (e) { return null; }
    }
    return null;
  },

  _renderPreviewCards(bd, qs){
    const healthHtml = this.renderHealthHtml(this.analyzeBank(qs));
    bd.innerHTML =
      healthHtml +
      '<p class="t-callout mt3 mb4">Showing the first ' + Math.min(8, qs.length) + ' of <b>' + qs.length + '</b>.</p>' +
      '<div class="stack2">' + qs.slice(0, 8).map((q, i) => {
        const text = q.q || q.question || q.stem || '(no text)';
        const opts = q.options || q.opts || q.choices || [];
        return '<div class="sub-card"><div class="t-callout" style="font-weight:600">' + (i + 1) + '. ' + esc(String(text).slice(0, 220)) + (q.img ? ' <span class="badge badge-accent flat">Figure</span>' : '') + '</div>' +
          (Array.isArray(opts) && opts.length ? '<div class="t-foot mt2">' + opts.map((o, oi) =>
            String.fromCharCode(65 + oi) + ') ' + esc(String(o)) +
            (q.correct != null && Number(q.correct) === oi ? ' \u2713' : '')
          ).join('  ·  ') + '</div>' : '') +
        '</div>';
      }).join('') + '</div>';
  },

  async preview(fileId, title){
    if (!fileId && Array.isArray(this._localQs) && this._localQs.length) {
      MODAL.sheet('Preview: ' + (title || 'Local question bank'), '<div id="ws-prev-box"></div>');
      const bd = $('bd-sheet');
      if (bd) this._renderPreviewCards(bd, this._localQs);
      return;
    }
    if (!fileId) return TOAST.show('Upload a valid .json question file or paste a file ID first', 'warning');
    MODAL.sheet('Preview: ' + (title || fileId), '<div class="skeleton sk-100"></div><div class="skeleton sk-80"></div><div class="skeleton sk-60"></div>');
    try {
      const res = await ADMIN.post('getFile', { fileId });
      if (!res.success) throw new Error(res.error || 'Could not open that file.');
      const raw = this._unwrap(res);
      const qs = this.extractQuestions(raw);
      if (!Array.isArray(qs) || !qs.length) {
        const bd = $('bd-sheet');
        if (bd) bd.innerHTML = '<div class="banner banner-warning"><i class="ph ph-warning"></i><span>No questions found in that file.</span></div>';
        return;
      }
      const bd = $('bd-sheet');
      if (bd) this._renderPreviewCards(bd, qs);
    } catch (e) {
      if (Array.isArray(this._localQs) && this._localQs.length) {
        const bd = $('bd-sheet');
        if (bd) { this._renderPreviewCards(bd, this._localQs); return; }
      }
      const bd = $('bd-sheet');
      if (bd) bd.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' + esc(e.message) + '</span></div>';
    }
  },

  async showResults(id, title){
    MODAL.sheet('Results: ' + (title || id), '<div class="skeleton sk-100"></div><div class="skeleton sk-80"></div><div class="skeleton sk-60"></div>');
    try {
      const res = await ADMIN.post('adminWeeklySetResults', { weeklyId: id });
      if (!res.success) throw new Error(res.error || 'Could not load results.');
      this._lastResults = res;
      if (!res.attempts) {
        const bd = $('bd-sheet');
        if (bd) bd.innerHTML = '<div class="empty"><i class="ph ph-chart-bar"></i><div class="t">No attempts yet</div>' +
          '<div class="d">Results appear here once students sit this set.</div></div>';
        return;
      }
      const dist = Array.isArray(res.distribution) ? res.distribution : [];
      const recent = Array.isArray(res.recent) ? res.recent : [];
      const max = Math.max.apply(null, dist.map(b => b.count || 0).concat([1]));
      const bd = $('bd-sheet');
      if (!bd) return;
      bd.innerHTML =
        (res.rescored ? '' : '<div class="banner banner-warning"><i class="ph ph-warning"></i><span>The source file could not be read, so these scores are as reported by each device.</span></div>') +
        '<dl class="dl mb4">' +
          '<div><dt>Attempts</dt><dd class="mono">' + (res.attempts || 0) + '</dd></div>' +
          '<div><dt>Average</dt><dd class="mono" style="color:var(--accent);font-weight:700">' + (res.avgPct != null ? res.avgPct : '—') + '%</dd></div>' +
          '<div><dt>Range</dt><dd class="mono">' + (res.minPct != null ? res.minPct : '—') + '–' + (res.maxPct != null ? res.maxPct : '—') + '% (σ ' + (res.stdDev != null ? res.stdDev : '—') + ')</dd></div>' +
          '<div><dt>Students</dt><dd class="mono">' + (res.uniqueStudents || 0) + '</dd></div>' +
        '</dl>' +
        '<h4 class="t-cap mb2">Score spread</h4><div class="mb4">' +
        dist.map(b =>
          '<div class="dist"><span class="rg">' + esc(b.range || '—') + '%</span>' +
          '<span class="track"><span class="fill" style="width:' + ((b.count || 0) / max * 100) + '%"></span></span>' +
          '<span class="ct">' + (b.count || 0) + '</span></div>').join('') + '</div>' +
        '<h4 class="t-cap mb2">Recent attempts</h4>' +
        '<div class="rows">' + recent.map(r =>
          '<div class="row"><div class="row-main"><div class="row-title mono">' + esc(r.username || '—') + '</div>' +
          '<div class="row-sub">' + (r.durationSec ? Math.round(r.durationSec / 60) + ' min · ' : '') + relTime(r.submittedAt) + '</div></div>' +
          badge((r.pct >= 70 ? 'graded' : r.pct >= 40 ? 'pending' : 'rejected'), (r.pct || 0) + '%') +
          '<span class="t-cap mono">' + (r.correct || 0) + '/' + (r.total || 0) + '</span></div>').join('') + '</div>' +
        '<div class="flex mt4" style="justify-content:flex-end"><button type="button" class="btn btn-secondary btn-sm" data-on-click="WEEKLYSETS.exportResults()"><i class="ph ph-download-simple"></i> Export CSV</button></div>';
    } catch(e){
      const bd = $('bd-sheet');
      if (bd) bd.innerHTML = '<div class="banner banner-danger"><i class="ph ph-warning-circle"></i><span>' + esc(e.message) + '</span></div>';
    }
  },

  exportResults(){
    const r = this._lastResults;
    if (!r || !Array.isArray(r.recent) || !r.recent.length) return TOAST.show('Nothing to export', 'warning');
    ADMIN.downloadCSV(ADMIN.toCSV(
      ['Username','Score %','Correct','Total','Skipped','Wrong','Duration (s)','Submitted'],
      r.recent.map(a => [
        a.username || '', a.pct || 0, a.correct || 0, a.total || 0,
        a.skipped || 0, a.wrong || 0, a.durationSec || '',
        a.submittedAt ? new Date(a.submittedAt).toISOString() : ''
      ])
    ), 'weekly_' + (r.weeklyId || 'set') + '_results.csv');
  },

  async create(){
    const title = ($('ws-title') || {}).value ? $('ws-title').value.trim() : '';
    const fileIdEl = $('ws-fileid');
    const fileId = (fileIdEl && fileIdEl.value.trim()) || this.uploadedFileId;
    const chapterLabel = ($('ws-chapter') || {}).value ? $('ws-chapter').value.trim() : '';
    const releaseLocal = ($('ws-release') || {}).value || '';
    if (!title) return TOAST.show('Give the set a title', 'error');
    if (!fileId) return TOAST.show('Upload a question file first', 'error');
    if (!releaseLocal) return TOAST.show('Choose when it unlocks', 'error');
    const releaseAt = new Date(releaseLocal);
    if (isNaN(releaseAt)) return TOAST.show('That unlock time is not valid', 'error');
    const btn = $('ws-create');
    if (btn) btn.classList.add('loading');
    try {
      const res = await ADMIN.post('adminCreateWeeklySet', { title, fileId, chapterLabel, releaseAt: releaseAt.toISOString() });
      if (!res.success) throw new Error(res.error);
      TOAST.show('"' + title + '" unlocks ' + releaseAt.toLocaleString(), 'success', 5000);
      if (res.duplicateWarning) setTimeout(() => TOAST.show(res.duplicateWarning, 'warning', 6000), 1400);
      this.uploadedFileId = '';
      MODAL.close('sheet');
      ADMIN.refresh(['weeklysets']);
    } catch(e){ TOAST.show(e.message || 'Could not schedule that set', 'error'); }
    if (btn) btn.classList.remove('loading');
  },

  openEdit(id){
    const s = (this.list || []).find(x => x.id === id);
    if (!s) return TOAST.show('Weekly set not found', 'warning');
    const p = n => String(n).padStart(2, '0');
    const d = s.releaseAt ? new Date(s.releaseAt) : null;
    const relVal = (d && !isNaN(d))
      ? d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes())
      : '';
    MODAL.sheet('Edit weekly set',
      '<div class="field"><label for="ws-e-title">Title</label>' +
        '<input class="input" type="text" id="ws-e-title" value="' + esc(s.title || '') + '"></div>' +
      '<div class="field"><label for="ws-e-chapter">Chapter label <span class="dim">(optional)</span></label>' +
        '<input class="input" type="text" id="ws-e-chapter" value="' + esc(s.chapterLabel || '') + '"></div>' +
      '<div class="field"><label for="ws-e-release">Unlocks at</label>' +
        '<input class="input" type="datetime-local" id="ws-e-release" value="' + esc(relVal) + '"></div>' +
      '<div class="field"><label for="ws-e-status">Status</label><select class="select" id="ws-e-status">' +
        '<option value="active"' + (s.status !== 'archived' ? ' selected' : '') + '>Active</option>' +
        '<option value="archived"' + (s.status === 'archived' ? ' selected' : '') + '>Archived</option>' +
      '</select></div>' +
      '<div class="flex g2 mt4"><button type="button" class="btn btn-quiet" style="flex:1" data-on-click="MODAL.close(\'sheet\')">Cancel</button>' +
        '<button type="button" class="btn btn-primary" style="flex:2" id="ws-e-save" data-on-click="WEEKLYSETS.saveEdit(\'' + escAttrJs(id) + '\')">Save changes</button></div>'
    );
  },

  async saveEdit(id){
    const title = ($('ws-e-title') || {}).value ? $('ws-e-title').value.trim() : '';
    const chapterLabel = ($('ws-e-chapter') || {}).value ? $('ws-e-chapter').value.trim() : '';
    const releaseLocal = ($('ws-e-release') || {}).value || '';
    const status = ($('ws-e-status') || {}).value || 'active';
    if (!title) return TOAST.show('Give the set a title', 'error');
    if (!releaseLocal) return TOAST.show('Choose when it unlocks', 'error');
    const releaseAt = new Date(releaseLocal);
    if (isNaN(releaseAt)) return TOAST.show('That unlock time is not valid', 'error');
    const btn = $('ws-e-save'); if (btn) btn.classList.add('loading');
    try {
      const res = await ADMIN.post('adminUpdateWeeklySet', {
        id, title, chapterLabel, releaseAt: releaseAt.toISOString(), status
      }, { fallback: false });
      if (!res.success) throw new Error(res.error);
      MODAL.close('sheet');
      TOAST.show('Weekly set updated', 'success');
      ADMIN.refresh(['weeklysets']);
    } catch (e) {
      if (btn) btn.classList.remove('loading');
      TOAST.show(e.message || 'Could not update that set', 'error');
    }
  },

  async setStatus(id, status){
    BUSY.start();
    try {
      const res = await ADMIN.post('adminUpdateWeeklySet', { id, status });
      if (!res.success) throw new Error(res.error);
      TOAST.show(status === 'archived' ? 'Set archived' : 'Set restored', 'success');
      ADMIN.refresh(['weeklysets']);
    } catch(e){ TOAST.show(e.message, 'error'); }
    BUSY.stop();
  },

  async del(id, title){
    const ok = await CONFIRM.ask({
      title:'Delete weekly set',
      body:'Delete <b>' + esc(title) + '</b>? Archiving keeps the results and hides it from students instead.',
      confirmText:'Delete', tone:'danger'
    });
    if (!ok) return;
    BUSY.start();
    try {
      const res = await ADMIN.post('adminDeleteWeeklySet', { id });
      if (!res.success) throw new Error(res.error);
      TOAST.show('Weekly set deleted', 'success');
      ADMIN.refresh(['weeklysets']);
    } catch(e){ TOAST.show(e.message, 'error'); }
    BUSY.stop();
  }
};

window.WEEKLYSETS = WEEKLYSETS;