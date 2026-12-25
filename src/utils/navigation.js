// URL routing for DocChat. Every page has a real path, internal
// navigation pushes browser-history entries, and popstate (back /
// forward) re-reads the URL. No router dependency: the route table
// is small and this keeps the bundle light.

export const LANDING_HASHES = new Set([
  '#top', '#landing-main', '#features', '#demo', '#how', '#privacy', '#faq',
]);

const AUTH_ROUTES = {
  '/signin': 'login',
  '/signup': 'signup',
  '/forgot-password': 'forgot',
};
export const AUTH_PATHS = { login: '/signin', signup: '/signup', forgot: '/forgot-password' };
const APP_VIEWS = { '/app/documents': 'documents', '/app/help': 'help', '/app/settings': 'settings' };

export function parseRoute(location = window.location) {
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(location.search);
  const base = { path, params, hash: location.hash || '' };
  if (path === '/') return { ...base, name: 'landing' };
  if (AUTH_ROUTES[path]) return { ...base, name: 'auth', authMode: AUTH_ROUTES[path] };
  if (path === '/reset-password') return { ...base, name: 'reset' };
  if (path === '/demo') return { ...base, name: 'demo' };
  if (path === '/app') return { ...base, name: 'app', view: 'home', chatId: null };
  const chatMatch = path.match(/^\/app\/chat\/([^/]+)$/);
  if (chatMatch) {
    let chatId = chatMatch[1];
    try { chatId = decodeURIComponent(chatId); } catch { /* invalid ID is handled by the conversation loader */ }
    return { ...base, name: 'app', view: 'home', chatId };
  }
  if (APP_VIEWS[path]) return { ...base, name: 'app', view: APP_VIEWS[path], chatId: null };
  return { ...base, name: 'not-found' };
}

export function chatPath(chatId) {
  return chatId ? `/app/chat/${encodeURIComponent(chatId)}` : '/app';
}
export function appViewPath(view, chatId) {
  if (view === 'home') return chatPath(chatId);
  return `/app/${view}`;
}

// Only same-site app paths may be used as a post-sign-in destination.
export function safeNext(value) {
  if (!value || typeof value !== 'string') return null;
  if (!value.startsWith('/app') || value.startsWith('//')) return null;
  const route = parseRoute(new URL(value, window.location.origin));
  return route.name === 'app' ? value : null;
}

export function navigate(path, { replace = false } = {}) {
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (path === current) return false;
  if (replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  return true;
}

export function subscribeToRoute(onChange) {
  const handler = () => onChange(parseRoute());
  window.addEventListener('popstate', handler);
  return () => window.removeEventListener('popstate', handler);
}

// Legacy query-param URLs (?auth=login, ?demo=1) and recovery links
// landing on / are rewritten to their path equivalents with
// replaceState, so old bookmarks keep working without adding a
// history entry. Returns true when a rewrite happened.
export function applyLegacyRedirect() {
  const { pathname, search, hash } = window.location;
  const params = new URLSearchParams(search);
  const isRecovery =
    hash.includes('type=recovery') || params.get('type') === 'recovery';
  // Expired or already-used email links return with error params and
  // no session; land them on the reset page, which explains the
  // problem and offers a new link, instead of the landing page.
  const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
  const linkError = hashParams.get('error_code') || hashParams.get('error')
    || params.get('error_code') || params.get('error');
  if ((isRecovery || linkError) && pathname !== '/reset-password') {
    window.history.replaceState(null, '', `/reset-password${search}${hash}`);
    return true;
  }
  if (pathname !== '/') return false;
  const auth = params.get('auth');
  if (auth && AUTH_PATHS[auth]) {
    params.delete('auth');
    params.delete('demo');
    const query = params.toString();
    window.history.replaceState(null, '', `${AUTH_PATHS[auth]}${query ? `?${query}` : ''}`);
    return true;
  }
  if (params.has('demo')) {
    params.delete('demo');
    params.delete('auth');
    const query = params.toString();
    window.history.replaceState(null, '', `/demo${query ? `?${query}` : ''}`);
    return true;
  }
  return false;
}

export function prepareInitialScroll() {
  if ('scrollRestoration' in window.history) {
    window.history.scrollRestoration = 'manual';
  }
}

export function scrollToHashTarget(hash) {
  if (hash && LANDING_HASHES.has(hash)) {
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'auto', block: 'start' });
  } else {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }
}
