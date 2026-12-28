import { Suspense, lazy, useRef, useState, useEffect, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import type { ResolvedTheme } from './types/domain';
import type { AuthMode, Route } from './types/routes';
import type { SessionListEntry, SessionResult, SessionStatus } from './types/session';
import supabase from './supabaseClient';
import Auth from './components/Auth';
import SignInPage, { ForgotPasswordPage, ResetPasswordPage, SignUpPage } from './components/SignInPage';
import LandingPage from './components/LandingPage';
import OceanSplash from './components/OceanSplash';
import FluidBlue from './components/FluidBlue';
import { THEME_CHANGE_EVENT, resolvedTheme } from './utils/theme';
import ErrorBoundary from './components/ErrorBoundary';
import { userDisplayName } from './utils/userDisplayName';
import DeviceLimit from './components/DeviceLimit';
import { fetchFunction } from './utils/authHeaders';
import { authRepository } from './data/authRepository';
import { ownAvatarPath, type AvatarChange } from './utils/avatar';
import {
  createSessionLimit,
  decodeOwnSessionId,
  startSessionHeartbeat,
  invalidateSessionsCache,
} from './utils/sessionLimit';

// Server-side 2-session limit client. The server is the authority;
// the gate below fails closed until it confirms this session is
// active, so a missing secret key or registry can never silently
// disable the limit.
const sessionClient = createSessionLimit({ send: fetchFunction });

const ENDED_MESSAGES: Record<Exclude<SessionStatus, 'active' | 'blocked'>, string> = {
  revoked: 'You were signed out on this device because your account was signed in elsewhere. Please sign in again.',
  released: 'Your session has ended. Please sign in again.',
  expired: 'Your session has expired. Please sign in again.',
  unregistered: 'Your session has ended. Please sign in again.',
};
import {
  AUTH_PATHS,
  applyLegacyRedirect,
  navigate,
  parseRoute,
  prepareInitialScroll,
  safeNext,
  scrollToHashTarget,
  subscribeToRoute,
} from './utils/navigation';
// Lazy-load the chat UI (incl. Markdown rendering) so the sign-in screen
// stays small on slow connections and free-tier bandwidth.
const ChatInterface = lazy(() => import('./components/ChatInterface'));
const DemoMode = lazy(() => import('./components/DemoMode'));
const BenchmarkPage = lazy(() => import('./components/BenchmarkPage'));

// Shared shell for the landing, sign-in, sign-up, demo and reset pages. One Fluid Blue
// canvas lives here, above the theme background and behind both
// pages, so the signature trail keeps flowing across navigation
// instead of remounting and vanishing. During a transition between
// those pages the outgoing page is kept as an inert visual snapshot
// fading out above the incoming page, which fades in beneath it:
// a true overlapping crossfade over a constant theme background,
// so there is no white blink in either theme.
//
// The snapshot is rendered declaratively in the same commit as the
// incoming page. Inserting it from an effect (the previous approach)
// painted at least one frame with the incoming page at opacity 0 and
// nothing above it, which read as a sequential white blink, and any
// shell remount could drop the imperatively inserted node entirely.
interface LeavingSnapshot {
  html: string;
  key: number;
}

interface PublicShellProps {
  theme: ResolvedTheme;
  leaving: LeavingSnapshot | null;
  direction: 'forward' | 'back';
  children: ReactNode;
}

function PublicShell({ theme, leaving, direction, children }: PublicShellProps) {
  return (
    <div className="public-shell" data-motion-direction={direction || 'forward'}>
      <FluidBlue theme={theme} />
      {children}
      {leaving ? (
        <div
          className="page-leaving-wrap"
          aria-hidden="true"
          // Snapshot markup is a clone of our own rendered page with
          // ids, iframes, canvases and focusable elements stripped in
          // snapshotPage below; it never contains user input values.
          dangerouslySetInnerHTML={{ __html: leaving.html }}
        />
      ) : null}
    </div>
  );
}

// Snapshot the outgoing page for the crossfade. Ids are stripped so
// the snapshot can never duplicate anchors or form targets, iframes
// (Turnstile) and canvases become empty space of the same slot, and
// nothing in the snapshot is focusable or clickable.
function snapshotPage(root: Element, scrollY: number): string {
  const clone = root.cloneNode(true);
  if (!(clone instanceof HTMLElement)) return '';
  clone.classList.remove('page-enter');
  clone.classList.add('page-leaving');
  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  // Never carry typed values (passwords included) into a snapshot.
  clone.querySelectorAll('input, textarea').forEach((el) => el.removeAttribute('value'));
  clone.querySelectorAll('iframe, canvas').forEach((el) => {
    const placeholder = document.createElement('span');
    placeholder.className = 'page-leaving-placeholder';
    el.replaceWith(placeholder);
  });
  clone.querySelectorAll('a, button, input, textarea, select, summary, [tabindex]')
    .forEach((el) => el.setAttribute('tabindex', '-1'));
  clone.setAttribute('aria-hidden', 'true');
  clone.style.marginTop = `${-scrollY}px`;
  return clone.outerHTML;
}

// Stable shell placeholder for refresh and lazy-load: sidebar and
// main areas are sized like the real workspace (including the
// restored sidebar width) so content replaces it without a flash
// or layout shift. Theme is already resolved before first paint by
// public/theme-init.js, and the skeleton reads the same tokens.
function AppShellSkeleton({ route }: { route: Route }) {
  let sidebarWidth = 236;
  try {
    if (window.localStorage.getItem('docchat-sidebar-open') === 'false') {
      sidebarWidth = 58;
    } else {
      const stored = Number(window.localStorage.getItem('docchat-sidebar-width'));
      if (Number.isFinite(stored) && stored > 0) {
        // Mirror clampSidebarWidth in ChatInterface, including the
        // narrow-viewport cap, so reload never resizes the shell.
        const maxWidth = Math.max(218, Math.min(360, window.innerWidth - 480));
        sidebarWidth = Math.round(Math.max(218, Math.min(maxWidth, stored)));
      }
    }
  } catch { /* storage unavailable: default width */ }
  let viewerWidth = 0;
  if (route?.params?.has('document') && window.innerWidth > 768) {
    const available = Math.max(320, window.innerWidth - sidebarWidth - 360);
    try {
      viewerWidth = Math.min(available, Math.max(320, Number(window.localStorage.getItem('docchat-viewer-width-px')) || Math.round((window.innerWidth - sidebarWidth) * .39)));
    } catch { viewerWidth = Math.min(available, 460); }
  }
  return (
    <div
      className="loading-screen app-shell-skeleton"
      role="status"
      aria-label="Loading DocChat"
      aria-busy="true"
      style={{ '--skeleton-sidebar-width': `${sidebarWidth}px`, '--skeleton-viewer-width': `${viewerWidth}px` }}
    >
      <div className="app-shell-skeleton-sidebar" aria-hidden="true">
        <span className="skeleton-block skeleton-brand" />
        <span className="skeleton-block skeleton-nav" />
        <span className="skeleton-block skeleton-nav" />
        <span className="skeleton-block skeleton-nav" />
        <span className="skeleton-block skeleton-history" />
        <span className="skeleton-block skeleton-history short" />
        <span className="skeleton-block skeleton-history" />
      </div>
      <div className="app-shell-skeleton-main" aria-hidden="true">
        <div className="app-shell-skeleton-topbar">
          <span className="skeleton-block skeleton-title" />
        </div>
        <div className="app-shell-skeleton-body">
          <span className="skeleton-block skeleton-line wide" />
          <span className="skeleton-block skeleton-line" />
          <span className="skeleton-block skeleton-line short" />
        </div>
        <div className="app-shell-skeleton-composer">
          <span className="skeleton-block skeleton-composer-box" />
        </div>
      </div>
      {viewerWidth > 0 && <aside className="app-shell-skeleton-viewer" aria-hidden="true"><span className="skeleton-block skeleton-title" /><span className="skeleton-block skeleton-line wide" /><span className="skeleton-block skeleton-line" /></aside>}
    </div>
  );
}

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(false);
  const [route, setRoute] = useState(() => {
    applyLegacyRedirect();
    return parseRoute();
  });
  const [showSplash, setShowSplash] = useState(false);
  // Smooth enter transition between the landing page, sign-in and
  // sign-up, in either direction (clicks and browser back/forward).
  const [pageEnter, setPageEnter] = useState<{ animate: boolean; focusHeading: boolean; direction: 'forward' | 'back' }>({ animate: false, focusHeading: false, direction: 'forward' });
  const [leaving, setLeaving] = useState<LeavingSnapshot | null>(null);
  const [theme, setTheme] = useState(() => resolvedTheme());
  useEffect(() => {
    const onThemeChange = () => setTheme(resolvedTheme());
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);
  const keyboardNavRef = useRef(false);
  // Remove the outgoing snapshot once the crossfade has finished.
  useEffect(() => {
    if (!leaving) return undefined;
    const timer = window.setTimeout(() => setLeaving(null), 360);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  const [appReady, setAppReady] = useState(false);
  // Session gate: checking | active | blocked | error. The
  // workspace renders only when active; blocked renders the
  // device-limit screen; error fails closed with a retry.
  const [gate, setGate] = useState<{
    status: 'checking' | 'active' | 'blocked' | 'error';
    sessions: SessionListEntry[];
    maxSessions: number;
    message: string;
  }>({ status: 'checking', sessions: [], maxSessions: 2, message: '' });
  const [sessionNotice, setSessionNotice] = useState('');
  // Intentional sign-out in progress. While set, the route guard
  // stands down and the landing page renders directly, so the
  // SIGNED_OUT emission cannot bounce the workspace through the
  // sign-in page on its way home.
  const [signingOut, setSigningOut] = useState(false);
  const signingOutRef = useRef(false);
  const registeredForRef = useRef<string | null>(null);
  const gateAttemptRef = useRef(0);
  const initialSessionCheckedRef = useRef(false);
  const sessionRef = useRef<Session | null>(null);
  const routeRef = useRef(route);
  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  // Track whether navigation came from the keyboard so focus can
  // land on the new page heading without hijacking mouse users.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (['Tab', 'Enter', ' '].includes(event.key) || (event.altKey && event.key.startsWith('Arrow'))) {
        keyboardNavRef.current = true;
      }
    };
    const onPointer = () => { keyboardNavRef.current = false; };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  // Back / forward: re-read the URL and render that page.
  useEffect(() => subscribeToRoute((next) => {
    applyLegacyRedirect();
    const parsed = parseRoute();
    type PageKey = 'landing' | 'demo' | 'signin' | 'signup' | 'forgot' | 'reset' | 'other';
    const pageKey = (r: Route): PageKey => (r.name === 'landing'
      ? 'landing'
      : r.name === 'auth' && r.authMode === 'login'
        ? 'signin'
        : r.name === 'auth' && r.authMode === 'signup' ? 'signup'
          : r.name === 'auth' && r.authMode === 'forgot' ? 'forgot'
            : r.name === 'reset' ? 'reset' : r.name === 'demo' ? 'demo' : 'other');
    const from = pageKey(routeRef.current);
    const to = pageKey(parsed);
    const animate = from !== 'other' && to !== 'other' && from !== to;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Capture the outgoing page before React swaps it, while it is
    // still on screen at its current scroll position.
    let snapshot: LeavingSnapshot | null = null;
    if (animate && !reduced) {
      const outgoing = document.querySelector('.public-shell > .lp, .public-shell > .si-page, .public-shell > .gd-page');
      if (outgoing) snapshot = { html: snapshotPage(outgoing, window.scrollY), key: Date.now() };
    }
    setLeaving(snapshot);
    // Direction follows page order, so Back reads as reverse
    // motion and Forward as forward motion on the same tokens.
    const order: Record<PageKey, number> = { landing: 0, demo: 1, signin: 2, signup: 3, forgot: 4, reset: 5, other: 0 };
    const direction = (order[to] ?? 0) < (order[from] ?? 0) ? 'back' : 'forward';
    setPageEnter({ animate: animate && !reduced, focusHeading: animate && keyboardNavRef.current, direction });
    routeRef.current = parsed;
    setRoute(parsed);
    if (animate && to !== 'landing') window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    if (next.name === 'landing') {
      requestAnimationFrame(() => scrollToHashTarget(window.location.hash));
    }
  }), []);

  useEffect(() => {
    prepareInitialScroll();
    let active = true;
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (!active) return;
      if (error && !session) { setAuthError(true); setLoading(false); return; }
      sessionRef.current = session;
      initialSessionCheckedRef.current = true;
      setSession(session);
      setLoading(false);
    }).catch(() => { if (active) { setAuthError(true); setLoading(false); } });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      const freshSignIn =
        event === 'SIGNED_IN' &&
        Boolean(session) &&
        initialSessionCheckedRef.current &&
        !sessionRef.current &&
        routeRef.current.name === 'auth';
      sessionRef.current = session;
      if (session) setAuthError(false);
      setSession(session);
      if (event === 'PASSWORD_RECOVERY' && routeRef.current.name !== 'reset') {
        navigate(`/reset-password${window.location.search}${window.location.hash}`, { replace: true });
      }
      if (freshSignIn) {
        // The splash is only for a sign in completed in this tab. A
        // restored session on reload emits INITIAL_SESSION and the
        // initial check above also guards against a splash there.
        navigate(safeNext(routeRef.current.params.get('next')) || '/app', { replace: true });
        setAppReady(false);
        setShowSplash(true);
      }
      if (event === 'SIGNED_OUT') {
        invalidateSessionsCache();
        setShowSplash(false);
        setAppReady(false);
      }
    });

    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  const endSessionLocally = async (message: string, path = '/signin') => {
    gateAttemptRef.current += 1;
    registeredForRef.current = null;
    setShowSplash(false);
    setAppReady(false);
    setGate({ status: 'checking', sessions: [], maxSessions: 2, message: '' });
    if (message) setSessionNotice(message);
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch { /* local session is cleared below regardless */ }
    sessionRef.current = null;
    setSession(null);
    navigate(path, { replace: true });
  };

  const applyGateResult = (result: SessionResult): SessionResult => {
    if (result.status === 'active') {
      setGate({ status: 'active', sessions: result.sessions, maxSessions: result.maxSessions, message: '' });
      return result;
    }
    if (result.status === 'blocked') {
      setShowSplash(false);
      setGate({ status: 'blocked', sessions: result.sessions, maxSessions: result.maxSessions, message: result.error || '' });
      return result;
    }
    // revoked / released / expired / unregistered: this device no
    // longer holds a slot.
    endSessionLocally(ENDED_MESSAGES[result.status] || ENDED_MESSAGES.unregistered);
    return result;
  };

  const registerGate = async () => {
    const attempt = gateAttemptRef.current + 1;
    gateAttemptRef.current = attempt;
    try {
      invalidateSessionsCache();
      const result = await sessionClient.register();
      if (gateAttemptRef.current !== attempt) return result;
      return applyGateResult(result);
    } catch (err) {
      if (gateAttemptRef.current !== attempt) throw err;
      setShowSplash(false);
      setGate({
        status: 'error',
        sessions: [],
        maxSessions: 2,
        message: err instanceof Error && err.message ? err.message : 'Could not verify your session. Please retry.',
      });
      throw err;
    }
  };

  // Register once per user + session_id. Token refresh and reload
  // keep the same session_id, so they never consume another slot.
  // Registration is deferred on the reset route so an abandoned
  // password-reset link does not consume a slot; the reset page
  // renders regardless of the gate.
  useEffect(() => {
    if (loading) return;
    if (!session) {
      registeredForRef.current = null;
      // Syncing gate state with the external auth session.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setGate((prev) => (prev.status === 'checking' && prev.sessions.length === 0
        ? prev
        : { status: 'checking', sessions: [], maxSessions: 2, message: '' }));
      return;
    }
    if (route.name === 'reset') return;
    const key = `${session.user.id}:${decodeOwnSessionId(session.access_token) || ''}`;
    if (registeredForRef.current === key) return;
    registeredForRef.current = key;
    setGate({ status: 'checking', sessions: [], maxSessions: 2, message: '' });
    registerGate().catch(() => { /* gate error state already set */ });
    // registerGate is stable enough for this effect; keying on the
    // session identity above is the deduplication that matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, session, route.name]);

  // Heartbeat only while active. A revoked/expired result signs
  // this device out locally; unregistered re-registers once;
  // transient failures never log the user out.
  useEffect(() => {
    if (!session || gate.status !== 'active') return undefined;
    return startSessionHeartbeat({
      client: sessionClient,
      onStatus: (result) => {
        if (result.status === 'active') return;
        if (result.status === 'unregistered') {
          registerGate().catch(() => { /* gate error state set */ });
          return;
        }
        applyGateResult(result);
      },
      onError: () => {},
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, gate.status]);

  // Custom profile picture: avatar_path in user metadata points at
  // a private storage object, rendered through a signed URL that is
  // refreshed before its one-hour expiry. Any failure (bucket not
  // migrated yet, object gone) falls back to the OAuth picture or
  // initials and never blocks the workspace.
  const [customAvatar, setCustomAvatar] = useState<{ path: string; url: string } | null>(null);
  const customAvatarPathRef = useRef<string | null>(null);
  const avatarPath = session
    ? ownAvatarPath(session.user.user_metadata?.avatar_path, session.user.id)
    : null;
  // A signed URL is only shown for the path it was minted for, so
  // removal or replacement never flashes the previous photo.
  const customAvatarUrl =
    customAvatar && avatarPath && customAvatar.path === avatarPath
      ? customAvatar.url
      : null;
  const avatarUserId = session?.user.id;
  useEffect(() => {
    if (!avatarUserId || !avatarPath) {
      customAvatarPathRef.current = null;
      return undefined;
    }
    let cancelled = false;
    let timer: number | undefined;
    const sign = async () => {
      const url = await authRepository.avatarSignedUrl(avatarPath, avatarUserId);
      if (cancelled) return;
      if (url) {
        customAvatarPathRef.current = avatarPath;
        setCustomAvatar({ path: avatarPath, url });
        timer = window.setTimeout(sign, 50 * 60 * 1000);
      } else {
        // Keep any URL already on screen for this path; retry soon.
        if (customAvatarPathRef.current !== avatarPath) setCustomAvatar(null);
        timer = window.setTimeout(sign, 5 * 60 * 1000);
      }
    };
    if (customAvatarPathRef.current === avatarPath) {
      // Upload already handed us a fresh signed URL; just schedule
      // its refresh instead of signing again immediately.
      timer = window.setTimeout(sign, 50 * 60 * 1000);
    } else {
      sign();
    }
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [avatarUserId, avatarPath]);

  const handleAvatarChange = (change: AvatarChange) => {
    // Only claim the path as signed when the server returned a URL;
    // otherwise the effect above signs it through RLS.
    customAvatarPathRef.current = change.avatarUrl ? change.avatarPath : null;
    setCustomAvatar(
      change.avatarPath && change.avatarUrl
        ? { path: change.avatarPath, url: change.avatarUrl }
        : null
    );
    if (sessionRef.current) {
      sessionRef.current = {
        ...sessionRef.current,
        user: {
          ...sessionRef.current.user,
          user_metadata: {
            ...sessionRef.current.user.user_metadata,
            avatar_path: change.avatarPath,
          },
        },
      };
      setSession(sessionRef.current);
    }
  };

  const handleLogout = async () => {
    if (signingOutRef.current) return;
    // Claim the transition before any await: navigate straight to
    // the landing page and hold the route guard off until cleanup
    // finishes. Previously signOut emitted SIGNED_OUT while the
    // route was still the workspace, so the guard redirected to
    // /signin and mounted it for a frame before this navigated
    // home. Replace keeps Back from restoring the workspace entry.
    invalidateSessionsCache();
    signingOutRef.current = true;
    setSigningOut(true);
    setShowSplash(false);
    setAppReady(false);
    gateAttemptRef.current += 1;
    registeredForRef.current = null;
    navigate('/', { replace: true });
    try {
      // Free the registry slot, best effort, then sign out locally
      // only: the supabase-js default is global, which would sign
      // out every device and defeat the 2-session limit. Idle
      // expiry is the backstop if release fails.
      await sessionClient.release().catch(() => {});
      const { error } = await supabase.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch (err) {
      // Cleanup failed: hand control back to the guard. A session
      // that is still valid returns to the workspace; one that was
      // cleared locally is redirected to sign-in by the guard.
      signingOutRef.current = false;
      setSigningOut(false);
      if (sessionRef.current) navigate('/app', { replace: true });
      throw err;
    }
    sessionRef.current = null;
    setSession(null);
    setGate({ status: 'checking', sessions: [], maxSessions: 2, message: '' });
    signingOutRef.current = false;
    setSigningOut(false);
  };

  // Route guards, applied once the session check has finished.
  // Redirects replace the current entry so Back never loops.
  useEffect(() => {
    if (loading || authError || signingOut) return;
    if (route.name === 'not-found') {
      navigate(session ? '/app' : '/', { replace: true });
    } else if (!session && route.name === 'app') {
      const intended = `${route.path}${route.params.toString() ? `?${route.params}` : ''}`;
      navigate(`/signin?next=${encodeURIComponent(intended)}`, { replace: true });
    } else if (session && (route.name === 'auth' || route.name === 'demo' || route.name === 'landing')) {
      navigate(safeNext(route.params.get('next')) || '/app', { replace: true });
    }
  }, [loading, authError, signingOut, session, route]);

  const openAuth = (mode: AuthMode) => navigate(AUTH_PATHS[mode]);
  const openDemo = () => navigate('/demo');
  const backHome = () => navigate('/');

  const authMode = route.name === 'auth' ? route.authMode : undefined;
  const metadataString = (value: unknown): string | undefined =>
    typeof value === 'string' && value ? value : undefined;

  if (loading) {
    // Workspace refresh gets the shell skeleton; public routes keep
    // a plain themed screen so they never flash a sidebar.
    return route.name === 'app'
      ? <AppShellSkeleton route={route} />
      : <div className="loading-screen" role="status" aria-label="Loading" />;
  }

  if (authError) {
    return <div className="loading-screen reload-auth-error" role="alert">
      <p>Could not verify your session. Please check your connection and retry.</p>
      <button type="button" className="sample-prompt-btn" onClick={() => window.location.reload()}>Retry</button>
    </div>;
  }

  return (
    <ErrorBoundary>
      {signingOut || route.name === 'reset' || (session && gate.status === 'blocked') || (!session && (route.name === 'landing' || route.name === 'demo'
        || (route.name === 'auth' && ['login', 'signup', 'forgot'].includes(authMode || 'login')))) ? (
        // One shell element for all three pages: navigation swaps
        // only the child, so the shell, its Fluid Blue canvas and the
        // leaving snapshot are never remounted during the crossfade.
        <PublicShell theme={theme} leaving={leaving} direction={pageEnter.direction}>
          {signingOut ? (
            <LandingPage
              animateEnter={pageEnter.animate}
              focusHeading={pageEnter.focusHeading}
              onSignIn={() => openAuth('login')}
              onGetStarted={() => openAuth('signup')}
              onDemo={openDemo}
            />
          ) : session && gate.status === 'blocked' && route.name !== 'reset' ? (
            <DeviceLimit
              sessions={gate.sessions}
              maxSessions={gate.maxSessions}
              onRevoke={async (handle, password, captchaToken) => applyGateResult(await sessionClient.revoke(handle, password, captchaToken))}
              onRevokeOthers={async (password, captchaToken) => applyGateResult(await sessionClient.revokeOthers(password, captchaToken))}
              onRetry={async () => { await registerGate(); }}
              onSignOut={() => endSessionLocally('', '/signin')}
            />
          ) : route.name === 'reset' ? (
            <ResetPasswordPage
              animateEnter={pageEnter.animate}
              focusHeading={pageEnter.focusHeading}
              onBackHome={backHome}
              onDemo={openDemo}
              onModeChange={(mode) => navigate(AUTH_PATHS[mode])}
              hasSession={Boolean(session)}
              onDone={() => navigate('/app', { replace: true })}
              onSignIn={() => openAuth('login')}
              onRequestNewLink={() => openAuth('forgot')}
            />
          ) : route.name === 'demo' ? (
            <Suspense fallback={<div className="loading-screen"><h1>Loading...</h1></div>}>
              <DemoMode
                animateEnter={pageEnter.animate}
                focusHeading={pageEnter.focusHeading}
                onHome={backHome}
                onSignIn={() => openAuth('login')}
                onGetStarted={() => openAuth('signup')}
              />
            </Suspense>
          ) : route.name === 'landing' ? (
            <LandingPage
              animateEnter={pageEnter.animate}
              focusHeading={pageEnter.focusHeading}
              onSignIn={() => openAuth('login')}
              onGetStarted={() => openAuth('signup')}
              onDemo={openDemo}
            />
          ) : authMode === 'forgot' ? (
            <ForgotPasswordPage
              animateEnter={pageEnter.animate}
              focusHeading={pageEnter.focusHeading}
              onBackHome={backHome}
              onDemo={openDemo}
              onModeChange={(mode) => navigate(AUTH_PATHS[mode])}
            />
          ) : authMode === 'signup' ? (
            <SignUpPage
              animateEnter={pageEnter.animate}
              focusHeading={pageEnter.focusHeading}
              onBackHome={backHome}
              onDemo={openDemo}
              onModeChange={(mode) => navigate(AUTH_PATHS[mode])}
            />
          ) : (
            <SignInPage
              notice={sessionNotice}
              animateEnter={pageEnter.animate}
              focusHeading={pageEnter.focusHeading}
              onBackHome={backHome}
              onDemo={openDemo}
              onModeChange={(mode) => navigate(AUTH_PATHS[mode])}
            />
          )}
        </PublicShell>
      ) : !session && route.name === 'app' ? (
        // Protected route without a session (direct access or Back
        // after sign-out): the guard is redirecting to sign-in, so
        // show the shell skeleton rather than flashing auth UI or
        // any authenticated content.
        <AppShellSkeleton route={route} />
      ) : !session ? (
        <div className="auth-container">
          <button
            type="button"
            className="demo-entry-btn auth-back-btn"
            onClick={backHome}
          >
            ← Back to home
          </button>
          <div className="auth-layout">
            <section className="auth-hero" aria-label="About DocChat">
              <p className="auth-hero-eyebrow">DocChat</p>
              <h1>Learn faster.</h1>
              <p className="auth-hero-tagline">
                Read less. Understand more.
              </p>
              <p className="auth-hero-copy">
                Ask your documents questions and check every answer against
                its source.
              </p>
            </section>
            <div className="auth-shell">
              <Auth key={authMode || 'login'} initialMode={authMode || 'login'} onModeChange={(mode) => navigate(AUTH_PATHS[mode])} />
              <button
                type="button"
                className="demo-entry-btn"
                onClick={openDemo}
              >
                Try the guided demo, no sign-in needed
              </button>
            </div>
          </div>
          <p className="auth-photo-credit">
            Ocean photo by Colin Maynard, CC0 via{' '}
            <a
              href="https://commons.wikimedia.org/wiki/File:Ocean_view_towards_the_pale_yellow_horizon_(Unsplash).jpg"
              target="_blank"
              rel="noreferrer"
            >
              Wikimedia Commons
            </a>
          </p>
        </div>
      ) : gate.status === 'error' ? (
        <div className="loading-screen reload-auth-error" role="alert">
          <p>{gate.message || 'Could not verify your session. Please retry.'}</p>
          <button type="button" className="sample-prompt-btn" onClick={() => { setGate({ status: 'checking', sessions: [], maxSessions: 2, message: '' }); registerGate().catch(() => {}); }}>Retry</button>
          <button type="button" className="sample-prompt-btn" onClick={() => endSessionLocally('', '/signin')}>Sign out</button>
        </div>
      ) : gate.status !== 'active' ? (
        <AppShellSkeleton route={route} />
      ) : route.name === 'app' && route.view === 'eval' ? (
        <Suspense fallback={<div className="loading-screen" role="status" aria-label="Loading" />}>
          <BenchmarkPage userId={session.user.id} onBack={() => navigate('/app')} />
        </Suspense>
      ) : (
        <Suspense fallback={<AppShellSkeleton route={route} />}>
          <ChatInterface
            key={session.user.id}
            userId={session.user.id}
            userDisplayName={userDisplayName(session.user)}
            username={
              metadataString(session.user.user_metadata?.username) ||
              metadataString(session.user.user_metadata?.user_name) ||
              metadataString(session.user.user_metadata?.preferred_username) ||
              session.user.email?.split('@')[0]
            }
            userEmail={session.user.email ?? undefined}
            avatarUrl={
              customAvatarUrl ||
              metadataString(session.user.user_metadata?.avatar_url) ||
              metadataString(session.user.user_metadata?.picture)
            }
            hasCustomAvatar={Boolean(avatarPath)}
            onAvatarChange={handleAvatarChange}
            onUsernameChange={(username: string) => {
              sessionRef.current = sessionRef.current ? {
                ...sessionRef.current,
                user: {
                  ...sessionRef.current.user,
                  user_metadata: { ...sessionRef.current.user.user_metadata, username },
                },
              } : sessionRef.current;
              setSession(sessionRef.current);
            }}
            onLogout={handleLogout}
            route={route.name === 'app' ? route : null}
            onNavigate={navigate}
            onReady={() => setAppReady(true)}
          />
          {showSplash && (
            <OceanSplash
              ready={appReady}
              onDone={() => setShowSplash(false)}
            />
          )}
        </Suspense>
      )}
    </ErrorBoundary>
  );
}

export default App;
