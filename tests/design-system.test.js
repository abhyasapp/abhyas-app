// tests/design-system.test.js — locks the Design reset v3 rules.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './helpers/load-globals.js';

const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const app = read('css/app.css');
const reset = read('css/reset.css');
const html = read('user.html');
const layer = app.slice(app.indexOf('DESIGN RESET v3'));

describe('Design reset v3', () => {
  it('uses a dedicated final layer with tokens only', () => {
    expect(layer.length).toBeGreaterThan(1000);
    expect(reset.length).toBeGreaterThan(1000);
    expect(reset).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(reset).not.toMatch(/rgba?\(/);
    expect(layer).not.toMatch(/linear-gradient|radial-gradient/);
    expect(reset).not.toMatch(/linear-gradient|radial-gradient/);
  });

  it('removes page gradients and glow shadows', () => {
    expect(layer).toContain('body{background-image:none');
    expect(layer).not.toContain('.home-hero::after{content:');
    expect(reset).toContain('.home-hero::after{display:none}');
    expect(reset).not.toContain('box-shadow:0 8px');
  });

  it('docks the bottom bar flat to the bottom edge', () => {
    const nav = layer.slice(layer.indexOf('#bnav{'), layer.indexOf('.bn-item{'));
    expect(nav).toContain('left:0;right:0;bottom:0');
    expect(nav).toContain('border-radius:0');
    expect(nav).not.toContain('left:.6rem');
  });

  it('has one tab style: sunken track and white active tab', () => {
    expect(reset).toMatch(/\.tabbar\{[^}]*background:var\(--bg-sunken\)/);
    expect(reset).toMatch(/\.tabbar button\.active\{[^}]*background:var\(--surface\)/);
    expect(reset).toMatch(/\.chg-tabs button\.active\{[^}]*background:var\(--surface\)/);
    expect(reset).not.toMatch(/\.chg-tabs button\.active\{[^}]*background:var\(--accent\)/);
  });

  it('has no dashed empty state in the final rules', () => {
    expect(reset).not.toMatch(/dashed/);
    expect(reset).toMatch(/\.chg-empty\{[^}]*border:var\(--hairline-w\) solid var\(--sep\)/);
  });

  it('keeps the phone top bar to three visible controls', () => {
    const tb = html.slice(html.indexOf('<header id="tb">'), html.indexOf('</header>'));
    const controls = tb.match(/class="tb-btn\b[^"]*"/g) || [];
    expect(controls.length).toBeLessThanOrEqual(4);
    expect(tb).toContain('id="tb-more-btn"');
    expect(tb).toContain('id="net-mode-btn"');
    expect(tb).toContain('id="tb-sync-btn"');
  });

  it('gives Today panes their own spacing and the Study screen one header', () => {
    expect(reset).toContain('#today-pane-home.on{display:flex;flex-direction:column;gap:var(--sp-4)}');
    expect(html).not.toContain('on-card-banner');
    expect(html).toContain('class="study-foot t-foot"');
  });
});
