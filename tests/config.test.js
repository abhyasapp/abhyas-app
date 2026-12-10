import { JSDOM } from 'jsdom';
import { describe, it, expect } from 'vitest';
import { loadGlobals } from './helpers/load-globals.js';

const g = loadGlobals(['js/core/config.js']);

describe('backend routing', () => {
  it('SMTP-only actions go to Google Apps Script, case-insensitively', () => {
    for (const a of ['verifyEmail', 'resendVerification', 'RequestPasswordReset', 'resetPassword'])
      expect(g.abhyasEndpointFor(a)).toBe('gas');
  });
  it('only the two Drive-file actions go to Apps Script', () => {
    for (const a of ['adminGetQuestion', 'adminUpdateQuestion'])
      expect(g.abhyasEndpointFor(a)).toBe('gas');
  });
  it('report and correction database actions go to Supabase', () => {
    for (const a of ['adminListQuestionReports', 'listReports', 'adminUpdateQuestionReportStatus',
                     'resolveReport', 'adminDeleteQuestionReport', 'adminMarkFileCorrected',
                     'adminListCorrections', 'adminExportCorrections', 'getCorrections',
                     'reportQuestion'])
      expect(g.abhyasEndpointFor(a)).toBe('supabase');
  });
  it('everything else (incl. content, keys, corrections) goes to Supabase', () => {
    for (const a of ['checkSession', 'saveProgress', 'getProgress', 'login', 'GETFILES', 'getContentKey',
                     'getHardQuestions', 'getCorrections', '', null, undefined])
      expect(g.abhyasEndpointFor(a)).toBe('supabase');
  });
  it('getfile routes by file id shape (Storage path vs bare Drive id)', () => {
    expect(g.abhyasEndpointFor('getFile', { fileId: 'weekly-sets/a.json' })).toBe('supabase');
    expect(g.abhyasEndpointFor('getFile', { fileId: '1AbC_dEf-GhIjKlMnOpQrStUv' })).toBe('gas');
  });
  it('config is frozen and has both endpoints', () => {
    expect(Object.isFrozen(g.ABHYAS_CONFIG)).toBe(true);
    expect(g.ABHYAS_CONFIG.SUPABASE_URL).toMatch(/^https:\/\//);
    expect(g.ABHYAS_CONFIG.GAS_URL).toMatch(/^https:\/\/script\.google\.com\//);
  });
  it('passes backend URLs through unchanged without the proxy meta tag', () => {
    expect(g.abhyasHasProxy()).toBe(false);
    expect(g.abhyasProxyUrl(g.ABHYAS_CONFIG.SUPABASE_URL)).toBe(g.ABHYAS_CONFIG.SUPABASE_URL);
    expect(g.abhyasProxyUrl(g.ABHYAS_CONFIG.GAS_URL + '?action=getPublicInfo')).toBe(
      g.ABHYAS_CONFIG.GAS_URL + '?action=getPublicInfo'
    );
  });
  it('rewrites Supabase and GAS URLs to /api/proxy when proxy meta tag is present', () => {
    const dom = new JSDOM('<!doctype html><html><head><meta name="abhyas-proxy" content="1"></head><body></body></html>');
    const pg = loadGlobals(['js/core/config.js'], { document: dom.window.document, window: dom.window });
    expect(pg.abhyasHasProxy()).toBe(true);
    expect(pg.abhyasProxyUrl(pg.ABHYAS_CONFIG.SUPABASE_URL)).toBe('/api/proxy');
    expect(pg.abhyasProxyUrl(pg.ABHYAS_CONFIG.SUPABASE_URL + '?action=getFile&id=1')).toBe('/api/proxy?action=getFile&id=1');
    expect(pg.abhyasProxyUrl(pg.ABHYAS_CONFIG.GAS_URL)).toBe('/api/proxy?__target=gas');
    expect(pg.abhyasProxyUrl(pg.ABHYAS_CONFIG.GAS_URL + '?action=verifyEmail')).toBe('/api/proxy?action=verifyEmail&__target=gas');
    expect(pg.abhyasProxyUrl('https://cdn.jsdelivr.net/gh/abhyasapp/content@main/chapters-data.js')).toBe(
      'https://cdn.jsdelivr.net/gh/abhyasapp/content@main/chapters-data.js'
    );
  });
});
