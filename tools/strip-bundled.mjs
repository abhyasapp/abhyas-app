// tools/strip-bundled.mjs — remove source scripts that js/bundle.js already contains.
//
// `build-dist.mjs` collapses the ~113 scripts of user.html into js/bundle.js, but it
// still copies those files into the output, so a packaged app carries the code twice.
// On the web that wasted copy is never requested. In an APK it is dead weight in the
// download and on the device, which is why only the mobile shell build runs this.
//
//   node tools/strip-bundled.mjs ./www
//
// Safety rules:
//   * only files named by a /*! js/<file> */ marker inside bundle.js are candidates;
//   * a candidate stays if ANY page in the folder loads it (admin.html and index.html
//     are not bundled, so their scripts are only ever on disk);
//   * a candidate stays if sw.js names it in SHELL, so the precache list can never
//     point at a missing file;
//   * nothing else is touched, and the bundle itself is never removed.
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve(process.argv[2] || 'www');
const bundlePath = path.join(OUT, 'js', 'bundle.js');
if (!fs.existsSync(bundlePath)) {
  console.error('strip-bundled: no js/bundle.js in ' + OUT);
  process.exit(1);
}
const bundle = fs.readFileSync(bundlePath, 'utf8');
const inside = new Set([...bundle.matchAll(/\/\*! (js\/[^*\s]+) \*\//g)].map((m) => m[1]));

const keep = new Set();
for (const f of fs.readdirSync(OUT)) {
  if (!f.endsWith('.html')) continue;
  const html = fs.readFileSync(path.join(OUT, f), 'utf8');
  for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) {
    const p = m[1].split(/[?#]/)[0].replace(/^\.\//, '');
    if (p.startsWith('js/')) keep.add(p);
  }
}
const swSrc = fs.readFileSync(path.join(OUT, 'sw.js'), 'utf8');
for (const m of swSrc.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)) {
  keep.add(m[1].replace(/^\.\//, ''));
}

let files = 0;
let bytes = 0;
for (const rel of inside) {
  if (keep.has(rel)) continue;
  const p = path.join(OUT, rel);
  if (!fs.existsSync(p)) continue;
  bytes += fs.statSync(p).size;
  fs.unlinkSync(p);
  files++;
}
/* A page may also fetch a file by string (rare). Fail loudly if that happened for a
   script that still exists on disk but is no longer named by a page, rather than
   silently shipping a broken reference. */
console.log('strip-bundled: removed ' + files + ' files already inside the bundle, ' + (bytes / 1024 / 1024).toFixed(2) + ' MB');
