// Apply the saved or system theme before first paint to avoid a flash
// of the wrong theme. Keep in sync with src/utils/theme.js.
// External file so the Content-Security-Policy can forbid inline scripts.
try {
  var saved = localStorage.getItem('docchat-theme');
  document.documentElement.dataset.theme =
    saved === 'light' || saved === 'dark'
      ? saved
      : window.matchMedia('(prefers-color-scheme: light)').matches
        ? 'light'
        : 'dark';
} catch (e) {
  document.documentElement.dataset.theme = 'dark';
}
