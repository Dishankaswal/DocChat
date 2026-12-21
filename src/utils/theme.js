// Appearance preference: Light, Dark or System. The resolved theme
// is written to <html data-theme> so every semantic token in
// design-system.css switches together. public/theme-init.js applies
// the same resolution before first paint to prevent flashing.
export const THEME_STORAGE_KEY = 'docchat-theme';
export const THEME_PREFERENCES = ['light', 'dark', 'system'];
// Fired whenever the shared preference or resolved theme changes so
// the sidebar toggle and Settings appearance cards stay in sync.
export const THEME_CHANGE_EVENT = 'docchat-theme-change';

export function storedThemePreference(storage = globalThis.localStorage) {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY);
    return THEME_PREFERENCES.includes(value) ? value : 'system';
  } catch {
    return 'system';
  }
}

export function resolveTheme(preference, prefersDark) {
  if (preference === 'light' || preference === 'dark') return preference;
  return prefersDark ? 'dark' : 'light';
}

export function systemPrefersDark(matchMedia = globalThis.matchMedia) {
  return Boolean(matchMedia?.('(prefers-color-scheme: dark)')?.matches);
}

export function applyTheme(preference, root = globalThis.document?.documentElement) {
  const resolved = resolveTheme(preference, systemPrefersDark());
  if (root) {
    root.dataset.theme = resolved;
    root.dataset.themePreference = preference;
    root.style.colorScheme = resolved;
  }
  globalThis.dispatchEvent?.(
    new CustomEvent(THEME_CHANGE_EVENT, { detail: { preference, resolved } })
  );
  return resolved;
}

export function setThemePreference(preference) {
  const value = THEME_PREFERENCES.includes(preference) ? preference : 'system';
  try {
    globalThis.localStorage?.setItem(THEME_STORAGE_KEY, value);
  } catch {
    // Private browsing can block storage; theme still applies now.
  }
  applyTheme(value);
  return value;
}

export function initTheme() {
  const preference = storedThemePreference();
  applyTheme(preference);
  const media = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  const onSystemChange = () => {
    if (storedThemePreference() === 'system') applyTheme('system');
  };
  media?.addEventListener?.('change', onSystemChange);
  return preference;
}


export function resolvedTheme(root = globalThis.document?.documentElement) {
  return root?.dataset?.theme === 'dark' ? 'dark' : 'light';
}
