// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../src/supabaseClient.js', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));

import SettingsPage from '../src/components/chat/SettingsPage.jsx';
import {
  THEME_PREFERENCES,
  initTheme,
  resolveTheme,
  setThemePreference,
  storedThemePreference,
} from '../src/utils/theme.js';

const themeInit = readFileSync('public/theme-init.js', 'utf8');
const runThemeInit = () => {
  // The pre-paint script is a plain IIFE over window/document.
  new Function(themeInit)();
};

beforeEach(() => {
  localStorage.clear();
  document.head.innerHTML = '<meta name="theme-color" content="#FFFFFF" />';
  document.documentElement.dataset.theme = 'light';
  document.documentElement.dataset.themePreference = 'light';
  // Even with a dark operating system setting, DocChat starts light.
  window.matchMedia = vi.fn().mockImplementation((query) => ({
    matches: true,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => cleanup());

describe('light theme by default', () => {
  it('first visit is light regardless of the OS setting', () => {
    expect(THEME_PREFERENCES).toEqual(['light', 'dark']);
    expect(storedThemePreference()).toBe('light');
    expect(initTheme()).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.dataset.themePreference).toBe('light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    // Nothing is stored until the user makes an explicit choice.
    expect(localStorage.getItem('docchat-theme')).toBeNull();
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('light');
  });

  it('stored system preference migrates to light', () => {
    localStorage.setItem('docchat-theme', 'system');
    expect(storedThemePreference()).toBe('light');
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('docchat-theme')).toBe('light');

    localStorage.setItem('docchat-theme', 'system');
    expect(initTheme()).toBe('light');
    expect(localStorage.getItem('docchat-theme')).toBe('light');
    expect(resolveTheme('system')).toBe('light');
  });

  it('explicit dark and light choices persist across refresh', () => {
    localStorage.setItem('docchat-theme', 'dark');
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]').getAttribute('content'))
      .toBe('#0F0F0F');
    expect(initTheme()).toBe('dark');
    expect(localStorage.getItem('docchat-theme')).toBe('dark');

    expect(setThemePreference('light')).toBe('light');
    expect(localStorage.getItem('docchat-theme')).toBe('light');
    runThemeInit();
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.querySelector('meta[name="theme-color"]').getAttribute('content'))
      .toBe('#FFFFFF');

    expect(setThemePreference('dark')).toBe('dark');
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('settings offers only Light and Dark, defaulting to Light', () => {
    render(
      <SettingsPage
        userDisplayName="Dishank Aswal"
        username="dishankaswal"
        userEmail="dishank@example.com"
        onSignOut={vi.fn()}
        onAccountDeleted={vi.fn()}
      />
    );
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.queryByRole('radio', { name: 'System appearance' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Light appearance' })
      .getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Dark appearance' }));
    expect(localStorage.getItem('docchat-theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('no OS-following logic remains and surfaces share one preference', () => {
    for (const path of [
      'src/utils/theme.js',
      'public/theme-init.js',
      'index.html',
      'src/index.css',
      'src/components/chat/Sidebar.jsx',
      'src/components/chat/SettingsPage.jsx',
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
      'src/components/LandingPage.jsx',
      'src/components/SignInPage.jsx',
      'src/components/DemoMode.jsx',
      'src/components/chat/Sidebar.jsx',
      'src/components/chat/SettingsPage.jsx',
    ]) {
      expect(readFileSync(path, 'utf8'), path).toContain('setThemePreference');
    }
  });

  it('200ms theme transitions keep palettes and cursor intact', () => {
    const tokens = readFileSync('src/styles/design-system.css', 'utf8');
    expect(tokens).toContain('background-color 200ms ease');
    expect(tokens).toContain('.public-shell');
    expect(tokens).toContain('.lp-nav');
    expect(tokens).toContain('.si-page');
    expect(tokens).toContain('@media (prefers-reduced-motion: reduce)');
    expect(tokens).toContain('--background: #FFFFFF');
    expect(tokens).toContain('--landing-background: #FFFFFF');
    expect(tokens).toContain('--landing-background: #0F0F0F');
    const workspace = readFileSync('src/styles/workspace.css', 'utf8');
    expect(workspace).toContain("fill='%232563EB'");
  });
});
