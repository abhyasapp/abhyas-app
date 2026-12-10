// js/core/question.js — parsing a question file into the shape the app uses,
// plus the small helpers that put a question on screen (image, search link).

const GOOGLE_PROMPT_MAX = 1400;

const GOOGLE_PROMPT_HEAD =
  'You are a tutor for Nepal Lok Sewa Aayog Level 7 Civil Engineering. ' +
  'Analyse this exam question and reply with: ' +
  '(1) the correct option and exactly why, ' +
  '(2) why each wrong option is a trap, ' +
  '(3) the full concept it tests — definition, formula, principle, ' +
  '(4) related concepts a similar exam question could ask, ' +
  '(5) the common confusions to avoid on this topic, ' +
  '(6) a one-line memory trick. Keep it exam-focused. ';

// ── EXTENSION CONNECTION STATE ──
window.isDualSearchExtensionInstalled = false;

// Listen for the safe event dispatched by content.js
document.addEventListener('DualSearchExtensionReady', () => {
    window.isDualSearchExtensionInstalled = true;
    if (window.ABHYAS_DEBUG) console.log('Dual Search Extension connected');
});

// Startup-race safety net. If the extension announced itself BEFORE this script ran, the event above
// was missed. So we also ask any already-loaded extension to answer (it replies DUAL_SEARCH_PONG; see
// docs/SEARCH.md for the 6-line content.js addition). Harmless if the extension never answers.
window.addEventListener('message', (e) => {
  if (e.source === window && e.data && e.data.type === 'DUAL_SEARCH_PONG') window.isDualSearchExtensionInstalled = true;
});
try { window.postMessage({ type: 'DUAL_SEARCH_PING' }, window.location.origin); } catch (_) { /* ignore */ }

// ── IMAGE HELPERS ──
/* The content pipeline exports figures as an `images` array; older sets use a
   single `question_image`, `img` or similar string. Return the first usable
   value so any shape reaches _resolveQImg. */
function _firstImage(q) {
  if (!q) return '';
  const pick = v => Array.isArray(v) ? v.find(x => x && String(x).trim()) : v;
  const list = [q.img, q.image, q.Image, q.images, q.question_image, q.questionImage, q.question_images, q.image_url, q.img_url, q.figure, q.diagram];
  for (const v of list) {
    const hit = pick(v);
    if (hit && String(hit).trim()) return hit;
  }
  return '';
}

function _resolveQImg(raw) {
  const v = String(raw || '').trim();
  if (!v) return null;
  if (v.startsWith('data:image')) return v;
  if (/^https?:\/\//.test(v)) {
    const m = v.match(/\/d\/([a-zA-Z0-9_-]{10,})/) || v.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    return m ? `https://drive.google.com/thumbnail?id=${m[1]}&sz=w1200` : v;
  }
  if (/^[a-zA-Z0-9_-]{10,}$/.test(v)) return `https://drive.google.com/thumbnail?id=${v}&sz=w1200`;
  return null;
}

function qImgHtml(q) {
  if (!q.img) return '';
  const alt = q.imgCaption || 'Question figure';
  return `<div class="q-img-block" style="margin:.4rem 0"><img class="q-img" src="${esc(q.img)}" alt="${esc(alt)}" style="max-width:100%;border-radius:8px;border:1px solid var(--b1);display:block" loading="eager"><button type="button" class="btn btn-quiet btn-sm q-img-retry" style="display:none;margin:.35rem 0"><i class="ph ph-arrows-clockwise"></i> Load figure</button></div>`;
}

/* Wire the retry button on every figure rendered by qImgHtml (timed test and
   results review). The button appears only when the image fails or stalls, and
   re-requests the same URL with a cache-buster so the retry is a fresh fetch. */
