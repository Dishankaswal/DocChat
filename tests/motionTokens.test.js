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
