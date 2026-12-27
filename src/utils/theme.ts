import type { ResolvedTheme, ThemePreference } from '../types/domain';

// Appearance preference: Light, Dark or System. Light is the
// default for every first-time visitor (nothing is stored until an
// explicit choice); System is only followed when the user picks it,
// and then live operating-system changes re-resolve the theme. The
// resolved theme is written to <html data-theme> and the preference
// to <html data-theme-preference> so every semantic token in
// design-system.css switches together on landing, auth and the
// signed-in app. public/theme-init.js applies the same resolution
// before first paint to prevent flashing.
export const THEME_STORAGE_KEY = 'docchat-theme';
export const THEME_PREFERENCES: ThemePreference[] = ['light', 'dark', 'system'];
export const DEFAULT_THEME: ThemePreference = 'light';
export const SYSTEM_THEME_QUERY = '(prefers-color-scheme: dark)';
// Fired whenever the shared preference or its resolved theme
// changes so the landing and auth toggles, sidebar toggle and
// Settings appearance cards stay in sync.
export const THEME_CHANGE_EVENT = 'docchat-theme-change';

export function normalizeThemePreference(value: unknown): ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system'
    ? value
    : DEFAULT_THEME;
}

export function storedThemePreference(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage
): ThemePreference {
  try {
    // Explicit light/dark/system choices are kept. Any other value
    // and a first visit resolve to the light default.
    return normalizeThemePreference(storage?.getItem(THEME_STORAGE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

type MatchMediaFn = (query: string) => MediaQueryList;

export function systemPrefersDark(
  matchMedia: MatchMediaFn | undefined = globalThis.matchMedia
): boolean {
  try {
    return Boolean(matchMedia?.(SYSTEM_THEME_QUERY)?.matches);
  } catch {
    return false;
  }
}

export function resolveTheme(
  preference: unknown,
  matchMedia: MatchMediaFn | undefined = globalThis.matchMedia
): ResolvedTheme {
  const value = normalizeThemePreference(preference);
  if (value === 'dark') return 'dark';
  if (value === 'system') return systemPrefersDark(matchMedia) ? 'dark' : 'light';
  return 'light';
}

export function applyTheme(
  preference: unknown,
  root: HTMLElement | undefined = globalThis.document?.documentElement
): ResolvedTheme {
  const value = normalizeThemePreference(preference);
  const resolved = resolveTheme(value);
  if (root) {
    root.dataset.theme = resolved;
    root.dataset.themePreference = value;
    root.style.colorScheme = resolved;
    root.style.backgroundColor = resolved === 'dark' ? '#0D0D0D' : '#FFFFFF';
    const meta = root.ownerDocument?.querySelector?.('meta[name="theme-color"]');
    meta?.setAttribute('content', resolved === 'dark' ? '#0F0F0F' : '#FFFFFF');
  }
  globalThis.dispatchEvent?.(
    new CustomEvent(THEME_CHANGE_EVENT, { detail: { preference: value, resolved } })
  );
  return resolved;
}

let systemListenerInstalled = false;

// While the preference is System, follow operating-system changes
// live. Installed once; the handler re-reads the stored preference
// so switching to Light/Dark stops OS following immediately.
export function watchSystemTheme(
  matchMedia: MatchMediaFn | undefined = globalThis.matchMedia
): boolean {
  if (systemListenerInstalled || typeof matchMedia !== 'function') return false;
  let query: MediaQueryList;
  try {
    query = matchMedia(SYSTEM_THEME_QUERY);
  } catch {
    return false;
  }
  if (!query) return false;
  const onChange = () => {
    if (storedThemePreference() === 'system') applyTheme('system');
  };
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', onChange);
  } else if (typeof query.addListener === 'function') {
    query.addListener(onChange);
  } else {
    return false;
  }
  systemListenerInstalled = true;
  return true;
}

export function setThemePreference(preference: unknown): ThemePreference {
  const value = normalizeThemePreference(preference);
  try {
    globalThis.localStorage?.setItem(THEME_STORAGE_KEY, value);
  } catch {
    // Private browsing can block storage; theme still applies now.
  }
  watchSystemTheme();
  applyTheme(value);
  return value;
}

export function initTheme(): ThemePreference {
  const preference = storedThemePreference();
  watchSystemTheme();
  applyTheme(preference);
  return preference;
}

export function resolvedTheme(
  root: HTMLElement | undefined = globalThis.document?.documentElement
): ResolvedTheme {
  return root?.dataset?.theme === 'dark' ? 'dark' : 'light';
}
