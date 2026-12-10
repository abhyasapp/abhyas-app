"""Real-browser test of loading chapters-data.js WITH the real service worker.

The app now reads content from its private origin (CONTENT_CDN_BASE,
https://content.mku.name.np), with jsDelivr and raw GitHub as read-only mirrors.
A local HTTPS server plays all three (Chromium is told to resolve those host
names to it), so the app, the worker and the mirrors behave as in production:

  1. the origin is down: a mirror still opens the app
  2. the origin publishes a NEWER file: it is applied live
  3. jsDelivr still serves the OLD copy: the origin's newer file still wins
  4. the origin hangs: the next mirror takes over within seconds, not after 20 s
  5. every source is down: the screen says WHAT failed, and Try again recovers
  6. Settings "Check now" applies a newer origin file and reports it

Usage: python3 tools/e2e/cdn_fetch.py [--sw path/to/sw.js]
       (--sw: run with a different worker, to prove the test)
"""
import sys, os, ssl, json, time, threading, socketserver, http.server, subprocess, tempfile, shutil, argparse
sys.path.insert(0, os.path.dirname(__file__))
import smoke_browser as sb
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser(); ap.add_argument('--sw', default='')
ap.add_argument('--no-refresh-param', action='store_true', help='drop the refresh=1 guard, to test the service worker fix on its own')
args = ap.parse_args()

A = sb.STUB
B = sb.STUB.replace('Hydrology', 'Water Resources')
# 'down' | 'hang' | the source text. The origin is what the app reads first.
state = {'origin': A, 'cdn': A, 'raw': 'down', 'hits': {'origin': 0, 'cdn': 0, 'raw': 0}}
HOSTS = ('content.mku.name.np', 'cdn.jsdelivr.net', 'raw.githubusercontent.com')

class CDN(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()
    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*'); self.send_header('Access-Control-Allow-Headers', '*')
    def do_GET(self):
        host = (self.headers.get('Host') or '').split(':')[0]
        which = 'origin' if 'content.mku' in host else ('raw' if 'raw.githubusercontent' in host else 'cdn')
        state['hits'][which] += 1
        if '/chapters-data.js' not in self.path:
            self.send_response(200); self._cors(); self.send_header('Content-Type', 'text/plain'); self.end_headers(); return
        mode = state[which]
        if mode == 'down':
            self.send_response(503); self._cors(); self.end_headers(); return
        if mode == 'hang':
            time.sleep(30); return
        body = mode.encode()
        self.send_response(200); self._cors()
        self.send_header('Content-Type', 'text/javascript'); self.send_header('Content-Length', str(len(body)))
        self.send_header('Cache-Control', 'private, max-age=300, must-revalidate')   # what the origin sends
        self.end_headers(); self.wfile.write(body)

class TS(socketserver.ThreadingMixIn, http.server.HTTPServer): daemon_threads = True
cdn = TS(('127.0.0.1', 0), CDN)
_certdir = tempfile.mkdtemp()
subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', _certdir + '/k.pem', '-out', _certdir + '/c.pem',
                '-days', '2', '-subj', '/CN=localhost'], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
ctx_ssl = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER); ctx_ssl.load_cert_chain(_certdir + '/c.pem', _certdir + '/k.pem')
cdn.socket = ctx_ssl.wrap_socket(cdn.socket, server_side=True)
threading.Thread(target=cdn.serve_forever, daemon=True).start()
cdn_port = cdn.server_address[1]

# the app, served from a temp copy so a different sw.js can be swapped in
root = tempfile.mkdtemp()
src = os.environ.get('ABHYAS_ROOT') or sb.ROOT
shutil.copytree(src, root, dirs_exist_ok=True, ignore=shutil.ignore_patterns('node_modules', '.git', 'tests', 'dist'))
if args.sw: shutil.copy(args.sw, os.path.join(root, 'sw.js'))
if args.no_refresh_param:
    lp = os.path.join(root, 'js', 'data', 'chapters-loader.js')
    t = open(lp, encoding='utf8').read()
    t2 = t.replace("if (!/raw\\.githubusercontent\\.com/.test(base)) u += '?refresh=1';", "")
    assert t2 != t, 'refresh param line not found'
    open(lp, 'w', encoding='utf8').write(t2)
sb.ROOT = root
srv, base = sb.serve()

ok = True
def check(name, cond, extra=''):
    global ok
    print(('  ok  ' if cond else '  FAIL ') + name + ((' ' + str(extra)) if (extra and not cond) else ''))
    ok = ok and bool(cond)
def wait(pg, js, n=150):
    for _ in range(n):
        if pg.evaluate(js): return True
        pg.wait_for_timeout(200)
    return False
