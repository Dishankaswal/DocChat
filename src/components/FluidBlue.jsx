import { useEffect, useRef } from 'react';

// Fluid Blue: a lightweight organic canvas trail behind landing
// content. Canvas 2D was chosen over a WebGL fluid simulation: soft
// radial-gradient blobs at half resolution give the ink-in-water feel
// at a fraction of the bundle and GPU cost, with no dependency.
// The approved blue cursor and click ripple are untouched; this
// layer only adds the background trail.
const SCALE = 0.5; // internal resolution, upscaled by CSS for softness
const MAX_BLOBS = 90;
const COLOURS = ['37, 99, 235', '59, 130, 246', '96, 165, 250', '56, 189, 248'];
// Peak opacities at the top of the approved subtle range; the mid
// gradient stop keeps the trail readable without obscuring content.
const PEAK_OPACITY = { light: 0.18, dark: 0.25 };
const MID_GRADIENT_RATIO = 0.6;

function fluidEnabled() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return (
    window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !window.matchMedia('(forced-colors: active)').matches
  );
}

export default function FluidBlue({ theme }) {
  const canvasRef = useRef(null);
  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fluidEnabled()) return undefined;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return undefined; // graceful fallback, page unaffected

    const blobs = [];
    let raf = 0;
    let running = false;
    let last = null;
    let colourIndex = 0;

    const resize = () => {
      canvas.width = Math.max(1, Math.round(window.innerWidth * SCALE));
      canvas.height = Math.max(1, Math.round(window.innerHeight * SCALE));
    };
    resize();

    const draw = (now) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const dark = themeRef.current === 'dark';
      const peak = dark ? PEAK_OPACITY.dark : PEAK_OPACITY.light;
      for (let i = blobs.length - 1; i >= 0; i -= 1) {
        const blob = blobs[i];
        const age = now - blob.born;
        if (age >= blob.life) {
          blobs.splice(i, 1);
          continue;
        }
        const t = age / blob.life;
        // Ease in quickly, dissolve slowly; drift and spread.
        const fade = Math.min(1, t * 6) * (1 - t) * (1 - t);
        blob.x += blob.vx;
        blob.y += blob.vy;
        blob.vx *= 0.96;
        blob.vy *= 0.96;
        const radius = blob.radius * (1 + t * 0.9);
        const gradient = ctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, radius);
        gradient.addColorStop(0, `rgba(${blob.colour}, ${(peak * fade).toFixed(3)})`);
        gradient.addColorStop(0.55, `rgba(${blob.colour}, ${(peak * fade * MID_GRADIENT_RATIO).toFixed(3)})`);
        gradient.addColorStop(1, `rgba(${blob.colour}, 0)`);
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(blob.x, blob.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      if (blobs.length > 0 && !document.hidden) {
        raf = window.requestAnimationFrame(draw);
      } else {
        running = false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    const start = () => {
      if (!running && !document.hidden) {
        running = true;
        raf = window.requestAnimationFrame(draw);
      }
    };

    const spawn = (x, y, vx, vy, speed) => {
      colourIndex = (colourIndex + 1) % COLOURS.length;
      blobs.push({
        x: x * SCALE,
        y: y * SCALE,
        vx: vx * SCALE * 0.06,
        vy: vy * SCALE * 0.06,
        // 50 to 100 CSS px diameter, slightly larger when moving fast.
        radius: (26 + Math.min(24, speed * 0.05)) * SCALE,
        life: 750 + Math.min(400, speed * 0.6),
        born: performance.now(),
        colour: COLOURS[colourIndex],
      });
      if (blobs.length > MAX_BLOBS) blobs.splice(0, blobs.length - MAX_BLOBS);
    };

    const onPointerMove = (event) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      const { clientX: x, clientY: y } = event;
      if (last) {
        const dx = x - last.x;
        const dy = y - last.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 6) return;
        const speed = distance;
        // Interpolate so fast movement is a continuous trail, not dots.
        const steps = Math.min(6, Math.max(1, Math.floor(distance / 26)));
        for (let s = 1; s <= steps; s += 1) {
          spawn(last.x + (dx * s) / steps, last.y + (dy * s) / steps, dx, dy, speed);
        }
      } else {
        spawn(x, y, 0, 0, 0);
      }
      last = { x, y };
      start();
    };

    const stopEmitting = () => {
      last = null;
    };
    const onVisibility = () => {
      if (document.hidden) {
        window.cancelAnimationFrame(raf);
        running = false;
        blobs.length = 0;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', stopEmitting);
    window.addEventListener('blur', stopEmitting);
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.documentElement.removeEventListener('pointerleave', stopEmitting);
      window.removeEventListener('blur', stopEmitting);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      window.cancelAnimationFrame(raf);
      blobs.length = 0;
    };
  }, []);

  return <canvas ref={canvasRef} className="lp-fluid" aria-hidden="true" />;
}
