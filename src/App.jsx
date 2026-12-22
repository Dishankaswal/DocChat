import { Suspense, lazy, useRef, useState, useEffect } from 'react';
import supabase from './supabaseClient';
import Auth from './components/Auth';
import SignInPage from './components/SignInPage';
import LandingPage from './components/LandingPage';
import PasswordRecovery from './components/PasswordRecovery';
import OceanSplash from './components/OceanSplash';
import ErrorBoundary from './components/ErrorBoundary';
import { userDisplayName } from './utils/userDisplayName';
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

function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [route, setRoute] = useState(() => {
    applyLegacyRedirect();
    return parseRoute();
  });
  const [showSplash, setShowSplash] = useState(false);
  // Smooth enter transition only between the landing page and
  // sign-in, in either direction (clicks and browser back/forward).
  const [pageEnter, setPageEnter] = useState({ animate: false, focusHeading: false });
  const keyboardNavRef = useRef(false);
  const [appReady, setAppReady] = useState(false);
  const initialSessionCheckedRef = useRef(false);
  const sessionRef = useRef(null);
  const routeRef = useRef(route);
  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  // Track whether navigation came from the keyboard so focus can
  // land on the new page heading without hijacking mouse users.
  useEffect(() => {
    const onKey = (event) => {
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
    const pageKey = (r) => (r.name === 'landing'
      ? 'landing'
      : r.name === 'auth' && r.authMode === 'login' ? 'signin' : 'other');
    const from = pageKey(routeRef.current);
    const to = pageKey(parsed);
    const animate = (from === 'landing' && to === 'signin') || (from === 'signin' && to === 'landing');
    setPageEnter({ animate, focusHeading: animate && keyboardNavRef.current });
    routeRef.current = parsed;
    setRoute(parsed);
    if (next.name === 'landing') {
      requestAnimationFrame(() => scrollToHashTarget(window.location.hash));
    }
  }), []);

  useEffect(() => {
    prepareInitialScroll();
    supabase.auth.getSession().then(({ data: { session } }) => {
      sessionRef.current = session;
      initialSessionCheckedRef.current = true;
      setSession(session);
      setLoading(false);
    });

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
        setShowSplash(false);
        setAppReady(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    navigate('/', { replace: true });
  };

  // Route guards, applied once the session check has finished.
  // Redirects replace the current entry so Back never loops.
  useEffect(() => {
    if (loading) return;
    if (route.name === 'not-found') {
      navigate(session ? '/app' : '/', { replace: true });
    } else if (!session && route.name === 'app') {
      const intended = `${route.path}${route.params.toString() ? `?${route.params}` : ''}`;
      navigate(`/signin?next=${encodeURIComponent(intended)}`, { replace: true });
    } else if (session && (route.name === 'auth' || route.name === 'demo' || route.name === 'landing')) {
      navigate(safeNext(route.params.get('next')) || '/app', { replace: true });
    }
  }, [loading, session, route]);

  const openAuth = (mode) => navigate(AUTH_PATHS[mode]);
  const openDemo = () => navigate('/demo');
  const backHome = () => navigate('/');

  if (loading) {
    return (
      <div className="loading-screen">
        <h1>Loading...</h1>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      {route.name === 'reset' ? (
        <div className="auth-container">
          <PasswordRecovery
            onDone={() => navigate('/signin', { replace: true })}
          />
        </div>
      ) : route.name === 'demo' && !session ? (
        <Suspense fallback={<div className="loading-screen"><h1>Loading...</h1></div>}>
          <DemoMode onExit={backHome} />
        </Suspense>
      ) : !session && route.name === 'landing' ? (
        <LandingPage
          animateEnter={pageEnter.animate}
          focusHeading={pageEnter.focusHeading}
          onSignIn={() => openAuth('login')}
          onGetStarted={() => openAuth('signup')}
          onDemo={openDemo}
        />
      ) : !session && (route.authMode || 'login') === 'login' ? (
        <SignInPage
          animateEnter={pageEnter.animate}
          focusHeading={pageEnter.focusHeading}
          onBackHome={backHome}
          onDemo={openDemo}
          onModeChange={(mode) => navigate(AUTH_PATHS[mode])}
        />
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
              <Auth key={route.authMode || 'login'} initialMode={route.authMode || 'login'} onModeChange={(mode) => navigate(AUTH_PATHS[mode])} />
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
      ) : (
        <Suspense
          fallback={
            <div className="loading-screen">
              <h1>Loading...</h1>
            </div>
          }
        >
          <ChatInterface
            userId={session.user.id}
            userDisplayName={userDisplayName(session.user)}
            username={
              session.user.user_metadata?.username ||
              session.user.user_metadata?.user_name ||
              session.user.user_metadata?.preferred_username ||
              session.user.email?.split('@')[0]
            }
            userEmail={session.user.email}
            avatarUrl={
              session.user.user_metadata?.avatar_url ||
              session.user.user_metadata?.picture
            }
            onLogout={handleLogout}
            route={route}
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
