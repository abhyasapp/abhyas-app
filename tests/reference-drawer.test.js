// tests/reference-drawer.test.js — Slide-Over Study Reference Drawer (Formulas + PDFs + Notes).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootPage } from '../tools/lib/boot-page.mjs';
import { ROOT } from './helpers/load-globals.js';

describe('Slide-Over Reference Drawer (3.07)', () => {
  let p;
  beforeAll(async () => {
    p = await bootPage(ROOT, 'user.html', {
      fetchReply: () => 'window.ChapterData = window.ChapterData || [];',
      waitMs: 900,
    });
  }, 120000);
  afterAll(() => p && p.close());

  it('exposes FORMULAS and REF_DRAWER aliases and stays locked during active timed exams', async () => {
    const out = await p.ev(`(() => {
      document.getElementById('res-wrap').style.display = 'none';
      S.quiz = { active: true, mode: 'exam', idx: 0, qs: [{ q: 'Calculate Euler buckling load' }] };
      FORMULAS.open();
      const blockedBox = document.getElementById('formula-drawer-bg');
      const lockedHidden = !blockedBox || blockedBox.hidden === true;

      S.quiz.mode = 'practice';
      REF_DRAWER.open();
      const openBox = document.getElementById('formula-drawer-bg');
      const opened = !!(openBox && openBox.hidden === false);
      const html = openBox ? openBox.innerHTML : '';
      FORMULAS.close();
      S.quiz.active = false;
      return { aliasSame: window.REF_DRAWER === window.FORMULAS, lockedHidden, opened, html };
    })()`);

    expect(out.aliasSame).toBe(true);
    expect(out.lockedHidden).toBe(true);
    expect(out.opened).toBe(true);
    expect(out.html).toContain('Formulas');
    expect(out.html).toContain('Chapter PDFs');
    expect(out.html).toContain('My Note');
    expect(out.html).toContain('Matched topic: <b>Structures</b>');
  });

  it('unlocks on Results and matches Chapter PDFs + syncs My Note edits back to QNOTE', async () => {
    const out = await p.ev(`(() => {
      document.getElementById('res-wrap').style.display = '';
      S.quiz = {
        active: false,
        mode: 'exam',
        idx: 0,
        ch: 'Geotech Foundation',
        qs: [{ uid: 'lv7_1_q1', lv: 'level7', ch: '1', q: 'Terzaghi bearing capacity of clay foundation' }]
      };
      if (typeof STUDYDOCS !== 'undefined') {
        STUDYDOCS.loaded = true;
        STUDYDOCS.docs = [
          { id: 'doc-geo', title: 'Foundation Bearing Notes', chapterId: 'soil_1', category: 'notes', description: 'Terzaghi clay soil foundation' },
          { id: 'doc-misc', title: 'General Road Safety', chapterId: 'road_1', category: 'notes', description: 'Bitumen tests' }
        ];
      }
      const resSlot = document.createElement('div');
      resSlot.id = 'res-note-0';
      document.body.appendChild(resSlot);

      FORMULAS.openForResult(0, 'pdfs');
      const pdfHtml = document.getElementById('fd-list').innerHTML;

      FORMULAS.setTab('note');
      const noteHtml = document.getElementById('fd-list').innerHTML;
      const ta = document.querySelector('#fd-note-slot textarea, #fd-list textarea');
      if (ta) {
        ta.value = 'Remember Nc = 5.7 for pure clay';
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
      let qnoteCalls = 0;
      const origRender = QNOTE.render;
      QNOTE.render = (slotId, q) => { qnoteCalls++; return origRender.call(QNOTE, slotId, q); };
      FORMULAS.close();
      QNOTE.render = origRender;
      resSlot.remove();
      document.getElementById('res-wrap').style.display = 'none';

      return { pdfHtml, noteHtml, qnoteCalls };
    })()`);

    expect(out.pdfHtml).toContain('Foundation Bearing Notes');
    expect(out.pdfHtml).toContain('matched to <b>');
    expect(out.noteHtml).toContain('Active question');
    expect(out.qnoteCalls).toBeGreaterThanOrEqual(1);
  });
});
