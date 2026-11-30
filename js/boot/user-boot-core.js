(function () {
  'use strict';
  if (typeof window.ACT === 'undefined') window.ACT = {};
  if (!window.ACT.go) window.ACT.go = function (h) { if (h) window.location.href = h; };
  if (!window.ACT.showParent) window.ACT.showParent = function (el) { if (el && el.parentNode) el.parentNode.style.display = ''; };
  if (!window.ACT.autosync) window.ACT.autosync = function (el) {
    var on = !!(el && el.checked);
    try { localStorage.setItem('abhyas_autosync', JSON.stringify(on)); } catch (e) {}
    if (on && typeof CACHE !== 'undefined' && typeof CACHE.autoSync === 'function') { try { CACHE.autoSync(); } catch (e) {} }
    if (typeof toast === 'function') toast(on ? 'Chapters will download automatically on Wi-Fi.' : 'Automatic download is off.');
  };
  if (typeof window.HEADERMENU === 'undefined') {
    window.HEADERMENU = {
      toggle: function () { var p = document.getElementById('tb-menu-pop'), b = document.getElementById('tb-more-btn'); if (!p || !b) return; var o = p.hidden; p.hidden = !o; b.setAttribute('aria-expanded', String(o)); },
      close: function () { var p = document.getElementById('tb-menu-pop'), b = document.getElementById('tb-more-btn'); if (p) p.hidden = true; if (b) b.setAttribute('aria-expanded', 'false'); }
    };
    document.addEventListener('click', function (e) { if (e.target && e.target.closest && !e.target.closest('.tb-more')) { try { window.HEADERMENU.close(); } catch (x) {} } });
  }
})();
