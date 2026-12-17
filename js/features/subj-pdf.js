// js/features/subj-pdf.js — turn phone photos (and/or a PDF) into ONE PDF
// the backend will accept. Used by both the QOTD upload and the exam upload.

const PDFLIB_URL = 'tools/vendor/pdf-lib/pdf-lib.min.js';
let _pdfLibPromise = null;

function _loadPdfLib() {
  if (window.PDFLib) return Promise.resolve(window.PDFLib);
  if (_pdfLibPromise) return _pdfLibPromise;
  _pdfLibPromise = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = PDFLIB_URL;
    s.onload = () => window.PDFLib ? res(window.PDFLib) : rej(new Error('The PDF tools did not load.'));
    s.onerror = () => { _pdfLibPromise = null; rej(new Error('Could not load the PDF tools. Check your connection and try again.')); };
    document.head.appendChild(s);
  });
  return _pdfLibPromise;
}

function _readAsDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(new Error('Could not read that file.'));
    r.readAsDataURL(file);
  });
}

function _imageToJpeg(file, maxSide, quality) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight;
      const sc = Math.min(1, maxSide / Math.max(w, h));
      w = Math.round(w * sc);
      h = Math.round(h * sc);
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const cx = c.getContext('2d');
      cx.fillStyle = '#fff';
      cx.fillRect(0, 0, w, h);
      cx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob(b => b
        ? b.arrayBuffer().then(buf => resolve({ bytes: new Uint8Array(buf), w, h }))
        : reject(new Error('Could not process one of the photos.')), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('One of the photos could not be opened. Use JPG or PNG.')); };
    img.src = url;
  });
}

async function _prepareUpload(files, prefix = 'answer') {
  const isPdf = f => /pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name);
  const isImg = f => /^image\//i.test(f.type || '');
  if (files.length === 1 && isPdf(files[0])) {
    const f = files[0];
    if (f.size > MAX_PDF_BYTES) {
      throw new Error('PDF too large. Max ' + Math.round(MAX_PDF_BYTES / 1024 / 1024) + ' MB.');
    }
    return { dataUrl: await _readAsDataUrl(f), filename: f.name, size: f.size };
  }
  if (!files.every(isImg)) throw new Error('Choose one PDF, or one or more photos of your pages.');
  if (files.length > 20) throw new Error('Up to 20 photos at a time.');
  const lib = await _loadPdfLib();
  const doc = await lib.PDFDocument.create();
  for (const f of files) {
    const j = await _imageToJpeg(f, 1800, 0.78);
    const emb = await doc.embedJpg(j.bytes);
    const page = doc.addPage([j.w, j.h]);
    page.drawImage(emb, { x: 0, y: 0, width: j.w, height: j.h });
  }
  const out = await doc.save();
  if (out.length > MAX_PDF_BYTES) throw new Error('Those photos are too large together. Take fewer, or lower-resolution photos.');
  let bin = '';
  for (let i = 0; i < out.length; i += 0x8000) bin += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
  return { dataUrl: 'data:application/pdf;base64,' + btoa(bin), filename: prefix + '-' + Date.now() + '.pdf', size: out.length };
}

