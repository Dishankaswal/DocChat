const LANDING_HASHES = new Set(['#top', '#landing-main', '#features', '#demo', '#how', '#privacy']);

export function clearLandingHash() {
  if (!LANDING_HASHES.has(window.location.hash)) return false;
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  return true;
}

export function resetScrollForViewChange() {
  clearLandingHash();
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
}

// Keep the current view in the URL (via replaceState, so no extra
// history entries) so reloading stays on the same screen instead of
// falling back to the landing page. Non-landing hashes (e.g. password
// recovery tokens) and unrelated query params are preserved.
function updateViewParams(mutator) {
  const params = new URLSearchParams(window.location.search);
  mutator(params);
  const query = params.toString();
  const hash = LANDING_HASHES.has(window.location.hash) ? '' : window.location.hash;
  window.history.replaceState(
    null,
    '',
    `${window.location.pathname}${query ? `?${query}` : ''}${hash}`
  );
}

export function setAuthParam(mode) {
  updateViewParams((params) => {
    params.delete('demo');
    params.set('auth', mode);
  });
}

export function setDemoParam() {
  updateViewParams((params) => {
    params.delete('auth');
    params.set('demo', '1');
  });
}

export function clearViewParams() {
  updateViewParams((params) => {
    params.delete('auth');
    params.delete('demo');
  });
}

export function prepareInitialScroll() {
  if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
  }
  // A hash left over from an earlier anchor click must not make a
  // reload jump down the landing page (or into the auth screen).
  // Recovery links carry their own hash and are left untouched.
  if (clearLandingHash()) {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }
}
