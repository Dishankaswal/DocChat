import { useEffect, useRef, useState, type SVGProps } from 'react';
import Auth from './Auth';
import PasswordRecovery from './PasswordRecovery';
import { useCursorRipple } from '../hooks/useCursorRipple';
import { THEME_CHANGE_EVENT, resolvedTheme, setThemePreference } from '../utils/theme';
import '../styles/signin.css';

// Lucide outline icons (ISC), inlined like the rest of the app.
const ip: SVGProps<SVGSVGElement> = {
  viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.75,
  strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
};
const I = {
  logo: (<svg {...ip}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" /></svg>),
  sun: (<svg {...ip}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>),
  moon: (<svg {...ip}><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>),
  file: (<svg {...ip}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>),
  book: (<svg {...ip}><path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2Z" /><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7Z" /></svg>),
  x: (<svg {...ip}><path d="M6 6l12 12M18 6 6 18" /></svg>),
  play: (<svg {...ip}><circle cx="12" cy="12" r="10" /><path d="m10 8 6 4-6 4Z" /></svg>),
};

function SamplePreview() {
  const [sourceOpen, setSourceOpen] = useState(true);
  return (
    <div className="si-sample">
      <div className="si-sample-head">
        <span className="si-sample-file">{I.file}<span>Sample Tenancy Agreement.pdf</span></span>
        <span className="si-sample-tag">Sample</span>
      </div>
      <div className="si-conversation">
        <p className="si-question">When does my lease end?</p>
        <p className="si-answer">
          Your lease ends on <strong>31 January 2028</strong>, according to
          Section 3 of your tenancy agreement.{' '}
          <button
            type="button"
            className="si-citation"
            aria-expanded={sourceOpen}
            aria-controls="si-source"
            aria-label="Toggle citation 1 source"
            onClick={() => setSourceOpen((open) => !open)}
          >
            [1]
          </button>
        </p>
      </div>
      {sourceOpen && (
        <div className="si-source" id="si-source">
          <div className="si-source-top">
            {I.book}
            <span>Source · Section 3</span>
            <button
              type="button"
              className="si-source-close"
              aria-label="Close source preview"
              onClick={() => setSourceOpen(false)}
            >
              {I.x}
            </button>
          </div>
          <p className="si-source-title">3. Term</p>
          <p className="si-excerpt">
            The term of this agreement begins on 1 February 2026 and ends on{' '}
            <mark>31 January 2028</mark>, unless ended earlier under Section 8.
          </p>
        </div>
      )}
    </div>
  );
}

// Shared split-screen authentication page for sign-in, sign-up,
// forgot-password and reset-password:
// same header, left product panel, sample citation, signature
// cursor and fluid canvas (in the App public shell) on both, so
// moving between them, or back to the landing page, is seamless.
export interface AuthPageProps {
  mode?: 'login' | 'signup' | 'forgot' | 'reset';
  onBackHome?: () => void;
  onDemo?: () => void;
  onModeChange?: (mode: 'login' | 'signup' | 'forgot') => void;
  animateEnter?: boolean;
  focusHeading?: boolean;
  onDone?: () => void;
  onSignIn?: () => void;
  onRequestNewLink?: () => void;
  hasSession?: boolean;
  notice?: string;
}

function AuthPage({ mode = 'login', onBackHome, onDemo, onModeChange, animateEnter = false, focusHeading = false, onDone, onSignIn, onRequestNewLink, hasSession, notice }: AuthPageProps) {
  const isSignUp = mode === 'signup';
  const isForgot = mode === 'forgot';
  const isReset = mode === 'reset';
  const [theme, setTheme] = useState(() => resolvedTheme());
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useCursorRipple(rootRef, 'lp-ripple si-ripple');

  useEffect(() => {
    if (focusHeading) headingRef.current?.focus({ preventScroll: true });
  }, [focusHeading]);

  useEffect(() => {
    const onThemeChange = () => setTheme(resolvedTheme());
    window.addEventListener(THEME_CHANGE_EVENT, onThemeChange);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange);
  }, []);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setThemePreference(next);
    setTheme(next);
  };

  return (
    <div className={`${isSignUp ? 'si-page si-page-signup' : isForgot ? 'si-page si-page-forgot' : isReset ? 'si-page si-page-reset' : 'si-page'}${animateEnter ? ' page-enter' : ''}`} ref={rootRef}>
      <header className="si-header">
        <div className="si-header-inner">
          <button type="button" className="si-brand" onClick={onBackHome} aria-label="DocChat home">
            <span className="si-logo" aria-hidden="true">{I.logo}</span>
            <span>DocChat</span>
          </button>
          <div className="si-header-actions">
            <button type="button" className="si-back" onClick={onBackHome}>
              ← Back to home
            </button>
            <button
              type="button"
              className="si-theme-toggle"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={theme === 'dark'}
              onClick={toggleTheme}
            >
              {theme === 'dark' ? I.sun : I.moon}
            </button>
          </div>
        </div>
      </header>
      <main className="si-main">
        <section className="si-intro" aria-label="About DocChat">
          <div className="si-intro-inner">
            <h1 className="si-hero page-enter-heading" ref={headingRef} tabIndex={-1}>
              <span>Your documents.</span>
              <span>Your answers.</span>
              <span className="si-hero-accent">Backed by sources.</span>
            </h1>
            <p className="si-desc">
              Ask your documents questions and check every answer against its source.
            </p>
            <SamplePreview />
          </div>
        </section>
        <section className="si-form-area" aria-label={isSignUp ? 'Create account' : isForgot ? 'Forgot password' : isReset ? 'Reset password' : 'Sign in'}>
          <div className="si-form-wrap">
            {isReset ? (
              <PasswordRecovery
                onDone={onDone}
                onSignIn={onSignIn}
                onRequestNewLink={onRequestNewLink}
                hasSession={hasSession}
              />
            ) : (
            <Auth
              key={mode}
              initialMode={mode}
              variant={isSignUp ? 'signup' : isForgot ? 'forgot' : 'signin'}
              onModeChange={onModeChange}
              onDemo={onDemo}
              demoIcon={I.play}
              notice={mode === 'login' ? notice : undefined}
            />
            )}
          </div>
        </section>
      </main>
    </div>
  );
}

function SignInPage(props: Omit<AuthPageProps, 'mode'>) {
  return <AuthPage mode="login" {...props} />;
}

export function SignUpPage(props: Omit<AuthPageProps, 'mode'>) {
  return <AuthPage mode="signup" {...props} />;
}

export function ForgotPasswordPage(props: Omit<AuthPageProps, 'mode'>) {
  return <AuthPage mode="forgot" {...props} />;
}

export function ResetPasswordPage(props: Omit<AuthPageProps, 'mode'>) {
  return <AuthPage mode="reset" {...props} />;
}

export default SignInPage;
