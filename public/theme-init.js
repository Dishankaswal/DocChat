// Runs before first paint: resolve Light/Dark/System exactly like
// src/utils/theme.js so the page never flashes the wrong theme.
(function () {
  var preference = 'system';
  try {
    var stored = window.localStorage.getItem('docchat-theme');
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      preference = stored;
    }
  } catch (error) {
    preference = 'system';
  }
  var resolved =
    preference === 'system'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : preference;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePreference = preference;
  document.documentElement.style.colorScheme = resolved;
  document.documentElement.style.backgroundColor =
    resolved === 'dark' ? '#0D0D0D' : '#FFFFFF';
})();
