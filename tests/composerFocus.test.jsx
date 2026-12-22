import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const demoCss = readFileSync('src/styles/demo.css', 'utf8');
const workspaceCss = readFileSync('src/styles/workspace.css', 'utf8');

describe('composer focus outline', () => {
  it('demo composer shows focus on the container, not the inner input', () => {
    // The generic page focus rule must not paint a rectangle around the
    // text field inside the rounded composer.
    expect(demoCss).not.toContain('.gd-page input:focus-visible');
    expect(demoCss).toContain(
      '.gd-composer input:focus, .gd-composer input:focus-visible { outline: none; box-shadow: none; }',
    );
    // Accessible focus indication remains on the outer container.
    expect(demoCss).toContain('.gd-composer:focus-within { border-color: var(--gd-accent);');
  });

  it('app composer shows focus on the container, not the inner textarea', () => {
    expect(workspaceCss).toContain('.proposed-layout .input-wrapper textarea:focus-visible');
    expect(workspaceCss).toMatch(
      /\.input-wrapper textarea:focus-visible \{\s*outline: none;\s*box-shadow: none;/,
    );
    expect(workspaceCss).toContain('.proposed-layout .input-wrapper:focus-within {');
  });
});
