// Runs before first paint: resolve the theme exactly like
// src/utils/theme.js so the page never flashes the wrong theme.
// Light is the default for first-time visitors; Dark and System
// apply only when explicitly stored. System resolves against the
// operating system here, and src/utils/theme.js keeps following OS
// changes live after load. Nothing is stored on a first visit.
(function () {
  var preference = 'light';
  var resolved = 'light';
  try {
    var stored = window.localStorage.getItem('docchat-theme');
    if (stored === 'dark' || stored === 'light' || stored === 'system') {
      preference = stored;
    }
    if (preference === 'dark') {
      resolved = 'dark';
    } else if (
      preference === 'system' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      resolved = 'dark';
    }
  } catch (error) {
    preference = 'light';
    resolved = 'light';
  }
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePreference = preference;
  document.documentElement.style.colorScheme = resolved;
  document.documentElement.style.backgroundColor =
    resolved === 'dark' ? '#0D0D0D' : '#FFFFFF';
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#0F0F0F' : '#FFFFFF');
  }
})();
