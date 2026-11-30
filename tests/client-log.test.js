// tests/client-log.test.js — the crash log now hears about the failures that do
// not throw.
//
// Uncaught errors, CSP blocks and boot failures have been reported for a while.
// What stayed invisible: the hundreds of catch blocks across the app (they call
// window.warnCaught, which was console-only) and requests that failed on every
// backend. The Home bug of 2.80–2.83 threw nothing at all, so this is the next
// best tripwire: if a save or a render starts throwing, or the API stops
// answering, the log says so within a day.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import { loadGlobals } from './helpers/load-globals.js';

let g, sent;

function boot(opts) {
  const o = opts || {};
  sent = [];
  const listeners = [];
  return loadGlobals(['js/core/crash-report.js'], {
    location: { pathname: '/user.html' },
    navigator: { onLine: o.onLine !== false, userAgent: 'Mozilla/5.0 test' },
    document: { addEventListener: () => {} },
    addEventListener: (name, fn) => { listeners.push([name, fn]); },
    APP_VERSION: '2.84',
    ABHYAS_CONFIG: { SUPABASE_URL: 'https://api.test/' },
    fetch: (url, opts) => { sent.push(JSON.parse(opts.body)); return Promise.resolve({ ok: true }); }
  });
}

beforeEach(() => { g = boot(); });

describe('a swallowed exception reaches the log once', () => {
  it('reports the file and the message, and never the stack or a URL', () => {
    g.CLIENT_LOG.caught('js/features/progress.js', new Error('S is not defined'));
    expect(sent).toHaveLength(1);
    expect(sent[0].action).toBe('logClientError');
    expect(sent[0].msg).toBe('caught progress.js: S is not defined');
    expect(sent[0].src).toBe('progress.js');
    expect(sent[0].v).toBe('2.84');
    expect(sent[0].page).toBe('user.html');
    expect(JSON.stringify(sent[0])).not.toContain('https:');
  });

  it('sends a render that throws on every tap as one line', () => {
    for (let i = 0; i < 30; i++) g.CLIENT_LOG.caught('js/features/progress.js', new Error('S is not defined'));
    expect(sent).toHaveLength(1);
  });

  it('drops query strings and anything after them from a message', () => {
    g.CLIENT_LOG.caught('js/core/net.js', new Error('failed https://api.test/?token=secret#x'));
    expect(sent[0].msg).not.toContain('token');
    expect(sent[0].msg).toContain('failed https://api.test/');
  });

  it('ignores the routine ones: being offline or an aborted request', () => {
    g.CLIENT_LOG.caught('js/core/net.js', new Error('OFFLINE'));
    g.CLIENT_LOG.caught('js/features/home.js', { name: 'AbortError', message: 'AbortError' });
    g.CLIENT_LOG.caught('js/x.js', new Error('The operation was aborted.'));
    expect(sent).toHaveLength(0);
  });

  it('stops at four per page load so a broken loop cannot flood the log', () => {
    for (let i = 0; i < 9; i++) g.CLIENT_LOG.caught('js/x.js', new Error('failure number ' + i));
    expect(sent).toHaveLength(4);
  });

  it('says nothing when the device is offline', () => {
    g = boot({ onLine: false });
    g.CLIENT_LOG.caught('js/x.js', new Error('boom'));
    expect(sent).toHaveLength(0);
  });

  it('is safe to call with nothing useful', () => {
    expect(() => g.CLIENT_LOG.caught()).not.toThrow();
    expect(() => g.CLIENT_LOG.caught('js/x.js', null)).not.toThrow();
    expect(sent).toHaveLength(0);
  });
});

describe('a request that fails everywhere reaches the log', () => {
  it('names the action and the failure, without the query', () => {
    g.CLIENT_LOG.net({ action: 'getProgress', status: 'HTTP 500', why: 'both backends' });
    expect(sent[0].msg).toBe('net getProgress: HTTP 500 \u00b7 both backends');
    expect(sent[0].src).toBe('net.js');
  });

  it('dedupes the same dead action and caps the total', () => {
    for (let i = 0; i < 6; i++) g.CLIENT_LOG.net({ action: 'saveProgress', status: 'down' });
    expect(sent).toHaveLength(1);
    for (let i = 0; i < 6; i++) g.CLIENT_LOG.net({ action: 'action' + i, status: 'down' });
    expect(sent).toHaveLength(4);
  });
});

describe('the rest of the app feeds it', () => {
  const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

  it('every warnCaught call is a report candidate, not a console note', () => {
    const cfg = read('js/core/config.js');
    expect(cfg).toMatch(/window\.CLIENT_LOG && window\.CLIENT_LOG\.caught/);
  });

  it('a request that fails on both backends is reported from one place', () => {
    const net = read('js/core/net.js');
    expect(net).toMatch(/window\.CLIENT_LOG && window\.CLIENT_LOG\.net/);
    expect(net).toMatch(/action: routing\.action/);
    /* The query string can carry a token, so it must not be part of a report. */
    expect(net).not.toMatch(/CLIENT_LOG\.net\([\s\S]{0,80}primaryUrl/);
  });

  it('the default kind is still error, so existing alerts keep firing', () => {
    expect(read('js/core/crash-report.js')).toMatch(/kind: kind \|\| 'error'/);
  });
});
