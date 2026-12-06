// tests/qna-slice.test.js — `_slice`, the operation that files pages: cutting
// one question out of the paper.
//
// A wrong page range here does not throw and does not look wrong in the
// preview: it quietly files the neighbouring pages under a question. So these
// run the real PDF engine the page itself loads (the vendored pdf-lib) over a
// real PDF, and identify every copied page by its own width.
//
// pdf-lib and the splitter live in one vm context on purpose: pdf-lib rejects
// an array from another realm ("must be of type Array, but was actually of
// type Array"), which would test the harness instead of the splitter.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT } from './helpers/load-globals.js';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^\uFEFF/, '');
const sandbox = { console, TextEncoder, TextDecoder, atob, btoa };
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
const ctx = vm.createContext(sandbox);
for (const f of ['tools/vendor/pdf-lib/pdf-lib.min.js', 'js/admin/features/qna.js']) {
  vm.runInContext(read(f), ctx, { filename: f });
}

/* Page n of the test paper is 400+n points wide, so a copied page identifies
   itself: 400+n → n. Six pages, each carrying its own text frame. */
vm.runInContext(`
  window.__paper = async function(){
    const doc = await PDFLib.PDFDocument.create();
    for (let n = 1; n <= 6; n++) {
      doc.addPage([400 + n, 600]).drawText('PAGE ' + n, { x: 40, y: 500, size: 24 });
    }
    return doc.save();
  };
  window.__shape = async function(bytes){
    const doc = await PDFLib.PDFDocument.load(bytes);
    return { pages: doc.getPageCount(), from: doc.getPages().map(p => Math.round(p.getWidth()) - 400) };
  };
  window.__slice = async function(start, end){
    const src = await window.__paper();
    return {
      sliced: await window.__shape(await QNA_ADMIN._slice(src, start, end)),
      source: await window.__shape(src)
    };
  };
`, ctx, { filename: 'slice harness' });

const slice = (start, end) => vm.runInContext(`window.__slice(${start}, ${end})`, ctx);

describe('slicing one question out of the paper', () => {
  it('copies exactly the pages of its range, and nothing else', async () => {
    const r = await slice(2, 4);
    expect(r.sliced).toEqual({ pages: 3, from: [2, 3, 4] });
    /* slicing works on a copy: the paper a teacher picked is unchanged */
    expect(r.source).toEqual({ pages: 6, from: [1, 2, 3, 4, 5, 6] });
  });

  it('files a one-page question and the paper’s last page without losing it', async () => {
    expect((await slice(3, 3)).sliced).toEqual({ pages: 1, from: [3] });
    expect((await slice(6, 6)).sliced).toEqual({ pages: 1, from: [6] });
  });

  it('gives every page of the paper to exactly one question', async () => {
    const filed = [];
    for (const [start, end] of [[1, 2], [3, 3], [4, 6]]) {
      const r = await slice(start, end);
      expect(r.sliced.pages).toBe(end - start + 1);
      filed.push(...r.sliced.from);
    }
    expect(filed).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
