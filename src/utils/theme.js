// Resolve the initial theme: an explicit saved choice wins, otherwise
// follow the operating system preference.
export function resolveTheme(savedTheme, prefersLight) {
  if (savedTheme === 'light' || savedTheme === 'dark') return savedTheme;
  return prefersLight ? 'light' : 'dark';
}

export function initialTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem('docchat-theme');
  } catch {
    saved = null;
  }
  const prefersLight =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: light)').matches;
  return resolveTheme(saved, prefersLight);
}
