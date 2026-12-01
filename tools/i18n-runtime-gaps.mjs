#!/usr/bin/env node
/* tools/i18n-runtime-gaps.mjs — T('…') keys with no Nepali line.
 *
 *   node tools/i18n-runtime-gaps.mjs
 *
 * check-i18n only reads three scripts, so a T('Accuracy') label added in a
 * fourth file ships in English inside a Nepali screen and nothing notices.
 * This lists those keys. Run it before touching i18n.js.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function dictionary() {
  const src = fs.readFileSync(path.join(ROOT, 'js/core/i18n.js'), 'utf8');
  const block = src.slice(src.indexOf('const NE = {'), src.indexOf('const DICTS'));
  const re = /^\s{4}(['"])((?:\\.|(?!\1)[\s\S])*?)\1\s*:/gm;
  const out = new Set();
  let m;
  while ((m = re.exec(block))) out.add(m[2].replace(/\\'/g, "'").replace(/\\"/g, '"'));
  return out;
}

function files(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== 'admin') files(full, out); }
    else if (e.name.endsWith('.js')) out.push(full);
  }
  return out;
}

export function gaps() {
  const have = dictionary();
  const re = /\b(?:I18N\.t|T)\(\s*'((?:\\.|[^'\\])*)'/g;
  const missing = new Map();
  for (const file of files(path.join(ROOT, 'js'))) {
    const src = fs.readFileSync(file, 'utf8');
    let m;
    re.lastIndex = 0;
    while ((m = re.exec(src))) {
      const key = m[1].replace(/\\'/g, "'");
      if (have.has(key)) continue;
      if (!missing.has(key)) missing.set(key, new Set());
      missing.get(key).add(path.relative(ROOT, file).replace(/\\/g, '/'));
    }
  }
  return missing;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const m = gaps();
  if (!m.size) { console.log('i18n runtime: every T(…) key has a Nepali line'); process.exit(0); }
  console.log(m.size + ' keys with no Nepali line:');
  for (const [k, where] of m) console.log('  ' + JSON.stringify(k) + '   <- ' + [...where].join(', '));
}
