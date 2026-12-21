// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLandingHash,
  prepareInitialScroll,
  resetScrollForViewChange,
} from '../src/utils/navigation.js';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  window.scrollTo = vi.fn();
});

describe('reload hash handling', () => {
  it('clears a stale landing hash on initial load and scrolls to top', () => {
    window.history.replaceState(null, '', '/#how');
    prepareInitialScroll();
    expect(window.location.hash).toBe('');
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });
  });

  it('preserves query params while clearing the hash', () => {
    window.history.replaceState(null, '', '/?auth=login#how');
    expect(clearLandingHash()).toBe(true);
    expect(window.location.search).toBe('?auth=login');
    expect(window.location.hash).toBe('');
  });

  it('leaves recovery hashes untouched', () => {
    window.history.replaceState(null, '', '/#access_token=x&type=recovery');
    prepareInitialScroll();
    expect(window.location.hash).toContain('type=recovery');
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('view changes clear hash and scroll to top', () => {
    window.history.replaceState(null, '', '/#features');
    resetScrollForViewChange();
    expect(window.location.hash).toBe('');
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });
  });
});
