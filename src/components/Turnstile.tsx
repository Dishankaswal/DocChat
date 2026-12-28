// Cloudflare Turnstile (free) token collection for Supabase Auth
// CAPTCHA. Renders nothing when VITE_TURNSTILE_SITE_KEY is unset, so
// auth keeps working before the dashboard/keys are configured; once
// Supabase CAPTCHA is enabled, set the site key here and the secret
// in Supabase Auth settings (never in this repo).
import { useEffect, useRef } from 'react';

export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';

interface TurnstileProps {
  onToken: (token: string) => void;
  siteKey?: string;
}

export default function Turnstile({ onToken, siteKey = TURNSTILE_SITE_KEY }: TurnstileProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!siteKey) { onToken(''); return undefined; }
    let widgetId: string | undefined;
    const render = () => {
      if (!ref.current || !window.turnstile) return;
      widgetId = window.turnstile.render(ref.current, {
        sitekey: siteKey,
        callback: onToken,
        // Tokens expire after about five minutes and are single-use.
        // Clear the stored token and reset the widget so the user
        // can verify again instead of submitting a dead token.
        'expired-callback': () => {
          onToken('');
          if (widgetId && window.turnstile) window.turnstile.reset?.(widgetId);
        },
        'timeout-callback': () => onToken(''),
        'error-callback': () => onToken(''),
      });
    };
    if (window.turnstile) render();
    else {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true; script.defer = true; script.onload = render;
      document.head.appendChild(script);
    }
    return () => { if (widgetId && window.turnstile) window.turnstile.remove(widgetId); };
  }, [siteKey, onToken]);
  if (!siteKey) return null;
  return <div ref={ref} className="turnstile-widget" aria-label="CAPTCHA verification" />;
}
