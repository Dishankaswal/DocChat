// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appViewPath,
  applyLegacyRedirect,
  chatPath,
  navigate,
  parseRoute,
  safeNext,
  subscribeToRoute,
} from '../src/utils/navigation.js';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  window.scrollTo = vi.fn();
});

describe('route table', () => {
  it.each([
    ['/', 'landing'],
    ['/signin', 'auth'],
    ['/signup', 'auth'],
    ['/forgot-password', 'auth'],
    ['/reset-password', 'reset'],
    ['/demo', 'demo'],
    ['/app', 'app'],
    ['/app/chat/abc-123', 'app'],
    ['/app/documents', 'app'],
    ['/app/help', 'app'],
    ['/app/settings', 'app'],
    ['/nope', 'not-found'],
  ])('%s parses as %s', (path, name) => {
    window.history.replaceState(null, '', path);
    expect(parseRoute().name).toBe(name);
  });

  it('extracts auth mode, chat id and view', () => {
    window.history.replaceState(null, '', '/signup');
    expect(parseRoute().authMode).toBe('signup');
    window.history.replaceState(null, '', '/app/chat/abc%20123?document=f1&page=2');
    const route = parseRoute();
    expect(route.chatId).toBe('abc 123');
    expect(route.params.get('document')).toBe('f1');
    window.history.replaceState(null, '', '/app/documents');
    expect(parseRoute().view).toBe('documents');
  });

  it('builds dedicated paths', () => {
    expect(chatPath(null)).toBe('/app');
    expect(chatPath('a/b')).toBe('/app/chat/a%2Fb');
    expect(appViewPath('documents', 'c1')).toBe('/app/documents');
    expect(appViewPath('home', 'c1')).toBe('/app/chat/c1');
  });
});

describe('history entries', () => {
  it('internal navigation pushes and back/forward re-reads the URL', async () => {
    const seen = [];
    const unsubscribe = subscribeToRoute((route) => seen.push(route.path));
    navigate('/signin');
    navigate('/signup');
    expect(window.location.pathname).toBe('/signup');
    window.history.back();
    await vi.waitFor(() => expect(window.location.pathname).toBe('/signin'));
    window.history.forward();
    await vi.waitFor(() => expect(window.location.pathname).toBe('/signup'));
    expect(seen).toContain('/signin');
    unsubscribe();
  });

  it('replace navigation adds no entry and same-path is a no-op', async () => {
    navigate('/signin');
    navigate('/app', { replace: true });
    expect(navigate('/app')).toBe(false);
    window.history.back();
    await vi.waitFor(() => expect(window.location.pathname).toBe('/'));
  });
});

describe('legacy URLs', () => {
  it.each([
    ['/?auth=login', '/signin'],
    ['/?auth=signup&utm=x', '/signup?utm=x'],
    ['/?auth=forgot', '/forgot-password'],
    ['/?demo=1', '/demo'],
  ])('%s rewrites to %s', (from, to) => {
    window.history.replaceState(null, '', from);
    expect(applyLegacyRedirect()).toBe(true);
    expect(`${window.location.pathname}${window.location.search}`).toBe(to);
  });

  it('recovery links land on /reset-password with tokens preserved', () => {
    window.history.replaceState(null, '', '/#access_token=x&type=recovery');
    applyLegacyRedirect();
    expect(window.location.pathname).toBe('/reset-password');
    expect(window.location.hash).toContain('type=recovery');
  });
});

describe('protected destination', () => {
  it('only allows same-site app paths as next', () => {
    expect(safeNext('/app/documents')).toBe('/app/documents');
    expect(safeNext('/app/chat/c1')).toBe('/app/chat/c1');
    expect(safeNext('https://evil.example/app')).toBeNull();
    expect(safeNext('//evil.example')).toBeNull();
    expect(safeNext('/signin')).toBeNull();
    expect(safeNext(null)).toBeNull();
  });
});

describe('hosting fallback', () => {
  it('netlify serves the SPA shell for direct route access', () => {
    const toml = readFileSync('netlify.toml', 'utf8');
    expect(toml).toContain('from = "/*"');
    expect(toml).toContain('to = "/index.html"');
    expect(toml).toContain('status = 200');
  });

  it('html shell revalidates while hashed assets cache permanently', () => {
    const toml = readFileSync('netlify.toml', 'utf8');
    // Every SPA route serving the shell must revalidate, so a deploy
    // never leaves a cached shell pointing at deleted chunks.
    for (const route of [
      '/',
      '/index.html',
      '/app',
      '/app/*',
      '/signin',
      '/signup',
      '/forgot-password',
      '/reset-password',
      '/demo',
    ]) {
      expect(toml).toContain(
        `for = "${route}"\n  [headers.values]\n    Cache-Control = "no-cache"`,
      );
    }
    expect(toml).toContain(
      'for = "/assets/*"\n  [headers.values]\n    Cache-Control = "public, max-age=31536000, immutable"',
    );
    // No blanket cache rule that could catch hashed assets or files:
    // the /* security block must not set Cache-Control.
    const blanket = toml.split('[[headers]]')[1];
    expect(blanket).toContain('for = "/*"');
    expect(blanket).not.toContain('Cache-Control');
  });
});
