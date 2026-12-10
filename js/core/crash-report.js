// js/core/crash-report.js — sends a short note to Activity log when something throws.
// At most 5 per page load. Never any answers or personal details.
//
// Two quieter classes of failure ride the same endpoint, because they are the
// ones that survived a release unnoticed: a swallowed exception (every catch
// block calls window.warnCaught, and until now that went nowhere unless debug
// was on) and a request that failed on every backend. The 2.80–2.83 bug where
// Home stayed on every screen threw nothing at all — no error to catch, only a
// screen nobody could see was wrong — so these are the next best tripwires:
// when a render or a save starts throwing or the API stops answering, the log
// says so in hours rather than releases.

(function () {
  let sent = 0;
  const seen = {};
  const here = () => (location.pathname || '').split('/').pop() || 'index';
  const version = () => (typeof APP_VERSION !== 'undefined' ? APP_VERSION : '');
  const ua = () => (navigator.userAgent || '').slice(0, 80);

  function send(payload) {
    try {
      const rawUrl = (typeof ABHYAS_CONFIG !== 'undefined' && ABHYAS_CONFIG.SUPABASE_URL) || '';
      if (!rawUrl) return false;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      const url = (typeof abhyasProxyUrl === 'function') ? abhyasProxyUrl(rawUrl) : rawUrl;
      fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        keepalive: true,
        body: JSON.stringify(payload)
      }).catch(() => {});
      return true;
    } catch (e) { return false; }
  }

  /* `kind` separates the incidents that matter operationally from ordinary
     script errors: 'csp' (the browser blocked something the page needed) and
     'boot_failure' (the app could not start). Those two get their own small
     allowance so a noisy page cannot use up the budget before they are sent. */
  let sentSpecial = 0;
  function report(msg, src, line, kind) {
    try {
      const special = kind === 'csp' || kind === 'boot_failure';
      if (special ? sentSpecial >= 5 : sent >= 5) return;
      msg = String(msg || '').slice(0, 200);
      if (!msg || msg === 'Script error.' || seen[msg]) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const url = (typeof ABHYAS_CONFIG !== 'undefined' && ABHYAS_CONFIG.SUPABASE_URL) || '';
      if (!url) return;
      seen[msg] = 1;
      if (special) sentSpecial++; else sent++;
      send({
        action: 'logClientError',
        kind: kind || 'error',
        msg,
        src: String(src || '').split('/').pop().slice(0, 80),
        line: line || 0,
        page: here(),
        v: version(),
        ua: ua()
      });
    } catch (e) { window.warnCaught && window.warnCaught('js/core/crash-report.js', e); }
  }

  /* ── Swallowed failures and dead requests ─────────────────────────────────
     Deduped by the sentence itself, so a render that throws on every tap costs
     one line, and capped per page load so a broken loop cannot flood the log.
     The text carries no URLs, no answers and nothing the student typed. */
  let sentCaught = 0, sentNet = 0;
  const QUIET = /^(OFFLINE|AbortError|Script error\.?$|ResizeObserver loop)|\babort(ed)?\b/i;
  const clean = v => String(v == null ? '' : v).replace(/[?#].*$/, '').slice(0, 140);

  function caught(where, err) {
    try {
      if (sentCaught >= 4) return;
      const msg = err && err.message ? err.message : String(err == null ? '' : err);
      if (!msg || QUIET.test(msg)) return;
      const file = String(where || '?').split('/').pop().slice(0, 60);
      const line = ('caught ' + file + ': ' + clean(msg)).slice(0, 180);
      if (seen[line]) return;
      seen[line] = 1;
      sentCaught++;
      send({ action: 'logClientError', kind: 'error', msg: line, src: file, line: 0, page: here(), v: version(), ua: ua() });
    } catch (e) { /* reporting must never throw */ }
  }

  function net(detail) {
    try {
      if (sentNet >= 4 || !detail) return;
      const action = String(detail.action || 'request').slice(0, 40);
      const status = String(detail.status || 'down').slice(0, 60);
      const line = ('net ' + action + ': ' + status + (detail.why ? ' \u00b7 ' + String(detail.why).slice(0, 40) : '')).slice(0, 180);
      if (seen[line]) return;
      seen[line] = 1;
      sentNet++;
      send({ action: 'logClientError', kind: 'error', msg: line, src: 'net.js', line: 0, page: here(), v: version(), ua: ua() });
    } catch (e) { /* reporting must never throw */ }
  }

  window.CLIENT_LOG = { caught, net };

  window.addEventListener('error', e => report(e.message, e.filename, e.lineno));

  /* A blocked script, style, font or request. Only the directive and the ORIGIN
     of what was blocked are sent, never a full URL (it can carry tokens). */
  document.addEventListener('securitypolicyviolation', e => {
    let blocked = String(e.blockedURI || '');
    try { if (/^https?:/i.test(blocked)) blocked = new URL(blocked).origin; } catch (err) { blocked = blocked.slice(0, 40); }
    report('CSP blocked ' + (e.violatedDirective || e.effectiveDirective || '?') + ': ' + blocked, e.sourceFile || 'csp', e.lineNumber || 0, 'csp');
  });

  /* chapters-loader.js announces when the app cannot start (bad content, every
     mirror down). It may run before this file, so it also keeps a queue. */
  function bootFailure(d) { if (d) report('boot_failure ' + d.kind + ': ' + (d.detail || ''), 'chapters-loader.js', 0, 'boot_failure'); }
  window.addEventListener('abhyas:boot-failure', e => bootFailure(e && e.detail));
  (window.__abhyasBootFailures || []).forEach(bootFailure);
  window.addEventListener('unhandledrejection', e => {
    const r = e && e.reason;
    report(r && r.message ? r.message : String(r), 'promise', 0);
  });
})();