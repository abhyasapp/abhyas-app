// tests/access-status.test.js — the line under the student's name.
//
// It is the only place the app says how long a trial or a licence has left, and
// it decides when to warn. Both used to be an emoji plus a full timestamp, which
// said neither "3 days left" nor anything in Nepali.
import { describe, it, expect } from 'vitest';
import vm from 'node:vm';
import { loadGlobals } from './helpers/load-globals.js';

const ctx = loadGlobals(['js/core/access.js', 'js/core/auth.js']);
const NOW = Date.parse('2026-12-01T06:00:00Z');

function status(access, user = {}, now = NOW) {
  ctx.__u = { access, ...user };
  ctx.__now = now;
  return vm.runInContext('AUTH._accessStatus(__u, __now)', ctx);
}

const inDays = (n, hour = 6) => new Date(NOW + n * 86400000 - (6 - hour) * 3600000).toISOString();

describe('AUTH._accessStatus — a trial says how long is left', () => {
  it('counts the days, not the clock', () => {
    expect(status({ level: 'trial', trialExpiresAt: inDays(10) }).text).toBe('Trial · 10 days left');
  });
  it('says "1 day" rather than "1 days"', () => {
    expect(status({ level: 'trial', trialExpiresAt: inDays(1) }).text).toBe('Trial · 1 day left');
  });
  it('warns only in the last three days', () => {
    expect(status({ level: 'trial', trialExpiresAt: inDays(4) }).warn).toBe(false);
    expect(status({ level: 'trial', trialExpiresAt: inDays(3) }).warn).toBe(true);
  });
  it('a trial ending later today says so', () => {
    expect(status({ level: 'trial', trialExpiresAt: new Date(NOW + 3600000).toISOString() }).text)
      .toBe('Your trial ends today');
  });
  it('a trial that has run out is not described as live', () => {
    const st = status({ level: 'trial', trialExpiresAt: inDays(-2) });
    expect(st.text).toBe('Your trial has ended');
    expect(st.warn).toBe(true);
  });
  it('keeps the exact moment in the title, where it does not crowd the sidebar', () => {
    expect(status({ level: 'trial', trialExpiresAt: inDays(10) }).title).toMatch(/^Trial ends /);
  });
  it('a trial with no date is still a trial, and warns', () => {
    expect(status({ level: 'trial' })).toMatchObject({ text: 'Trial access', warn: true });
  });
});

describe('AUTH._accessStatus — the paid states', () => {
  it('permanent access needs no date', () => {
    expect(status({ level: 'permanent', accessType: 'permanent' })).toMatchObject({ text: 'Permanent access', warn: false });
  });
  it('a yearly licence names its last day', () => {
    const st = status({ level: 'permanent', accessType: 'yearly', accessExpiresAt: inDays(300) });
    expect(st.text).toMatch(/^Access until /);
    expect(st.warn).toBe(false);
  });
  it('a licence about to lapse warns', () => {
    expect(status({ level: 'permanent', accessType: 'yearly', accessExpiresAt: inDays(20) }).warn).toBe(true);
  });
  it('a payment waiting for approval is not called expired', () => {
    expect(status({ level: 'pending_review' })).toMatchObject({ text: 'Payment under review', warn: false });
  });
  it('expired asks for a renewal', () => {
    expect(status({ level: 'expired' })).toMatchObject({ text: 'Access expired — renew to continue', warn: true });
  });
  it('needsPayment alone is enough to say expired', () => {
    expect(status({ level: 'unknown' }, { needsPayment: true }).text).toBe('Access expired — renew to continue');
  });
  it('an unknown state shows a dash, never a promise', () => {
    expect(status({}, {})).toMatchObject({ text: '—', warn: false });
  });
});

describe('the strings exist in Nepali', () => {
  it('every access line has a translation', async () => {
    const { dictionaryKeys } = await import('../tools/check-i18n.mjs');
    const have = dictionaryKeys();
    const keys = [
      'Access until {d}', 'Permanent access', 'Trial access', 'Your trial ends today',
      'Your trial has ended', 'Trial · 1 day left', 'Trial · {n} days left', 'Trial ends {d}',
      'Payment under review', 'Access expired — renew to continue'
    ];
    for (const k of keys) expect(have.has(k), k).toBe(true);
  });
});
