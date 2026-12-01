#!/usr/bin/env node
/* tools/check-toasts.mjs — the untranslated-toast backlog may only shrink.
 *
 *   node tools/check-toasts.mjs          exit 1 when the count went up
 *   node tools/check-toasts.mjs --list   print every toast still in English
 *
 * A message a student sees should follow the app's language. check-i18n only
 * sees data-i18n attributes and T()/I18N.t() calls in three files, so a
 * toast('Saved') added anywhere else shipped in English and nothing noticed:
 * 306 message literals were untranslated when this tool was written.
 *
 * Demanding zero in one release would mean 306 blind edits, so the gate keeps
 * an honest number instead: tools/i18n-backlog.json holds how many are left,
 * and the count may fall but never rise. Wrap one, lower the number.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(ROOT, 'tools', 'i18n-backlog.json');

/* The student app only. The admin console is used by the owner in English. */
const SKIP = [path.join(ROOT, 'js', 'admin'), path.join(ROOT, 'js', 'bundle.js')];

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (SKIP.some(s => full === s || full.startsWith(s + path.sep))) continue;
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

/* toast('text') or toast("text") — a literal straight into the toast call, so it
   bypasses I18N. toast(T('text')) and toast(someVariable) are not counted. */
const LITERAL = /\btoast\(\s*(['"])((?:\\.|(?!\1)[\s\S])*?)\1/g;

export function untranslatedToasts() {
  const found = [];
  for (const file of walk(path.join(ROOT, 'js'))) {
    const src = fs.readFileSync(file, 'utf8');
    let m;
    LITERAL.lastIndex = 0;
    while ((m = LITERAL.exec(src))) {
      const line = src.slice(0, m.index).split('\n').length;
      found.push({ file: path.relative(ROOT, file).replace(/\\/g, '/'), line, text: m[2] });
    }
  }
  return found;
}

export function baseline() {
  try {
    const v = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    return Number(v.unwrappedToasts);
  } catch (e) {
    return null;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const found = untranslatedToasts();
  const have = baseline();
  if (process.argv.includes('--list')) {
    console.log(found.map(f => `${f.file}:${f.line}  ${JSON.stringify(f.text)}`).join('\n'));
  }
  if (have == null) {
    console.error('i18n toasts: tools/i18n-backlog.json is missing or unreadable');
    process.exit(1);
  }
  if (found.length > have) {
    const extra = found
      .filter(f => !/T\('/.test(f.text))
      .slice(-Math.min(found.length - have, 40));
    console.error(
      `i18n toasts: ${found.length} messages are still in English, the recorded limit is ${have}.\n` +
      'Wrap the new one in T(\'…\') and add its Nepali line to js/core/i18n.js:\n  ' +
      extra.map(f => `${f.file}:${f.line} ${JSON.stringify(f.text)}`).join('\n  ')
    );
    process.exit(1);
  }
  const left = have - found.length;
  console.log(
    `i18n toasts: ${found.length} untranslated messages (limit ${have})` +
    (left > 0 ? ` — ${left} fewer than the record. Lower tools/i18n-backlog.json to ${found.length}.` : '')
  );
}
