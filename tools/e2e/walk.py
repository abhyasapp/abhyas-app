import os,sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from harness import *
srv,base=serve()
theme=sys.argv[1] if len(sys.argv)>1 else 'light'
width=int(sys.argv[2]) if len(sys.argv)>2 else 390
tot_err=0; tot_ax=0; tot_ov=0

# One short chapter is enough to render the flashcard and timed-test screens.
QUIZ_QS=[{'q':'Walk check: minimum grade of concrete for reinforced work?','options':['M15','M20','M25','M30'],
          'correct':1,'explanation':'IS 456 sets M20.','uid':'L7-3_1'} for _ in range(6)]

# Any element inside the quiz shell whose right edge passes the viewport is
# clipped, even when the page itself does not scroll (the shell is fixed).
CLIP = """
() => {
  const vw = document.documentElement.clientWidth;
  const bad = [];
  document.querySelectorAll('#quiz-wrap *').forEach(el => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (getComputedStyle(el).visibility === 'hidden') return;
    if (r.right - vw > 1) bad.push((el.id || el.className || el.tagName) + ' +' + Math.round(r.right - vw) + 'px');
  });
  return bad.slice(0, 4);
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
    # toolbar both hid there. Start a real quiz in each mode and measure it.
    for mode in ('flashcard','exam'):
        Q=Run(b,base,width=width,height=844 if width<700 else 800,theme=theme)
        qp=Q.pg
        qp.goto(base+'/user.html'); qp.wait_for_timeout(3000); qp.keyboard.press('Escape'); qp.wait_for_timeout(250)
        qp.evaluate("([qs,mode]) => QUIZ.startWith(qs,mode,'Walk check')",[QUIZ_QS,mode])
        qp.wait_for_timeout(900)
        ov=qp.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        clipped=qp.evaluate(CLIP)
        ax=Q.axe()
        flag='OK ' if not Q.errors and not ax and ov<=0 and not clipped else 'BAD'
        print(f'{flag} quiz:{mode:9s} errors={len(Q.errors)} axe={len(ax)} overflowPx={ov} clipped={clipped}')
        for e in Q.errors[:3]: print('     ERR',e)
        for a in ax[:3]: print('     AXE',a['id'],len(a['nodes']),a['nodes'][0]['target'][0][:70])
        tot_err+=len(Q.errors); tot_ax+=len(ax); tot_ov+= 1 if (ov>0 or clipped) else 0
        Q.close()

    print('TOTAL errors',tot_err,'axe',tot_ax,'overflowViews',tot_ov,'| failed requests:',R.failed[:3])
    b.close()
# A screen with an error, an axe violation or sideways scroll must fail the process,
# so the nightly workflow can see it.
sys.exit(0 if not (tot_err or tot_ax or tot_ov) else 1)
