// tools/build-dist.mjs — build the PUBLISHED site into dist/ (or the folder given as argv[2]).
//
// The repository keeps one <script> per source file, which is what you edit, test and
// review. Published as-is that is 103 requests before the first screen. This script
// produces a copy where those scripts are ONE file (js/bundle.js), plus the service
// worker's precache list rewritten to match. On a throttled "slow 4G" cold load this
// took the learner page from ~5.5 s to ~4.1 s and from 121 requests to 22.
//
// Nothing generated is ever committed: the source tree stays unbundled and the CI
// deploy job (.github/workflows/pages.yml) runs this before publishing, so a forgotten
// rebuild can never ship stale code.
//
// Safety rules the bundle follows:
//   * the files are concatenated in the page's own order, NOT wrapped, so top-level
//     `const` / function declarations stay global exactly as separate classic scripts;
//   * each file is minified on its own with whitespace only (no identifier renaming), so
//     global names other scripts and inline handlers rely on are untouched;
//   * every file is announced by a /*! js/<file> */ marker comment so a stack trace line
//     can be traced back to its source file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { transform } from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
const SKIP_DIRS = new Set(['.git', '.github', 'node_modules', 'tests', 'tools', 'docs', 'dist', 'coverage', '.vscode', 'shots', '.playwright-cli', '.aistudio', 'public']);
const SKIP_FILES = /^(package(-lock)?\.json|eslint\.config\.mjs|vitest\.config\.mjs|server\.js|\.env(\..+)?|\.editorconfig|\.gitattributes|\.gitignore|README\.md|SECURITY\.md)$/;

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) copyTree(path.join(src, e.name), path.join(dst, e.name)); continue; }
    if (SKIP_FILES.test(e.name)) continue;
    fs.copyFileSync(path.join(src, e.name), path.join(dst, e.name));
  }
}

fs.rmSync(OUT, { recursive: true, force: true });
copyTree(ROOT, OUT);
// The pages load their fonts and icon font from tools/vendor at runtime, so that one
// folder of `tools/` is part of the site.
copyTree(path.join(ROOT, 'tools', 'vendor'), path.join(OUT, 'tools', 'vendor'));

const SCRIPT_RE = /<script defer src="(js\/[^"]+)"><\/script>/g;
const htmlPath = path.join(OUT, 'user.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const files = [...html.matchAll(SCRIPT_RE)].map((m) => m[1]);
if (!files.length) throw new Error('build-dist: no <script defer src="js/..."> tags found in user.html');

let rawBytes = 0;
const parts = [];
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\uFEFF/, '');
  rawBytes += Buffer.byteLength(src);
  let code;
  try {
    /* minifySyntax folds constants and removes dead branches. Identifiers are
       still never renamed: inline handlers and other scripts reach for globals
       by name (tests/build-dist.test.js checks this). */
    code = (await transform(src, { loader: 'js', minifyWhitespace: true, minifySyntax: true, minifyIdentifiers: false, legalComments: 'none' })).code;
  } catch (e) {
    throw new Error('build-dist: ' + f + ' does not parse: ' + (e.errors ? e.errors[0].text : e.message), { cause: e });
  }
  parts.push('/*! ' + f + ' */\n' + code.replace(/\s+$/, '') + '\n;');
}
const bundle = parts.join('\n');

/* The bundle is parsed on the critical path of every cold start, and this is
   a budget-Android audience. The gate makes growth a decision instead of a
   surprise: raise it deliberately, with the numbers in the commit message.
   Raised from 1200 -> 1240 KB for dashboard Weak-Topic Heatmap & Readiness Ring + NE i18n.
   Raised from 1240 -> 1250 KB for preview proxy routing wrapper, IQ chapter support, and bilingual strings (1242 KB measured).
   Raised from 1250 -> 1280 KB for automatic once-daily Google Drive + QDB cache backup/restore, chapter-level offline filters, and inline chapter download bar (1271 KB measured).
   Raised from 1280 -> 1295 KB for Gandaki Civil First syllabus weighting, merged daily/hourly challenge tabs, and PDF viewer thumbnail rail, zoom presets, reading themes, and shortcuts popover (~1281 KB measured).
   Raised from 1295 -> 1310 KB for v3.06 hub consolidation (Sprint+Timetable tabs, Offline+Local tabs), Home Priority Alert Strip, Topbar streak pill, Command Palette chapter/PDF indexing, Chapter modal offline pack + PDF shortcuts, and Misconceptions Radar (~1305 KB measured).
   Raised from 1310 -> 1335 KB for v3.07 cache-first background revalidation, Guided Daily Loop cockpit, 3-tab Slide-Over Reference Drawer (Formulas, Chapter PDFs, My Note), and Custom Paper Composer live summary (~1327 KB measured).
   Raised from 1335 -> 1345 KB for 3-page GK/IQ/Tech Daily Paper navigation, Gandaki Paper I weighted readiness + negative-marking projection, unified Study Library/Reset center, and adaptive weak-chapter prioritization (~1339 KB measured).
   Raised from 1345 -> 1370 KB for Quick Rough Pad (canvas + scratchpad), expanded exam shortcuts, topic-wise result analytics + review search, live Sync Diagnostics drawer, and expanded NE translations (~1359 KB measured).
   Raised from 1370 -> 1395 KB for Objective Q&A packs, Subjective Group A–D + inline PDF JSON answer decoding, and Trial vs Paid ACCESS_GATE controls (~1389 KB measured).
   Raised from 1395 -> 1410 KB for v3.12 Koshi/Sangh/Gandaki readiness tracks, -0.2 simulator, formula matching, 4-tag SRS, subjective rubric, PDF zoom/dark contrast, and NE translations (~1397 KB measured).
   Raised from 1410 -> 1490 KB for Batch 1/2 UI/UX work: tutorial rewrite, empty states, library unified search, PDF bookmarks, weekly goal and share card, Insights labels, and the matching Nepali lines (~1462 KB measured). Leaves room for the Settings home shell.
   Raised from 1490 -> 1550 KB for v3.13/v3.14 upgrades: Exam Focus mode & streamlined Tools menu, Rough Pad question pin, Custom Formulas + Cheat-Sheet modal, Multi-page Upload Staging & 5m cutoff alerts, Streak Shields, Adaptive Weak-Topic Drills, Model Answer & Rubric Comparison viewer, Weekly Peer Percentiles, empty-state CTAs, and Nepali translations (1529 KB measured). */