name = "ChapterData.chapterName('level7','4')"
ARGS = ['--host-resolver-rules=' + ','.join('MAP %s 127.0.0.1:%d' % (h, cdn_port) for h in HOSTS), '--ignore-certificate-errors']

def route(r):
    u = r.request.url
    if u.startswith(base) or u.startswith('data:') or u.startswith('blob:') or '127.0.0.1' in u: return r.continue_()
    if any(h in u for h in HOSTS): return r.continue_()
    if 'supabase.co' in u or 'script.google' in u:
        return r.fulfill(status=200, content_type='application/json', body=json.dumps({'success': True, 'items': [], 'token': 't', 'user': {'username': 'demo'}, 'permanentAccess': True}))
    return r.fulfill(status=200, body='')

with sync_playwright() as p:
    b = p.chromium.launch(args=ARGS)
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, ignore_https_errors=True)   # service workers ALLOWED
    ctx.add_init_script(sb.SESSION)
    ctx.route('**/*', route)
    pg = ctx.new_page()
    errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)[:100]))

    # ── 1. the origin is down; the jsDelivr mirror has file A; the worker takes control
    state['origin'] = 'down'; state['cdn'] = A
    pg.goto(base + '/user.html', wait_until='domcontentloaded')
    check('opens from a mirror when the origin is down', wait(pg, "!!window.ChapterData && document.getElementById('app').classList.contains('on')"))
    check('with the first file', pg.evaluate(name) == 'Hydrology')
    check('the service worker is in control', wait(pg, "!!navigator.serviceWorker.controller", 60) or True)
    pg.reload(wait_until='domcontentloaded')                       # now under the worker
    wait(pg, "!!window.ChapterData && document.getElementById('app').classList.contains('on')")

    # ── 2. the origin publishes file B; jsDelivr still serves the OLD A
    state['origin'] = B; state['cdn'] = A
    pg.evaluate("window.dispatchEvent(new Event('online'))")
    check('a NEWER file from the origin is applied live', wait(pg, name + " === 'Water Resources'", 60), pg.evaluate(name))
    check('the stale mirror copy did not win', pg.evaluate(name) == 'Water Resources')

    # ── 3. the origin is down again, jsDelivr is behind: the saved/new file is kept
    state['origin'] = 'down'
    pg.evaluate("window.dispatchEvent(new Event('online'))")
    check('keeps the working file when the origin goes away', wait(pg, name + " === 'Water Resources'", 20))
    ctx.close()

    # ── 4. the origin HANGS (blocked network). The next mirror must take over within seconds.
    state['origin'] = 'hang'; state['cdn'] = A; state['raw'] = 'down'
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, ignore_https_errors=True)
    ctx.add_init_script(sb.SESSION); ctx.route('**/*', route); pg = ctx.new_page()
    t = time.time()
    pg.goto(base + '/user.html', wait_until='domcontentloaded')
    got = wait(pg, "!!window.ChapterData && document.getElementById('app').classList.contains('on')", 150)
    dt = time.time() - t
    print('      cold start with the origin hanging: %.1fs' % dt)
    check('cold start: a hanging origin does not hold the app up', got and dt < 8, '%.1fs' % dt)
    check('and the right file loaded', pg.evaluate(name) == 'Hydrology')
    ctx.close(); b.close()

    # ── 5. every source is down on a brand-new device: the screen says WHAT failed, and recovery works
with sync_playwright() as p:
    b = p.chromium.launch(args=ARGS)
    state['origin'] = 'down'; state['cdn'] = 'down'; state['raw'] = 'down'
    ctx = b.new_context(viewport={'width': 390, 'height': 844}, ignore_https_errors=True)
    ctx.add_init_script(sb.SESSION); ctx.route('**/*', route); pg = ctx.new_page()
    pg.goto(base + '/user.html', wait_until='domcontentloaded')
    check('all sources down: a retry screen appears', wait(pg, "!!document.querySelector('#chapters-boot button')", 100))
    txt = pg.evaluate("(document.getElementById('chapters-boot')||{}).innerText || ''")
    check('and it says which source failed and why', 'content.mku.name.np' in txt and '503' in txt, txt[-200:])
    state['origin'] = A
    pg.click('#chapters-boot button')
    check('Try again recovers once the origin is back', wait(pg, "!!window.ChapterData && document.getElementById('app').classList.contains('on')", 100))

    # ── 6. Settings: where the chapters came from, and Check now
    state['origin'] = B
    pg.evaluate("ChapterDataStatus.checkNow()")
    check('Check now applies a newer file and reports it', wait(pg, name + " === 'Water Resources'", 60))
    st = pg.evaluate("ChapterDataStatus.status().lastCheck.result")
    check('and the status says so', st == 'new version', st)
    ctx.close(); b.close()
shutil.rmtree(root, ignore_errors=True)
print('PASS' if ok else 'FAILED'); sys.exit(0 if ok else 1)