function wireQImgRetries(root) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('.q-img-block').forEach(block => {
    const img = block.querySelector('img.q-img');
    const btn = block.querySelector('.q-img-retry');
    if (!img || !btn || img.__retryWired) return;
    img.__retryWired = true;
    const src = img.getAttribute('src') || '';
    const stopT = () => { if (img.__retryT) { clearTimeout(img.__retryT); img.__retryT = null; } };
    const show = () => { img.style.display = 'none'; btn.style.display = 'inline-flex'; stopT(); };
    const ok = () => { img.style.display = 'block'; btn.style.display = 'none'; stopT(); };
    img.addEventListener('load', ok);
    img.addEventListener('error', show);
    btn.addEventListener('click', () => {
      btn.style.display = 'none';
      img.style.display = 'block';
      img.src = src + (src.indexOf('?') === -1 ? '?' : '&') + '_retry=' + Date.now();
    });
    if (img.complete) { if (img.naturalWidth > 0) ok(); else show(); }
    if (!img.complete || img.naturalWidth === 0) {
      img.__retryT = setTimeout(() => { if (!img.complete || img.naturalWidth === 0) show(); }, 8000);
    }
  });
}

// ── QUERY BUILDER ──
function _buildRichQuery(q) {
  if (!q) return '';
  const opts = (q.options || []).map((o, i) => String.fromCharCode(65 + i) + ') ' + String(o)).join(' ');
  const stem = String(q.q || '').trim();
  const body = 'Question: ' + stem + '  Options: ' + opts + '.';
  return (GOOGLE_PROMPT_HEAD + body).slice(0, GOOGLE_PROMPT_MAX).trim();
}

// Plain "question + options" text that is sent to the extension.
function _plainSearchText(q) {
  const opts = (q.options || []).map((o, i) => String.fromCharCode(65 + i) + ') ' + String(o)).join(' ');
  return String(q.q || '').trim() + (opts ? '  Options: ' + opts : '');
}

// ── QUESTION DETAILS (id, set, difficulty, year, source, topic, tags) ──
const QMETA_KEY = 'abhyas_qmeta';
function _metaStr(v) { return (v === undefined || v === null) ? '' : String(v).trim().slice(0, 60); }
// On by default; the Settings switch writes '0' to hide it.
function qMetaOn() { try { return localStorage.getItem(QMETA_KEY) !== '0'; } catch (e) { return true; } }
function qMetaHtml(q) {
  if (!q || !qMetaOn()) return '';
  const chips = [];
  const add = (label, val, cls) => { if (val) chips.push('<span class="qmeta-chip' + (cls ? ' ' + cls : '') + '">' + (label ? '<b>' + esc(label) + '</b> ' : '') + esc(String(val)) + '</span>'); };
  /* Only the question's own id is shown. The set it came from is plumbing — the
     Drive file id used to be printed here, and the set name is not something a
     learner reads a question by. */
  add('QN', (q.pqn || (q.qid !== undefined && q.qid !== null && q.qid !== '' ? q.qid : '')), 'mono');   // the readable public number is what a student can quote
  add('', q.difficulty);
  add('', q.year);
  add('', q.source);
  add('', q.subject);
  add('', q.topic);
  (q.tags || []).forEach(t => add('', '#' + t));
  return chips.length ? '<div class="qmeta" aria-label="Question details">' + chips.join('') + '</div>' : '';
}

// ── SEARCH BUTTON HTML ──
function qSearchHtml(q) {
  // 1. Text for the extension, escaped with the app's esc() (covers & < > " ' — not just quotes)
  const safeQuery = esc(_plainSearchText(q));
  
  // 2. Fallback URL (used ONLY if the extension is not installed)
  const fallbackUrl = `https://www.google.com/search?q=${encodeURIComponent(_buildRichQuery(q))}`;

  // 3. Return the link with class "ext-search-btn" for Event Delegation
  return `<a class="ib ext-search-btn" href="${fallbackUrl}" target="_blank" rel="noopener" `
       + `data-query="${safeQuery}" `
       + `title="Ask Google AI to analyse this question" `
       + `aria-label="Ask Google AI to analyse this question">`
       + `<i class="ph ph-magnifying-glass"></i></a>`;
}

