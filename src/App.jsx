import { Suspense, lazy, useState, useEffect } from 'react';
import supabase from './supabaseClient';
import Auth from './components/Auth';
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

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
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
      {demo ? (
        <Suspense fallback={<div className="loading-screen"><h1>Loading...</h1></div>}>
          <DemoMode onExit={() => setDemo(false)} />
        </Suspense>
      ) : !session ? (
        <div className="auth-container">
          <div>
            <Auth />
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