const SUBJ_STAGE = {
  _slots: { qotd: { pages: [], built: null }, exam: { pages: [], built: null } },
  _slot(name) {
    if (!this._slots[name]) this._slots[name] = { pages: [], built: null };
    return this._slots[name];
  },
  _isPdf(f) {
    return !!f && (/pdf/i.test(f.type || '') || /\.pdf$/i.test(f.name || ''));
  },
  _isImg(f) {
    return !!f && (/^image\//i.test(f.type || '') || /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(f.name || ''));
  },
  async addFiles(slotName, files) {
    const list = Array.from(files || []).filter(Boolean);
    if (!list.length) return { mode: 'empty' };
    const st = this._slot(slotName);
    if (list.length === 1 && this._isPdf(list[0]) && !st.pages.length) {
      const f = list[0];
      if (f.size > MAX_PDF_BYTES) {
        throw new Error('PDF too large. Max ' + Math.round(MAX_PDF_BYTES / 1024 / 1024) + ' MB.');
      }
      const dataUrl = await _readAsDataUrl(f);
      st.built = { dataUrl, filename: f.name || 'answer.pdf', size: f.size || 0 };
      return { mode: 'pdf', file: st.built };
    }
    const imgs = list.filter(f => this._isImg(f));
    if (imgs.length !== list.length) {
      throw new Error('Choose one PDF, or photos (JPG/PNG) of your pages.');
    }
    if (st.pages.length + imgs.length > 20) {
      throw new Error('Up to 20 page photos at a time.');
    }
    st.built = null;
    for (const f of imgs) {
      let previewUrl = '';
      if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        try { previewUrl = URL.createObjectURL(f); } catch (e) { previewUrl = ''; }
      }
      st.pages.push({
        file: f,
        name: f.name || ('Page ' + (st.pages.length + 1)),
        size: f.size || 0,
        previewUrl
      });
    }
    return { mode: 'images', count: st.pages.length };
  },
  move(slotName, idx, dir) {
    const st = this._slot(slotName);
    const to = idx + dir;
    if (idx < 0 || idx >= st.pages.length || to < 0 || to >= st.pages.length) return false;
    const tmp = st.pages[idx];
    st.pages[idx] = st.pages[to];
    st.pages[to] = tmp;
    st.built = null;
    return true;
  },
  remove(slotName, idx) {
    const st = this._slot(slotName);
    if (idx < 0 || idx >= st.pages.length) return false;
    const [rem] = st.pages.splice(idx, 1);
    if (rem && rem.previewUrl && /^blob:/i.test(rem.previewUrl) && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      try { URL.revokeObjectURL(rem.previewUrl); } catch (e) { /* ignore */ }
    }
    st.built = null;
    return true;
  },
  clear(slotName) {
    const st = this._slot(slotName);
    st.pages.forEach(p => {
      if (p && p.previewUrl && /^blob:/i.test(p.previewUrl) && typeof URL !== 'undefined' && URL.revokeObjectURL) {
        try { URL.revokeObjectURL(p.previewUrl); } catch (e) { /* ignore */ }
      }
    });
    st.pages = [];
    st.built = null;
  },
  getPages(slotName) { return this._slot(slotName).pages; },
  getBuilt(slotName) { return this._slot(slotName).built; },
  hasReady(slotName) {
    const st = this._slot(slotName);
    return !!(st.built || st.pages.length > 0);
  },
  async ensureBuilt(slotName, prefix = 'answer') {
    const st = this._slot(slotName);
    if (st.built) return st.built;
    if (!st.pages.length) return null;
    const built = await _prepareUpload(st.pages.map(p => p.file), prefix);
    st.built = built;
    return built;
  },
  renderHtml(slotName) {
    const st = this._slot(slotName);
    const pages = st.pages;
    if (!pages.length) return '';
    const escStr = typeof esc === 'function' ? esc : s => String(s || '');
    const cards = pages.map((p, i) => {
      const thumb = p.previewUrl
        ? `<img class="subj-stage-thumb" src="${escStr(p.previewUrl)}" alt="Page ${i + 1}">`
        : `<div class="subj-stage-thumb subj-stage-ph"><i class="ph ph-image"></i></div>`;
      return `<div class="subj-stage-card">` +
        `<span class="subj-stage-num">Page ${i + 1}</span>` +
        thumb +
        `<div class="subj-stage-name" title="${escStr(p.name)}">${escStr(p.name)}</div>` +
        `<div class="subj-stage-acts">` +
          `<button type="button" class="ib" ${i === 0 ? 'disabled' : ''} data-on-click="SUBJ._stageMove('${slotName}',${i},-1)" aria-label="Move page ${i + 1} earlier" title="Move left"><i class="ph ph-arrow-left"></i></button>` +
          `<button type="button" class="ib" ${i === pages.length - 1 ? 'disabled' : ''} data-on-click="SUBJ._stageMove('${slotName}',${i},1)" aria-label="Move page ${i + 1} later" title="Move right"><i class="ph ph-arrow-right"></i></button>` +
          `<button type="button" class="ib" data-on-click="SUBJ._stageRemove('${slotName}',${i})" aria-label="Remove page ${i + 1}" title="Remove page"><i class="ph ph-trash"></i></button>` +
        `</div>` +
      `</div>`;
    }).join('');
    const builtBadge = st.built
      ? `<span class="ctag tg"><i class="ph ph-check"></i> PDF ready (${Math.round(st.built.size / 1024)} KB)</span>`
      : `<span class="t-cap">${pages.length} page${pages.length === 1 ? '' : 's'} staged — combined into one PDF on submit</span>`;
    return `<div class="subj-stage" id="subj-stage-${slotName}">` +
      `<div class="subj-stage-hd"><b>Page order preview (${pages.length})</b>${builtBadge}</div>` +
      `<div class="subj-stage-grid">${cards}</div>` +
      `<div class="subj-stage-foot">` +
        `<button type="button" class="btn btn-sm btn-quiet" data-on-click="SUBJ._stageAddMore('${slotName}')"><i class="ph ph-plus"></i> Add pages</button>` +
        `<button type="button" class="btn btn-sm btn-a" data-on-click="SUBJ._stageBuild('${slotName}')"><i class="ph ph-file-pdf"></i> ${st.built ? 'Rebuild PDF' : 'Preview PDF size'}</button>` +
      `</div>` +
    `</div>`;
  }
};

const SUBJ_ALERT = {
  _warned: new Set(),
  playWarnChime() {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([120, 80, 120]);
      }
    } catch (e) { /* ignore */ }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      const ctx = new AC();
      const now = ctx.currentTime;
      const playTone = (freq, start, dur) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.08, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur);
      };
      playTone(660, now, 0.22);
      playTone(880, now + 0.24, 0.26);
      setTimeout(() => { try { ctx.close(); } catch (e) { /* ignore */ } }, 900);
      return true;
    } catch (e) {
      return false;
    }
  },
  warnBannerHtml(kind, leftSec) {
    if (!(leftSec > 0 && leftSec <= 300)) return '';
    const mins = Math.max(1, Math.ceil(leftSec / 60));
    return `<div class="banner banner-danger subj-cutoff-warn" role="alert">` +
      `<i class="ph ph-bell-ringing"></i>` +
      `<span><b>Under ${mins} minute${mins === 1 ? '' : 's'} left!</b> Upload &amp; submit your answer PDF before the cutoff closes.</span>` +
    `</div>`;
  },
  checkCutoff5m(kind, key, leftSec) {
    if (!(leftSec > 0 && leftSec <= 300)) return false;
    if (this._warned.has(key)) return false;
    this._warned.add(key);
    this.playWarnChime();
    if (typeof toast === 'function') {
      const msg = '⏰ 5 minutes left to upload and submit your answer PDF!';
      toast(typeof I18N !== 'undefined' ? I18N.t(msg) : msg, 6000);
    }
    return true;
  },
  resetKey(key) {
    this._warned.delete(key);
  }
};

window.SUBJ_STAGE = SUBJ_STAGE;
window.SUBJ_ALERT = SUBJ_ALERT;