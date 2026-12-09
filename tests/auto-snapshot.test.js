import { describe, it, expect, beforeEach } from 'vitest';
import { loadGlobals } from './helpers/load-globals.js';

const LS = {
  PROG: 'abhyas_prog', BK: 'abhyas_bk', FL: 'abhyas_fl', WR: 'abhyas_wr',
  STK: 'abhyas_stk', CHAPSTATS: 'abhyas_chapstats', COV: 'abhyas_cov', TT: 'abhyas_tt', FCOUNT: 'abhyas_fcount',
};

let store, S, g;

function reset() {
  store = new Map();
  S = {
    fcount: 5, prog: { total: 2 }, bk: [1], fl: [2], wr: [3],
    stk: { days: [] }, chapStats: {}, cov: {}, tt: { sessions: [] },
  };
}

const localStorage = {
  getItem: k => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: k => { store.delete(k); },
};

beforeEach(() => {
  reset();
  g = loadGlobals(['js/features/progress-reset.js'], {
    localStorage, LS, S,
    _save: (k, v) => { localStorage.setItem(k, JSON.stringify(v)); return true; },
    esc: v => String(v),
    toast: () => {},
    HOME: { render() {} },
    PROG: { render() {} },
    PSYNC: { scheduleSync() {} },
    SPRINT_LOG: { _resetMemory() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
  });
});

describe('AUTO_SNAPSHOT', () => {
  it('saves and reads a snapshot', () => {
    const ok = g.AUTO_SNAPSHOT.save();
    expect(ok).toBe(true);
    const snap = g.AUTO_SNAPSHOT.read();
    expect(snap).not.toBeNull();
    expect(snap.prog.total).toBe(2);
  });

  it('restores saved data', () => {
    g.AUTO_SNAPSHOT.save();
    S.prog = { total: 99 };
    const ok = g.AUTO_SNAPSHOT.restore();
    expect(ok).toBe(true);
    expect(S.prog.total).toBe(2);
  });
});
