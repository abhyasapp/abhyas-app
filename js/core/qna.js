/* ═══════════════════════════════════════════════════════════════════════
   js/core/qna.js — model for the "Questions & answers" section.

   Every question lives in the SAME backend table the study PDFs use
   (study_docs), because the deployed API has no Q&A table and its category
   list is fixed. A question is therefore a study_doc row that says where it
   belongs in the syllabus:

     category    'model-answer'          (one of the server's allowed values)
     chapterId   'qna.<chapter>.<topic>'  ← this prefix is what marks the row
     title       the question text (≤120 chars)
     description '<marks>M · <answer note>'  (≤400 chars)
     sortOrder   question number inside its topic

   Nothing here talks to the network. The student screen and the admin
   splitter both read the same rows, so a question created in the splitter
   appears in the syllabus tree with no extra bookkeeping.

   Classic script; the globals are used by js/features/qna.js and
   js/admin/features/qna.js. Load AFTER js/core/study-docs.js and
   js/data/subjective_chapters.js.
   ═══════════════════════════════════════════════════════════════════════ */

const QNA_PREFIX = 'qna.';
const QNA_MAX_TITLE = 120;
const QNA_MAX_NOTE = 400;

/* Chapters come from the syllabus file; accept an explicit list so the
   functions stay testable without a DOM. */
function qnaChapters(list) {
  if (Array.isArray(list)) return list;
  try { return (typeof window !== 'undefined' && window.SUBJECTIVE_CHAPTERS) || []; } catch (e) { return []; }
}

/* "Soil Mechanics" → "soil-mechanics". Devanagari (or any non-ASCII) topic
   name slugifies to '' — the chapter alone still identifies the row. */
