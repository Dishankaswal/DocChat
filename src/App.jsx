import { Suspense, lazy, useRef, useState, useEffect } from 'react';
import supabase from './supabaseClient';
import Auth from './components/Auth';
import LandingPage from './components/LandingPage';
import PasswordRecovery from './components/PasswordRecovery';
import OceanSplash from './components/OceanSplash';
import ErrorBoundary from './components/ErrorBoundary';
import { userDisplayName } from './utils/userDisplayName';
import {
  clearViewParams,
  prepareInitialScroll,
  resetScrollForViewChange,
  setAuthParam,
  setDemoParam,
} from './utils/navigation';
// Lazy-load the chat UI (incl. Markdown rendering) so the sign-in screen
// stays small on slow connections and free-tier bandwidth.
const ChatInterface = lazy(() => import('./components/ChatInterface'));
const DemoMode = lazy(() => import('./components/DemoMode'));

function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [demo, setDemo] = useState(
    () => new URLSearchParams(window.location.search).has('demo')
  );
  const [authMode, setAuthMode] = useState(() => {
    const auth = new URLSearchParams(window.location.search).get('auth');
    return auth === 'login' || auth === 'signup' || auth === 'forgot' ? auth : null;
  });
  const [showSplash, setShowSplash] = useState(false);
  const [appReady, setAppReady] = useState(false);
  const initialSessionCheckedRef = useRef(false);
  const sessionRef = useRef(null);
  const authModeRef = useRef(authMode);
  useEffect(() => {
    authModeRef.current = authMode;
  }, [authMode]);
  const [recovering, setRecovering] = useState(
    () =>
      window.location.hash.includes('type=recovery') ||
      new URLSearchParams(window.location.search).get('type') === 'recovery'
  );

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
        Boolean(authModeRef.current);
      sessionRef.current = session;
      setSession(session);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (freshSignIn) {
        // The splash is only for a sign in completed in this tab. A
        // restored session on reload emits INITIAL_SESSION and the
        // initial check above also guards against a splash there.
        clearViewParams();
        setAuthMode(null);
        setDemo(false);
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
    clearViewParams();
    setAuthMode(null);
    setDemo(false);
    await supabase.auth.signOut();
  };

  const openAuth = (mode) => {
    // Put the view in the URL so a reload stays on Welcome Back /
    // Create Account instead of returning to the landing page.
    setAuthParam(mode);
    resetScrollForViewChange();
    setDemo(false);
    setAuthMode(mode);
  };
  const openDemo = () => {
    setDemoParam();
    resetScrollForViewChange();
    setAuthMode(null);
    setDemo(true);
  };
  const backHome = () => {
    clearViewParams();
    resetScrollForViewChange();
    setAuthMode(null);
    setDemo(false);
  };

  if (loading) {
    return (
      <div className="loading-screen">
        <h1>Loading...</h1>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      {recovering ? (
        <div className="auth-container">
          <PasswordRecovery
            onDone={() => {
              setRecovering(false);
              window.history.replaceState(null, '', window.location.pathname);
            }}
          />
        </div>
      ) : demo && !session ? (
        <Suspense fallback={<div className="loading-screen"><h1>Loading...</h1></div>}>
          <DemoMode onExit={backHome} />
        </Suspense>
      ) : !session && !authMode ? (
        <LandingPage
          onSignIn={() => openAuth('login')}
          onGetStarted={() => openAuth('signup')}
          onDemo={openDemo}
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
              <Auth initialMode={authMode} onModeChange={setAuthParam} />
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
            onLogout={handleLogout}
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
