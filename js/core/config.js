/* ═══════════════════════════════════════════════════════════════════════
   js/core/config.js — backend endpoints, version, feature flags, retry
   policy. MUST load FIRST — before constants.js, before any shim.
   MUST load EXACTLY ONCE (do not reference from any shim or app.js).
   ═══════════════════════════════════════════════════════════════════════ */

const APP_VERSION = '3.04';
window.APP_VERSION = APP_VERSION;

/* The page (HTML) and its scripts must come from the same deploy. On a slow
   connection the service worker can answer one file from the old cache while
   another arrives new, and the mixed page misbehaves until a hard reload. The
   HTML carries its own version; if it disagrees with this script, js/app.js asks
   for one clean, fully-fresh reload (see PWA.forceFresh). */
(function () {
  try {
    const m = document.querySelector('meta[name="abhyas-version"]');
    if (m && m.content && m.content !== APP_VERSION) window.__versionMismatch = m.content + ' vs ' + APP_VERSION;
  } catch (e) { /* no DOM (tests) */ }
})();

/* ═══════════════ Retry policy (read by js/core/net.js) ═══════════════════
   Tune these if a deployment gets flakier. Nothing else needs to change.
   ─────────────────────────────────────────────────────────────────────── */
const RETRY_CONFIG = Object.freeze({
  circuitBreaker: {
    failureThreshold: 3,
    windowMs: 30000,
    cooldownMs: 60000
  },
  timeouts: {
    fast:   10000,
    normal: 20000,
    slow:   45000,
    upload: 120000
  }
});
window.RETRY_CONFIG = RETRY_CONFIG;

const ABHYAS_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://kdysjiiefvxnkrykgykz.supabase.co/functions/v1/api',
  GAS_URL: 'https://script.google.com/macros/s/AKfycbyZLZxf6VKNiMfhY6memPTKj-dGW7jxyX1c-9GI0OPG8TqazSZi_P-7Y-8DlpT0ZlrjHg/exec',
  GOOGLE_CLIENT_ID: '242226857075-hpkbjoqhlem95fu6vkf712e8ijs33sng.apps.googleusercontent.com',
  /* Private origin for the content repo, behind Cloudflare. It serves the repo
     files at the root (no /gh/<owner>/<repo>@<ref> path). Update it in one place
     only; the loader derives its mirrors and the raw-GitHub path from here. */
  CONTENT_CDN_BASE: 'https://content.mku.name.np',

  /* Read-only backups, tried in order if the origin above fails. They serve the
     same repo, so a fix published to the origin is also reachable here. */
  CONTENT_CDN_FALLBACKS: [
    'https://cdn.jsdelivr.net/gh/abhyasapp/content@main',
    'https://raw.githubusercontent.com/abhyasapp/content/main'
  ],

  /* The content origin refuses /manifest.json (403, so that nobody can download
     the whole file index and its checksums in one request). The app therefore
     does not ask for it. Turn this on only if a host starts serving it again;
     every caller already works without it. */
  CONTENT_MANIFEST: false,

  SUPABASE_BUCKET_PREFIXES: [
    'weekly-sets/',
    'subjective-content/',
    'study-docs/',
    'subjective/'
  ],

  DRIVE_ACTIONS: [
    'resendverification',
    'verifyemail',
    'requestpasswordreset',
    'resetpassword',

    /* Only the two actions that physically read or write a Drive JSON file
       belong on Apps Script. Every report and correction read is a Postgres
       query and belongs on Supabase, where it is fast. The GAS edit mirrors
       its snapshot into Supabase before returning (see gas/report.gs), so the
       console and the correction pipeline see the fix immediately. */
    'admingetquestion',
    'adminupdatequestion'
  ]
});
window.ABHYAS_CONFIG = ABHYAS_CONFIG;

function abhyasIsSupabasePath(fileId) {
  const fid = String(fileId || '');
  if (!fid) return false;
  if (ABHYAS_CONFIG.SUPABASE_BUCKET_PREFIXES.some(p => fid.indexOf(p) === 0)) return true;
  if (fid.indexOf('/') !== -1) return true;
  return false;
}
window.abhyasIsSupabasePath = abhyasIsSupabasePath;

function abhyasEndpointFor(action, params) {
  const a = String(action || '').toLowerCase();
  if (a === 'getfile') {
    const fid = params && (params.fileId || params.file_id || params.id || params.path);
    return abhyasIsSupabasePath(fid) ? 'supabase' : 'gas';
  }
  if (ABHYAS_CONFIG.DRIVE_ACTIONS.indexOf(a) !== -1) return 'gas';
  return 'supabase';
}
window.abhyasEndpointFor = abhyasEndpointFor;

function abhyasTimeoutFor(kind) {
  return RETRY_CONFIG.timeouts[kind] || RETRY_CONFIG.timeouts.normal;
}
window.abhyasTimeoutFor = abhyasTimeoutFor;

/* When the page is served behind the Express preview server (server.js), it
   carries <meta name="abhyas-proxy" content="1"> so backend calls route via
   same-origin /api/proxy and avoid cross-origin blocks on preview origins.
   Static hosts (GitHub Pages, local Python test servers) have no such meta
   tag and keep calling Supabase / GAS directly. */
function abhyasHasProxy() {
  try {
    return !!(typeof document !== 'undefined' &&
      document.querySelector &&
      document.querySelector('meta[name="abhyas-proxy"][content="1"]'));
  } catch (e) { return false; }
}
window.abhyasHasProxy = abhyasHasProxy;

function abhyasProxyUrl(url) {
  const raw = String(url || '');
  if (!raw || !abhyasHasProxy()) return raw;
  const isSupabase = raw.indexOf(ABHYAS_CONFIG.SUPABASE_URL) === 0;
  const isGas = raw.indexOf(ABHYAS_CONFIG.GAS_URL) === 0;
  if (!isSupabase && !isGas) return raw;
  const qIdx = raw.indexOf('?');
  const qs = qIdx === -1 ? '' : raw.slice(qIdx + 1);
  const parts = [];
  if (qs) parts.push(qs);
  if (isGas) parts.push('__target=gas');
  return '/api/proxy' + (parts.length ? '?' + parts.join('&') : '');
}
window.abhyasProxyUrl = abhyasProxyUrl;

/* Every catch block that has nothing useful to do reports here instead of
   vanishing. Silent on screen (a blocked localStorage read or an offline CDN
   request is normal); set localStorage.abhyas_debug = '1' to also see them in
   the console. The ones that are not routine are queued for the crash log by
   js/core/crash-report.js, deduped and capped, so a screen that starts
   throwing on every tap shows up in the log within a day. */
window.warnCaught = function (where, err) {
  if (window.ABHYAS_DEBUG) console.warn('[caught ' + where + ']', err);
  try {
    if (window.CLIENT_LOG && window.CLIENT_LOG.caught) window.CLIENT_LOG.caught(where, err);
  } catch (e) { /* reporting must never throw */ }
};