function qnaSlug(s) {
  return String(s == null ? '' : s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

/* The chapterId a question row carries. '' when no chapter was picked, which
   the splitter treats as "ask the teacher to choose one". */
function qnaChapterId(chapterId, topic) {
  const ch = String(chapterId == null ? '' : chapterId).trim().replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 30);
  if (!ch) return '';
  const t = qnaSlug(topic);
  return (QNA_PREFIX + ch + (t ? '.' + t : '')).slice(0, 80);
}

function isQnaDoc(d) {
  return !!d && typeof d.chapterId === 'string' && d.chapterId.indexOf(QNA_PREFIX) === 0;
}

/* { chapterId, topic } — topic is the slug stored in chapterId. */
function qnaParse(d) {
  const raw = d && typeof d.chapterId === 'string' ? d.chapterId : '';
  if (raw.indexOf(QNA_PREFIX) !== 0) return { chapterId: '', topic: '' };
  const rest = raw.slice(QNA_PREFIX.length);
  const dot = rest.indexOf('.');
  if (dot < 0) return { chapterId: rest, topic: '' };
  return { chapterId: rest.slice(0, dot), topic: rest.slice(dot + 1) };
}

/* "10M · definition" or "2.5M · formula" → { marks: 10 / 2.5, note: 'definition…' } */
function qnaMarksValue(d) {
  const m = /^(\d{1,3}(?:\.\d+)?)\s*M\s*(?:[·:\-–]\s*)?/i.exec(String((d && d.description) || ''));
  const n = m ? Number(m[1]) : 0;
  return n > 0 && n <= 150 ? n : 0;
}

function qnaNoteText(d) {
  const s = String((d && d.description) || '').trim();
  const m = /^\d{1,3}(?:\.\d+)?\s*M\s*(?:[·:\-–]\s*)?/i.exec(s);
  return m ? s.slice(m[0].length).trim() : s;
}

/* Compose the description the splitter and solved-Q&A creator write. */
function qnaDescription(marks, note) {
  const raw = Number(marks) || 0;
  const n = Math.round(raw * 10) / 10;
  const text = String(note == null ? '' : note).replace(/\s+/g, ' ').trim();
  const prefix = n > 0 && n <= 150 ? n + 'M · ' : '';
  return (prefix + text).slice(0, QNA_MAX_NOTE);
}

function qnaGroupName(group) {
  const g = String(group || '').trim().toUpperCase();
  return ({
    A: 'Group A — Structure & Geotechnical',
    B: 'Group B — Water Resource & Irrigation',
    C: 'Group C — Transportation Engineering',
    D: 'Group D — Public Health, Laws & Misc'
  })[g] || (g ? 'Group ' + g : 'Other');
}

function qnaTitle(text) {
  return String(text == null ? '' : text).replace(/\s+/g, ' ').trim().slice(0, QNA_MAX_TITLE);
}

/* Topic slug → the name the syllabus uses, so the tree shows the real topic
   even though the row only stores a slug. */
function qnaTopicName(chapter, topicSlug) {
  const slug = String(topicSlug || '');
  if (!slug) return 'General';
  const topics = (chapter && chapter.topics) || [];
  const hit = topics.find(t => qnaSlug(t) === slug);
  if (hit) return hit;
  return slug.split('-').filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ') || 'General';
}

/* One row → everything a screen needs to show it. `index` is filled by the
   tree builder (the number shown inside its topic). */
function qnaEntry(d) {
  const parsed = qnaParse(d);
  const chapter = qnaChapters().find(c => c.id === parsed.chapterId) || null;
  const title = qnaTitle(d && d.title);
  const chapterName = chapter ? chapter.name : (parsed.chapterId || 'Unsorted');
  const topicName = qnaTopicName(chapter, parsed.topic);
  const note = qnaNoteText(d);
  return {
    id: d && d.id,
    doc: d,
    title: title,
    chapterId: parsed.chapterId,
    chapterName: chapterName,
    group: chapter ? String(chapter.group || '') : '',
    topic: parsed.topic,
    topicName: topicName,
    marks: qnaMarksValue(d),
    note: note,
    order: d && Number.isFinite(Number(d.sortOrder)) ? Number(d.sortOrder) : 100,
    updatedAt: d && Number(d.updatedAt || d.uploadedAt || 0),
    sizeBytes: d && Number(d.sizeBytes || 0),
    /* Built once per entry. A search reuses this for every word instead of
       concatenating and lowercasing the same four strings again. */
    _hay: (title + ' ' + note + ' ' + topicName + ' ' + chapterName).toLowerCase()
  };
}

function qnaDocs(docs) {
  return (Array.isArray(docs) ? docs : []).filter(isQnaDoc).map(qnaEntry);
}

/* Every word must appear somewhere, so "soil bearing" finds "Bearing
   capacity of soil". Chapter and topic names are searched too. */
function qnaMatches(entry, words) {
  if (!words || !words.length) return true;
  const hay = entry._hay || (entry.title + ' ' + entry.note + ' ' + entry.topicName + ' ' + entry.chapterName).toLowerCase();
  return words.every(w => hay.indexOf(w) !== -1);
}

/* groups: [{ key, chapters: [{ chapterId, name, group, icon, count, topics: [{ key, name, items }] }] }]
   Ordered by the syllabus (chapter order, then topic order), never by
   insertion, so the list reads like the syllabus does. */
function qnaTree(docs, opts) {
  const o = opts || {};
  const chapters = qnaChapters(o.chapters);
  const words = String(o.q || '').toLowerCase().split(/\s+/).filter(Boolean);
  /* Callers that already built the entry list (the student screen builds it
     once for the chips, count and tree) can pass it in and avoid a second
     full map over every document. */
  const entries = (Array.isArray(o.entries) ? o.entries : qnaDocs(docs)).filter(e => qnaMatches(e, words))
    .filter(e => !o.group || e.group === o.group)
    .filter(e => !o.chapterId || e.chapterId === o.chapterId);

  const byChapter = new Map();
  entries.forEach(e => {
    if (!byChapter.has(e.chapterId)) byChapter.set(e.chapterId, []);
    byChapter.get(e.chapterId).push(e);
  });

  const order = chapters.map(c => c.id);
  const unknown = [...byChapter.keys()].filter(id => order.indexOf(id) === -1).sort();

  const out = [];
  order.concat(unknown).forEach(chId => {
    const items = byChapter.get(chId);
    if (!items || !items.length) return;
    const meta = chapters.find(c => c.id === chId) || null;
    const topicOrder = (meta && meta.topics) ? meta.topics.map(qnaSlug) : [];

    const byTopic = new Map();
    items.forEach(e => {
      if (!byTopic.has(e.topic)) byTopic.set(e.topic, []);
      byTopic.get(e.topic).push(e);
    });
    const tKeys = [...byTopic.keys()].sort((a, b) => {
      const ia = topicOrder.indexOf(a), ib = topicOrder.indexOf(b);
      if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      return String(a).localeCompare(String(b));
    });

    const topics = tKeys.map(key => {
      const list = byTopic.get(key).sort((a, b) => (a.order - b.order) || (a.title.localeCompare(b.title)));
      list.forEach((e, i) => { e.index = i + 1; });
      return { key, name: list[0].topicName, items: list };
    });

    out.push({
      chapterId: chId,
      name: meta ? meta.name : (items[0].chapterName || 'Unsorted'),
      icon: (meta && meta.icon) || '',
      group: (meta && meta.group) || '',
      count: items.length,
      topics,
      items
    });
  });
  return out;
}

/* Which groups have questions, for the filter chips. */
function qnaGroups(docs, chapters, entries) {
  const counts = {};
  (Array.isArray(entries) ? entries : qnaDocs(docs)).forEach(e => {
    if (e.group) counts[e.group] = (counts[e.group] || 0) + 1;
  });
  return Object.keys(counts).sort().map(g => ({ group: g, count: counts[g] }));
}

/* ── Page splitting ──────────────────────────────────────────────────────
   The splitter marks the PDF page each question STARTS on; these turn that
   into the page ranges the slicer copies. Page numbers are 1-based and
   always cover the whole document, with no gaps or overlaps: a question
   runs up to the page before the next marked start. */
function qnaSegments(starts, pageCount) {
  const total = Math.max(0, Math.floor(Number(pageCount) || 0));
  if (!total) return [];
  const marks = [...new Set((Array.isArray(starts) ? starts : [...(starts || [])])
    .map(n => Math.floor(Number(n)))
    .filter(n => n >= 1 && n <= total))];
  if (!marks.includes(1)) marks.push(1);
  marks.sort((a, b) => a - b);
  return marks.map((start, i) => {
    const end = i + 1 < marks.length ? marks[i + 1] - 1 : total;
    return { number: i + 1, start, end, pages: end - start + 1 };
  });
}

/* ── Carrying typed questions across a change to the marks ──────────────
   A row is identified by a stable uid, never by its start page: adding or
   removing one mark moves every later start, and the text a teacher typed
   must follow the question it belongs to. A row left with no page of its
   own — its mark was removed and its pages merged into the neighbour — is
   reported in `dropped` with its text, so the caller can ask before
   discarding it instead of losing it silently. */
/* What makes a row worth protecting: text the teacher typed, a chapter or
   topic they chose, marks, or a note. A bare placeholder contributes nothing
   and may be discarded silently. `chapterDefault` marks the chapter the
   splitter filled in for every row, so an untouched row is not promoted to
   "work" merely by carrying that default. */
function qnaRowWork(r) {
  if (!r) return [];
  const out = [];
  if (!r.auto && String(r.title || '').trim()) out.push('title');
  if (String(r.chapter || '').trim() && !r.chapterDefault) out.push('chapter');
  if (String(r.topic || '').trim()) out.push('topic');
  if (Number(r.marks) > 0) out.push('marks');
  if (String(r.note || '').trim()) out.push('note');
  return out;
}

function qnaCarryRows(prevRows, segs, opts) {
  const sample = (opts && typeof opts.sample === 'function') ? opts.sample : () => '';
  const prev = (Array.isArray(prevRows) ? prevRows : []).filter(Boolean);
  const used = new Set();
  const rows = [];
  const dropped = [];

  (Array.isArray(segs) ? segs : []).forEach((s, i) => {
    let hit = prev.find(r => !used.has(r) && Number(r.start) === s.start);
    if (!hit) {
      let best = null, bestN = 0;
      prev.forEach(r => {
        if (used.has(r)) return;
        const from = Math.max(Number(r.start) || 0, s.start);
        const to = Math.min(Number(r.end) || 0, s.end);
        const n = to - from + 1;
        if (n > bestN) { bestN = n; best = r; }
      });
      if (best) hit = best;
    }
    if (hit) {
      used.add(hit);
      rows.push(Object.assign({}, hit, {
        number: i + 1, start: s.start, end: s.end, pages: s.pages,
        /* A placeholder follows its position; typed text never changes. */
        title: hit.auto ? 'Question ' + (i + 1) : hit.title
      }));
      return;
    }
    const text = String(sample(s.start) || '').trim().slice(0, 118);
    rows.push({
      /* Unique across sessions too: a draft keeps its rows, and a fresh
         counter would hand a new row the uid of a restored one. */
      uid: 'r' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
      number: i + 1, start: s.start, end: s.end, pages: s.pages,
      title: text || ('Question ' + (i + 1)), auto: !text, note: '', marks: 0, chapter: '', topic: ''
    });
  });

  prev.forEach(r => {
    if (used.has(r) || !qnaRowWork(r).length) return;
    dropped.push({
      uid: r.uid, start: Number(r.start) || 0, end: Number(r.end) || 0, title: r.title,
      marks: Number(r.marks) || 0, work: qnaRowWork(r)
    });
  });

  return { rows, dropped };
}

/* Rows that still need creating. `created` maps a row uid to the document id
   the server returned, so a run that failed halfway finishes the rest
   instead of uploading the same question twice. */
function qnaPendingRows(rows, created) {
  const done = (created && typeof created === 'object') ? created : {};
  return (Array.isArray(rows) ? rows : []).filter(r => r && !done[r.uid]);
}

const OBJ_NOTE_PREFIX = 'obj.';

function isObjNoteDoc(d) {
  return !!d && typeof d.chapterId === 'string' && d.chapterId.indexOf(OBJ_NOTE_PREFIX) === 0;
}

function objNoteChapterId(lv, ch, topic) {
  const l = String(lv == null ? '' : lv).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 12);
  const c = String(ch == null ? '' : ch).trim().replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 28);
  if (!l || !c) return '';
  const t = qnaSlug(topic);
  return (OBJ_NOTE_PREFIX + l + '.' + c + (t ? '.' + t : '')).slice(0, 80);
}

