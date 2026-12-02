#!/usr/bin/env node
// tools/check-parity.mjs — the same release must agree on its version everywhere:
// the web app, its service worker, and (when this checkout includes it) the APK.
// A stale SW_BUILD or an APK left on the previous version is exactly how an
// installed device keeps running an old shell. Exits 1 on any mismatch.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/* The APK checkout has lived in two places: beside the web app and beside the
 * frontend folder. Check both, so the mobile copies are never silently skipped. */
const MOBILE = [
  path.resolve(ROOT, '..', 'abhyas-mobile'),
  path.resolve(ROOT, '..', '..', 'abhyas-mobile')
].find(p => fs.existsSync(p)) || null;

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null);
const first = (src, re) => { const m = src && src.match(re); return m ? m[1] : null; };

const webPkg = JSON.parse(read(path.join(ROOT, 'package.json')) || '{}').version || null;
const appVer = first(read(path.join(ROOT, 'js', 'core', 'version.js')), /APP_VERSION\s*=\s*'([^']+)'/);
const cfgVer = first(read(path.join(ROOT, 'js', 'core', 'config.js')), /APP_VERSION\s*=\s*'([^']+)'/);
const swBuild = first(read(path.join(ROOT, 'sw.js')), /SW_BUILD\s*=\s*'([^']+)'/);
const metaVer = (page) => first(read(path.join(ROOT, page)), /abhyas-version"\s+content="([^"]+)"/);

const checks = [
  ['package.json', webPkg],
  ['js/core/version.js', appVer],
  ['js/core/config.js', cfgVer],
  ['index.html', metaVer('index.html')],
  ['user.html', metaVer('user.html')],
  ['sw.js (SW_BUILD)', swBuild]
];

if (MOBILE) {
  const mPkg = JSON.parse(read(path.join(MOBILE, 'package.json')) || '{}').version || null;
  checks.push(['../abhyas-mobile/package.json', mPkg]);
  checks.push(['../abhyas-mobile/android/app/build.gradle', first(read(path.join(MOBILE, 'android', 'app', 'build.gradle')), /versionName\s+"([^"]+)"/)]);
  const wwwSw = first(read(path.join(MOBILE, 'www', 'sw.js')), /SW_BUILD\s*=\s*'([^']+)'/);
  if (wwwSw) checks.push(['../abhyas-mobile/www/sw.js (SW_BUILD)', wwwSw]);
}

const expected = webPkg;
const bad = checks.filter(([, v]) => v !== expected);
for (const [where, v] of checks) {
  console.log((v === expected ? '  ok   ' : '  FAIL ') + where + ': ' + (v == null ? '(missing)' : v));
}
if (bad.length) {
  console.error('check-parity: expected ' + expected + ' everywhere; ' + bad.length + ' copy/copies disagree.');
  process.exit(1);
}
console.log('check-parity: all ' + checks.length + ' copies are ' + expected + (MOBILE ? '' : ' (mobile checkout not present, skipped)') + '.');
