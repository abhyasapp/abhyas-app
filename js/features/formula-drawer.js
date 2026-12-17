// js/features/formula-drawer.js — Slide-Over Study Reference Drawer:
// Formulas + matched Chapter PDFs (Notes & Worked Q&A) + Personal Question Note.
// Uses KaTeX renderMath() offline bundle, STUDYDOCS/QNA, and QNOTE.

(function () {
  'use strict';

  const FORMULAS_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);
  const PIN_KEY = 'abhyas_pinned_formulas';
  const CUSTOM_KEY = 'abhyas_custom_formulas';

  const BANK = [
    { id: 'som-bend', cat: 'Structures', title: 'Flexural (Bending) Stress', tex: '\\sigma = \\frac{M y}{I}', note: 'y = distance from neutral axis; Z = I / y_max' },
    { id: 'som-shear', cat: 'Structures', title: 'Beam Shear Stress', tex: '\\tau = \\frac{V Q}{I b}', note: 'Rectangular max tau = 1.5 * tau_avg; Circular max = (4/3) * tau_avg' },
    { id: 'som-euler', cat: 'Structures', title: 'Euler Buckling Load', tex: 'P_{cr} = \\frac{\\pi^2 E I}{L_e^2}', note: 'Pinned-pinned: L; Fixed-free: 2L; Fixed-fixed: L/2; Fixed-pinned: L/sqrt(2)' },
    { id: 'som-torsion', cat: 'Structures', title: 'Torsion Formula', tex: '\\frac{T}{J} = \\frac{\\tau}{r} = \\frac{G \\theta}{L}', note: 'Polar moment J = pi d^4 / 32 for solid circular shaft' },
    { id: 'som-ssb', cat: 'Structures', title: 'Simply Supported UDL', tex: 'M_{\\max} = \\frac{wL^2}{8},\\quad \\delta_{\\max} = \\frac{5wL^4}{384EI}', note: 'Point load W at midspan: M = WL/4, delta = WL^3 / (48EI)' },
    { id: 'som-cant', cat: 'Structures', title: 'Cantilever UDL Tip Deflection', tex: 'M_{\\max} = \\frac{wL^2}{2},\\quad \\delta_{\\max} = \\frac{wL^4}{8EI}', note: 'Tip point load P: M = PL, delta = PL^3 / (3EI)' },
    { id: 'som-dsi', cat: 'Structures', title: '2D Truss Indeterminacy', tex: 'D_s = (m + r) - 2j', note: 'For 3D space truss: D_s = (m + r) - 3j' },

    { id: 'rcc-fcr', cat: 'RCC', title: 'Flexural Tensile Strength (IS 456)', tex: 'f_{cr} = 0.7\\sqrt{f_{ck}}', note: 'Modulus of elasticity E_c = 5000 sqrt(f_ck) MPa' },
    { id: 'rcc-xu', cat: 'RCC', title: 'Limiting Neutral Axis Depth', tex: '\\frac{x_{u,\\max}}{d} = 0.53\\ (\\text{Fe250}),\\ 0.48\\ (\\text{Fe415}),\\ 0.46\\ (\\text{Fe500})', note: 'Under-reinforced: x_u < x_u,max (ductile tension failure)' },
    { id: 'rcc-mu', cat: 'RCC', title: 'Limiting Moment (Singly Reinforced)', tex: 'M_{u,\\lim} = 0.36 f_{ck} b x_{u,\\max}(d - 0.42 x_{u,\\max})', note: 'Fe415: M_u,lim = 0.138 f_ck b d^2; Fe500: 0.133 f_ck b d^2' },
    { id: 'rcc-shear', cat: 'RCC', title: 'Minimum Shear Stirrups', tex: '\\frac{A_{sv}}{b s_v} \\ge \\frac{0.4}{0.87 f_y}', note: 'Max spacing <= 0.75d or 300 mm for vertical stirrups' },
    { id: 'rcc-ld', cat: 'RCC', title: 'Development Length', tex: 'L_d = \\frac{\\phi \\sigma_s}{4 \\tau_{bd}}', note: 'Increase tau_bd by 60% for deformed bars, and 25% more in compression' },

    { id: 'geo-phase', cat: 'Geotech', title: 'Fundamental Phase Relation', tex: 'e S_r = w G_s', note: 'Saturated soil: S_r = 1; Dry soil: S_r = 0' },
    { id: 'geo-por', cat: 'Geotech', title: 'Porosity & Void Ratio', tex: 'n = \\frac{e}{1 + e},\\quad e = \\frac{n}{1 - n}', note: 'Dry unit weight gamma_d = (G_s gamma_w) / (1 + e)' },
    { id: 'geo-eff', cat: 'Geotech', title: 'Effective Stress Principle', tex: '\\sigma\' = \\sigma - u', note: 'u = pore water pressure (gamma_w * h_w)' },
    { id: 'geo-darcy', cat: 'Geotech', title: 'Darcy Seepage Velocity', tex: 'q = k i A,\\quad v_s = \\frac{v}{n}', note: 'Seepage velocity v_s > discharge velocity v' },
    { id: 'geo-terz', cat: 'Geotech', title: 'Terzaghi Bearing Capacity (Strip)', tex: 'q_u = c N_c + \\gamma D_f N_q + 0.5 \\gamma B N_\\gamma', note: 'For pure clay (phi=0): N_c = 5.7, N_q = 1.0, N_gamma = 0' },
    { id: 'geo-tv', cat: 'Geotech', title: 'Consolidation Time Factor', tex: 'T_v = \\frac{c_v t}{d^2}', note: 'U <= 60%: T_v = (pi/4)(U^2); Double drainage d = H/2' },

    { id: 'hyd-man', cat: 'Hydraulics', title: 'Manning Open-Channel Velocity', tex: 'V = \\frac{1}{n} R^{2/3} S^{1/2}', note: 'Hydraulic radius R = A / P (wetted perimeter)' },
    { id: 'hyd-dw', cat: 'Hydraulics', title: 'Darcy-Weisbach Pipe Head Loss', tex: 'h_f = \\frac{4 f L V^2}{2 g D}', note: 'Note coefficient of friction f vs friction factor f_D = 4f' },
    { id: 'hyd-yc', cat: 'Hydraulics', title: 'Critical Depth (Rectangular)', tex: 'y_c = \\left(\\frac{q^2}{g}\\right)^{1/3},\\quad E_{\\min} = 1.5 y_c', note: 'Froude number Fr = V / sqrt(g D) = 1 at critical flow' },
    { id: 'hyd-duty', cat: 'Hydraulics', title: 'Irrigation Duty & Delta', tex: '\\Delta = \\frac{8.64 B}{D}', note: 'Delta in meters, Base period B in days, Duty D in ha/cumec' },

    { id: 'sur-curv', cat: 'Surveying & Hwy', title: 'Combined Curvature & Refraction', tex: 'C = -0.0673 d^2\\ (\\text{m})', note: 'd in km; curvature = -0.0785 d^2, refraction = +0.0112 d^2' },
    { id: 'sur-tach', cat: 'Surveying & Hwy', title: 'Stadia Horizontal Distance', tex: 'D = K s + C', note: 'Anallactic lens: K = 100, additive constant C = 0' },
    { id: 'hwy-ssd', cat: 'Surveying & Hwy', title: 'Stopping Sight Distance (SSD)', tex: 'SSD = 0.278 V t + \\frac{V^2}{254 f}', note: 'V in km/h, t = 2.5s reaction, longitudinal f ~ 0.35-0.40' },
    { id: 'hwy-sup', cat: 'Surveying & Hwy', title: 'Highway Super-elevation', tex: 'e + f = \\frac{V^2}{127 R}', note: 'Design check at 0.75 V: e = V^2 / (225 R), max e = 0.07 plain, 0.10 hill' },

    { id: 'est-sim', cat: 'Estimating & Units', title: 'Simpson 1/3 Volume Formula', tex: 'V = \\frac{d}{3}\\left[A_1 + A_n + 4\\sum A_{\\text{even}} + 2\\sum A_{\\text{odd}}\\right]', note: 'Requires odd number of ordinates (even number of intervals)' },
    { id: 'est-nep', cat: 'Estimating & Units', title: 'Nepal Land & Concrete Units', tex: '1\\ \\text{Ropani} = 508.74\\ \\text{m}^2 = 16\\ \\text{Aana}', note: '1 Bigha = 6772.63 m^2 = 20 Kattha; 1 bag cement = 50 kg = 0.0347 m^3' }
  ];

  const CAT_HINTS = [
    { cat: 'Structures', re: /\b(beam|bending|flexur|shear|torsion|buckl|euler|truss|indetermin|moment|deflection|som|structur)\b/i },
    { cat: 'RCC', re: /\b(rcc|concrete|is\s*456|stirrup|bar|rebar|slab|column|footing|fck|fe\s*415|fe\s*500|development length)\b/i },
    { cat: 'Geotech', re: /\b(soil|geotech|void|porosity|bearing|terzaghi|darcy|consolidat|permeab|compaction|proctor|clay|sand|foundation)\b/i },
    { cat: 'Hydraulics', re: /\b(fluid|hydraul|manning|weir|pipe|reynolds|froude|open channel|critical depth|duty|delta|irrigation|pump|head loss)\b/i },
    { cat: 'Surveying & Hwy', re: /\b(survey|level|theodolite|tach|bearing|contour|curvature|refraction|highway|road|sight distance|ssd|superelevation|bitumen|cbr|pavement)\b/i },
    { cat: 'Estimating & Units', re: /\b(estimat|quantity|simpson|trapezoid|ropani|bigha|aana|kattha|valuation|rate|tender|boq|cement)\b/i }
  ];

  function loadPins() {
    try {
      const raw = JSON.parse(localStorage.getItem(PIN_KEY) || '[]');
      return Array.isArray(raw) ? new Set(raw) : new Set();
    } catch (e) {
      return new Set();
    }
  }

  function savePins(set) {
    try { localStorage.setItem(PIN_KEY, JSON.stringify([...set])); } catch (e) { /* storage full */ }
  }

  function contextTokens(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]+/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 3 && !['the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'which', 'when', 'where', 'into', 'are', 'was', 'question', 'study', 'practice', 'level'].includes(w));
  }

  function loadCustom() {
    try {
      const raw = JSON.parse(localStorage.getItem(CUSTOM_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(x => x && x.id && x.title) : [];
    } catch (e) {
      return [];
    }
  }

  function saveCustom(list) {
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(Array.isArray(list) ? list : [])); } catch (e) { /* storage full */ }
  }

  window.FORMULAS = {
    _tab: 'formulas',
    _cat: 'All',
    _q: '',
    _pdfQ: '',
    _allQ: '',
    _pins: loadPins(),
    _composerOpen: false,
    _lastSearchObj: [],
    _box: null,
    _targetQ: null,
    _targetResIdx: -1,
    _docsBusy: false,
    _searchBusy: false,

    _loadCustom() {
      return loadCustom();
    },

    _saveCustom(list) {
      saveCustom(list);
    },

    allFormulas() {
      const custom = loadCustom().map(c => Object.assign({}, c, { custom: true }));
      return custom.concat(BANK);
    },

    _ensureBox() {
      if (this._box) return this._box;
      const el = document.createElement('div');
      el.id = 'formula-drawer-bg';
      el.className = 'fd-bg';
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-labelledby', 'fd-title');
      el.hidden = true;
      el.innerHTML =
        '<div class="fd-sheet" data-on-click="event.stopPropagation()">' +
          '<div class="fd-hd">' +
            '<div class="fd-title-wrap"><i class="ph ph-book-open-text" aria-hidden="true"></i><div><h3 id="fd-title">' + esc(FORMULAS_T('Study reference')) + '</h3><div class="fd-ctx" id="fd-ctx" hidden></div></div></div>' +
            '<button type="button" class="mcl" data-on-click="FORMULAS.close()" aria-label="' + esc(FORMULAS_T('Close reference drawer')) + '"><i class="ph ph-x"></i></button>' +
          '</div>' +
          '<div class="tabbar fd-tabs" id="fd-tabs" role="tablist" aria-label="' + esc(FORMULAS_T('Reference sections')) + '">' +
            '<button type="button" class="active" data-tab="formulas" role="tab" aria-selected="true" data-on-click="FORMULAS.setTab(\'formulas\')">' + esc(FORMULAS_T('Formulas')) + '</button>' +
            '<button type="button" data-tab="search" role="tab" aria-selected="false" data-on-click="FORMULAS.setTab(\'search\')">' + esc(FORMULAS_T('Search all')) + '</button>' +
            '<button type="button" data-tab="objqna" role="tab" aria-selected="false" data-on-click="FORMULAS.setTab(\'objqna\')">' + esc(FORMULAS_T('Obj. Q&A')) + '</button>' +
            '<button type="button" data-tab="pdfs" role="tab" aria-selected="false" data-on-click="FORMULAS.setTab(\'pdfs\')">' + esc(FORMULAS_T('Chapter PDFs')) + '</button>' +
            '<button type="button" data-tab="note" role="tab" aria-selected="false" data-on-click="FORMULAS.setTab(\'note\')">' + esc(FORMULAS_T('My Note')) + '</button>' +
          '</div>' +
          '<div class="fd-controls" id="fd-controls-formulas">' +
            '<div class="fd-search-row">' +
              '<input type="search" class="input" id="fd-search" placeholder="' + esc(FORMULAS_T('Search formula, code or symbol')) + '" aria-label="' + esc(FORMULAS_T('Search formulas')) + '" data-on-input="FORMULAS.setQuery(this.value)">' +
              '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openCustomComposer()" title="' + esc(FORMULAS_T('Add custom formula')) + '"><i class="ph ph-plus"></i> ' + esc(FORMULAS_T('Add')) + '</button>' +
              '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openCheatSheet()" title="' + esc(FORMULAS_T('Pinned & custom cheat-sheet')) + '"><i class="ph ph-note-pencil"></i> ' + esc(FORMULAS_T('Cheat-sheet')) + '</button>' +
            '</div>' +
            '<div class="chg-tabs fd-cats" id="fd-cats" role="group" aria-label="' + esc(FORMULAS_T('Formula categories')) + '"></div>' +
          '</div>' +
          '<div class="fd-controls" id="fd-controls-search" hidden>' +
            '<input type="search" class="input" id="fd-all-search" placeholder="' + esc(FORMULAS_T('Search formulas, Obj. Q&As, Subj. Q&As, PDFs')) + '" aria-label="' + esc(FORMULAS_T('Search all study libraries')) + '" data-on-input="FORMULAS.setAllQuery(this.value)">' +
          '</div>' +
          '<div class="fd-controls" id="fd-controls-pdfs" hidden>' +
            '<input type="search" class="input" id="fd-pdf-search" placeholder="' + esc(FORMULAS_T('Filter chapter notes or worked Q&A PDFs')) + '" aria-label="' + esc(FORMULAS_T('Filter reference PDFs')) + '" data-on-input="FORMULAS.setPdfQuery(this.value)">' +
          '</div>' +
          '<div class="fd-list" id="fd-list"></div>' +
        '</div>';
      el.addEventListener('click', (e) => {
        if (e.target === el) this.close();
      });
      document.body.appendChild(el);
      this._box = el;
      return el;
    },

    _isResultsShown() {
      const r = document.getElementById('res-wrap');
      return !!(r && r.style.display !== 'none');
    },

    _activeQuestion() {
      if (this._targetQ) return this._targetQ;
      try {
        if (typeof S !== 'undefined' && S.quiz && Array.isArray(S.quiz.qs)) {
          return S.quiz.qs[S.quiz.idx] || null;
        }
      } catch (e) { /* noop */ }
      return null;
    },

    _activeChapterLabel() {
      const q = this._activeQuestion();
      try {
        if (typeof QUIZ !== 'undefined' && QUIZ._chapterInfo && q) {
          const info = QUIZ._chapterInfo(q);
          if (info && info.label && info.label !== 'Study') return info.label;
        }
      } catch (e) { /* noop */ }
      try {
        if (typeof S !== 'undefined' && S.quiz && S.quiz.ch) return String(S.quiz.ch);
      } catch (e) { /* noop */ }
      return '';
    },

    _suggestedCat() {
      const q = this._activeQuestion();
      const text = [this._activeChapterLabel(), q && q.q, q && q.explanation].filter(Boolean).join(' ');
      if (!text) return '';
      const hit = CAT_HINTS.find(h => h.re.test(text));
      return hit ? hit.cat : '';
    },

    open(tab, opts) {
      if (!this._isResultsShown() && typeof S !== 'undefined' && S.quiz && S.quiz.active && S.quiz.mode === 'exam') {
        if (typeof toast === 'function') toast(FORMULAS_T('Formula drawer is closed during a timed test.'));
        return;
      }
      const o = opts || {};
      this._targetQ = o.q || null;
      this._targetResIdx = typeof o.resIdx === 'number' ? o.resIdx : -1;
      if (tab && (tab === 'formulas' || tab === 'search' || tab === 'objqna' || tab === 'pdfs' || tab === 'note')) this._tab = tab;
      else if (!o.keepTab) this._tab = 'formulas';

      const sug = this._suggestedCat();
      if (!o.keepCat && this._cat === 'All' && sug) this._suggested = sug;
      else this._suggested = sug;

      const box = this._ensureBox();
      box.hidden = false;
      requestAnimationFrame(() => box.classList.add('show'));
      this.render();
      if (typeof DIALOG !== 'undefined') DIALOG.open(box, { onEscape: () => FORMULAS.close() });
      const inpId = this._tab === 'pdfs' ? 'fd-pdf-search' : (this._tab === 'search' ? 'fd-all-search' : 'fd-search');
      const inp = document.getElementById(inpId);
      if (inp && this._tab !== 'note' && this._tab !== 'objqna') setTimeout(() => inp.focus(), 60);
    },

    matchForQuestion(q, chLabel) {
      if (!q) return null;
      const text = [chLabel, q.q, q.explanation].filter(Boolean).join(' ');
      if (!text) return null;
      const hit = CAT_HINTS.find(h => h.re.test(text));
      if (hit) {
        const count = this.allFormulas().filter(f => f.cat === hit.cat).length;
        return { cat: hit.cat, count };
      }
      return null;
    },

    openForCategory(cat, opts) {
      this._cat = cat || 'All';
      this.open('formulas', Object.assign({ keepCat: true }, opts || {}));
    },

    openForResult(i, tab) {
      const q = (typeof S !== 'undefined' && S.quiz && Array.isArray(S.quiz.qs)) ? S.quiz.qs[i] : null;
      this.open(tab || 'formulas', { q: q, resIdx: i, keepTab: !!tab });
    },

    close() {
      if (!this._box || this._box.hidden) return;
      this._box.classList.remove('show');
      this._box.hidden = true;
      /* Keep question-card notes in sync after edits inside the drawer. */
      try {
        if (typeof QNOTE !== 'undefined') {
          const q = this._activeQuestion();
          if (this._targetResIdx >= 0 && q) QNOTE.render('res-note-' + this._targetResIdx, q);
          else if (typeof S !== 'undefined' && S.quiz && S.quiz.active && q) QNOTE.render('fc-note', q);
        }
      } catch (e) { window.warnCaught && window.warnCaught('js/features/formula-drawer.js', e); }
      this._targetQ = null;
      this._targetResIdx = -1;
      if (typeof DIALOG !== 'undefined') DIALOG.release(this._box);
    },

    setTab(tab) {
      if (tab !== 'formulas' && tab !== 'search' && tab !== 'objqna' && tab !== 'pdfs' && tab !== 'note') return;
      this._tab = tab;
      this.render();
      if (tab === 'search') {
        const inp = document.getElementById('fd-all-search');
        if (inp) setTimeout(() => inp.focus(), 40);
      }
    },

    setCategory(cat) {
      this._cat = cat || 'All';
      this.render();
    },

    setQuery(q) {
      this._q = String(q || '').trim().toLowerCase();
      this.renderList();
    },

    setAllQuery(q) {
      this._allQ = String(q || '').trim().toLowerCase();
      this._ensureSearchDataAndRender();
    },

    setPdfQuery(q) {
      this._pdfQ = String(q || '').trim().toLowerCase();
      this.renderPdfList();
    },

    togglePin(id) {
      if (this._pins.has(id)) this._pins.delete(id);
      else this._pins.add(id);
      savePins(this._pins);
      this.render();
    },

    openCustomComposer() {
      this._tab = 'formulas';
      this._composerOpen = true;
      this.render();
      const inp = document.getElementById('fd-c-title');
      if (inp) setTimeout(() => inp.focus(), 40);
    },

    closeCustomComposer() {
      this._composerOpen = false;
      this.renderList();
    },

    saveCustomFormula() {
      const title = (document.getElementById('fd-c-title')?.value || '').trim();
      const cat = (document.getElementById('fd-c-cat')?.value || 'Custom').trim() || 'Custom';
      const tex = (document.getElementById('fd-c-tex')?.value || '').trim();
      const note = (document.getElementById('fd-c-note')?.value || '').trim();
      if (!title) {
        if (typeof toast === 'function') toast(FORMULAS_T('Enter a formula title first.'));
        return;
      }
      const list = loadCustom();
      const id = 'cust_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
      list.unshift({ id, cat, title, tex: tex || title, note: note || '' });
      saveCustom(list);
      this._pins.add(id);
      savePins(this._pins);
      this._composerOpen = false;
      if (typeof toast === 'function') toast(FORMULAS_T('Formula saved and pinned'));
      this.render();
    },

    deleteCustom(id) {
      const list = loadCustom().filter(x => x && x.id !== id);
      saveCustom(list);
      if (this._pins.has(id)) {
        this._pins.delete(id);
        savePins(this._pins);
      }
      if (typeof toast === 'function') toast(FORMULAS_T('Custom formula removed'));
      this.render();
    },

    async copyFormula(id) {
      const f = this.allFormulas().find(x => x.id === id);
      if (!f) return;
      const txt = f.title + ': ' + String(f.tex || '').replace(/\\(frac|sqrt|left|right|text|quad|times|ge|le)/g, '$1') + (f.note ? ' (' + f.note + ')' : '');
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(f.title + (f.note ? ' — ' + f.note : ''));
        }
        if (typeof toast === 'function') toast(FORMULAS_T('Formula copied'));
      } catch (e) {
        if (typeof toast === 'function') toast(FORMULAS_T(txt));
      }
    },

    _cheatSheetItems() {
      const all = this.allFormulas();
      const pinned = all.filter(f => this._pins.has(f.id) || f.custom);
      return pinned.length ? pinned : all.slice(0, 8);
    },

    openCheatSheet() {
      const all = this.allFormulas();
      const hasPinsOrCustom = all.some(f => this._pins.has(f.id) || f.custom);
      const items = this._cheatSheetItems();
      const banner = hasPinsOrCustom
        ? '<p class="t-callout">' + esc(FORMULAS_T('Your pinned and custom formulas ready for quick revision or printing.')) + '</p>'
        : '<p class="t-callout">' + esc(FORMULAS_T('Pin formulas or add your own to customise this cheat-sheet. Showing starter highlights below.')) + '</p>';
      const cards = items.map(f =>
        '<div class="cs-card">' +
          '<div class="cs-cat">' + esc(f.cat || 'Formula') + (f.custom ? ' · ' + esc(FORMULAS_T('Custom')) : '') + '</div>' +
          '<div class="cs-title">' + esc(f.title) + '</div>' +
          (f.tex ? '<div class="fd-tex">$$' + esc(f.tex) + '$$</div>' : '') +
          (f.note ? '<div class="fd-note">' + esc(f.note) + '</div>' : '') +
        '</div>'
      ).join('');
      const html =
        '<div class="cs-head">' +
          banner +
          '<div class="bg">' +
            '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.copyCheatSheet()"><i class="ph ph-copy"></i> ' + esc(FORMULAS_T('Copy all')) + '</button>' +
            '<button type="button" class="btn btn-sm btn-solid" data-on-click="FORMULAS.printCheatSheet()"><i class="ph ph-printer"></i> ' + esc(FORMULAS_T('Print')) + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="cs-grid" id="cs-grid">' + cards + '</div>';
      if (typeof openMod === 'function') {
        openMod(FORMULAS_T('Formula Cheat-Sheet'), html, { wide: true });
        try {
          const mb = document.getElementById('mbody');
          if (mb && typeof renderMath === 'function') renderMath(mb);
        } catch (e) { window.warnCaught && window.warnCaught('js/features/formula-drawer.js', e); }
      }
    },

    async copyCheatSheet() {
      const items = this._cheatSheetItems();
      const text = items.map((f, i) => (i + 1) + '. [' + (f.cat || 'Formula') + '] ' + f.title + (f.tex ? ' | ' + f.tex : '') + (f.note ? ' — ' + f.note : '')).join('\n');
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(text);
        }
        if (typeof toast === 'function') toast(FORMULAS_T('Cheat-sheet copied'));
      } catch (e) {
        if (typeof toast === 'function') toast(FORMULAS_T('Could not access clipboard.'));
      }
    },

    printCheatSheet() {
      try {
        document.body.classList.add('cheat-sheet-print');
        const clear = () => {
          document.body.classList.remove('cheat-sheet-print');
          window.removeEventListener('afterprint', clear);
        };
        window.addEventListener('afterprint', clear);
        if (typeof window.print === 'function') window.print();
        setTimeout(clear, 1500);
      } catch (e) {
        document.body.classList.remove('cheat-sheet-print');
        if (typeof toast === 'function') toast(FORMULAS_T('Print dialog is not available here.'));
      }
    },

    openDoc(id) {
      if (!id) return;
      if (typeof STUDYDOCS !== 'undefined' && STUDYDOCS.open) {
        STUDYDOCS.open(id);
      } else {
        if (typeof toast === 'function') toast(FORMULAS_T('The PDF reader is not available. Reload the page.'));
      }
    },

    openObjLibrary() {
      const idx = this._targetResIdx;
      const q = this._activeQuestion();
      this.close();
      if (typeof OBJ_QNA !== 'undefined') {
        if (idx >= 0 && typeof OBJ_QNA.fromResult === 'function') OBJ_QNA.fromResult(idx);
        else if (q && typeof OBJ_QNA.fromCurrent === 'function') OBJ_QNA.fromCurrent();
        else if (typeof OBJ_QNA.openQuery === 'function') OBJ_QNA.openQuery(this._activeChapterLabel());
        return;
      }
      if (typeof UI !== 'undefined' && UI.go) UI.go('obj-qna');
    },

    render() {
      const box = this._box;
      if (!box) return;
      const ctxEl = document.getElementById('fd-ctx');
      if (ctxEl) {
        const chLbl = this._activeChapterLabel();
        const q = this._activeQuestion();
        const qNum = this._targetResIdx >= 0 ? 'Q' + (this._targetResIdx + 1) : (typeof S !== 'undefined' && S.quiz && S.quiz.active ? 'Q' + (S.quiz.idx + 1) : '');
        const label = [chLbl, q && qNum].filter(Boolean).join(' · ');
        ctxEl.hidden = !label;
        ctxEl.textContent = label;
      }

      const tabsEl = document.getElementById('fd-tabs');
      if (tabsEl) {
        tabsEl.querySelectorAll('button').forEach(b => {
          const on = b.dataset.tab === this._tab;
          b.classList.toggle('active', on);
          b.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      }

      const fc = document.getElementById('fd-controls-formulas');
      const sc = document.getElementById('fd-controls-search');
      const pc = document.getElementById('fd-controls-pdfs');
      if (fc) fc.hidden = this._tab !== 'formulas';
      if (sc) sc.hidden = this._tab !== 'search';
      if (pc) pc.hidden = this._tab !== 'pdfs';

      if (this._tab === 'formulas') {
        const catsEl = document.getElementById('fd-cats');
        if (catsEl) {
          const customCount = loadCustom().length;
          const cats = ['All', 'Pinned', ...(customCount ? ['Custom'] : []), 'Structures', 'RCC', 'Geotech', 'Hydraulics', 'Surveying & Hwy', 'Estimating & Units'];
          catsEl.innerHTML = cats.map(c => {
            const count = c === 'Pinned' ? ' (' + this._pins.size + ')' : (c === 'Custom' ? ' (' + customCount + ')' : '');
            return '<button type="button" class="' + (this._cat === c ? 'active' : '') + '" aria-pressed="' + (this._cat === c) + '" data-on-click="FORMULAS.setCategory(\'' + escAttrJs(c) + '\')">' + esc(FORMULAS_T(c)) + count + '</button>';
          }).join('');
        }
        this.renderList();
      } else if (this._tab === 'search') {
        this._ensureSearchDataAndRender();
      } else if (this._tab === 'objqna') {
        this.renderObjQnaTab();
      } else if (this._tab === 'pdfs') {
        this._ensurePdfsAndRender();
      } else {
        this.renderNoteTab();
      }
    },

    openObjItem(idx) {
      const it = this._lastSearchObj[idx];
      if (!it || !it.rawQ) return;
      this.close();
      if (typeof OBJ_QNA !== 'undefined' && typeof OBJ_QNA._openFromQuestion === 'function') {
        OBJ_QNA._openFromQuestion(it.rawQ, { lv: it.lv, ch: it.ch, sub: it.subtopic });
      } else if (typeof UI !== 'undefined' && UI.go) {
        UI.go('obj-qna');
      }
    },

    openSubjTerm(term) {
      this.close();
      if (typeof QNA !== 'undefined' && typeof QNA.openQuery === 'function') {
        QNA.openQuery(term || '');
      } else if (typeof UI !== 'undefined' && UI.go) {
        UI.go('qna');
      }
    },

    async _ensureSearchDataAndRender() {
      const listEl = document.getElementById('fd-list');
      if (!listEl) return;
      const needDocs = typeof STUDYDOCS !== 'undefined' && !STUDYDOCS.loaded && typeof STUDYDOCS.ensureLoaded === 'function';
      const needObj = typeof OBJ_QNA !== 'undefined' && !OBJ_QNA._loaded && typeof OBJ_QNA.ensureIndex === 'function';
      if ((needDocs || needObj) && !this._searchBusy) {
        this._searchBusy = true;
        if (this._allQ) {
          listEl.innerHTML = '<div class="fd-card"><div class="skel w60"></div><div class="skel w100"></div></div>';
        }
        try {
          await Promise.all([
            needDocs ? STUDYDOCS.ensureLoaded().catch(() => {}) : Promise.resolve(),
            needObj ? OBJ_QNA.ensureIndex().catch(() => {}) : Promise.resolve()
          ]);
        } finally {
          this._searchBusy = false;
        }
      }
      if (this._tab === 'search') this.renderUnifiedSearch();
    },

    renderUnifiedSearch() {
      const listEl = document.getElementById('fd-list');
      if (!listEl) return;
      const q = this._allQ;
      const words = q.split(/\s+/).filter(Boolean);
      const matchAll = (hay) => words.every(w => hay.includes(w));

      if (!words.length) {
        const customN = loadCustom().length;
        const objN = (typeof OBJ_QNA !== 'undefined' && Array.isArray(OBJ_QNA._items)) ? OBJ_QNA._items.length : 0;
        const docs = (typeof STUDYDOCS !== 'undefined' && Array.isArray(STUDYDOCS.docs)) ? STUDYDOCS.docs : [];
        const subjN = typeof qnaDocs === 'function' ? qnaDocs(docs).length : 0;
        listEl.innerHTML =
          '<div class="fd-card">' +
            '<div class="fd-card-title">' + esc(FORMULAS_T('Search across every study library')) + '</div>' +
            '<div class="fd-note">' + esc(FORMULAS_T('Type keywords like "Manning", "Terzaghi", "IS 456", or "curb" to search {f} formulas, {o} Objective MCQs, {s} Subjective Q&As, and {p} Study PDFs.', { f: this.allFormulas().length, o: objN, s: subjN, p: docs.length })) + '</div>' +
            '<div class="bg" style="margin-top:6px">' +
              '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openCheatSheet()"><i class="ph ph-note-pencil"></i> ' + esc(FORMULAS_T('Cheat-sheet')) + ' (' + (this._pins.size + customN) + ')</button>' +
              '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openCustomComposer()"><i class="ph ph-plus"></i> ' + esc(FORMULAS_T('Add formula')) + '</button>' +
            '</div>' +
          '</div>';
        return;
      }

      const fHits = this.allFormulas().filter(f => {
        const hay = (f.title + ' ' + f.cat + ' ' + (f.note || '') + ' ' + (f.tex || '')).toLowerCase();
        return matchAll(hay);
      }).slice(0, 8);

      const objItems = (typeof OBJ_QNA !== 'undefined' && Array.isArray(OBJ_QNA._items)) ? OBJ_QNA._items : [];
      const oHits = objItems.filter(it => it && matchAll(it.hay || '')).slice(0, 8);
      this._lastSearchObj = oHits;

      const docs = (typeof STUDYDOCS !== 'undefined' && Array.isArray(STUDYDOCS.docs)) ? STUDYDOCS.docs : [];
      const subjAll = typeof qnaDocs === 'function' ? qnaDocs(docs) : [];
      const sHits = subjAll.filter(e => e && matchAll((e._hay || (e.title + ' ' + e.note + ' ' + e.chapterName)).toLowerCase())).slice(0, 8);

      const pdfAll = docs.filter(d => d && !(typeof studyDocsIsQna === 'function' && studyDocsIsQna(d)));
      const pHits = pdfAll.filter(d => {
        const chName = (d.chapterId && typeof subjChapterName === 'function') ? subjChapterName(d.chapterId) : '';
        const hay = ((d.title || '') + ' ' + (d.description || '') + ' ' + chName).toLowerCase();
        return matchAll(hay);
      }).slice(0, 8);

      if (!fHits.length && !oHits.length && !sHits.length && !pHits.length) {
        listEl.innerHTML = '<div class="empty"><p>' + esc(FORMULAS_T('No formulas, Q&As, or PDFs match "{q}".', { q: this._allQ })) + '</p></div>';
        return;
      }

      let out = '';
      if (fHits.length) {
        out += '<div class="fd-ctx-hint"><span>' + esc(FORMULAS_T('Formulas')) + ' (' + fHits.length + ')</span></div>' +
          fHits.map(f =>
            '<div class="fd-card' + (this._pins.has(f.id) ? ' is-pinned' : '') + '">' +
              '<div class="fd-card-top"><div><span class="fd-cat">' + esc(f.cat) + '</span><div class="fd-card-title">' + esc(f.title) + '</div></div>' +
              '<button type="button" class="ib" data-on-click="FORMULAS.copyFormula(\'' + escAttrJs(f.id) + '\')" aria-label="' + esc(FORMULAS_T('Copy formula note')) + '"><i class="ph ph-copy"></i></button></div>' +
              (f.tex ? '<div class="fd-tex">$$' + esc(f.tex) + '$$</div>' : '') +
              (f.note ? '<div class="fd-note">' + esc(f.note) + '</div>' : '') +
            '</div>'
          ).join('');
      }
      if (oHits.length) {
        out += '<div class="fd-ctx-hint"><span>' + esc(FORMULAS_T('Objective Q&As')) + ' (' + oHits.length + ')</span></div>' +
          oHits.map((it, idx) => {
            const ansTxt = (it.correct >= 0 && it.options && it.options[it.correct] != null)
              ? String.fromCharCode(65 + it.correct) + '. ' + it.options[it.correct]
              : '';
            return '<div class="fd-card">' +
              '<div class="fd-card-top"><div><span class="fd-cat">' + esc(it.chapterName || it.lvLabel || 'MCQ') + '</span><div class="fd-card-title">' + esc(it.q) + '</div></div>' +
              '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openObjItem(' + idx + ')">' + esc(FORMULAS_T('Open')) + '</button></div>' +
              (ansTxt ? '<div class="fd-note"><b>' + esc(FORMULAS_T('Ans')) + ':</b> ' + esc(ansTxt) + '</div>' : '') +
              (it.explanation ? '<div class="fd-note">' + esc(it.explanation) + '</div>' : '') +
            '</div>';
          }).join('');
      }
      if (sHits.length) {
        out += '<div class="fd-ctx-hint"><span>' + esc(FORMULAS_T('Subjective Q&As')) + ' (' + sHits.length + ')</span></div>' +
          sHits.map(s =>
            '<div class="fd-card">' +
              '<div class="fd-card-top"><div><span class="fd-cat">' + esc(s.chapterName || 'Subjective') + (s.marks ? ' · ' + s.marks + 'M' : '') + '</span><div class="fd-card-title">' + esc(s.title) + '</div></div>' +
              '<button type="button" class="btn btn-sm btn-solid" data-on-click="FORMULAS.openDoc(\'' + escAttrJs(s.id) + '\')">' + esc(FORMULAS_T('Read')) + '</button></div>' +
              (s.note ? '<div class="fd-note">' + esc(s.note) + '</div>' : '') +
            '</div>'
          ).join('');
      }
      if (pHits.length) {
        out += '<div class="fd-ctx-hint"><span>' + esc(FORMULAS_T('Chapter PDFs')) + ' (' + pHits.length + ')</span></div>' +
          pHits.map(d =>
            '<div class="fd-card">' +
              '<div class="fd-card-top"><div><span class="fd-cat">' + esc((typeof STUDYDOC_LABELS !== 'undefined' && STUDYDOC_LABELS[d.category]) || 'PDF') + '</span><div class="fd-card-title">' + esc(d.title || 'Untitled PDF') + '</div></div>' +
              '<button type="button" class="btn btn-sm btn-solid" data-on-click="FORMULAS.openDoc(\'' + escAttrJs(d.id) + '\')">' + esc(FORMULAS_T('Open')) + '</button></div>' +
            '</div>'
          ).join('');
      }

      listEl.innerHTML = out;
      try {
        if (typeof renderMath === 'function') renderMath(listEl);
      } catch (e) { window.warnCaught && window.warnCaught('js/features/formula-drawer.js', e); }
    },

    renderObjQnaTab() {
      const listEl = document.getElementById('fd-list');
      if (!listEl) return;
      const q = this._activeQuestion();
      const chLbl = this._activeChapterLabel();
      const isResults = this._isResultsShown();
      const isAnswered = isResults || (typeof S !== 'undefined' && S.quiz && Array.isArray(S.quiz.ans) && S.quiz.ans[S.quiz.idx] != null);

      const curHtml = q
        ? (() => {
            const opts = Array.isArray(q.options) ? q.options : [];
            const ci = opts.findIndex((o, j) => (typeof isOk === 'function' ? isOk(j, q.correct) : String(j) === String(q.correct)));
            const ansLine = isAnswered && ci >= 0
              ? '<div class="fd-ctx-hint" style="margin-top:8px"><span><b>Answer:</b> ' + String.fromCharCode(65 + ci) + '. ' + esc(String(opts[ci])) + '</span></div>'
              : (!isAnswered ? '<div class="fd-note" style="margin-top:6px">Submit or reveal an answer in Practice to unlock the full worked solution here, or open Objective Notes to study solutions directly.</div>' : '');
            const explHtml = isAnswered && q.explanation
              ? '<div class="fd-note" style="margin-top:8px"><b>Worked solution:</b> ' + esc(String(q.explanation)) + '</div>'
              : (isAnswered ? '<div class="fd-note" style="margin-top:8px">No explanation recorded for this question yet.</div>' : '');
            return '<div class="fd-card is-pinned">' +
              '<span class="fd-cat">' + esc(chLbl || 'Active MCQ') + '</span>' +
              '<div class="fd-card-title">' + esc(String(q.q || '')) + '</div>' +
              ansLine +
              explHtml +
              '<div class="bg" style="margin-top:10px">' +
                '<button type="button" class="btn btn-sm btn-solid" data-on-click="FORMULAS.openObjLibrary()"><i class="ph ph-books"></i> Open in Objective Notes</button>' +
              '</div>' +
            '</div>';
          })()
        : '<div class="fd-card">' +
            '<div class="fd-card-title">Objective Worked Q&amp;As</div>' +
            '<div class="fd-note">Browse worked MCQ questions, worked explanations, and practice sets directly in Study library.</div>' +
            '<div class="bg" style="margin-top:10px">' +
              '<button type="button" class="btn btn-sm btn-solid" data-on-click="FORMULAS.openObjLibrary()"><i class="ph ph-books"></i> Open Objective Notes</button>' +
            '</div>' +
          '</div>';

      let notesHtml = '';
      if (typeof OBJ_QNA !== 'undefined' && typeof OBJ_QNA.notesFor === 'function') {
        const sc = (typeof S !== 'undefined' && S.quiz && S.quiz.scope) ? S.quiz.scope : {};
        const notes = OBJ_QNA.notesFor(sc.lv, sc.ch, sc.sub, chLbl, 3);
        if (notes.length) {
          notesHtml = '<div class="fd-ctx-hint"><span>' + notes.length + ' teacher topic note' + (notes.length === 1 ? '' : 's') + '</span></div>' +
            notes.map(n =>
              '<div class="fd-card">' +
                '<span class="fd-cat">' + esc([n.lvLabel, n.chapterName, n.topic ? n.topicName : ''].filter(Boolean).join(' · ')) + '</span>' +
                '<div class="fd-card-title">' + esc(n.title) + '</div>' +
                (n.note ? '<div class="fd-note">' + esc(n.note) + '</div>' : '') +
                '<div class="bg" style="margin-top:8px">' +
                  '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openDoc(\'' + escAttrJs(n.id) + '\')"><i class="ph ph-file-pdf"></i> Read PDF note</button>' +
                '</div>' +
              '</div>'
            ).join('');
        }
      }

      let relatedHtml = '';
      if (typeof OBJ_QNA !== 'undefined' && typeof OBJ_QNA.relatedFor === 'function') {
        const rel = OBJ_QNA.relatedFor(q, chLbl, 4);
        if (rel.length) {
          relatedHtml = '<div class="fd-ctx-hint"><span>' + rel.length + ' related worked Q&amp;A' + (rel.length === 1 ? '' : 's') + ' on this device</span></div>' +
            rel.map(item => {
              const ci = item.correct;
              const ansTxt = (ci >= 0 && item.options && item.options[ci] != null)
                ? String.fromCharCode(65 + ci) + '. ' + item.options[ci]
                : '';
              return '<div class="fd-card">' +
                '<span class="fd-cat">' + esc(item.chapterName || item.lvLabel || 'MCQ') + (item.subtopic ? ' · ' + esc(item.subtopic) : '') + '</span>' +
                '<div class="fd-card-title">' + esc(item.q) + '</div>' +
                (ansTxt ? '<div class="fd-note"><b>Ans:</b> ' + esc(ansTxt) + '</div>' : '') +
                (item.explanation ? '<div class="fd-note">' + esc(item.explanation) + '</div>' : '') +
              '</div>';
            }).join('');
        }
      }

      listEl.innerHTML = curHtml + notesHtml + relatedHtml;
      try {
        if (typeof renderMath === 'function') renderMath(listEl);
      } catch (e) { window.warnCaught && window.warnCaught('js/features/formula-drawer.js', e); }
    },

    _composerHtml() {
      if (!this._composerOpen) return '';
      const catOpts = ['Custom', 'Structures', 'RCC', 'Geotech', 'Hydraulics', 'Surveying & Hwy', 'Estimating & Units']
        .map(c => '<option value="' + esc(c) + '">' + esc(FORMULAS_T(c)) + '</option>').join('');
      return '<div class="fd-card fd-custom-form">' +
        '<div class="fd-card-top"><div class="fd-card-title">' + esc(FORMULAS_T('Add personal formula')) + '</div>' +
          '<button type="button" class="ib" data-on-click="FORMULAS.closeCustomComposer()" aria-label="' + esc(FORMULAS_T('Cancel')) + '"><i class="ph ph-x"></i></button>' +
        '</div>' +
        '<input type="text" class="input" id="fd-c-title" placeholder="' + esc(FORMULAS_T('Title (e.g. Lacey Silt Factor)')) + '">' +
        '<select class="select" id="fd-c-cat" aria-label="' + esc(FORMULAS_T('Category')) + '">' + catOpts + '</select>' +
        '<input type="text" class="input" id="fd-c-tex" placeholder="' + esc(FORMULAS_T('Formula or LaTeX (e.g. f = 1.76 \\sqrt{d_{50}})')) + '">' +
        '<input type="text" class="input" id="fd-c-note" placeholder="' + esc(FORMULAS_T('Short revision note or units')) + '">' +
        '<div class="bg">' +
          '<button type="button" class="btn btn-sm btn-solid" data-on-click="FORMULAS.saveCustomFormula()">' + esc(FORMULAS_T('Save formula')) + '</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.closeCustomComposer()">' + esc(FORMULAS_T('Cancel')) + '</button>' +
        '</div>' +
      '</div>';
    },

    renderList() {
      const listEl = document.getElementById('fd-list');
      if (!listEl) return;
      const q = this._q;
      const sug = this._suggested || '';
      const composerHtml = this._composerHtml();
      const items = this.allFormulas().filter(f => {
        if (this._cat === 'Pinned' && !this._pins.has(f.id)) return false;
        if (this._cat === 'Custom' && !f.custom) return false;
        if (this._cat !== 'All' && this._cat !== 'Pinned' && this._cat !== 'Custom' && f.cat !== this._cat) return false;
        if (q) {
          const hay = (f.title + ' ' + f.cat + ' ' + (f.note || '') + ' ' + (f.tex || '')).toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }).sort((a, b) => {
        const pinDiff = (this._pins.has(b.id) ? 1 : 0) - (this._pins.has(a.id) ? 1 : 0);
        if (pinDiff) return pinDiff;
        if (sug && this._cat === 'All') {
          return (b.cat === sug ? 1 : 0) - (a.cat === sug ? 1 : 0);
        }
        return 0;
      });

      if (!items.length) {
        listEl.innerHTML = composerHtml + '<div class="empty"><p>' + esc(FORMULAS_T('No formulas match this filter.')) + '</p></div>';
        return;
      }

      const hintBar = (sug && this._cat === 'All' && !q)
        ? '<div class="fd-ctx-hint"><span>' + esc(FORMULAS_T('Matched topic')) + ': <b>' + esc(sug) + '</b></span><button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.setCategory(\'' + escAttrJs(sug) + '\')">' + esc(FORMULAS_T('Filter')) + '</button></div>'
        : '';

      listEl.innerHTML = composerHtml + hintBar + items.map(f => {
        const pinned = this._pins.has(f.id);
        return '<div class="fd-card' + (pinned ? ' is-pinned' : '') + '">' +
          '<div class="fd-card-top">' +
            '<div><span class="fd-cat">' + esc(f.cat) + (f.custom ? ' · ' + esc(FORMULAS_T('Custom')) : '') + '</span><div class="fd-card-title">' + esc(f.title) + '</div></div>' +
            '<div class="fd-card-acts">' +
              '<button type="button" class="ib' + (pinned ? ' on' : '') + '" data-on-click="FORMULAS.togglePin(\'' + escAttrJs(f.id) + '\')" aria-label="' + esc(pinned ? FORMULAS_T('Unpin formula') : FORMULAS_T('Pin formula')) + '" title="' + esc(pinned ? FORMULAS_T('Unpin') : FORMULAS_T('Pin')) + '"><i class="ph ' + (pinned ? 'ph-push-pin-fill' : 'ph-push-pin') + '"></i></button>' +
              '<button type="button" class="ib" data-on-click="FORMULAS.copyFormula(\'' + escAttrJs(f.id) + '\')" aria-label="' + esc(FORMULAS_T('Copy formula note')) + '" title="' + esc(FORMULAS_T('Copy')) + '"><i class="ph ph-copy"></i></button>' +
              (f.custom ? '<button type="button" class="ib" data-on-click="FORMULAS.deleteCustom(\'' + escAttrJs(f.id) + '\')" aria-label="' + esc(FORMULAS_T('Delete custom formula')) + '" title="' + esc(FORMULAS_T('Delete')) + '"><i class="ph ph-trash"></i></button>' : '') +
            '</div>' +
          '</div>' +
          (f.tex ? '<div class="fd-tex">$$' + esc(f.tex) + '$$</div>' : '') +
          (f.note ? '<div class="fd-note">' + esc(f.note) + '</div>' : '') +
        '</div>';
      }).join('');

      try {
        if (typeof renderMath === 'function') renderMath(listEl);
      } catch (e) { window.warnCaught && window.warnCaught('js/features/formula-drawer.js', e); }
    },

    async _ensurePdfsAndRender() {
      const listEl = document.getElementById('fd-list');
      if (!listEl) return;
      if (typeof STUDYDOCS === 'undefined') {
        listEl.innerHTML = '<div class="empty"><p>Study PDFs are not loaded yet.</p></div>';
        return;
      }
      if (!STUDYDOCS.loaded && !this._docsBusy && typeof STUDYDOCS.ensureLoaded === 'function') {
        this._docsBusy = true;
        listEl.innerHTML = '<div class="fd-card"><div class="skel w60"></div><div class="skel w100"></div></div>';
        try { await STUDYDOCS.ensureLoaded(); } catch (e) { window.warnCaught && window.warnCaught('js/features/formula-drawer.js', e); }
        this._docsBusy = false;
      }
      if (this._tab === 'pdfs') this.renderPdfList();
    },

    renderPdfList() {
      const listEl = document.getElementById('fd-list');
      if (!listEl) return;
      const docs = (typeof STUDYDOCS !== 'undefined' && Array.isArray(STUDYDOCS.docs)) ? STUDYDOCS.docs : [];
      if (!docs.length) {
        listEl.innerHTML = '<div class="empty"><p>No study PDFs are synced yet.</p>' +
          '<div class="bg"><button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.close();UI.go(\'studydocs\')">Open Study PDFs</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openObjLibrary()">Objective Notes</button></div></div>';
        return;
      }
      const q = this._pdfQ;
      const chLbl = this._activeChapterLabel();
      const aq = this._activeQuestion();
      const tokens = contextTokens(chLbl + ' ' + (aq && aq.q ? aq.q.slice(0, 120) : ''));

      const scoreDoc = d => {
        const chName = (d.chapterId && typeof subjChapterName === 'function') ? subjChapterName(d.chapterId) : '';
        const hay = ((d.title || '') + ' ' + (d.description || '') + ' ' + chName + ' ' + (d.chapterId || '')).toLowerCase();
        if (q && !hay.includes(q)) return -1;
        let sc = 0;
        tokens.forEach(t => { if (hay.includes(t)) sc += 2; });
        if (typeof studyDocsIsQna === 'function' && studyDocsIsQna(d)) sc += 0.5;
        return sc;
      };

      const ranked = docs.map(d => ({ doc: d, score: scoreDoc(d) }))
        .filter(x => x.score >= 0)
        .sort((a, b) => b.score - a.score || String(a.doc.title || '').localeCompare(String(b.doc.title || '')))
        .slice(0, 24);

      if (!ranked.length) {
        listEl.innerHTML = '<div class="empty"><p>No PDFs match that filter.</p></div>';
        return;
      }

      const matchedCount = ranked.filter(x => x.score >= 2).length;
      listEl.innerHTML =
        (matchedCount && chLbl && !q
          ? '<div class="fd-ctx-hint"><span>' + matchedCount + ' PDF' + (matchedCount === 1 ? '' : 's') + ' matched to <b>' + esc(chLbl) + '</b></span></div>'
          : '') +
        ranked.map(({ doc, score }) => {
          const isQna = typeof studyDocsIsQna === 'function' && studyDocsIsQna(doc);
          const off = typeof STUDYDOCS !== 'undefined' && STUDYDOCS._isCached && STUDYDOCS._isCached(doc);
          const chName = (!isQna && doc.chapterId && typeof subjChapterName === 'function') ? subjChapterName(doc.chapterId) : '';
          return '<div class="fd-card' + (score >= 2 ? ' is-pinned' : '') + '">' +
            '<div class="fd-card-top">' +
              '<div><span class="fd-cat">' + esc(isQna ? 'Subjective Q&A PDF' : ((typeof STUDYDOC_LABELS !== 'undefined' && STUDYDOC_LABELS[doc.category]) || 'Note')) + (chName ? ' · ' + esc(chName) : '') + '</span>' +
              '<div class="fd-card-title">' + esc(doc.title || 'Untitled PDF') + '</div></div>' +
              '<button type="button" class="btn btn-sm btn-solid" data-on-click="FORMULAS.openDoc(\'' + escAttrJs(doc.id) + '\')"><i class="ph ph-book-open"></i> Open</button>' +
            '</div>' +
            (off || doc.sizeBytes
              ? '<div class="fd-note">' + (off ? 'Available offline' : 'Streams on open') + (doc.sizeBytes && typeof formatBytes === 'function' ? ' · ' + esc(formatBytes(doc.sizeBytes)) : '') + '</div>'
              : '') +
          '</div>';
        }).join('') +
        '<div class="fd-pdf-footer">' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.close();UI.go(\'studydocs\')">All Study PDFs</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.openObjLibrary()">Objective Notes</button>' +
          '<button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.close();UI.go(\'qna\')">Subjective Q&amp;As</button>' +
        '</div>';
    },

    renderNoteTab() {
      const listEl = document.getElementById('fd-list');
      if (!listEl) return;
      const q = this._activeQuestion();
      if (!q || typeof QNOTE === 'undefined') {
        listEl.innerHTML =
          '<div class="fd-card">' +
            '<div class="fd-card-title">Personal question note</div>' +
            '<div class="fd-note">Open any question in Practice or Results to view and edit your synced note for that question here.</div>' +
            '<div><button type="button" class="btn btn-sm btn-quiet" data-on-click="FORMULAS.close();UI.go(\'notes\')">Open My Library</button></div>' +
          '</div>';
        return;
      }
      listEl.innerHTML =
        '<div class="fd-card">' +
          '<span class="fd-cat">Active question</span>' +
          '<div class="fd-note">' + esc(String(q.q || '').slice(0, 220)) + (String(q.q || '').length > 220 ? '…' : '') + '</div>' +
        '</div>' +
        '<div id="fd-note-slot"></div>';
      QNOTE.render('fd-note-slot', q);
    }
  };

  window.REF_DRAWER = window.FORMULAS;
})();
