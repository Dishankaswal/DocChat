// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearLandingHash,
  clearViewParams,
  prepareInitialScroll,
  resetScrollForViewChange,
  setAuthParam,
  setDemoParam,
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

describe('view params survive reload', () => {
  it('opening sign in sets ?auth=login and drops stale hash/demo', () => {
    window.history.replaceState(null, '', '/?demo=1#how');
    setAuthParam('login');
    expect(window.location.search).toBe('?auth=login');
    expect(window.location.hash).toBe('');
  });

  it('opening get started sets ?auth=signup', () => {
    window.history.replaceState(null, '', '/');
    setAuthParam('signup');
    expect(window.location.search).toBe('?auth=signup');
  });

  it('demo sets ?demo=1 and clears auth', () => {
    window.history.replaceState(null, '', '/?auth=login');
    setDemoParam();
    expect(window.location.search).toBe('?demo=1');
  });

  it('back home clears auth and demo but keeps other params', () => {
    window.history.replaceState(null, '', '/?auth=signup&utm=x');
    clearViewParams();
    expect(window.location.search).toBe('?utm=x');
  });

  it('preserves recovery hash when updating params', () => {
    window.history.replaceState(null, '', '/#access_token=x&type=recovery');
    setAuthParam('login');
    expect(window.location.hash).toContain('type=recovery');
    expect(window.location.search).toBe('?auth=login');
  });
});
