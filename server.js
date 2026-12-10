const fs = require('node:fs');
const path = require('node:path');
const express = require('express');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const distDir = path.join(__dirname, 'dist');
const useDist =
  process.env.NODE_ENV === 'production' &&
  fs.existsSync(path.join(distDir, 'index.html'));
const staticDir = useDist ? distDir : __dirname;

const SUPABASE_URL = 'https://kdysjiiefvxnkrykgykz.supabase.co/functions/v1/api';
const GAS_URL =
  'https://script.google.com/macros/s/AKfycbyZLZxf6VKNiMfhY6memPTKj-dGW7jxyX1c-9GI0OPG8TqazSZi_P-7Y-8DlpT0ZlrjHg/exec';
const PROXY_ORIGIN = 'https://app.mku.name.np';

const HTML_ROUTES = new Map([
  ['/', 'index.html'],
  ['/index', 'index.html'],
  ['/index.html', 'index.html'],
  ['/user', 'user.html'],
  ['/user.html', 'user.html'],
  ['/admin', 'admin.html'],
  ['/admin.html', 'admin.html'],
]);

app.get(['/', '/index', '/index.html', '/user', '/user.html', '/admin', '/admin.html'], (req, res, next) => {
  const fileName = HTML_ROUTES.get(req.path);
  if (!fileName) return next();
  const fullPath = path.join(staticDir, fileName);
  fs.readFile(fullPath, 'utf8', (err, html) => {
    if (err) return next();
    const withMeta = html.includes('name="abhyas-proxy"')
      ? html
      : html.replace(/(<head\b[^>]*>)/i, '$1\n<meta name="abhyas-proxy" content="1">');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(withMeta);
  });
});

app.all('/api/proxy', express.text({ type: '*/*', limit: '25mb' }), async (req, res) => {
  const method = String(req.method || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  let incoming;
  try {
    incoming = new URL(req.originalUrl, 'http://localhost');
  } catch {
    res.status(400).json({ success: false, error: 'Invalid proxy URL' });
    return;
  }

  const targetKind = incoming.searchParams.get('__target');
  incoming.searchParams.delete('__target');
  const upstreamUrl = new URL(targetKind === 'gas' ? GAS_URL : SUPABASE_URL);
  for (const [k, v] of incoming.searchParams.entries()) {
    upstreamUrl.searchParams.append(k, v);
  }

  const headers = {
    Origin: PROXY_ORIGIN,
    Referer: PROXY_ORIGIN + '/',
  };
  if (req.headers['content-type']) headers['Content-Type'] = String(req.headers['content-type']);
  if (req.headers.accept) headers.Accept = String(req.headers.accept);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 55000);
  const init = { method, headers, redirect: 'follow', signal: ctrl.signal };

  if (method !== 'GET' && method !== 'HEAD') {
    if (typeof req.body === 'string') {
      init.body = req.body;
    } else if (req.body && typeof req.body === 'object' && Object.keys(req.body).length) {
      init.body = JSON.stringify(req.body);
    } else {
      init.body = '';
    }
    if (!headers['Content-Type']) headers['Content-Type'] = 'text/plain;charset=utf-8';
  }

  try {
    const upstream = await fetch(upstreamUrl.toString(), init);
    clearTimeout(timer);
    const buf = Buffer.from(await upstream.arrayBuffer());
    const ct = upstream.headers.get('content-type');
    if (ct) res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'no-store');
    res.status(upstream.status).send(buf);
  } catch (err) {
    clearTimeout(timer);
    const msg = err && err.name === 'AbortError'
      ? 'Upstream request timed out'
      : (err && err.message ? err.message : 'Upstream proxy failed');
    res.status(502).json({ success: false, error: msg });
  }
});

app.use(
  express.static(staticDir, {
    extensions: ['html'],
  })
);

app.listen(PORT, HOST, () => {
  console.log(`Abhyas server listening on http://${HOST}:${PORT}`);
});
