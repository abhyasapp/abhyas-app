// js/features/formula-drawer.js — Civil Engineering quick-reference formulas drawer.
// Uses KaTeX renderMath() offline bundle and persistent pinned favorites.

(function () {
  'use strict';

  const FORMULAS_T = (s, v) => (typeof I18N !== 'undefined' ? I18N.t(s, v) : s);
  const PIN_KEY = 'abhyas_pinned_formulas';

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

  window.FORMULAS = {
    _cat: 'All',
    _q: '',
    _pins: loadPins(),
    _box: null,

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
            '<div class="fd-title-wrap"><i class="ph ph-function" aria-hidden="true"></i><h3 id="fd-title">Engineering formulas</h3></div>' +
            '<button type="button" class="mcl" data-on-click="FORMULAS.close()" aria-label="Close formula reference"><i class="ph ph-x"></i></button>' +
          '</div>' +
          '<div class="fd-controls">' +
            '<input type="search" class="input" id="fd-search" placeholder="Search formula, code or symbol" aria-label="Search formulas" data-on-input="FORMULAS.setQuery(this.value)">' +
            '<div class="chg-tabs fd-cats" id="fd-cats" role="group" aria-label="Formula categories"></div>' +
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

    open() {
      if (typeof S !== 'undefined' && S.quiz && S.quiz.active && S.quiz.mode === 'exam') {
        if (typeof toast === 'function') toast(FORMULAS_T('Formula drawer is closed during a timed test.'));
        return;
      }
      const box = this._ensureBox();
      box.hidden = false;
      requestAnimationFrame(() => box.classList.add('show'));
      this.render();
      if (typeof DIALOG !== 'undefined') DIALOG.open(box, { onEscape: () => FORMULAS.close() });
      const inp = document.getElementById('fd-search');
      if (inp) setTimeout(() => inp.focus(), 60);
    },

    close() {
      if (!this._box || this._box.hidden) return;
      this._box.classList.remove('show');
      this._box.hidden = true;
      if (typeof DIALOG !== 'undefined') DIALOG.release(this._box);
    },

    setCategory(cat) {
      this._cat = cat || 'All';
      this.render();
    },

    setQuery(q) {
      this._q = String(q || '').trim().toLowerCase();
      this.renderList();
    },

    togglePin(id) {
      if (this._pins.has(id)) this._pins.delete(id);
      else this._pins.add(id);
      savePins(this._pins);
      this.render();
    },

    async copyFormula(id) {
      const f = BANK.find(x => x.id === id);
      if (!f) return;
      const txt = f.title + ': ' + f.tex.replace(/\\(frac|sqrt|left|right|text|quad|times|ge|le)/g, '$1') + ' (' + f.note + ')';
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(f.title + ' — ' + f.note);
        }
        if (typeof toast === 'function') toast(FORMULAS_T('Formula copied'));
      } catch (e) {
        if (typeof toast === 'function') toast(FORMULAS_T(txt));
      }
    },

    render() {
      const catsEl = document.getElementById('fd-cats');
      if (catsEl) {
        const cats = ['All', 'Pinned', 'Structures', 'RCC', 'Geotech', 'Hydraulics', 'Surveying & Hwy', 'Estimating & Units'];
        catsEl.innerHTML = cats.map(c => {
          const count = c === 'Pinned' ? ' (' + this._pins.size + ')' : '';
          return '<button type="button" class="' + (this._cat === c ? 'active' : '') + '" aria-pressed="' + (this._cat === c) + '" data-on-click="FORMULAS.setCategory(\'' + escAttrJs(c) + '\')">' + esc(FORMULAS_T(c)) + count + '</button>';
        }).join('');
      }
      this.renderList();
    },

    renderList() {
      const listEl = document.getElementById('fd-list');
      if (!listEl) return;
      const q = this._q;
      const items = BANK.filter(f => {
        if (this._cat === 'Pinned' && !this._pins.has(f.id)) return false;
        if (this._cat !== 'All' && this._cat !== 'Pinned' && f.cat !== this._cat) return false;
        if (q) {
          const hay = (f.title + ' ' + f.cat + ' ' + f.note + ' ' + f.tex).toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }).sort((a, b) => (this._pins.has(b.id) ? 1 : 0) - (this._pins.has(a.id) ? 1 : 0));

      if (!items.length) {
        listEl.innerHTML = '<div class="empty"><p>' + esc(FORMULAS_T('No formulas match this filter.')) + '</p></div>';
        return;
      }

      listEl.innerHTML = items.map(f => {
        const pinned = this._pins.has(f.id);
        return '<div class="fd-card' + (pinned ? ' is-pinned' : '') + '">' +
          '<div class="fd-card-top">' +
            '<div><span class="fd-cat">' + esc(f.cat) + '</span><div class="fd-card-title">' + esc(f.title) + '</div></div>' +
            '<div class="fd-card-acts">' +
              '<button type="button" class="ib' + (pinned ? ' on' : '') + '" data-on-click="FORMULAS.togglePin(\'' + escAttrJs(f.id) + '\')" aria-label="' + esc(pinned ? FORMULAS_T('Unpin formula') : FORMULAS_T('Pin formula')) + '" title="' + esc(pinned ? FORMULAS_T('Unpin') : FORMULAS_T('Pin')) + '"><i class="ph ' + (pinned ? 'ph-push-pin-fill' : 'ph-push-pin') + '"></i></button>' +
              '<button type="button" class="ib" data-on-click="FORMULAS.copyFormula(\'' + escAttrJs(f.id) + '\')" aria-label="' + esc(FORMULAS_T('Copy formula note')) + '" title="' + esc(FORMULAS_T('Copy')) + '"><i class="ph ph-copy"></i></button>' +
            '</div>' +
          '</div>' +
          '<div class="fd-tex">$$' + esc(f.tex) + '$$</div>' +
          '<div class="fd-note">' + esc(f.note) + '</div>' +
        '</div>';
      }).join('');

      try {
        if (typeof renderMath === 'function') renderMath(listEl);
      } catch (e) { window.warnCaught && window.warnCaught('js/features/formula-drawer.js', e); }
    }
  };
})();
