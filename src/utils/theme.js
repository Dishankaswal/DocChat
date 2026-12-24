// Appearance preference: Light by default for every first-time
// visitor, Dark only when explicitly chosen. The operating system
// setting is never followed. The chosen theme is written to
// <html data-theme> so every semantic token in design-system.css
// switches together on landing, auth and the signed-in app.
// public/theme-init.js applies the same resolution before first
// paint to prevent flashing.
export const THEME_STORAGE_KEY = 'docchat-theme';
export const THEME_PREFERENCES = ['light', 'dark'];
export const DEFAULT_THEME = 'light';
// Fired whenever the shared preference changes so the landing and
// auth toggles, sidebar toggle and Settings appearance cards stay
// in sync.
export const THEME_CHANGE_EVENT = 'docchat-theme-change';

export function storedThemePreference(storage = globalThis.localStorage) {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY);
    // Explicit light/dark choices are kept. A stored 'system'
    // preference from before this change, any other value, and a
    // first visit all resolve to the light default.
    return THEME_PREFERENCES.includes(value) ? value : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function resolveTheme(preference) {
  return preference === 'dark' ? 'dark' : 'light';
}

export function applyTheme(preference, root = globalThis.document?.documentElement) {
  const resolved = resolveTheme(preference);
  if (root) {
    root.dataset.theme = resolved;
    root.dataset.themePreference = resolved;
    root.style.colorScheme = resolved;
    root.style.backgroundColor = resolved === 'dark' ? '#0D0D0D' : '#FFFFFF';
    const meta = root.ownerDocument?.querySelector?.('meta[name="theme-color"]');
    meta?.setAttribute('content', resolved === 'dark' ? '#0F0F0F' : '#FFFFFF');
  }
  globalThis.dispatchEvent?.(
    new CustomEvent(THEME_CHANGE_EVENT, { detail: { preference: resolved, resolved } })
  );
  return resolved;
}

export function setThemePreference(preference) {
  const value = resolveTheme(preference);
  try {
    globalThis.localStorage?.setItem(THEME_STORAGE_KEY, value);
  } catch {
    // Private browsing can block storage; theme still applies now.
  }
  applyTheme(value);
  return value;
}

export function initTheme() {
  // Migrate a stored 'system' preference to the light default so
  // the stored value matches what is actually shown.
  try {
    if (globalThis.localStorage?.getItem(THEME_STORAGE_KEY) === 'system') {
      globalThis.localStorage.setItem(THEME_STORAGE_KEY, DEFAULT_THEME);
    }
  } catch {
    // Storage unavailable: the light default still applies.
  }
  const preference = storedThemePreference();
  applyTheme(preference);
  return preference;
}

export function resolvedTheme(root = globalThis.document?.documentElement) {
  return root?.dataset?.theme === 'dark' ? 'dark' : 'light';
}
