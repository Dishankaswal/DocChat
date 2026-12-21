// Apply the saved theme before first paint to avoid a flash of the
// wrong theme. Light by default; dark only if explicitly chosen.
// Keep in sync with src/utils/theme.js. External file so the
// Content-Security-Policy can forbid inline scripts.
try {
  var saved = localStorage.getItem('docchat-theme');
  document.documentElement.dataset.theme = saved === 'dark' ? 'dark' : 'light';
} catch (e) {
  document.documentElement.dataset.theme = 'light';
}
