import { Suspense, lazy, useState, useEffect } from 'react';
import supabase from './supabaseClient';
import Auth from './components/Auth';
import LandingPage from './components/LandingPage';
import PasswordRecovery from './components/PasswordRecovery';
import ErrorBoundary from './components/ErrorBoundary';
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
    return auth === 'login' || auth === 'signup' ? auth : null;
  });
  const [recovering, setRecovering] = useState(
    () =>
      window.location.hash.includes('type=recovery') ||
      new URLSearchParams(window.location.search).get('type') === 'recovery'
  );

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      setSession(session);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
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
      ) : demo ? (
        <Suspense fallback={<div className="loading-screen"><h1>Loading...</h1></div>}>
          <DemoMode onExit={() => setDemo(false)} />
        </Suspense>
      ) : !session && !authMode ? (
        <LandingPage
          onSignIn={() => setAuthMode('login')}
          onGetStarted={() => setAuthMode('signup')}
          onDemo={() => setDemo(true)}
        />
      ) : !session ? (
        <div className="auth-container">
          <div className="auth-shell">
            <button type="button" className="demo-entry-btn" onClick={() => setAuthMode(null)}>
              ← Back to home
            </button>
            <Auth initialMode={authMode} />
            <button
              type="button"
              className="demo-entry-btn"
              onClick={() => setDemo(true)}
            >
              Try the guided demo — no sign-in
            </button>
          </div>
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
            userEmail={session.user.email}
            onLogout={handleLogout}
          />
        </Suspense>
      )}
    </ErrorBoundary>
  );
}

export default App;
