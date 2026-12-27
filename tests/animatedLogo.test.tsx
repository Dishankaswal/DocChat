// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AnimatedLogo from '../src/components/AnimatedLogo.tsx';

const css = readFileSync('src/components/AnimatedLogo.css', 'utf8');

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function mark(container: HTMLElement): HTMLElement {
  const el = container.querySelector<HTMLElement>('[data-animated-logo]');
  if (!el) throw new Error('animated logo mark missing');
  return el;
}

describe('animated logo', () => {
  it('is static at rest and replays once on brand hover, settling within 700ms', () => {
    const { container } = render(
      <button type="button">
        <AnimatedLogo className="si-logo" />
        <span>DocChat</span>
      </button>,
    );
    const logo = mark(container);
    expect(logo.classList.contains('is-playing')).toBe(false);
    expect(logo.querySelector('.animated-logo-paper')).toBeTruthy();
    expect(logo.querySelectorAll('.animated-logo-line')).toHaveLength(2);

    // Hovering the wordmark (brand wrapper) triggers the replay.
    fireEvent.pointerEnter(container.querySelector('button') as HTMLElement);
    expect(logo.classList.contains('is-playing')).toBe(true);

    act(() => vi.advanceTimersByTime(699));
    expect(logo.classList.contains('is-playing')).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(logo.classList.contains('is-playing')).toBe(false);
  });

  it('does not restart or flicker when a tap fires hover and click together', () => {
    const { container } = render(
      <button type="button">
        <AnimatedLogo className="gd-logo" />
        <span>DocChat</span>
      </button>,
    );
    const brand = container.querySelector('button') as HTMLElement;
    fireEvent.pointerEnter(brand);
    act(() => vi.advanceTimersByTime(400));
    fireEvent.click(brand);
    // Still the original replay: it settles at 700ms from first trigger.
    act(() => vi.advanceTimersByTime(300));
    expect(mark(container).classList.contains('is-playing')).toBe(false);

    // A fresh click after settling replays again.
    fireEvent.click(brand);
    expect(mark(container).classList.contains('is-playing')).toBe(true);
  });

  it('standalone marks trigger on themselves only', () => {
    const { container } = render(
      <section>
        <AnimatedLogo className="lp-logo" trigger="self" />
      </section>,
    );
    fireEvent.pointerEnter(container.querySelector('section') as HTMLElement);
    expect(mark(container).classList.contains('is-playing')).toBe(false);
    fireEvent.pointerEnter(mark(container));
    expect(mark(container).classList.contains('is-playing')).toBe(true);
  });

  it('preserves caller size and colour classes', () => {
    const { container } = render(
      <AnimatedLogo className="lp-logo" style={{ width: 44, height: 44 }} trigger="self" />,
    );
    const logo = mark(container);
    expect(logo.classList.contains('lp-logo')).toBe(true);
    expect(logo.style.width).toBe('44px');
    expect(logo.getAttribute('aria-hidden')).toBe('true');
  });

  it('animation is a single 600ms redraw with 80ms stagger and no looping', () => {
    expect(css).toContain('animation: animated-logo-draw 0.6s ease');
    expect(css).toContain('animation: animated-logo-draw 0.6s 0.08s ease both');
    expect(css).toContain('animation: animated-logo-paper 0.6s ease');
    expect(css).not.toContain('infinite');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });

  it('is used on every brand surface', () => {
    const surfaces = [
      'src/components/LandingPage.tsx',
      'src/components/SignInPage.tsx',
      'src/components/DemoMode.tsx',
      'src/components/DeviceLimit.tsx',
      'src/components/Auth.tsx',
      'src/components/chat/Sidebar.tsx',
    ];
    for (const file of surfaces) {
      expect(readFileSync(file, 'utf8'), file).toContain('AnimatedLogo');
    }
  });
});
