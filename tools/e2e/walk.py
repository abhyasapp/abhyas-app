import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from harness import *
srv,base=serve()
theme=sys.argv[1] if len(sys.argv)>1 else 'light'
width=int(sys.argv[2]) if len(sys.argv)>2 else 390
tot_err=0; tot_ax=0; tot_ov=0

# Two questions are enough to render the flashcard and the timed-test screens.
QUIZ_QS=questions(2)

# An element inside the quiz shell whose right edge passes the viewport is
# clipped even when the page cannot scroll, because the shell is fixed. Hidden
# nodes measure zero, so they never reach the comparison.
CLIP = """
() => {
  const vw = document.documentElement.clientWidth;
  return [...document.querySelectorAll('#quiz-wrap *')]
    .map(el => [el.getBoundingClientRect(), el.id || el.className || el.tagName])
    .filter(([r]) => r.right - vw > 1)
    .map(([r, name]) => name + ' +' + Math.round(r.right - vw) + 'px')
    .slice(0, 4);
}
"""

with sync_playwright() as p:
    b=p.chromium.launch(); R=Run(b,base,width=width,height=844 if width<700 else 800,theme=theme)
    pg=R.pg; pg.goto(base+'/user.html'); pg.wait_for_timeout(3500); pg.keyboard.press('Escape'); pg.wait_for_timeout(300)   # dismiss the welcome dialog so it cannot mask page-level issues
    views=pg.evaluate("[...document.querySelectorAll('.view')].map(v=>v.id.replace('view-',''))")
    print(f'--- {theme} @{width}px  boot errors:',R.errors)
    tot_err+=len(R.errors)
    for v in views:
        R.errors.clear()
        pg.evaluate(f"UI.go('{v}')"); pg.wait_for_timeout(700)
        on=pg.evaluate(f"document.getElementById('view-{v}').classList.contains('on')")
        ov=pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        ax=R.axe()
        flag='OK ' if on and not R.errors and not ax and ov<=0 else 'BAD'
        print(f'{flag} {v:10s} shown={on} errors={len(R.errors)} axe={len(ax)} overflowPx={ov}')
        for e in R.errors[:3]: print('     ERR',e)
        for a in ax[:3]:
            print('     AXE',a['id'],len(a['nodes']),a['nodes'][0]['target'][0][:70],'|',(a['nodes'][0].get('any') or a['nodes'][0].get('all') or a['nodes'][0].get('none'))[0]['message'][:90])
        tot_err+=len(R.errors); tot_ax+=len(ax); tot_ov+= 1 if ov>0 else 0

    # The quiz screens live in #quiz-wrap, outside every .view, so the loop above
    # cannot reach them: the flashcard nav clipped by 4px at 320px and the results
    # toolbar both hid there. Start a real quiz in each mode on the page already
    # booted above and measure it.
    for mode in ('flashcard','exam'):
        R.errors.clear()
        pg.evaluate("([qs,mode]) => QUIZ.startWith(qs,mode,'Walk check')",[QUIZ_QS,mode])
        pg.wait_for_timeout(900)
        ov=pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        clipped=pg.evaluate(CLIP)
        ax=R.axe()
        flag='OK ' if not R.errors and not ax and ov<=0 and not clipped else 'BAD'
        print(f'{flag} quiz:{mode:9s} errors={len(R.errors)} axe={len(ax)} overflowPx={ov} clipped={clipped}')
        for e in R.errors[:3]: print('     ERR',e)
        for a in ax[:3]: print('     AXE',a['id'],len(a['nodes']),a['nodes'][0]['target'][0][:70])
        tot_err+=len(R.errors); tot_ax+=len(ax); tot_ov+= 1 if (ov>0 or clipped) else 0

    print('TOTAL errors',tot_err,'axe',tot_ax,'overflowViews',tot_ov,'| failed requests:',R.failed[:3])
    b.close()
# A screen with an error, an axe violation or sideways scroll must fail the process,
# so the nightly workflow can see it.
sys.exit(0 if not (tot_err or tot_ax or tot_ov) else 1)
