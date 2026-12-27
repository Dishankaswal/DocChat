// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../src/supabaseClient.ts', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));

// Session gate: register resolves active so the workspace opens.
vi.mock('../src/utils/sessionLimit.ts', () => ({
  getCachedSessions: () => null,
  prefetchSessions: (client: { list: () => unknown }) => client.list(),
  invalidateSessionsCache: () => {},
  createSessionLimit: () => ({
    register: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    heartbeat: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    list: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    release: async () => ({ status: 'released', sessions: [], maxSessions: 2 }),
    revoke: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    revokeOthers: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
  }),
  decodeOwnSessionId: () => 'test-session',
  startSessionHeartbeat: () => () => {},
}));

import SettingsPage from '../src/components/chat/SettingsPage.tsx';
import { must } from './helpers/dom.ts';
import {
  THEME_PREFERENCES,
  initTheme,
  resolveTheme,
  setThemePreference,
  storedThemePreference,
} from '../src/utils/theme.ts';

const themeInit = readFileSync('public/theme-init.js', 'utf8');
const runThemeInit = () => {
  // The pre-paint script is a plain IIFE over window/document.
  new Function(themeInit)();
};

// One shared media query object: utils/theme installs its OS-change
// listener once, so tests flip `matches` and fire the listeners.
const systemQuery = {
  matches: true,
  listeners: [] as Array<() => void>,
};
const setOsDark = (dark: boolean) => {
  systemQuery.matches = dark;
  systemQuery.listeners.forEach((fn) => fn());
};

beforeEach(() => {
  localStorage.clear();
  document.head.innerHTML = '<meta name="theme-color" content="#FFFFFF" />';
  document.documentElement.dataset.theme = 'light';
  document.documentElement.dataset.themePreference = 'light';
  // Dark operating system unless a test flips it.
  systemQuery.matches = true;
  window.matchMedia = (query: string): MediaQueryList => ({
    get matches() { return systemQuery.matches; },
    media: query,
    onchange: null,
    addEventListener: (event: string, listener: EventListenerOrEventListenerObject) => {
      if (event === 'change' && typeof listener === 'function') {
        systemQuery.listeners.push(() => listener(new Event('change')));
      }
    },
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => true,
  });
});
afterEach(() => cleanup());

