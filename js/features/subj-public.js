// js/features/subj-public.js — the SUBJ hub every handler talks to.
// MUST load AFTER: subj-bank.js (BANK, _allQuestions, loadBank),
// subj-qotd.js (_restoreQotd, _qotdPhase, _startQotdTick),
// subj-exam.js (_restoreExam, _startExamTick),
// subj-list.js (_renderList).

function _emptyCard(icon, title, subtitle, action){
  return `<div class="card" style="text-align:center;padding:1.6rem 1rem">
    <div class="empty-i" style="opacity:.6"><i class="ph ${icon}" style="font-size:2rem"></i></div>
    <p style="font-weight:600;color:var(--t2);margin-top:.5rem">${esc(title)}</p>
    ${subtitle ? `<p style="font-size:.72rem;color:var(--t3);margin-top:.2rem;line-height:1.55;max-width:38ch;margin-left:auto;margin-right:auto">${esc(subtitle)}</p>` : ''}
    ${action || ''}
  </div>`;
}
const _retryBtn = '<button class="btn btn-a" style="margin-top:.9rem" data-on-click="SUBJ.refreshBank()"><i class="ph ph-arrow-clockwise"></i> Try again</button>';

function _chapterNameOf(chapterId){
  const c = (window.SUBJECTIVE_CHAPTERS || []).find(x => x.id === chapterId);
  return c ? `${c.icon || ''} ${c.name}`.trim() : (chapterId || 'Subjective');
}
function _hasBank() { return BANK.loaded && _allQuestions().length > 0; }

function _refreshBadge() {
  const b = document.getElementById('subj-qotd-badge');
  if (!b) return;
  const fresh = _hasBank() &&
    (!QOTD || QOTD.date !== _todayKey() || (!QOTD.submitted && _qotdPhase() === 'expired'));
  b.hidden = !fresh;
  b.style.display = fresh ? '' : 'none';
}

const SUBJ = {
  async init() {
    await loadBank();
    _restoreQotd();
    _restoreExam();
    _renderQotd();
    _renderExam();
    _renderList();
    _refreshBadge();
    if (QOTD && !QOTD.submitted && _qotdPhase() !== 'expired') _startQotdTick();
    if (EXAM && !EXAM.submitted && EXAM.deadlineAt > Date.now()) _startExamTick();
    if (typeof window.SB_HINTS !== 'undefined') window.SB_HINTS.refresh();
  },
  ready() { return BANK.loaded; },
  async refreshBank() {
    toast('Reloading the question bank…');
    await loadBank(true);
    _renderQotd();
    _renderExam();
    _renderList();
    _refreshBadge();
    if (typeof window.SB_HINTS !== 'undefined') window.SB_HINTS.refresh();
    toast('🔄 Question bank refreshed');
  },

  _qotdPublicState,
  _hasBank,

  _qotdBegin,
  _qotdFile,
  _qotdClearFile,
  _qotdSubmit,

  _toggleRubric(kind, key, inputEl) {
    const state = kind === 'exam' ? EXAM : QOTD;
    if (!state) return;
    if (!state.rubric || typeof state.rubric !== 'object') state.rubric = {};
    state.rubric[key] = !!(inputEl && inputEl.checked);
    if (kind === 'exam' && typeof _persistExam === 'function') _persistExam();
    else if (typeof _persistQotd === 'function') _persistQotd();
    if (inputEl && inputEl.closest) {
      const row = inputEl.closest('.rubric-row');
      if (row) row.classList.toggle('checked', !!inputEl.checked);
    }
    const items = (typeof SUBJ_RUBRIC_ITEMS !== 'undefined') ? SUBJ_RUBRIC_ITEMS : [];
    const total = items.length || 4;
    const count = items.filter(it => !!state.rubric[it.key]).length;
    const badge = document.getElementById('subj-rubric-score-' + kind);
    if (badge) {
      badge.textContent = count + '/' + total;
      badge.classList.toggle('done', count === total);
    }
  },

  _examGenerate,
  _examPrint() {
    if (!EXAM) { toast('Generate a paper first.'); return; }
    if (typeof PRINT_Q === 'undefined' || typeof PRINT_Q.examSheet !== 'function') {
      toast('Printing is not available right now.');
      return;
    }
    const box = document.getElementById('exam-print-instr');
    PRINT_Q.examSheet(EXAM, { instructions: !box || box.checked });
  },
  _examFile,
  _examClearFile,
  _examSubmit,
  _examReset,

  _renderQotd,
  _renderExam,
  _renderList,

  _buildCustomExam,

  customExamCooldownRemainingMs: _customExamCooldownRemainingMs,
  customExamIsLocked: _customExamIsLocked,
  customExamCooldownLabel() {
    const ms = _customExamCooldownRemainingMs();
    return ms > 0 ? _fmtCooldown(ms) : '';
  },

  _listFilter: { query: '', group: '', chapter: '', year: '', status: '', marks: '' },
  _filterList(query) {
    if (typeof query === 'string') this._listFilter.query = query.toLowerCase();
    const grp = document.getElementById('subj-list-group');
    if (grp) this._listFilter.group = grp.value;
    const sel = document.getElementById('subj-list-chapter');
    if (sel) this._listFilter.chapter = sel.value;
    const year = document.getElementById('subj-list-year');
    if (year) this._listFilter.year = year.value;
    const status = document.getElementById('subj-list-status');
    if (status) this._listFilter.status = status.value;
    const marks = document.getElementById('subj-list-marks');
    if (marks) this._listFilter.marks = marks.value;
    _renderList();
  },

  _clearListFilters() {
    this._listFilter = { query: '', group: '', chapter: '', year: '', status: '', marks: '' };
    ['subj-list-search', 'subj-list-group', 'subj-list-chapter', 'subj-list-year', 'subj-list-status', 'subj-list-marks'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    _renderList();
  },

  _refreshBadge
};

window.SUBJ = SUBJ;