const BUDGET_KB = 1550;
const bundleKb = Buffer.byteLength(bundle) / 1024;
if (bundleKb > BUDGET_KB) {
  throw new Error('build-dist: js/bundle.js is ' + bundleKb.toFixed(0) + ' KB, over the ' + BUDGET_KB +
    ' KB budget. Move a feature out of the shell, or raise BUDGET_KB here and say why.');
}

fs.writeFileSync(path.join(OUT, 'js', 'bundle.js'), bundle);

/* The stylesheet is parsed on every cold start too, and it shipped unminified:
   218 KB -> 190 KB, with the same gzip. Only first-party css/ is touched, so the
   vendored icon and KaTeX sheets stay byte-for-byte as published. */
let cssBefore = 0;
let cssAfter = 0;
for (const f of fs.readdirSync(path.join(OUT, 'css'))) {
  if (!f.endsWith('.css')) continue;
  const p = path.join(OUT, 'css', f);
  const src = fs.readFileSync(p, 'utf8');
  cssBefore += Buffer.byteLength(src);
  try {
    const out = (await transform(src, { loader: 'css', minify: true })).code;
    fs.writeFileSync(p, out);
    cssAfter += Buffer.byteLength(out);
  } catch (e) {
    throw new Error('build-dist: css/' + f + ' does not parse: ' + e.message, { cause: e });
  }
}

// user.html: one tag where the first script was, the others removed.
let first = true;
html = html.replace(SCRIPT_RE, () => { if (first) { first = false; return '<script defer src="js/bundle.js"></script>'; } return ''; });
html = html.replace(/\n{3,}/g, '\n\n');
fs.writeFileSync(htmlPath, html);

// sw.js: precache the bundle instead of the 103 files it contains.
const swPath = path.join(OUT, 'sw.js');
let sw = fs.readFileSync(swPath, 'utf8');
// SW_BUILD must track APP_VERSION, or the browser never sees a new worker and the
// deployed fix never reaches an installed device. Fail the build rather than ship a stale marker.
const _appVer = fs.readFileSync(path.join(ROOT, 'js', 'core', 'version.js'), 'utf8').match(/APP_VERSION\s*=\s*'([^']+)'/)?.[1];
const _swBuild = sw.match(/SW_BUILD\s*=\s*'([^']+)'/)?.[1];
if (_appVer && _swBuild && _appVer !== _swBuild) throw new Error('build-dist: SW_BUILD (' + _swBuild + ') does not match APP_VERSION (' + _appVer + '). Bump SW_BUILD in sw.js.');
const bundled = new Set(files.map((f) => './' + f));
sw = sw.replace(/const SHELL = \[([\s\S]*?)\];/, (_all, body) => {
  const entries = [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((e) => !bundled.has(e));
  entries.push('./js/bundle.js');
  return 'const SHELL = [\n  ' + entries.map((e) => "'" + e + "'").join(',\n  ') + '\n];';
});
fs.writeFileSync(swPath, sw);

const gz = zlib.gzipSync(bundle).length;
console.log('build-dist: ' + files.length + ' scripts -> js/bundle.js');
console.log('  source ' + (rawBytes / 1024).toFixed(0) + ' KB -> ' + (bundle.length / 1024).toFixed(0) + ' KB minified -> ' + (gz / 1024).toFixed(0) + ' KB gzip');
console.log('  css ' + (cssBefore / 1024).toFixed(0) + ' KB -> ' + (cssAfter / 1024).toFixed(0) + ' KB minified');
console.log('  budget ' + bundleKb.toFixed(0) + '/' + BUDGET_KB + ' KB used');
console.log('  output: ' + path.relative(process.cwd(), OUT));
