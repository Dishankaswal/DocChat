import { useEffect, useRef, useState } from 'react';

export const OCEAN_SPLASH_MS = 1800;
export const OCEAN_SPLASH_FADE_MS = 350;
export const OCEAN_SPLASH_REDUCED_MS = 250;

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function OceanSplash({ onDone }) {
  const [leaving, setLeaving] = useState(false);
  const doneRef = useRef(false);
  const timersRef = useRef([]);

  const finish = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    onDone();
  };

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const total = reduced ? OCEAN_SPLASH_REDUCED_MS : OCEAN_SPLASH_MS;
    const fadeAt = reduced ? total : total - OCEAN_SPLASH_FADE_MS;

    timersRef.current = [
      window.setTimeout(() => setLeaving(true), fadeAt),
      window.setTimeout(finish, total),
    ];

    return () => {
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
    };
    // finish is stable in effect through doneRef; onDone is a state setter
    // wrapper from App and does not need to retrigger the splash timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        <span className="ocean-splash-skip">Click anywhere to continue</span>
      </span>
      <span className="ocean-splash-credit">
        Ocean photo by Colin Maynard, CC0 via Wikimedia Commons
      </span>
    </button>
  );
}

export default OceanSplash;