// ── EVENT DELEGATION (THE FIX) ──
// We intercept clicks globally instead of using inline onclick.
document.addEventListener('click', function(e) {
    // Check if the clicked element (or its parent) is our search button
    const btn = e.target.closest && e.target.closest('.ext-search-btn');
    if (btn) {
        const plain = e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
        if (window.isDualSearchExtensionInstalled && plain) {
            // Extension is installed! Stop the normal link and send the message.
            e.preventDefault();
            const queryText = btn.getAttribute('data-query');
            window.postMessage({ type: 'DUAL_SEARCH_REQUEST', query: queryText }, window.location.origin);
        }
        // If extension is NOT ready, it falls back to the default href (normal Google search)
    }
});

// ── QUESTION PARSER ──
/* A set is parsed once per raw object. QDB keeps recently used sets in memory,
   so reopening a chapter reuses this result instead of re-normalising every
   question. The returned array is still a fresh copy; callers are free to
   sort or filter it without touching the cached one. */
const NORM_CACHE = typeof WeakMap === 'function' ? new WeakMap() : null;

/* Question identity as the content file publishes it. A question can carry two
   permanent ids, and the app uses them in this order (see js/core/qkey.js):
     1. the NON-PUBLIC id: the internal numeric id (digits only), and
     2. the PUBLIC question number `public_qn` (LCCCSSSFQQQQ: \"50011.110001\",
        \"G0011.110001\", \"5002mixedqn10001\"),
   and only then the position (`uid`), for content that publishes neither.
   Each id is classified by its SHAPE, not by the field it arrived in: digits
   only is a non-public id, a readable code containing a digit is a public one.
   (An export run with --public-qn puts the public value in `id`; older files
   carry the internal numeric id there.) A public id is a string, so it must not
   be gated on Number.isFinite, which once discarded every public id and left
   the app keyed on position. */
/* Some banks export their text as rich text ("<p>The difference …</p>"), and the
   app prints question text with esc(), so the tags would reach the screen as
   literal <p>. Plain text is what every renderer expects; the maths delimiters
   (\(…\), \[…\], $…$) are left alone because KaTeX renders them. Strings with
   no tag in them come back untouched, so this cannot rewrite normal content. */
const HTML_TAG_RE = /<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', sup1: '¹', sup2: '²', sup3: '³' };

/* Map a plain character to its unicode superscript/subscript equivalent so that
   <sup>…</sup> / <sub>…</sub> keep their meaning instead of being flattened
   to the base line. Characters without an equivalent are kept as-is. */
