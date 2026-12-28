// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import LandingPage from '../src/components/LandingPage.tsx';
import { matchMediaMock, must } from './helpers/dom.ts';

const landingCss = readFileSync('src/components/LandingPage.css', 'utf8');
const fluidSource = readFileSync('src/components/FluidBlue.tsx', 'utf8');
const landingSource = readFileSync('src/components/LandingPage.tsx', 'utf8');
const tokens = readFileSync('src/styles/design-system.css', 'utf8');
const indexHtml = readFileSync('index.html', 'utf8');

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-theme');
  localStorage.clear();
});

function renderLanding(props = {}) {
  const handlers = { onSignIn: vi.fn(), onGetStarted: vi.fn(), onDemo: vi.fn(), ...props };
  const utils = render(<LandingPage {...handlers} />);
  return { ...utils, handlers };
}

describe('landing page phase 7', () => {
  it('renders hero, preview, features, steps, data cards and final CTA', () => {
    const { container, handlers } = renderLanding();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Your documents.');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Backed by sources.');
    expect(screen.getByText('Your document intelligence workspace', { selector: '.lp-hero-label' })).toBeTruthy();
    expect(screen.getByText(/No account required for the demo\./)).toBeTruthy();
    // Workspace preview reflects the current app, no Knowledge, no personal data.
    const preview = must(container.querySelector('.lp-preview'));
    expect(preview.textContent).toContain('New Chat');
    expect(preview.textContent).toContain('Search Chats');
    expect(preview.textContent).toContain('My Documents');
    expect(preview.textContent).toContain('Documents 1/1');
    expect(preview.textContent).not.toContain('Knowledge');
    expect(preview.textContent).not.toContain('@');
    for (const item of ['Multiple file formats', 'Source-grounded answers', 'Integrated source viewer']) {
      expect(within(must(container.querySelector<HTMLElement>('.lp-capabilities'))).getByText(item)).toBeTruthy();
    }
    expect(screen.getByRole('heading', { name: 'Built for clarity. Designed for trust.' })).toBeTruthy();
    expect(container.querySelectorAll('.lp-feature-grid .lp-card')).toHaveLength(6);
    expect(container.querySelectorAll('.lp-steps .lp-step')).toHaveLength(4);
    expect(container.querySelectorAll('.lp-data-grid .lp-data-card')).toHaveLength(3);
    expect(screen.getByRole('heading', { name: 'Stop searching. Start understanding.' })).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Get started free' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Try the demo' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(handlers.onGetStarted).toHaveBeenCalledOnce();
    expect(handlers.onDemo).toHaveBeenCalledOnce();
    expect(handlers.onSignIn).toHaveBeenCalledOnce();
  });

  it('keeps card titles and descriptions as separate blocks', () => {
    const { container } = renderLanding();
    for (const title of ['You choose the context', 'Manage your files', 'Account and privacy controls']) {
      const heading = screen.getByRole('heading', { name: title });
      expect(heading.tagName).toBe('H3');
      expect(must(heading.nextElementSibling).tagName).toBe('P');
      expect(must(heading.parentElement).className).toContain('lp-card-text');
    }
    expect(landingCss).toContain('.lp-card-text { display: flex; flex-direction: column; gap: 6px; }');
    expect(container.textContent).not.toContain('clarity.Designed');
  });

  it('interactive demo switches answers, citations, sources and copy', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    renderLanding();
    expect(screen.getByText(/31 January 2028, according to Section 3/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'How much is the monthly rent?' }));
    expect(screen.getByText(/monthly rent is \$2,400/)).toBeTruthy();
    expect(screen.getByText(/Rent is \$2,400 per month/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close source preview' }));
    expect(screen.queryByText(/Rent is \$2,400 per month/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open citation 1 source preview' }));
    expect(screen.getByText(/Rent is \$2,400 per month/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Sources \(1\)/ }));
    expect(screen.queryByRole('button', { name: /Sample Tenancy Agreement\.pdf · Section 4/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'What is the notice period?' }));
    expect(screen.getByText(/30 days' written notice to end/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Copy answer' }));
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("30 days' written notice"));
    expect(await screen.findByRole('button', { name: /Copied/ })).toBeTruthy();
    expect(screen.getByText(/predefined answers/)).toBeTruthy();
  });

  it('FAQ accordion opens and closes with verified facts', () => {
    renderLanding();
    const formats = screen.getByRole('button', { name: 'Which file formats are supported?' });
    fireEvent.click(formats);
    expect(formats.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/Word documents are not supported/)).toBeTruthy();
    const indexing = screen.getByRole('button', { name: 'What does document indexing mean?' });
    fireEvent.click(indexing);
    expect(screen.getByText(/still searchable through local text search/)).toBeTruthy();
    expect(formats.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(indexing);
    expect(indexing.getAttribute('aria-expanded')).toBe('false');
  });

  it('theme toggle lives in nav only and persists shared preference', () => {
    document.documentElement.dataset.theme = 'light';
    const { container } = renderLanding();
    const toggle = screen.getByRole('button', { name: 'Switch to dark mode' });
    expect(must(container.querySelector('.lp-nav')).contains(toggle)).toBe(true);
    expect(must(container.querySelector('.lp-footer')).contains(toggle)).toBe(false);
    fireEvent.click(toggle);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(screen.getByRole('button', { name: 'Switch to light mode' })).toBeTruthy();
  });

  it('mobile menu opens with section links and sign in', () => {
    const { handlers } = renderLanding();
    const menuButton = screen.getByRole('button', { name: 'Open navigation menu' });
    fireEvent.click(menuButton);
    expect(menuButton.getAttribute('aria-expanded')).toBe('true');
    const menu = screen.getByRole('navigation', { name: 'Mobile' });
    for (const name of ['Features', 'How it works', 'Demo', 'FAQ']) {
      expect(within(menu).getByRole('link', { name })).toBeTruthy();
    }
    fireEvent.click(within(menu).getByRole('button', { name: 'Sign in' }));
    expect(handlers.onSignIn).toHaveBeenCalledOnce();
  });

  it('footer has columns, dynamic year, dashed wordmark and no legal placeholders', () => {
    const { container } = renderLanding();
    const footer = must(container.querySelector<HTMLElement>('.lp-footer'));
    expect(within(footer).getByRole('link', { name: 'GitHub' }).getAttribute('href'))
      .toBe('https://github.com/Dishankaswal/DocChat');
    expect(within(footer).getByRole('link', { name: 'Help Centre' }).getAttribute('href')).toBe('/app/help');
    expect(footer.textContent).toContain(`© ${new Date().getFullYear()} DocChat.`);
    expect(footer.textContent).toContain('Built for understanding.');
    expect(footer.textContent).not.toMatch(/Privacy policy|Terms of use/);
    expect(footer.querySelector('.lp-theme-toggle')).toBeNull();
    const wordmark = must(footer.querySelector('.lp-footer-wordmark text'));
    expect(wordmark.textContent).toBe('DocChat');
    expect(landingCss).toContain('stroke-dasharray: 7 6');
    expect(landingCss).toContain('fill: transparent');
    expect(landingCss).toContain('.lp-footer-wordmark { display: block; width: 100%');
  });

  it('anchor navigation smooth scrolls and respects reduced motion', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    window.matchMedia = matchMediaMock(false);
    renderLanding();
    fireEvent.click(screen.getAllByRole('link', { name: 'Features' })[0]);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    cleanup();
    window.matchMedia = matchMediaMock(true);
    renderLanding();
    fireEvent.click(screen.getAllByRole('link', { name: 'FAQ' })[0]);
    expect(scrollIntoView).toHaveBeenLastCalledWith({ behavior: 'auto', block: 'start' });
  });

  it('palette tokens, responsive rules and cursor guards are in place', () => {
    for (const token of ['--landing-background: #FFFFFF', '--landing-background: #0F0F0F',
      '--landing-footer: #F5F5F5', '--landing-footer: #1C1C1C',
      '--landing-wordmark: #949494', '--landing-wordmark: #6E6E6E',
      '--landing-border: #404040', '--landing-border-strong: #525252',
      '--landing-accent: #2563EB']) {
      expect(tokens).toContain(token);
    }
    for (const rule of ['@media (max-width: 1100px)', '@media (max-width: 900px)',
      '@media (max-width: 768px)', '@media (max-width: 560px)',
      'overflow-x: clip', 'width: min(1200px',
      'grid-template-columns: repeat(3, 1fr)',
      '@media (hover: hover) and (pointer: fine)',
      'cursor: text', 'cursor: not-allowed',
      '@media (forced-colors: active)',
      'pointer-events: none']) {
      expect(landingCss).toContain(rule);
    }
    expect(landingCss).toContain("fill='%232563EB'");
    expect(landingCss).not.toMatch(/linear-gradient/);
    expect(indexHtml).toContain('og:title');
    expect(indexHtml).toContain('Backed by sources');
  });

  it('CTA buttons keep their fill and border in the computed cascade', () => {
    // Regression: the .lp button reset (0,1,1) outranked .lp-btn-primary
    // (0,1,0), so CTAs rendered as plain text in both themes.
    expect(landingCss).toContain(':where(.lp) button');
    expect(landingCss).not.toMatch(/^\.lp button \{/m);
    const style = document.createElement('style');
    // jsdom does not resolve var() in computed styles, so substitute the
    // token values first; the cascade/specificity under test is unchanged.
    style.textContent = (tokens + landingCss)
      .replaceAll('var(--lp-accent)', '#2563EB')
      .replaceAll('var(--lp-card)', '#FFFFFF')
      .replaceAll('var(--lp-border-strong)', '#D4D4D4')
      .replaceAll('var(--lp-border)', '#E4E4E7')
      .replaceAll('var(--lp-text)', '#171717');
    document.head.appendChild(style);
    try {
      for (const theme of ['light', 'dark']) {
        document.documentElement.dataset.theme = theme;
        const { container } = renderLanding();
        const primary = screen.getAllByRole('button', { name: 'Get started free' })[0];
        const secondary = screen.getAllByRole('button', { name: 'Try the demo' })[0];
        const navCta = must(container.querySelector('.lp-nav-cta'));
        for (const btn of [primary, navCta]) {
          const cs = getComputedStyle(btn);
          expect(cs.backgroundColor).not.toBe('transparent');
          expect(cs.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
          expect(cs.color).toBe('rgb(255, 255, 255)');
          expect(cs.borderTopWidth).toBe('1px');
          expect(cs.borderTopStyle).toBe('solid');
        }
        const scs = getComputedStyle(secondary);
        expect(scs.backgroundColor).not.toBe('transparent');
        expect(scs.borderTopWidth).toBe('1px');
        expect(scs.borderTopStyle).toBe('solid');
        cleanup();
      }
    } finally {
      style.remove();
    }
    expect(landingCss).toContain('.lp .lp-btn-primary:hover { background: var(--lp-accent-hover); }');
    expect(landingCss).toContain('.lp :focus-visible');
  });

  it('phase 7.1 alignment system is consolidated', () => {
    for (const rule of [
      'width: min(1200px, 100% - 64px)',
      'height: 68px',
      'scroll-margin-top: 68px',
      'min-height: 44px',
      'gap: 24px',
      'border-radius: 12px',
      'min-height: 440px',
      'grid-template-columns: repeat(4, 1fr)',
      'min-height: 58px',
      'width: calc(100% - 48px)',
      'width: calc(100% - 36px)',
    ]) {
      expect(landingCss).toContain(rule);
    }
    expect(screen.queryByText(/clarity\.Designed/)).toBeNull();
  });


  it('final alignment spacing survives the margin reset cascade', () => {
    // Regression: `.lp p` reset (0,1,1) outranked single-class spacing
    // rules, wiping hero/capability/demo margins and the privacy note
    // auto margins that centre it under the cards.
    expect(landingCss).toContain(':where(.lp) h1, :where(.lp) h2, :where(.lp) h3, :where(.lp) p, :where(.lp) ul, :where(.lp) ol { margin: 0; }');
    expect(landingCss).not.toMatch(/^\.lp h1,/m);
    const style = document.createElement('style');
    style.textContent = landingCss;
    document.head.appendChild(style);
    try {
      const { container } = renderLanding();
      const cs = (sel: string) => getComputedStyle(must(container.querySelector(sel)));
      expect(cs('.lp-hero-desc').marginTop).toBe('24px');
      expect(cs('.lp-cta-row').marginTop).toBe('32px');
      expect(cs('.lp-cta-row').gap).toBe('12px');
      expect(cs('.lp-hero-note').marginTop).toBe('16px');
      expect(cs('.lp-capabilities').marginTop).toBe('24px');
      expect(cs('.lp-capabilities').justifyContent).toBe('center');
      expect(cs('.lp-capabilities').flexWrap).toBe('wrap');
      expect(cs('.lp-demo-full').marginTop).toBe('20px');
      expect(cs('.lp-demo-full').textAlign).toBe('center');
      const note = cs('.lp-data-note');
      expect(note.marginTop).toBe('28px');
      expect(note.marginLeft).toBe('auto');
      expect(note.marginRight).toBe('auto');
      expect(note.maxWidth).toBe('820px');
      expect(note.textAlign).toBe('center');
      expect(screen.getByText(/stored privately for your account/)).toBeTruthy();
      expect(screen.getByRole('heading', { name: 'Built for clarity. Designed for trust.' })).toBeTruthy();
    } finally {
      style.remove();
    }
  });

  it('landing text and controls meet WCAG AA contrast in both themes', () => {
    const luminance = (hex: string) => {
      const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    const token = (name: string, occurrence: number) => must([...tokens.matchAll(new RegExp(`${name}: (#[0-9A-Fa-f]{6})`, 'g'))][occurrence])[1] ?? '';
    // Light tokens are declared first, dark second.
    for (const [fg, bg] of [
      ['--landing-foreground', '--landing-background'],
      ['--landing-muted', '--landing-background'],
      ['--landing-muted', '--landing-section'],
      ['--landing-accent-text', '--landing-background'],
      ['--landing-accent-text', '--landing-tint'],
    ]) {
      expect(ratio(token(fg, 0), token(bg, 0))).toBeGreaterThanOrEqual(4.5);
      expect(ratio(token(fg, 1), token(bg, 1))).toBeGreaterThanOrEqual(4.5);
    }
    expect(ratio('#FFFFFF', token('--landing-accent', 0))).toBeGreaterThanOrEqual(4.5);
    // Dark card and secondary-button borders are clearly distinguishable.
    expect(ratio(token('--landing-border', 1), token('--landing-card', 1))).toBeGreaterThan(1.6);
    expect(ratio(token('--landing-border-strong', 1), token('--landing-card', 1))).toBeGreaterThan(2.2);
    expect(landingCss).toContain('border-color: var(--lp-border-strong)');
  });

  it('fluid blue layer is isolated, guarded and behind content', () => {
    const { container } = renderLanding();
    // Canvas lives in the shared public shell (App), not the page, so
    // it survives landing <-> sign-in navigation without resetting.
    expect(container.querySelector('canvas.lp-fluid')).toBeNull();
    const appSource = readFileSync('src/App.tsx', 'utf8');
    expect(appSource).toContain('<FluidBlue theme={theme} />');
    expect(fluidSource).toContain('aria-hidden="true"');
    expect(landingCss).toContain('.lp-fluid { position: fixed; inset: 0; width: 100%; height: 100%; z-index: 0; pointer-events: none; }');
    expect(landingCss).toContain('.lp > main, .lp > footer { position: relative; z-index: 1; }');
    for (const guard of [
      "(hover: hover) and (pointer: fine)",
      '(prefers-reduced-motion: reduce)',
      '(forced-colors: active)',
      'requestAnimationFrame',
      'cancelAnimationFrame',
      'visibilitychange',
      'pointerleave',
      'MAX_BLOBS',
    ]) {
      expect(fluidSource).toContain(guard);
    }
    expect(fluidSource).not.toMatch(/useState/);
    // Refined after live review found the trail overpowering text:
    // halved diameter, softened peaks and mid-gradient core, with
    // the sub-linear fade, spawn spacing, life and dark additive
    // blending unchanged.
    expect(fluidSource).toContain('const PEAK_OPACITY = { light: 0.16, dark: 0.25 };');
    expect(fluidSource).toContain('const MID_GRADIENT_RATIO = 0.5;');
    expect(fluidSource).toContain('peak * fade * MID_GRADIENT_RATIO');
    expect(fluidSource).toContain('Math.pow(1 - t, 0.75)');
    expect(fluidSource).not.toContain('(1 - t) * (1 - t)');
    expect(fluidSource).toContain("dark ? 'lighter' : 'source-over'");
    expect(fluidSource).toContain('const SPAWN_SPACING_PX = 12;');
    expect(fluidSource).toContain('const MAX_STEPS_PER_MOVE = 10;');
    expect(fluidSource).toContain('const BASE_LIFE_MS = 1200;');
    expect(fluidSource).toContain('const BASE_RADIUS_PX = 22.5;');
    expect(fluidSource).toContain('Math.min(12.5, speed * 0.03)');
    expect(fluidSource).toContain('const MAX_BLOBS = 160;');
    expect(landingCss).toContain('@media (hover: none), (pointer: coarse)');
  });

  it('approved cursor and click ripple code are preserved', () => {
    expect(landingCss).toContain('5 3, auto');
    expect(landingCss).toContain('5 3, pointer');
    expect(landingCss).toContain('.lp-ripple { position: fixed; z-index: 9999; width: 30px; height: 30px;');
    expect(landingCss).toContain('animation: lp-ripple var(--motion-base) var(--ease-out) forwards');
    // Ripple logic now lives in the shared hook used by landing and
    // sign-in, with identical class, timing and cleanup.
    const hookSource = readFileSync('src/hooks/useCursorRipple.ts', 'utf8');
    expect(landingSource).toContain('useCursorRipple(rootRef)');
    expect(hookSource).toContain("className: string = 'lp-ripple'");
    expect(hookSource).toContain('window.setTimeout(() => ripple.remove(), 240)');
  });
});

describe('landing premium motion', () => {
  it('staggers hero and reveals sections once', () => {
    const { container } = renderLanding();
    expect(container.querySelectorAll('.lp-hero-line')).toHaveLength(3);
    expect(container.querySelector('.lp-preview-wrap')).toBeTruthy();
    expect(container.querySelectorAll('[data-reveal]').length).toBeGreaterThan(15);
    expect(landingCss).toContain('@keyframes lp-enter');
    expect(landingCss).toContain('.lp-motion-ready [data-reveal].is-revealed');
    expect(tokens).toContain('--motion-entrance: 440ms');
    expect(tokens).toContain('--ease-premium');
    expect(landingSource).toContain('observer.unobserve(entry.target)');
  });
  it('faq panels stay mounted for smooth height transition', () => {
    const { container } = renderLanding();
    expect(container.querySelectorAll('.lp-faq-panel')).toHaveLength(8);
    expect(container.querySelectorAll('.lp-faq-panel.is-open')).toHaveLength(1);
    expect(landingCss).toContain('grid-template-rows: 0fr');
  });
});