function objNoteParse(d) {
  const raw = d && typeof d.chapterId === 'string' ? d.chapterId : '';
  if (raw.indexOf(OBJ_NOTE_PREFIX) !== 0) return { lv: '', ch: '', topic: '' };
  const rest = raw.slice(OBJ_NOTE_PREFIX.length);
  const d1 = rest.indexOf('.');
  if (d1 < 0) return { lv: rest, ch: '', topic: '' };
  const lv = rest.slice(0, d1);
  const rem = rest.slice(d1 + 1);
  const d2 = rem.indexOf('.');
  if (d2 < 0) return { lv, ch: rem, topic: '' };
  return { lv, ch: rem.slice(0, d2), topic: rem.slice(d2 + 1) };
}

function objNoteMeta(lv, ch, topicSlug) {
  const lvLow = String(lv || '').toLowerCase();
  const lvNames = { level7: 'Level 7', level5: 'Level 5', gk: 'GK', iq: 'IQ' };
  let lvLabel = lvNames[lvLow] || lvLow;
  try {
    if (typeof levelLabel === 'function' && lvLow) lvLabel = levelLabel(lvLow) || lvLabel;
  } catch (e) { /* fallback map */ }

  let chapterName = String(ch || '');
  let topicName = '';
  try {
    if (typeof ChapterData !== 'undefined') {
      if (ChapterData.chapterName && lvLow && ch) {
        chapterName = ChapterData.chapterName(lvLow, ch) || chapterName;
      }
      if (topicSlug && ChapterData.chapterFileRefs && lvLow && ch) {
        const refs = ChapterData.chapterFileRefs(lvLow, ch) || [];
        const hit = refs.find(r => r && qnaSlug(r.subtopic) === topicSlug);
        if (hit && hit.subtopic) topicName = String(hit.subtopic).trim();
      }
    }
  } catch (e) { /* ChapterData optional */ }

  if (topicSlug && !topicName) {
    topicName = String(topicSlug).split('-').filter(Boolean)
      .map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
  }
  return { lvLabel, chapterName, topicName };
}

