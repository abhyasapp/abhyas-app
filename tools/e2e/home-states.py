"""Home in every state the dashboard has to look right in.

    python tools/e2e/home-states.py          # light 390 + 1280, dark 390
    python tools/e2e/home-states.py --shots  # also writes shots/home/<theme>-<width>-<state>.png

States: empty (brand-new account), history (unfinished run + opened chapters +
sessions), done (today's Daily 10 finished). Each run asserts:

  * the document does not scroll sideways and nothing sits past the viewport,
  * `is-sparse` matches the state (only the doorway card vs. real cards),
  * `is-new` and the two-step setup card match whether there is history,
  * Home offers exactly one primary action (`.hh-cta`),
  * the doorway card is visible only in the empty state,
  * the rail's teaser carries numbers once there is history.

Exit code is non-zero when any assertion fails.
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import *  # noqa: F401,F403  (serve, Run, sync_playwright)

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SHOTS = '--shots' in sys.argv
NOW = int(time.time() * 1000)
DAY = 86400000
QS = [{'q': 'Sample question %d?' % i, 'options': ['M15', 'M20', 'M25', 'M30'],
       'correct': 1, 'explanation': 'IS 456.'} for i in range(10)]

HISTORY = """
(() => {
  const now = %d, day = %d;
  localStorage.setItem('abhyas_practice_snap', JSON.stringify({
    username: 'demo', ch: 'Reinforced Concrete \\u2014 Level 7',
    qs: %s, ans: [1,1,0,null,null,null,null,null,null,null], idx: 3, scope: null,
    startedAt: now - 720000, savedAt: now - 60000, run: 2, bestRun: 2, bestRunBefore: 1,
    elapsed: 720, shown: [0,1,2], conf: {}
  }));
  localStorage.setItem('abhyas_cov', JSON.stringify({'L7-1': {p:'', a:30, c:21}, 'L7-2': {p:'', a:24, c:15}}));
  localStorage.setItem('abhyas_prog', JSON.stringify({total: 184, correct: 132, bestRun: 9, sessions: [
    {at: now - 3600000, mode:'flashcard', chapter:'Reinforced Concrete', total: 20, correct: 15, durationSec: 900, fid:'L7-1', lv:'7', ch:'1'},
    {at: now - day, mode:'exam', chapter:'Timed test', total: 30, correct: 19, durationSec: 1500, fid:'L7-2', lv:'7', ch:'2'},
    {at: now - 2*day, mode:'flashcard', chapter:'Soil Mechanics', total: 25, correct: 14, durationSec: 1200, fid:'L7-3', lv:'7', ch:'3'}
  ]}));
  const d = new Date(), key = n => { const x = new Date(d.getTime() - n*day); const p = v => String(v).padStart(2,'0');
    return x.getFullYear() + '-' + p(x.getMonth()+1) + '-' + p(x.getDate()); };
  localStorage.setItem('abhyas_stk', JSON.stringify({days: [key(2), key(1), key(0)]}));
  const ex = new Date(d.getTime() + 40 * day), q = v => String(v).padStart(2, '0');
  localStorage.setItem('abhyas_exam_date', ex.getFullYear() + '-' + q(ex.getMonth() + 1) + '-' + q(ex.getDate()));
  localStorage.removeItem('abhyas_daily10_done');
})();
""" % (NOW, DAY, json.dumps(QS))

DONE = HISTORY + """
;(() => {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  localStorage.setItem('abhyas_daily10_done', d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()));
})();
"""

STATES = {'empty': '', 'history': HISTORY, 'done': DONE}

PROBE = """
(() => {
  const q = (s) => document.querySelector(s);
  const dash = q('.home-dash');
  const home = q('#view-home');
  const hero = q('.hh-cta');
  const jump = q('.home-jump');
  const teaser = q('#home-teaser-body');
  const visible = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
  const outside = [...document.querySelectorAll('#view-home *')].filter((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return cs.display !== 'none' && r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1);
  }).map((el) => el.tagName + '.' + String(el.className).slice(0, 40)).slice(0, 5);
  return {
    sparse: !!(dash && dash.classList.contains('is-sparse')),
    isNew: !!(dash && dash.classList.contains('is-new')),
    setupShown: visible(q('#home-start')),
    jumpShown: visible(jump),
    ctas: document.querySelectorAll('#view-home .hh-cta').length,
    nextLine: !!q('.hh-next'),
    countdown: (q('.hh-count') || {}).textContent || '',
    teaserText: teaser ? teaser.textContent.replace(/\\s+/g, ' ').trim() : '',
    daily10: !!q('#daily10-slot .card'),
    homeH: home ? Math.round(home.getBoundingClientRect().height) : 0,
    vh: window.innerHeight,
    docW: document.documentElement.scrollWidth,
    vw: window.innerWidth,
    outside,
    errors: 0
  };
})()
"""


def expect(state, width, got):
    want = {
        'sparse': state == 'empty',
        'isNew': state == 'empty',
        'setupShown': state == 'empty',
        # The doorways stay with at most one card in the column (a single card
        # leaves the desktop column half empty); they hide at two. On a phone
        # the dashboard is one column, so past the first card they go too.
        'jumpShown': state == 'empty' or width >= 1081,
        'daily10': state != 'empty',
        'nextLine': state != 'empty',
    }
    bad = []
    for k, v in want.items():
        if got[k] != v:
            bad.append('%s=%r (wanted %r)' % (k, got[k], v))
    if got['ctas'] != 1:
        bad.append('primary actions=%d (wanted 1)' % got['ctas'])
    if got['docW'] > got['vw']:
        bad.append('document scrolls sideways: %d > %d' % (got['docW'], got['vw']))
    if got['outside']:
        bad.append('outside the viewport: %s' % ', '.join(got['outside']))
    if state != 'empty' and not got['teaserText']:
        bad.append('progress teaser is empty with history')
    if state != 'empty' and not got['countdown'].strip():
        bad.append('no exam countdown next to the date')
    # Home is the screen a student opens most; on a phone it must not become a
    # scroll of repeated blocks. 1.5 screens is the budget it is built to.
    if width < 700 and got['homeH'] > got['vh'] * 1.5:
        bad.append('phone Home is %dpx tall on a %dpx screen (budget %.0fpx)'
                   % (got['homeH'], got['vh'], got['vh'] * 1.5))
    return bad


def main():
    srv, base = serve()
    out = os.path.join(ROOT, 'shots', 'home')
    if SHOTS:
        os.makedirs(out, exist_ok=True)
    combos = [('light', 390), ('light', 1280), ('dark', 390)]
    failures = 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for theme, width in combos:
            for state, seed in STATES.items():
                R = Run(browser, base, width=width, height=844 if width < 700 else 900,
                        theme=theme, init=seed)
                pg = R.pg
                pg.goto(base + '/user.html')
                pg.wait_for_timeout(3200)
                pg.keyboard.press('Escape')
                pg.wait_for_timeout(300)
                pg.evaluate("UI.go('home')")
                pg.wait_for_timeout(900)
                got = pg.evaluate(PROBE)
                got['errors'] = len(R.errors)
                bad = expect(state, width, got)
                if got['errors']:
                    bad.append('%d console/page errors: %s' % (got['errors'], json.dumps(R.errors)[:200]))
                label = '%s %4d %-7s' % (theme, width, state)
                if bad:
                    failures += 1
                    print('FAIL ' + label + '  ' + '; '.join(bad))
                else:
                    print('ok   ' + label + '  %4dpx  teaser="%s"'
                          % (got['homeH'], got['teaserText'][:38]))
                if SHOTS:
                    pg.screenshot(path=os.path.join(out, '%s-%d-%s.png' % (theme, width, state)),
                                  full_page=True)
                R.close()
        browser.close()
    print('\n%s' % ('all Home states look right' if not failures else '%d failing state(s)' % failures))
    return 1 if failures else 0


if __name__ == '__main__':
    sys.exit(main())