describe('appearance preference', () => {
  it('first visit is light regardless of the OS setting', () => {
    expect(THEME_PREFERENCES).toEqual(['light', 'dark', 'system']);
    expect(storedThemePreference()).toBe('light');
    expect(initTheme()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.themePreference).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    // Nothing is stored until the user makes an explicit choice.
    expect(localStorage.getItem('docchat-theme')).toBeNull();
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.themePreference).toBe('light');
    expect(localStorage.getItem('docchat-theme')).toBeNull();
  });

  it('stored system resolves against the OS before first paint and persists', () => {
    localStorage.setItem('docchat-theme', 'system');
    expect(storedThemePreference()).toBe('system');
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.themePreference).toBe('system');
    expect(must(document.querySelector('meta[name="theme-color"]')).getAttribute('content'))
      .toBe('#0F0F0F');
    // The stored preference itself is never rewritten.
    expect(localStorage.getItem('docchat-theme')).toBe('system');
    expect(initTheme()).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(resolveTheme('system')).toBe('dark');

    systemQuery.matches = false;
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.themePreference).toBe('system');
    expect(resolveTheme('system')).toBe('light');
  });

  it('follows live OS changes only while System is selected', () => {
    expect(setThemePreference('system')).toBe('system');
    expect(localStorage.getItem('docchat-theme')).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('dark');

    setOsDark(false);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.themePreference).toBe('system');

    // Explicit Light stops OS following immediately.
    expect(setThemePreference('light')).toBe('light');
    setOsDark(true);
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.themePreference).toBe('light');

    // Re-selecting System applies the current OS setting at once.
    expect(setThemePreference('system')).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('explicit dark and light choices persist across refresh', () => {
    localStorage.setItem('docchat-theme', 'dark');
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.themePreference).toBe('dark');
    expect(must(document.querySelector('meta[name="theme-color"]')).getAttribute('content'))
      .toBe('#0F0F0F');
    expect(initTheme()).toBe('dark');
    expect(localStorage.getItem('docchat-theme')).toBe('dark');

    expect(setThemePreference('light')).toBe('light');
    expect(localStorage.getItem('docchat-theme')).toBe('light');
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(must(document.querySelector('meta[name="theme-color"]')).getAttribute('content'))
      .toBe('#FFFFFF');

    expect(setThemePreference('dark')).toBe('dark');
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Unknown values fall back to the light default.
    localStorage.setItem('docchat-theme', 'sepia');
    expect(storedThemePreference()).toBe('light');
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.themePreference).toBe('light');
  });

  it('settings offers Light, Dark and System, defaulting to Light', () => {
    render(
      <SettingsPage
        userDisplayName="Dishank Aswal"
        username="dishankaswal"
        userEmail="dishank@example.com"
        onSignOut={vi.fn()}
        onAccountDeleted={vi.fn()}
      />
    );
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByRole('radio', { name: 'Light appearance' })
      .getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Dark appearance' }));
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    // Dark OS in this suite: System resolves dark but stays System.
    fireEvent.click(screen.getByRole('radio', { name: 'System appearance' }));
    expect(localStorage.getItem('docchat-theme')).toBe('system');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.themePreference).toBe('system');
    expect(screen.getByRole('radio', { name: 'System appearance' })
      .getAttribute('aria-checked')).toBe('true');
  });

  it('OS resolution lives in the theme layer and surfaces share one preference', () => {
    for (const path of ['src/utils/theme.ts', 'public/theme-init.js']) {
      expect(readFileSync(path, 'utf8'), path).toContain('prefers-color-scheme');
    }
    for (const path of [
      'index.html',
      'src/index.css',
      'src/components/chat/Sidebar.tsx',
      'src/components/chat/SettingsPage.tsx',
    ]) {
      expect(readFileSync(path, 'utf8'), path).not.toContain('prefers-color-scheme');
    }
    const indexHtml = readFileSync('index.html', 'utf8');
    expect(indexHtml).not.toContain('data-theme="light"');
    expect(indexHtml.indexOf('/theme-init.js')).toBeLessThan(indexHtml.indexOf('<body>'));
    expect(indexHtml).toContain('<meta name="theme-color" content="#FFFFFF" />');
    expect(indexHtml).toContain('/theme-init.js');
    // Landing, auth, demo, sidebar and settings all write the same
    // explicit preference, so the choice is consistent everywhere.
    for (const path of [
      'src/components/LandingPage.tsx',
      'src/components/SignInPage.tsx',
      'src/components/DemoMode.tsx',
      'src/components/chat/Sidebar.tsx',
      'src/components/chat/SettingsPage.tsx',
    ]) {
      expect(readFileSync(path, 'utf8'), path).toContain('setThemePreference');
    }
  });

  it('200ms theme transitions keep palettes and cursor intact', () => {
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    expect(tokens).toContain('background-color var(--motion-base) var(--ease-standard)');
    expect(tokens).toContain('.public-shell');
    expect(tokens).toContain('.lp-nav');
    expect(tokens).toContain('.si-page');
    expect(tokens).toContain('@media (prefers-reduced-motion: reduce)');
    expect(tokens).toContain('--background: #FFFFFF');
    expect(tokens).toContain('--landing-background: #FFFFFF');
    expect(tokens).toContain('--landing-background: #0F0F0F');
    const settings = readFileSync('src/styles/settings.css', 'utf8');
    expect(settings).toContain('background-color var(--motion-base) var(--ease-standard)');
    expect(settings).not.toContain('180ms');
    const workspace = readFileSync('src/styles/workspace.css', 'utf8');
    expect(workspace).toContain("fill='%232563EB'");
  });
});
