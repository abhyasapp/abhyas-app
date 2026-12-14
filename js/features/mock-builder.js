// js/features/mock-builder.js — Custom multi-section timed mock paper builder.
// Lives in Full paper -> Objective (#view-subj-exam #fp-panel-objective) and feeds QUIZ sectioned exam mode.

(function () {
  'use strict';

  const MB_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);
  const PRESET_KEY = 'abhyas_mock_presets_v1';

  function nextId() {
    return 'sec_' + Math.random().toString(36).slice(2, 8);
  }

  function chaptersByLevel(lv) {
    if (typeof ChapterData === 'undefined') return [];
    const chs = ChapterData.chapters(lv) || {};
    return Object.keys(chs)
      .filter(ch => (typeof ChapterData.fileCount === 'function'
        ? ChapterData.fileCount(lv, ch)
        : (typeof ChapterData.chapterFileRefs === 'function' ? ChapterData.chapterFileRefs(lv, ch).length : 1)) > 0)
      .map(ch => ({ lv, ch, name: chs[ch] }));
  }

  window.MOCK_BUILDER = {
    _sections: null,
    _pool: 'all', // 'all' | 'unseen' | 'missed'
    _negMark: true,
    _title: '',
    _expanded: null,
    _activePreset: 'koshi',

    _syncAutoChapters() {
      if (!Array.isArray(this._sections)) return;
      this._sections.forEach(s => {
        if (s && Array.isArray(s._autoLevels) && !s.chapters.length) {
          const picked = [];
          s._autoLevels.forEach(lv => {
            chaptersByLevel(lv).forEach(x => picked.push(x.lv + ':' + x.ch));
          });
          if (picked.length) s.chapters = picked;
        }
      });
    },

    _buildPreset(name) {
      if (name === 'koshi') {
        const l7 = chaptersByLevel('level7');
        const gk = chaptersByLevel('gk');
        this._activePreset = 'koshi';
        this._title = 'Koshi Civil Paper I (90 L7 + 10 GK)';
        this._negMark = true;
        this._sections = [
          { id: nextId(), title: 'Level 7 — Civil Technicals', _autoLevels: ['level7'], chapters: l7.map(x => x.lv + ':' + x.ch), count: 90, mins: 81 },
          { id: nextId(), title: 'General Knowledge (GK)', _autoLevels: ['gk'], chapters: gk.map(x => x.lv + ':' + x.ch), count: 10, mins: 9 }
        ];
        this._expanded = null;
        return true;
      }
      if (name === 'sangh') {
        const gk = chaptersByLevel('gk');
        const iq = chaptersByLevel('iq');
        const l7 = chaptersByLevel('level7');
        this._activePreset = 'sangh';
        this._title = 'Sangh Paper I (GK 25 · IQ 25 · Tech 50)';
        this._negMark = true;
        this._sections = [
          { id: nextId(), title: 'Page 1 · GK', _autoLevels: ['gk'], chapters: gk.map(x => x.lv + ':' + x.ch), count: 25, mins: 22 },
          { id: nextId(), title: 'Page 2 · IQ', _autoLevels: ['iq'], chapters: iq.map(x => x.lv + ':' + x.ch), count: 25, mins: 23 },
          { id: nextId(), title: 'Page 3 · Technicals (Level 7)', _autoLevels: ['level7'], chapters: l7.map(x => x.lv + ':' + x.ch), count: 50, mins: 45 }
        ];
        this._expanded = null;
        return true;
      }
      return false;
    },

    _ensureInit() {
      if (this._sections === null) {
        this._buildPreset('koshi');
      } else {
        this._syncAutoChapters();
      }
    },

    _loadPresets() {
      try {
        const raw = JSON.parse(localStorage.getItem(PRESET_KEY) || '[]');
        return Array.isArray(raw) ? raw : [];
      } catch (e) { return []; }
    },

    _savePresets(list) {
      try { localStorage.setItem(PRESET_KEY, JSON.stringify(list.slice(0, 10))); } catch (e) { /* storage full */ }
    },

    loadTemplate(name) {
      if (this._buildPreset(name)) {
        this.render();
        return;
      }
      const saved = this._loadPresets().find(p => p.id === name);
      if (saved) {
        this._activePreset = saved.id;
        this._title = saved.title || 'Custom Mock';
        this._negMark = !!saved.negMark;
        this._pool = saved.pool || 'all';
        this._sections = (saved.sections || []).map(s => Object.assign({}, s, { id: nextId() }));
        this._expanded = null;
        this.render();
      }
    },

    savePreset() {
      this._ensureInit();
      if (!this._sections.length) {
        if (typeof toast === 'function') toast(MB_T('Add at least 1 section before saving a template.'));
        return;
      }
      const presets = this._loadPresets();
      const id = 'p_' + Date.now();
      const label = (this._title || 'Custom Mock').trim();
      presets.unshift({
        id,
        title: label,
        negMark: this._negMark,
        pool: this._pool,
        sections: this._sections.map(s => ({ title: s.title, chapters: s.chapters.slice(), count: s.count, mins: s.mins }))
      });
      this._savePresets(presets);
      if (typeof toast === 'function') toast(MB_T('Mock template saved'));
      this.render();
    },

    deletePreset(id) {
      const next = this._loadPresets().filter(p => p.id !== id);
      this._savePresets(next);
      if (this._activePreset === id) this._activePreset = '';
      this.render();
    },

    clearAll() {
      this._sections = [];
      this._title = '';
      this._activePreset = '';
      this._expanded = null;
      this.render();
    },

    addSection() {
      this._ensureInit();
      if (this._sections.length >= 6) {
        if (typeof toast === 'function') toast(MB_T('Up to 6 sections per paper.'));
        return;
      }
      const id = nextId();
      this._activePreset = '';
      this._sections.push({
        id,
        title: 'Section ' + String.fromCharCode(65 + this._sections.length),
        chapters: [],
        count: 20,
        mins: 18
      });
      this._expanded = id;
      this.render();
    },

    removeSection(id) {
      this._ensureInit();
      this._activePreset = '';
      this._sections = this._sections.filter(s => s.id !== id);
      if (this._expanded === id) this._expanded = null;
      this.render();
    },

    toggleExpand(id) {
      this._expanded = (this._expanded === id) ? null : id;
      this.render();
    },

    setField(id, field, val) {
      this._ensureInit();
      const s = this._sections.find(x => x.id === id);
      if (!s) return;
      if (field === 'title') s.title = String(val || '').slice(0, 60);
      else if (field === 'count') s.count = Math.max(5, Math.min(100, parseInt(val, 10) || 10));
      else if (field === 'mins') s.mins = Math.max(3, Math.min(180, parseInt(val, 10) || 10));
      this._updateTotals();
    },

    toggleChapter(id, key, on) {
      this._ensureInit();
      const s = this._sections.find(x => x.id === id);
      if (!s) return;
      delete s._autoLevels;
      const set = new Set(s.chapters);
      if (on) set.add(key); else set.delete(key);
      s.chapters = [...set];
      this._updateTotals();
    },

    pickGroup(id, lv) {
      this._ensureInit();
      const s = this._sections.find(x => x.id === id);
      if (!s) return;
      delete s._autoLevels;
      const items = chaptersByLevel(lv).map(x => x.lv + ':' + x.ch);
      s.chapters = items;
      this.render();
    },

    clearChapters(id) {
      this._ensureInit();
      const s = this._sections.find(x => x.id === id);
      if (!s) return;
      delete s._autoLevels;
      s.chapters = [];
      this.render();
    },

    setPaperTitle(v) { this._title = String(v || '').slice(0, 60); },
    setPool(v) { this._pool = (v === 'unseen' || v === 'missed') ? v : 'all'; this.render(); },
    setNeg(v) { this._negMark = !!v; },

    _updateTotals() {
      const el = document.getElementById('mb-summary');
      if (!el || !this._sections) return;
      const totalQ = this._sections.reduce((n, s) => n + (Number(s.count) || 0), 0);
      const totalM = this._sections.reduce((n, s) => n + (Number(s.mins) || 0), 0);
      el.textContent = MB_T('{s} sections · {q} questions · {m} min', {
        s: this._sections.length, q: totalQ, m: totalM
      });
    },

    render() {
      const host = document.getElementById('mock-builder-slot');
      if (!host) return;
      this._ensureInit();
      const presets = this._loadPresets();
      const allLvs = [['level7', 'Level 7 — Civil'], ['level5', 'Level 5 — Diploma'], ['gk', 'General Knowledge'], ['iq', 'IQ']];
      const totalQ = this._sections.reduce((n, s) => n + (Number(s.count) || 0), 0);
      const totalM = this._sections.reduce((n, s) => n + (Number(s.mins) || 0), 0);

      const secHtml = this._sections.length
        ? this._sections.map((s, idx) => {
          const open = this._expanded === s.id;
          const chPickHtml = !open ? '' : allLvs.map(([lv, lvLbl]) => {
            const list = chaptersByLevel(lv);
            if (!list.length) return '';
            const set = new Set(s.chapters);
            return '<div class="mb-lv-group">' +
              '<div class="mb-lv-hd"><span>' + esc(lvLbl) + '</span>' +
                '<button type="button" class="btn btn-sm btn-quiet" data-on-click="MOCK_BUILDER.pickGroup(\'' + s.id + '\',\'' + lv + '\')">' + esc(MB_T('Select level')) + '</button>' +
              '</div>' +
              '<div class="mb-ch-chips">' +
                list.map(c => {
                  const key = c.lv + ':' + c.ch;
                  const chk = set.has(key);
                  return '<label class="mb-ch-opt' + (chk ? ' is-on' : '') + '">' +
                    '<input type="checkbox" ' + (chk ? 'checked ' : '') + 'data-on-change="MOCK_BUILDER.toggleChapter(\'' + s.id + '\',\'' + escAttrJs(key) + '\',this.checked)">' +
                    '<span>' + esc(c.name) + '</span></label>';
                }).join('') +
              '</div></div>';
          }).join('');

          return '<div class="mb-sec-card">' +
            '<div class="mb-sec-hd">' +
              '<span class="mb-sec-num mono">' + (idx + 1) + '</span>' +
              '<input type="text" class="input mb-sec-title" value="' + esc(s.title) + '" aria-label="Section title" data-on-input="MOCK_BUILDER.setField(\'' + s.id + '\',\'title\',this.value)">' +
              '<label class="mb-num-lbl"><span>Q</span><input type="number" class="input mb-num" min="5" max="100" value="' + s.count + '" aria-label="Questions in section" data-on-change="MOCK_BUILDER.setField(\'' + s.id + '\',\'count\',this.value)"></label>' +
              '<label class="mb-num-lbl"><span>Min</span><input type="number" class="input mb-num" min="3" max="180" value="' + s.mins + '" aria-label="Minutes for section" data-on-change="MOCK_BUILDER.setField(\'' + s.id + '\',\'mins\',this.value)"></label>' +
              '<button type="button" class="btn btn-sm btn-quiet" data-on-click="MOCK_BUILDER.toggleExpand(\'' + s.id + '\')" aria-expanded="' + open + '">' +
                '<i class="ph ' + (open ? 'ph-caret-up' : 'ph-sliders-horizontal') + '"></i> ' + s.chapters.length + ' ' + esc(MB_T('ch')) +
              '</button>' +
              '<button type="button" class="ib" data-on-click="MOCK_BUILDER.removeSection(\'' + s.id + '\')" aria-label="' + esc(MB_T('Remove section')) + '"><i class="ph ph-trash"></i></button>' +
            '</div>' +
            (open ? '<div class="mb-sec-body">' +
              '<div class="mb-sec-tools"><span class="t-cap">' + esc(MB_T('Pick chapters included in this section:')) + '</span>' +
                '<button type="button" class="btn btn-sm btn-quiet" data-on-click="MOCK_BUILDER.clearChapters(\'' + s.id + '\')">' + esc(MB_T('Clear')) + '</button></div>' +
              chPickHtml + '</div>' : '') +
          '</div>';
        }).join('')
        : '<div class="mb-empty">' +
            '<p class="mb-empty-t">' + esc(MB_T('Your objective mock paper starts blank')) + '</p>' +
            '<p class="t-foot">' + esc(MB_T('Add sections below to choose chapters, question counts and timers, or pick Koshi (Default) or Sangh above.')) + '</p>' +
          '</div>';

      const koshiOn = this._activePreset === 'koshi';
      const sanghOn = this._activePreset === 'sangh';
      const presetButtons =
        '<button type="button" id="mb-preset-koshi" class="btn btn-sm ' + (koshiOn ? 'btn-solid' : 'btn-quiet') + '" data-on-click="MOCK_BUILDER.loadTemplate(\'koshi\')">' + esc(MB_T('Koshi (Default · 90 L7 + 10 GK)')) + '</button>' +
        '<button type="button" id="mb-preset-sangh" class="btn btn-sm ' + (sanghOn ? 'btn-solid' : 'btn-quiet') + '" data-on-click="MOCK_BUILDER.loadTemplate(\'sangh\')">' + esc(MB_T('Sangh (Daily 3-page · 25 GK + 25 IQ + 50 Tech)')) + '</button>' +
        presets.map(p =>
          '<span class="mb-preset-chip">' +
            '<button type="button" class="btn btn-sm ' + (this._activePreset === p.id ? 'btn-solid' : 'btn-quiet') + '" data-on-click="MOCK_BUILDER.loadTemplate(\'' + escAttrJs(p.id) + '\')">' + esc(p.title) + '</button>' +
            '<button type="button" class="ib" data-on-click="MOCK_BUILDER.deletePreset(\'' + escAttrJs(p.id) + '\')" aria-label="Delete saved template"><i class="ph ph-x"></i></button>' +
          '</span>'
        ).join('');

      host.innerHTML =
        '<div class="card mb-card" id="mock-builder-card">' +
          '<div class="card-hd">' +
            '<h3><i class="ph ph-exam"></i> ' + esc(MB_T('Custom objective mock builder')) + '</h3>' +
            '<span class="t-cap mono" id="mb-summary">' + MB_T('{s} sections · {q} questions · {m} min', { s: this._sections.length, q: totalQ, m: totalM }) + '</span>' +
          '</div>' +
          '<p class="t-foot mb3">' + esc(sanghOn
            ? MB_T('Uses the 3-page Daily Question layout (Page 1 GK · Page 2 IQ · Page 3 Technicals) with free switching between pages on one shared timer.')
            : MB_T('Build an objective MCQ paper with sequential section timers. When one section clock hits zero, the paper locks that section and moves to the next.')) + '</p>' +
          '<div class="bg mb3 mb-presets">' + presetButtons + '</div>' +
          '<div class="fld-row mb3">' +
            '<div class="sf u-mb-0"><label for="mb-title-inp">' + esc(MB_T('Paper title')) + '</label>' +
              '<input type="text" class="input" id="mb-title-inp" value="' + esc(this._title) + '" placeholder="' + esc(MB_T('e.g. Loksewa Civil Paper I')) + '" data-on-input="MOCK_BUILDER.setPaperTitle(this.value)"></div>' +
            '<div class="sf u-mb-0"><label for="mb-pool-sel">' + esc(MB_T('Question pool')) + '</label>' +
              '<select class="select" id="mb-pool-sel" data-on-change="MOCK_BUILDER.setPool(this.value)">' +
                '<option value="all"' + (this._pool === 'all' ? ' selected' : '') + '>' + esc(MB_T('All available questions')) + '</option>' +
                '<option value="unseen"' + (this._pool === 'unseen' ? ' selected' : '') + '>' + esc(MB_T('Prioritize unseen questions')) + '</option>' +
                '<option value="missed"' + (this._pool === 'missed' ? ' selected' : '') + '>' + esc(MB_T('Prioritize previously missed')) + '</option>' +
              '</select></div>' +
          '</div>' +
          '<div class="mb-sections stack2 mb3">' + secHtml + '</div>' +
          '<div class="bg mb3">' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="MOCK_BUILDER.addSection()"><i class="ph ph-plus"></i> ' + esc(MB_T('Add section')) + '</button>' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="MOCK_BUILDER.savePreset()"' + (this._sections.length ? '' : ' disabled') + '><i class="ph ph-floppy-disk"></i> ' + esc(MB_T('Save template')) + '</button>' +
            (this._sections.length ? '<button type="button" class="btn btn-sm btn-quiet" data-on-click="MOCK_BUILDER.clearAll()"><i class="ph ph-eraser"></i> ' + esc(MB_T('Clear paper')) + '</button>' : '') +
          '</div>' +
          '<label class="u-toggle-row-sm mb3" for="mb-neg-toggle">' +
            '<span class="t-callout u-flex-1">' + esc(MB_T('Apply Loksewa negative marking (+1 correct, −0.20 wrong)')) + '</span>' +
            '<input type="checkbox" id="mb-neg-toggle"' + (this._negMark ? ' checked' : '') + ' data-on-change="MOCK_BUILDER.setNeg(this.checked)">' +
          '</label>' +
          '<button type="button" class="btn btn-solid btn-lg btn-blk" data-on-click="MOCK_BUILDER.start()"' + (this._sections.length ? '' : ' disabled') + '><i class="ph ph-timer"></i> ' + esc(MB_T('Start timed mock paper')) + '</button>' +
        '</div>';
    },

    async start() {
      this._ensureInit();
      if (!this._sections.length) {
        if (typeof toast === 'function') toast(MB_T('Add at least 1 section before starting.'));
        return;
      }
      const empty = this._sections.find(s => !s.chapters.length);
      if (empty) {
        if (typeof toast === 'function') toast(MB_T('Pick at least 1 chapter for {name}.', { name: empty.title }));
        return;
      }

      const refSet = new Map();
      this._sections.forEach(s => {
        s.chapters.forEach(key => {
          const [lv, ch] = key.split(':');
          ChapterData.chapterFileRefs(lv, ch).forEach(ref => refSet.set(ref.fid, ref));
        });
      });
      const refs = [...refSet.values()];
      if (!refs.length) {
        if (typeof toast === 'function') toast(MB_T('No question files found for selected chapters.'));
        return;
      }

      QUIZ._showLoader(MB_T('Building sectioned mock paper…'));
      const byFid = {};
      let i = 0;
      const worker = async () => {
        while (i < refs.length) {
          const ref = refs[i++];
          try { byFid[ref.fid] = normQ(await QUIZ._fetch(ref.fid, ref.key), ref.fid); }
          catch (e) { byFid[ref.fid] = []; }
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, refs.length) }, worker));
      QUIZ._hideLoader();

      const usedUids = new Set();
      const wKeys = typeof weakKeys === 'function' ? weakKeys(S.wr) : null;
      const allQs = [];
      const builtSections = [];

      for (const sec of this._sections) {
        const secPool = [];
        sec.chapters.forEach(key => {
          const [lv, ch] = key.split(':');
          ChapterData.chapterFileRefs(lv, ch).forEach(ref => {
            const list = byFid[ref.fid] || [];
            const cov = S.cov && S.cov[ref.fid];
            const p = (cov && cov.p) ? String(cov.p) : '';
            list.forEach((q, idx) => {
              if (!q || !q.uid || usedUids.has(q.uid)) return;
              const isUnseen = !(idx < p.length && p[idx] !== '0');
              const isMissed = wKeys && typeof isWeakQuestion === 'function' ? isWeakQuestion(q, wKeys) : false;
              secPool.push({ q, isUnseen, isMissed });
            });
          });
        });

        let ordered;
        if (this._pool === 'unseen') {
          ordered = shuf(secPool.filter(x => x.isUnseen)).concat(shuf(secPool.filter(x => !x.isUnseen)));
        } else if (this._pool === 'missed') {
          ordered = shuf(secPool.filter(x => x.isMissed)).concat(shuf(secPool.filter(x => !x.isMissed)));
        } else {
          ordered = shuf(secPool);
        }

        const picked = ordered.slice(0, sec.count).map(x => {
          usedUids.add(x.q.uid);
          return x.q;
        });

        if (!picked.length) continue;
        builtSections.push({
          id: sec.id,
          title: sec.title,
          start: allQs.length,
          count: picked.length,
          mins: sec.mins,
          spentSec: 0,
          completed: false
        });
        allQs.push(...picked);
      }

      if (!allQs.length) {
        if (typeof toast === 'function') toast(MB_T('Could not load questions. Download chapters first if offline.'));
        return;
      }

      if (typeof ACCESS_GATE !== 'undefined' && ACCESS_GATE.isTrial()) {
        const cap = Math.min(ACCESS_GATE.FULL_PAPER_Q_CAP, ACCESS_GATE.remainingMcq());
        if (cap <= 0) {
          ACCESS_GATE.promptUpgrade('Your daily trial MCQ quota is finished. Upgrade for unlimited mock papers.');
          return;
        }
        if (allQs.length > cap) {
          allQs.length = cap;
          if (builtSections.length) builtSections.length = 1;
          if (builtSections[0]) builtSections[0].count = allQs.length;
          if (typeof toast === 'function') toast(MB_T('Trial limit: capped at {n} questions.', { n: cap }), 3500);
        }
      }

      const isSangh = this._activePreset === 'sangh';
      const totalMins = this._sections.reduce((n, s) => n + (Number(s.mins) || 0), 0);
      const scope = {
        sessionKind: 'drill',
        loksewaMock: this._negMark,
        pageMode: isSangh ? 'free' : undefined,
        timeLimitSec: isSangh ? Math.max(60, Math.round(totalMins * 60)) : undefined,
        sections: builtSections
      };
      QUIZ._doStart(allQs, 'exam', this._title || 'Custom Mock Paper', false, scope);
    }
  };

  try {
    if (window.ChapterDataReady && typeof window.ChapterDataReady.then === 'function') {
      window.ChapterDataReady.then(() => {
        if (!window.MOCK_BUILDER || !Array.isArray(window.MOCK_BUILDER._sections)) return;
        window.MOCK_BUILDER._syncAutoChapters();
        if (document.getElementById('mock-builder-card')) window.MOCK_BUILDER.render();
      }).catch(() => {});
    }
  } catch (e) { /* optional */ }
})();
