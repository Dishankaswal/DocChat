import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const tokens = readFileSync('src/styles/design-system.css', 'utf8');
const main = readFileSync('src/main.jsx', 'utf8');
const landingCss = readFileSync('src/components/LandingPage.css', 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

describe('design system', () => {
  it('defines shared tokens for colour, radius, spacing and layout', () => {
    for (const token of [
      '--ds-violet:',
      '--ds-surface:',
      '--ds-border:',
      '--ds-text-muted:',
      '--ds-radius-md:',
      '--ds-radius-pill:',
      '--ds-space-4:',
      '--ds-focus:',
      '--ds-sidebar-width:',
      '--ds-composer-width:',
    ]) {
      expect(tokens).toContain(token);
    }
  });

  it('loads tokens before component CSS and landing reads from them', () => {
    expect(main.indexOf('design-system.css')).toBeLessThan(
      main.indexOf('index.css')
    );
    expect(landingCss).toContain('--lp-bg: var(--landing-background)');
    expect(landingCss).toContain('--lp-border: var(--landing-border)');
  });

  it('keeps one focus treatment and horizontal-overflow safeguards', () => {
    expect(tokens).toContain('.ds-btn:focus-visible');
    expect(tokens).toContain('outline: 3px solid var(--ds-focus)');
    expect(tokens).toContain('overflow-x: clip');
  });

  it('reuses shared Button and Chip primitives across screens', () => {
    const ui = readFileSync('src/components/ui.jsx', 'utf8');
    expect(ui).toContain('export function Button');
    expect(ui).toContain('export function Chip');
    for (const file of [
      'src/components/Auth.jsx',
      'src/components/PasswordRecovery.jsx',
      'src/components/DemoMode.jsx',
      'src/components/chat/Composer.jsx',
      'src/components/chat/MessageList.jsx',
    ]) {
      expect(readFileSync(file, 'utf8')).toMatch(/from '(\.\/|\.\.\/)ui'/);
    }
  });

  it('adds no new runtime dependencies for the design system', () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@google/genai',
      '@supabase/supabase-js',
      'react',
      'react-dom',
      'react-markdown',
      'remark-gfm',
    ]);
  });
});