const SUP_MAP = { '0':'⁰','1':'¹','2':'²','3':'³','4':'⁴','5':'⁵','6':'⁶','7':'⁷','8':'⁸','9':'⁹','+':'⁺','-':'⁻','=':'⁼','(':'⁽',')':'⁾','a':'ᵃ','b':'ᵇ','c':'ᶜ','d':'ᵈ','e':'ᵉ','f':'ᶠ','g':'ᵍ','h':'ʰ','i':'ⁱ','j':'ʲ','k':'ᵏ','l':'ˡ','m':'ᵐ','n':'ⁿ','o':'ᵒ','p':'ᵖ','r':'ʳ','s':'ˢ','t':'ᵗ','u':'ᵘ','v':'ᵛ','w':'ʷ','x':'ˣ','y':'ʸ','z':'ᶻ','A':'ᴬ','B':'ᴮ','D':'ᴰ','E':'ᴱ','G':'ᴳ','H':'ᴴ','I':'ᴵ','J':'ᴶ','K':'ᴷ','L':'ᴸ','M':'ᴹ','N':'ᴺ','O':'ᴼ','P':'ᴾ','R':'ᴿ','T':'ᵀ','U':'ᵁ','V':'ⱽ','W':'ᵂ' };
const SUB_MAP = { '0':'₀','1':'₁','2':'₂','3':'₃','4':'₄','5':'₅','6':'₆','7':'₇','8':'₈','9':'₉','+':'₊','-':'₋','=':'₌','(':'₍',')':'₎','a':'ₐ','e':'ₑ','h':'ₕ','i':'ᵢ','j':'ⱼ','k':'ₖ','l':'ₗ','m':'ₘ','n':'ₙ','o':'ₒ','p':'ₚ','r':'ᵣ','s':'ₛ','t':'ₜ','u':'ᵤ','v':'ᵥ','x':'ₓ' };
function _toSuperscript(s) { return String(s).split('').map(c => SUP_MAP[c] !== undefined ? SUP_MAP[c] : c).join(''); }
function _toSubscript(s) { return String(s).split('').map(c => SUB_MAP[c] !== undefined ? SUB_MAP[c] : c).join(''); }
function _plainText(s) {
  const v = String(s == null ? '' : s);
  if (v.indexOf('<') === -1 && v.indexOf('&') === -1) return v;
  return v
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, ' ')
    .replace(/<sup\b[^>]*>([\s\S]*?)<\/sup>/gi, (_, inner) => _toSuperscript(inner.replace(/<[^>]+>/g, '')))
    .replace(/<sub\b[^>]*>([\s\S]*?)<\/sub>/gi, (_, inner) => _toSubscript(inner.replace(/<[^>]+>/g, '')))
    .replace(HTML_TAG_RE, '')
    .replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, name) => {
      if (name[0] === '#') {
        const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
        return isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : m;
      }
      const hit = ENTITIES[name.toLowerCase()];
      return hit === undefined ? m : hit;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

const QID_DIGITS_RE = /^\d+$/;
const QID_PUBLIC_RE = /^[A-Za-z0-9][A-Za-z0-9._]{3,63}$/;

function _stableIds(q) {
  const fields = [q.nid, q.internal_id, q.internalId, q.qid, q.qnid, q.id, q.public_qn, q.publicQn, q.pqn];
  let nid, pqn;
  for (const raw of fields) {
    if (raw === undefined || raw === null) continue;
    const s = String(raw).trim();
    if (!s) continue;
    if (QID_DIGITS_RE.test(s)) { if (nid === undefined) nid = Number(s); }
    else if (QID_PUBLIC_RE.test(s) && /\d/.test(s)) { if (pqn === undefined) pqn = s; }
  }
  return { nid, pqn };
}
/* The primary id: non-public first, then public. */
function _stableQid(q) {
  const { nid, pqn } = _stableIds(q);
  return nid !== undefined ? nid : pqn;
}

function normQ(raw, fid) {
  if (NORM_CACHE && raw && typeof raw === 'object') {
    const hit = NORM_CACHE.get(raw);
    if (hit && hit.fid === fid) return hit.list.slice();
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.success === false) {
    console.warn('[normQ] Server error for', fid, '—', raw.error);
    return [];
  }
  let a = Array.isArray(raw) ? raw
        : (raw?.questions || raw?.data || raw?.quiz || raw?.items || raw?.result || null);
  if (!Array.isArray(a) && a === null && raw && typeof raw === 'object') {
    const vals = Object.values(raw);
    if (vals.length && vals[0] && (vals[0].q || vals[0].question || vals[0].Question)) a = vals;
  }
  if (!Array.isArray(a)) {
    console.warn('[normQ] Unrecognised format for', fid, '— got:', typeof raw, Array.isArray(raw) ? 'array' : JSON.stringify(raw).slice(0, 120));
    return [];
  }
  const result = [];
  let skipped = 0;
  a.forEach((q, i) => {
    if (!q || typeof q !== 'object') { skipped++; return; }
    const text = _plainText(q.q || q.question || q.Question || q.stem || q.ques || q.text || '');
    if (!text) { skipped++; return; }
    let options = q.options || q.opts || q.choices || q.Options;
    /* The offline question-bank export (one file per chapter) publishes its
       options as an object keyed by letter: {"A": "…", "B": "…"}. Read them in
       letter order so the option a student taps is the one the key names. */
    if (options && !Array.isArray(options) && typeof options === 'object') {
      const keys = Object.keys(options)
        .filter(k => options[k] !== undefined && options[k] !== null && options[k] !== '');
      keys.sort((x, y) => {
        const nx = Number(x), ny = Number(y);
        if (isFinite(nx) && isFinite(ny)) return nx - ny;
        return String(x).localeCompare(String(y), undefined, { sensitivity: 'base' });
      });
      if (keys.length >= 2) options = keys.map(k => options[k]);
    }
    if (!Array.isArray(options)) {
      const lettered = [q.a || q.A, q.b || q.B, q.c || q.C, q.d || q.D, q.e || q.E]
        .filter(x => x !== undefined && x !== null && x !== '');
      if (lettered.length >= 2) options = lettered;
    }
    if (!Array.isArray(options) || options.length < 2) { skipped++; return; }
    let correct = q.correct !== undefined ? q.correct
                : q.answer !== undefined ? q.answer
                : q.ans !== undefined ? q.ans
                : q.Answer !== undefined ? q.Answer
                : q.correct_answer !== undefined ? q.correct_answer      // offline bank export
                : q.correctAnswer !== undefined ? q.correctAnswer
                : q.answer_key !== undefined ? q.answer_key
                : q.correct_option !== undefined ? q.correct_option : undefined;
    if (typeof correct === 'string') {
      const t = correct.trim();
      if (/^[a-eA-E]$/.test(t)) correct = 'abcde'.indexOf(t.toLowerCase());
      else if (/^[a-eA-E][).:]/.test(t)) correct = 'abcde'.indexOf(t[0].toLowerCase());
    }
    result.push({
      q: text,
      options: options.map(o => _plainText(o)),
      correct,
      explanation: _plainText(q.explanation || q.explain || q.exp || q.solution || q.hint || ''),
      img: _resolveQImg(_firstImage(q)),
      imgCaption: String(q.imgCaption || q.imgAlt || q.figureCaption || q.caption || '').trim(),
      fileId: fid || 'local',
      uid: `${fid || 'local'}_${i}`,
      /* Stable id exported by the content pipeline. `uid` above is positional
         and changes whenever a set is re-exported; reports and corrections key
         on qid whenever the file publishes one. */
      qid: _stableQid(q),
      /* Both ids, kept apart: reports, backups and sync send them so the server
         and other devices can match by non-public id, then public id, then position. */
      nid: _stableIds(q).nid,
      pqn: _stableIds(q).pqn,
      /* Optional descriptive fields, shown as chips when "Question details" is on. */
      difficulty: _metaStr(q.difficulty || q.level),
      year: _metaStr(q.year || q.exam_year),
      source: _metaStr(q.source || q.exam || q.paper),
      subject: _metaStr(q.subject),
      topic: _metaStr(q.topic || q.chapter),
      tags: Array.isArray(q.tags) ? q.tags.map(_metaStr).filter(Boolean).slice(0, 4) : undefined
    });
  });
  if (skipped > 0) console.warn(`[normQ] ${skipped}/${a.length} questions skipped in ${fid}`);
  if (!result.length) console.warn('[normQ] Zero valid questions from', fid, '— raw sample:', JSON.stringify(a[0]).slice(0, 200));
  if (NORM_CACHE && result.length) NORM_CACHE.set(raw, { fid, list: result.slice() });
  /* Saved items from before permanent ids learn theirs the first time their
     question is parsed again (matched by text, never by position). */
  if (result.length && typeof QKEY !== 'undefined' && QKEY.adoptSet) QKEY.adoptSet(result);
  /* Coverage (which questions were seen) is rebuilt for this file's current order. */
  if (result.length && typeof COV !== 'undefined' && COV.alignSet) COV.alignSet(result);
  return result;
}