function objNoteEntry(d) {
  const parsed = objNoteParse(d);
  const meta = objNoteMeta(parsed.lv, parsed.ch, parsed.topic);
  const title = qnaTitle(d && d.title);
  const note = String((d && d.description) || '').trim();
  const lv = String(parsed.lv || '').toLowerCase();
  const ch = String(parsed.ch || '');
  return {
    id: d && d.id,
    doc: d,
    title,
    lv,
    lvLabel: meta.lvLabel,
    ch,
    chKey: (lv && ch) ? (lv + '|' + ch) : '',
    chapterName: meta.chapterName || ch || 'General',
    topic: parsed.topic,
    topicName: meta.topicName || 'General',
    note,
    order: d && Number.isFinite(Number(d.sortOrder)) ? Number(d.sortOrder) : 100,
    updatedAt: d && Number(d.updatedAt || d.uploadedAt || 0),
    sizeBytes: d && Number(d.sizeBytes || 0),
    _hay: (title + ' ' + note + ' ' + meta.topicName + ' ' + meta.chapterName + ' ' + meta.lvLabel).toLowerCase()
  };
}

function objNoteDocs(docs) {
  return (Array.isArray(docs) ? docs : []).filter(isObjNoteDoc).map(objNoteEntry);
}

const OBJ_QNA_PREFIX = 'objq.';

