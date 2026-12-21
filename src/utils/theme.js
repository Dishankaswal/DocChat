// Resolve the initial theme: light (white workspace) by default,
// dark only when the user explicitly chose it before.
export function resolveTheme(savedTheme) {
  return savedTheme === 'dark' ? 'dark' : 'light';
}

export function initialTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem('docchat-theme');
  } catch {
    saved = null;
  }
  return resolveTheme(saved);
}
