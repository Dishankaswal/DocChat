import { useEffect, useRef, useState } from 'react';

export const OCEAN_SPLASH_MIN_MS = 700;
export const OCEAN_SPLASH_FADE_MS = 350;
export const OCEAN_SPLASH_REDUCED_MIN_MS = 150;
export const OCEAN_SPLASH_MAX_MS = 8000;

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface OceanSplashProps {
  ready?: boolean;
  onDone: () => void;
}

function OceanSplash({ ready = false, onDone }: OceanSplashProps) {
  const [leaving, setLeaving] = useState(false);
  const [minimumElapsed, setMinimumElapsed] = useState(false);
  const doneRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const reducedRef = useRef(prefersReducedMotion());

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    onDone();
  };

  const beginFade = () => {
    if (doneRef.current || leaving) return;
    if (reducedRef.current) {
      finish();
      return;
    }
    setLeaving(true);
    timersRef.current.push(window.setTimeout(finish, OCEAN_SPLASH_FADE_MS));
  };

  useEffect(() => {
    const minimum = reducedRef.current
      ? OCEAN_SPLASH_REDUCED_MIN_MS
      : OCEAN_SPLASH_MIN_MS;
    const timers = [
      window.setTimeout(() => setMinimumElapsed(true), minimum),
      // Safety valve only: normal exit is driven by the app becoming
      // ready below, not by this timer.
      window.setTimeout(beginFade, OCEAN_SPLASH_MAX_MS),
    ];
    timersRef.current = timers;
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
    // Timers are set once for this splash instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (ready && minimumElapsed) beginFade();
    // beginFade reads current leaving/done state through guards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, minimumElapsed]);

  return (
    <button
      type="button"
      className={`ocean-splash${leaving ? ' ocean-splash-leaving' : ''}`}
      onClick={finish}
      aria-label="Skip welcome screen and open DocChat"
    >
      <span className="ocean-splash-copy">
        <span className="ocean-splash-eyebrow">DocChat</span>
        <span className="ocean-splash-title">Learn faster.</span>
        <span className="ocean-splash-tagline">
          Read less. Understand more.
        </span>
        <span className="ocean-splash-skip">
          {ready ? 'Click anywhere to continue' : 'Loading your documents'}
        </span>
      </span>
      <span className="ocean-splash-credit">
        Ocean photo by Colin Maynard, CC0 via Wikimedia Commons
      </span>
    </button>
  );
}

export default OceanSplash;