function isObjQnaDoc(d) {
  return !!d && typeof d.chapterId === 'string' && d.chapterId.indexOf(OBJ_QNA_PREFIX) === 0;
}

function isAnyObjDoc(d) {
  return isObjNoteDoc(d) || isObjQnaDoc(d);
}

function objQnaChapterId(lv, ch, topic) {
  const l = String(lv == null ? '' : lv).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 12);
  const c = String(ch == null ? '' : ch).trim().replace(/[^a-zA-Z0-9_-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 28);
  if (!l || !c) return '';
  const t = qnaSlug(topic);
  return (OBJ_QNA_PREFIX + l + '.' + c + (t ? '.' + t : '')).slice(0, 80);
}

function objQnaParse(d) {
  const raw = d && typeof d.chapterId === 'string' ? d.chapterId : '';
  if (raw.indexOf(OBJ_QNA_PREFIX) !== 0) return { lv: '', ch: '', topic: '' };
  const rest = raw.slice(OBJ_QNA_PREFIX.length);
  const d1 = rest.indexOf('.');
  if (d1 < 0) return { lv: rest, ch: '', topic: '' };
  const lv = rest.slice(0, d1);
  const rem = rest.slice(d1 + 1);
  const d2 = rem.indexOf('.');
  if (d2 < 0) return { lv, ch: rem, topic: '' };
  return { lv, ch: rem.slice(0, d2), topic: rem.slice(d2 + 1) };
}

