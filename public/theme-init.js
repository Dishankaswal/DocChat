// Runs before first paint: resolve the theme exactly like
// src/utils/theme.js so the page never flashes the wrong theme.
// Light is the default for first-time visitors and the operating
// system setting is never followed; only an explicitly stored
// dark choice starts dark. A stored 'system' preference from
// before this change migrates to light.
(function () {
  var resolved = 'light';
  try {
    var stored = window.localStorage.getItem('docchat-theme');
    if (stored === 'dark') {
      resolved = 'dark';
    } else if (stored === 'system') {
      window.localStorage.setItem('docchat-theme', 'light');
    }
  } catch (error) {
    resolved = 'light';
  }
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themePreference = resolved;
  document.documentElement.style.colorScheme = resolved;
  document.documentElement.style.backgroundColor =
    resolved === 'dark' ? '#0D0D0D' : '#FFFFFF';
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', resolved === 'dark' ? '#0F0F0F' : '#FFFFFF');
  }
})();
