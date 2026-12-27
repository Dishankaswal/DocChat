import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');

function ruleBody(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = css.match(new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`));
  expect(match, `missing CSS rule for ${selector}`).not.toBeNull();
  return match?.[1] ?? '';
}

describe('auth privacy notice contrast', () => {
  it('uses dark text on the light glass auth card, not inherited white', () => {
    // The ocean container sets white text; the card must not inherit it.
    expect(css).toContain('color: #ffffff;');
    const card = css.slice(css.lastIndexOf('.auth-container .auth-card {'));
    expect(card).toContain('background: rgba(255, 255, 255, 0.88)');
    expect(card).toContain('color: #18181b');
  });

  it('keeps the disclosure heading and bullets readable', () => {
    expect(ruleBody('.privacy-notice')).toContain('color: #52525b');
    const summary = ruleBody('.privacy-notice summary');
    expect(summary).toContain('color: #18181b');
    expect(summary).toContain('font-weight: 600');
    expect(summary).not.toContain('opacity');
    expect(ruleBody('.privacy-notice-body')).toContain('color: #52525b');
    expect(ruleBody('.privacy-notice-body ul')).not.toContain('opacity');
    expect(ruleBody('.privacy-notice-body li::marker')).toContain(
      'color: #52525b',
    );
  });

  it('keeps hover and keyboard focus visible', () => {
    expect(ruleBody('.privacy-notice summary:hover')).toContain(
      'color: #2563eb',
    );
    expect(ruleBody('.privacy-notice summary:focus-visible')).toContain(
      'outline: 2px solid #2563eb',
    );
  });
});