function objQnaEntry(d) {
  const parsed = objQnaParse(d);
  const meta = objNoteMeta(parsed.lv, parsed.ch, parsed.topic);
  const title = qnaTitle(d && d.title);
  const note = String((d && d.description) || '').trim();
  const lv = String(parsed.lv || '').toLowerCase();
  const ch = String(parsed.ch || '');
  const qCountMatch = /^(\d{1,4})\s*Q\b/i.exec(note);
  return {
    id: d && d.id,
    doc: d,
    kind: 'qna-pack',
    title,
    lv,
    lvLabel: meta.lvLabel,
    ch,
    chKey: (lv && ch) ? (lv + '|' + ch) : '',
    chapterName: meta.chapterName || ch || 'General',
    topic: parsed.topic,
    topicName: meta.topicName || 'General',
    note,
    qCount: qCountMatch ? Number(qCountMatch[1]) : 0,
    order: d && Number.isFinite(Number(d.sortOrder)) ? Number(d.sortOrder) : 100,
    updatedAt: d && Number(d.updatedAt || d.uploadedAt || 0),
    sizeBytes: d && Number(d.sizeBytes || 0),
    _hay: (title + ' ' + note + ' ' + meta.topicName + ' ' + meta.chapterName + ' ' + meta.lvLabel).toLowerCase()
  };
}

function objQnaDocs(docs) {
  return (Array.isArray(docs) ? docs : []).filter(isObjQnaDoc).map(objQnaEntry);
}

/* ── Structured JSON payload inside generated study PDFs ────────────── */
function _qnaUtf8ToB64(str) {
  if (typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(String(str || ''));
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + 0x8000, bytes.length)));
    }
    return btoa(bin);
  }
  return btoa(unescape(encodeURIComponent(String(str || ''))));
}

function _qnaB64ToUtf8(b64) {
  const bin = atob(String(b64 || '').replace(/\s+/g, ''));
  if (typeof TextDecoder !== 'undefined') {
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  return decodeURIComponent(escape(bin));
}

function abhyasEncodePayload(obj) {
  return 'ABHYAS_JSON:' + _qnaUtf8ToB64(JSON.stringify(obj));
}

function abhyasExtractPayloadFromPdfBase64(b64) {
  try {
    const clean = String(b64 || '').replace(/^data:application\/pdf(?:;[^,]*)?;base64,/i, '').replace(/\s+/g, '');
    if (!clean) return { ok: false, data: null };
    const raw = atob(clean);
    const m = /ABHYAS_JSON:([A-Za-z0-9+/=]+)/.exec(raw);
    if (!m) return { ok: false, data: null };
    const data = JSON.parse(_qnaB64ToUtf8(m[1]));
    return { ok: true, data };
  } catch (e) {
    return { ok: false, data: null };
  }
}

if (typeof window !== 'undefined') {
  window.QNA_PREFIX = QNA_PREFIX;
  window.OBJ_NOTE_PREFIX = OBJ_NOTE_PREFIX;
  window.OBJ_QNA_PREFIX = OBJ_QNA_PREFIX;
  window.qnaSlug = qnaSlug;
  window.qnaChapterId = qnaChapterId;
  window.isQnaDoc = isQnaDoc;
  window.qnaParse = qnaParse;
  window.qnaMarksValue = qnaMarksValue;
  window.qnaNoteText = qnaNoteText;
  window.qnaDescription = qnaDescription;
  window.qnaGroupName = qnaGroupName;
  window.qnaDocs = qnaDocs;
  window.qnaTree = qnaTree;
  window.qnaGroups = qnaGroups;
  window.qnaSegments = qnaSegments;
  window.qnaCarryRows = qnaCarryRows;
  window.qnaPendingRows = qnaPendingRows;
  window.qnaRowWork = qnaRowWork;
  window.isObjNoteDoc = isObjNoteDoc;
  window.isObjQnaDoc = isObjQnaDoc;
  window.isAnyObjDoc = isAnyObjDoc;
  window.objNoteChapterId = objNoteChapterId;
  window.objNoteParse = objNoteParse;
  window.objNoteEntry = objNoteEntry;
  window.objNoteDocs = objNoteDocs;
  window.objQnaChapterId = objQnaChapterId;
  window.objQnaParse = objQnaParse;
  window.objQnaEntry = objQnaEntry;
  window.objQnaDocs = objQnaDocs;
  window.abhyasEncodePayload = abhyasEncodePayload;
  window.abhyasExtractPayloadFromPdfBase64 = abhyasExtractPayloadFromPdfBase64;
}
