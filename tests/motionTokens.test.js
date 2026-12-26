import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
const css = readdirSync('src', { recursive: true }).filter(f => String(f).endsWith('.css')).map(f => readFileSync(`src/${f}`, 'utf8')).join('\n');
describe('global motion tokens', () => {
  it('centralises durations and easing with reduced-motion override', () => {
    for (const t of ['--motion-fast: 140ms','--motion-base: 180ms','--motion-slow: 220ms','--ease-standard']) expect(css).toContain(t);
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
  it('has no blanket transition-all', () => { expect(css).not.toMatch(/transition:\s*all\b/); });
  it('smooth-scrolls landing anchors unless reduced motion', () => {
    expect(css).toContain('html:has(.lp) { scroll-behavior: smooth; scroll-padding-top: 76px; }');
    expect(css).toContain('html:has(.lp) { scroll-behavior: auto; }');
  });
});

describe('shared motion system', () => {
  const motion = readFileSync('src/styles/motion.css', 'utf8');
  const app = readFileSync('src/App.jsx', 'utf8');
  const chat = readFileSync('src/components/ChatInterface.jsx', 'utf8');
  it('defines route, exit and press tokens with reduced-motion collapse', () => {
    for (const t of ['--motion-route: 220ms', '--motion-exit: 160ms', '--motion-press: 120ms', '--motion-route: 0.01ms']) {
      expect(css).toContain(t);
    }
  });
  it('animates routes in both directions with opacity and translation only', () => {
    expect(motion).toContain('@keyframes route-enter-forward');
    expect(motion).toContain('@keyframes route-enter-back');
    expect(motion).toContain("data-motion-direction='back'");
    expect(app).toContain("direction = (order[to] ?? 0) < (order[from] ?? 0) ? 'back' : 'forward'");
    expect(chat).toContain('route-enter-back');
    expect(motion).not.toMatch(/route-enter[^{]*\{[^}]*scale/);
  });
  it('keeps sidebar, header and composer out of route transitions', () => {
    expect(chat).toContain('chat-messages-area ${routeMotion.className}');
    expect(chat).not.toContain('minimalist-sidebar ${routeMotion');
    expect(chat).not.toContain('<Composer\n          className');
  });
  it('shares dialog and menu entrances and a viewer exit', () => {
    for (const sel of ['.doc-dialog', '.settings-dialog', '.header-conversation-menu', '.doc-menu', 'viewer-slide-out']) {
      expect(motion).toContain(sel);
    }
    expect(chat).toContain('viewer-closing');
  });
  it('gives press and focus feedback without touching resize handles', () => {
    expect(motion).toContain('button:not(:disabled):not(.sidebar-resize-handle):not(.viewer-divider):active');
    expect(motion).toContain('transform: scale(0.98)');
    expect(motion).toContain(':focus-visible');
  });
  it('respects reduced motion for every shared animation', () => {
    const reduced = motion.slice(motion.indexOf('@media (prefers-reduced-motion: reduce)'));
    for (const sel of ['.route-enter-forward', '.page-leaving', '.doc-dialog', 'viewer-closing']) {
      expect(reduced).toContain(sel);
    }
  });
});
