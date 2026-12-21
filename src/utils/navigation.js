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
