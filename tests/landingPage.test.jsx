// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import LandingPage from '../src/components/LandingPage.jsx';
import { readFileSync } from 'node:fs';
const landingCss = readFileSync('src/components/LandingPage.css', 'utf8');

afterEach(cleanup);

describe('landing page', () => {
  it('shows hero, sections, privacy and FAQ with working actions', () => {
    const onSignIn = vi.fn();
    const onGetStarted = vi.fn();
    const onDemo = vi.fn();
    render(<LandingPage onSignIn={onSignIn} onGetStarted={onGetStarted} onDemo={onDemo} />);

    expect(screen.getByRole('heading', { name: /Chat with your documents/i })).toBeTruthy();
    for (const heading of [/four steps/i, /easier to trust/i, /sample lease/i, /documents pile up/i, /Privacy, in plain English/i, /Common questions/i]) {
      expect(screen.getByRole('heading', { name: heading })).toBeTruthy();
    }
    expect(screen.getByText(/page 2, section 3/i)).toBeTruthy();
    expect(screen.getByText(/AI document assistant with cited answers/i)).toBeTruthy();
    expect(screen.getByRole('heading', { name: /Private by default/i })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Product' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Resources' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Get started' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try the guided demo' }));
    expect(onSignIn).toHaveBeenCalledOnce();
    expect(onGetStarted).toHaveBeenCalledOnce();
    expect(onDemo).toHaveBeenCalledOnce();
  });

  it('aligns footer account buttons at the same width', () => {
    render(<LandingPage onSignIn={vi.fn()} onGetStarted={vi.fn()} onDemo={vi.fn()} />);
    const actions = screen.getByRole('button', { name: 'Create free account' }).parentElement;
    expect(actions.className).toContain('landing-footer-actions');
    expect(actions.querySelectorAll('.landing-btn')).toHaveLength(2);
    expect(landingCss).toContain('.landing-footer-actions{width:min(100%,230px)}');
    expect(landingCss).toContain('.landing-footer-actions .landing-btn{box-sizing:border-box;width:100%;min-height:48px;margin:0;padding:.75rem 1.1rem;border-radius:12px;text-align:center}');
  });

  it('shows six balanced use cases including lawyers and consultants', () => {
    const { container } = render(<LandingPage onSignIn={vi.fn()} onGetStarted={vi.fn()} onDemo={vi.fn()} />);
    for (const title of ['Students', 'Leases & contracts', 'Work documents', 'Personal paperwork', 'Lawyers', 'Consultants']) {
      expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    }
    expect(screen.getByText(/Search case files and agreements faster/i)).toBeTruthy();
    expect(screen.getByText(/Read client reports and proposals quickly/i)).toBeTruthy();
    expect(container.querySelectorAll('.landing-grid-six .landing-card')).toHaveLength(6);
  });
});

describe('landing smooth animations', () => {
  it('smooth-scrolls anchors and reveals sections', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    window.matchMedia = vi.fn().mockReturnValue({ matches: false });
    render(<LandingPage onSignIn={vi.fn()} onGetStarted={vi.fn()} onDemo={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('link', { name: 'Features' })[0]);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(document.querySelectorAll('[data-reveal].is-visible').length).toBeGreaterThan(0);
  });

  it('uses instant scrolling with reduced motion', () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    window.matchMedia = vi.fn().mockReturnValue({ matches: true });
    render(<LandingPage onSignIn={vi.fn()} onGetStarted={vi.fn()} onDemo={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('link', { name: 'Privacy' })[0]);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
  });
});
