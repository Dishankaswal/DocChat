import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`));
  expect(match, `missing CSS rule for ${selector}`).not.toBeNull();
  return match?.[1] ?? '';
}

describe('auth layout overflow guards', () => {
  it('lets the first/last name columns shrink below input intrinsic width', () => {
    // Plain `1fr 1fr` is minmax(auto, 1fr): the columns cannot shrink
    // below the inputs' intrinsic width and the last name field
    // overflows the card.
    expect(ruleBody('.form-row')).toContain(
      'grid-template-columns: repeat(2, minmax(0, 1fr))',
    );
    expect(ruleBody('.form-row')).toContain('min-width: 0');
    expect(css).toContain('.form-row { grid-template-columns: minmax(0, 1fr); }');
  });

  it('constrains form groups and inputs to their container', () => {
    expect(ruleBody('.auth-form')).toContain('min-width: 0');
    expect(ruleBody('.form-group')).toContain('min-width: 0');

    const input = ruleBody('.auth-input');
    expect(input).toContain('width: 100%');
    expect(input).toContain('min-width: 0');
    expect(input).toContain('max-width: 100%');
  });

  it('keeps the card and password fields within the viewport', () => {
    expect(ruleBody('.auth-card')).toContain('width: min(100%, 440px)');
    expect(ruleBody('.auth-card')).toContain('min-width: 0');
    expect(ruleBody('.password-field')).toContain('min-width: 0');
  });

  it('keeps the card centred when the privacy notice expands', () => {
    // The wrapper around the card must have a fixed capped width.
    // A shrink-to-fit wrapper grows to the expanded privacy
    // paragraphs' unwrapped width, leaving the capped card stuck
    // to the left edge of the screen.
    const shell = ruleBody('.auth-shell');
    expect(shell).toContain('width: min(100%, 440px)');
    expect(shell).toContain('min-width: 0');
    expect(shell).toContain('margin: auto');

    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    expect(app).toContain('className="auth-shell"');

    // Tall expanded content must scroll, not be clipped, and the
    // privacy text must wrap inside the card.
    const container = ruleBody('.auth-container');
    expect(container).toContain('overflow-x: clip');
    expect(container).not.toContain('overflow: hidden');
    expect(ruleBody('.privacy-notice')).toContain('max-width: 100%');
    expect(ruleBody('.privacy-notice-body ul')).toContain(
      'overflow-wrap: anywhere',
    );
  });
});

describe('auth ocean view', () => {
  it('shows hero copy, back button, credit and bundled image', () => {
    const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
    expect(app).toContain('Learn faster.');
    expect(app).toContain('Read less. Understand more.');
    expect(app).toContain('auth-back-btn');
    expect(app).toContain('Back to home');
    expect(app).toContain('Colin Maynard, CC0');
    expect(css).toContain("url('./assets/auth-ocean.webp')");
    expect(css).toContain("url('./assets/auth-ocean-mobile.webp')");
    expect(css).not.toContain('docgpt.io');
  });

  it('uses a glass card, readable overlay and responsive layout', () => {
    expect(css).toContain('.auth-layout');
    expect(css).toContain('grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr)');
    expect(css).toContain('backdrop-filter: blur(18px) saturate(1.25)');
    expect(css).toContain('rgba(10, 28, 40, 0.72)');
    expect(css).toContain('@media (max-width: 860px)');
    expect(css).toContain('.turnstile-widget');
    expect(css).toContain('min-height: 65px');
  });
});
