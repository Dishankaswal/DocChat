// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OceanSplash, {
  OCEAN_SPLASH_FADE_MS,
  OCEAN_SPLASH_MAX_MS,
  OCEAN_SPLASH_MIN_MS,
  OCEAN_SPLASH_REDUCED_MIN_MS,
} from '../src/components/OceanSplash.jsx';

function setReducedMotion(matches) {
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

beforeEach(() => {
  vi.useFakeTimers();
  setReducedMotion(false);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ocean splash after sign in', () => {
  it('shows Learn faster, waits for the minimum, then fades when app is ready', () => {
    const onDone = vi.fn();
    render(<OceanSplash ready onDone={onDone} />);

    expect(screen.getByText('Learn faster.')).toBeTruthy();
    expect(screen.getByText('Read less. Understand more.')).toBeTruthy();

    act(() => vi.advanceTimersByTime(OCEAN_SPLASH_MIN_MS - 1));
    expect(onDone).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(onDone).not.toHaveBeenCalled();
    expect(document.querySelector('.ocean-splash-leaving')).toBeTruthy();

    act(() => vi.advanceTimersByTime(OCEAN_SPLASH_FADE_MS));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('stays until the app reports ready, however long loading takes', () => {
    const onDone = vi.fn();
    const { rerender } = render(<OceanSplash ready={false} onDone={onDone} />);

    act(() => vi.advanceTimersByTime(OCEAN_SPLASH_MIN_MS + 2000));
    expect(onDone).not.toHaveBeenCalled();
    expect(screen.getByText('Loading your documents')).toBeTruthy();

    rerender(<OceanSplash ready onDone={onDone} />);
    act(() => vi.advanceTimersByTime(OCEAN_SPLASH_FADE_MS));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('has a safety maximum so a hung load cannot trap the user', () => {
    const onDone = vi.fn();
    render(<OceanSplash ready={false} onDone={onDone} />);
    act(() => vi.advanceTimersByTime(OCEAN_SPLASH_MAX_MS + OCEAN_SPLASH_FADE_MS));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('clicking anywhere skips immediately and only once', () => {
    const onDone = vi.fn();
    render(<OceanSplash ready={false} onDone={onDone} />);

    fireEvent.click(
      screen.getByRole('button', { name: /skip welcome screen/i }),
    );
    expect(onDone).toHaveBeenCalledTimes(1);

    act(() => vi.advanceTimersByTime(OCEAN_SPLASH_MAX_MS));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('uses a short duration with reduced motion', () => {
    setReducedMotion(true);
    const onDone = vi.fn();
    render(<OceanSplash ready onDone={onDone} />);

    act(() => vi.advanceTimersByTime(OCEAN_SPLASH_REDUCED_MIN_MS - 1));
    expect(onDone).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('only triggers for a fresh sign in, not a restored session', () => {
    const app = readFileSync('src/App.jsx', 'utf8');
    expect(app).toContain("event === 'SIGNED_IN'");
    expect(app).toContain('initialSessionCheckedRef.current');
    expect(app).toContain('!sessionRef.current');
    expect(app).toContain("routeRef.current.name === 'auth'");
    expect(app).toContain('ready={appReady}');
    expect(app).toContain('onReady={() => setAppReady(true)}');
  });

  it('fades smoothly and disables animation for reduced motion', () => {
    const css = readFileSync('src/index.css', 'utf8');
    expect(css).toContain('.ocean-splash-leaving { opacity: 0;');
    expect(css).toContain('transition: opacity var(--motion-panel) var(--ease-standard)');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain("url('./assets/auth-ocean.webp')");
  });
});
