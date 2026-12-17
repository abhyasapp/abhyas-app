// js/features/net-toggle.js — forced-offline toggle, the paint helpers,
// and the online/offline listeners.

const NET_T = (s) => (typeof I18N !== 'undefined' ? I18N.t(s) : s);

function _updateOfflineWarn() {
  const modern = document.getElementById('on-offline-warn');
  if (modern) modern.style.display = (S.online && !S.forcedOffline) ? 'none' : 'flex';
  const bar = document.getElementById('offbar');
  if (bar) {
    if (!S.online) { bar.textContent = NET_T('Network offline — serving from local cache'); bar.classList.add('show'); }
    else if (S.forcedOffline) { bar.textContent = NET_T('Offline mode forced — network blocked by you'); bar.classList.add('show'); }
    else bar.classList.remove('show');
  }
}

function _updateNetBtn() {
  const effectivelyOnline = S.online && !S.forcedOffline;
  const btn = document.getElementById('net-mode-btn');
  if (btn) {
    btn.innerHTML = `<i class="ph ${effectivelyOnline ? 'ph-wifi-high' : 'ph-wifi-slash'}" aria-hidden="true"></i><span class="tb-menu-label">${effectivelyOnline ? 'Online mode' : (S.forcedOffline ? 'Offline mode' : 'No connection')}</span>`;
    btn.title = effectivelyOnline ? 'Online mode — click to force offline'
              : S.forcedOffline ? 'Forced offline mode — click to go online'
              : 'Network offline — no connection';
    btn.setAttribute('aria-label', btn.title);
    btn.style.color = '';
    btn.style.borderColor = '';
    btn.style.background = '';
    btn.classList.toggle('forced', S.forcedOffline);
    btn.classList.toggle('is-offline', !effectivelyOnline);
    btn.setAttribute('aria-pressed', String(!!S.forcedOffline));
  }
}

const NET = {
  toggle() {
    if (!S.online && !S.forcedOffline) { toast(NET_T('No network connection — connect to the internet first')); return; }
    S.forcedOffline = !S.forcedOffline;
    _save(LS.FORCED_OFFLINE, S.forcedOffline);
    if (S.forcedOffline) toast(NET_T('Offline mode on — all network requests blocked'));
    else {
      toast(NET_T('Online mode restored — network requests allowed'));
      if (PSYNC._timer) PSYNC.pushNow();
      if (typeof WEEKLY !== 'undefined') WEEKLY.retryUnsynced();
    }
    _updateNetBtn();
    _updateOfflineWarn();
  }
};

window.NET = NET;

window.addEventListener('online', async () => {
  if (typeof NETCHECK !== 'undefined' && NETCHECK.reset) NETCHECK.reset();
  const reallyOnline = await NETCHECK.ping();
  if (!reallyOnline) return;
  if (!S.forcedOffline) {
    toast(NET_T('Back online'));
    if (PSYNC._timer) PSYNC.pushNow();
    if (typeof WEEKLY !== 'undefined') WEEKLY.retryUnsynced();
    try { if (typeof USER_REPORT !== 'undefined' && USER_REPORT.flush) USER_REPORT.flush(); } catch (e) { window.warnCaught && window.warnCaught('js/features/net-toggle.js', e); }
  } else {
    toast(NET_T('Network restored — still in forced offline mode'));
  }
});

setTimeout(() => { try { if (typeof USER_REPORT !== 'undefined' && USER_REPORT.flush) USER_REPORT.flush(); } catch (e) { window.warnCaught && window.warnCaught('js/features/net-toggle.js', e); } }, 8000);

window.addEventListener('offline', () => {
  const wasForcedOff = S.forcedOffline;
  S.online = false;
  if (!wasForcedOff) toast(NET_T('Network lost — switched to offline mode automatically'));
  _updateNetBtn();
  _updateOfflineWarn();
});