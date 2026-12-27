import { useEffect, useRef } from 'react';
import type { ResolvedTheme } from '../types/domain';

// Fluid Blue: a lightweight organic canvas trail behind landing
// content. Canvas 2D was chosen over a WebGL fluid simulation: soft
// radial-gradient blobs at half resolution give the ink-in-water feel
// at a fraction of the bundle and GPU cost, with no dependency.
// The approved blue cursor and click ripple are untouched; this
// layer only adds the background trail.
const SCALE = 0.5; // internal resolution, upscaled by CSS for softness
const MAX_BLOBS = 160;
const COLOURS = ['37, 99, 235', '59, 130, 246', '96, 165, 250', '56, 189, 248'];
// Tuned live: at the earlier subtle peaks the trail was barely
// perceptible, mostly because the quadratic fade had already cut
// opacity to a quarter by mid-life. Peaks sit a little above the
// original starting range, paired with a gentler fade curve, denser
// spawning and a larger radius, while staying behind content.
const PEAK_OPACITY = { light: 0.28, dark: 0.45 };
const MID_GRADIENT_RATIO = 0.8;
const SPAWN_SPACING_PX = 12; // interpolate a blob every 12px of travel
const MAX_STEPS_PER_MOVE = 10;
const BASE_LIFE_MS = 1200; // plus up to 200ms when moving fast
const BASE_RADIUS_PX = 45; // 90 to 140 CSS px diameter

function fluidEnabled() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return (
    window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
    !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
    !window.matchMedia('(forced-colors: active)').matches
  );
}

interface FluidBlob {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  life: number;
  born: number;
  colour: string;
}

interface FluidBlueProps {
  theme: ResolvedTheme;
}

export default function FluidBlue({ theme }: FluidBlueProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !fluidEnabled()) return undefined;
    const ctx = canvas.getContext?.('2d');
    if (!ctx) return undefined; // graceful fallback, page unaffected

    const blobs: FluidBlob[] = [];
    let raf = 0;
    let running = false;
    let last: { x: number; y: number } | null = null;
    let colourIndex = 0;

    const resize = () => {
      canvas.width = Math.max(1, Math.round(window.innerWidth * SCALE));
      canvas.height = Math.max(1, Math.round(window.innerHeight * SCALE));
    };
    resize();

    const draw = (now: number) => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const dark = themeRef.current === 'dark';
      const peak = dark ? PEAK_OPACITY.dark : PEAK_OPACITY.light;
      // Additive blending in dark mode lets overlapping blobs build
      // a visible ink core on the near-black background; light mode
      // keeps normal alpha compositing so it stays a soft tint.
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      for (let i = blobs.length - 1; i >= 0; i -= 1) {
        const blob = blobs[i];
        const age = now - blob.born;
        if (age >= blob.life) {
          blobs.splice(i, 1);
          continue;
        }
        const t = age / blob.life;
        // Ease in quickly, then dissolve gently: a sub-linear decay
        // keeps most of the opacity through mid-life (about 0.6 at
        // halfway) instead of the old quadratic curve (0.25), which
        // made the trail vanish almost as soon as it appeared.
        const fade = Math.min(1, t * 8) * Math.pow(1 - t, 0.75);
        blob.x += blob.vx;
        blob.y += blob.vy;
        blob.vx *= 0.96;
        blob.vy *= 0.96;
        const radius = blob.radius * (1 + t * 0.6);
        const gradient = ctx.createRadialGradient(blob.x, blob.y, 0, blob.x, blob.y, radius);
        gradient.addColorStop(0, `rgba(${blob.colour}, ${(peak * fade).toFixed(3)})`);
        gradient.addColorStop(0.55, `rgba(${blob.colour}, ${(peak * fade * MID_GRADIENT_RATIO).toFixed(3)})`);
        gradient.addColorStop(1, `rgba(${blob.colour}, 0)`);
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(blob.x, blob.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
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

    const spawn = (x: number, y: number, vx: number, vy: number, speed: number) => {
      colourIndex = (colourIndex + 1) % COLOURS.length;
      blobs.push({
        x: x * SCALE,
        y: y * SCALE,
        vx: vx * SCALE * 0.06,
        vy: vy * SCALE * 0.06,
        // 90 to 140 CSS px diameter, slightly larger when moving fast.
        radius: (BASE_RADIUS_PX + Math.min(25, speed * 0.06)) * SCALE,
        // About 1200ms, slightly longer when moving fast.
        life: BASE_LIFE_MS + Math.min(200, speed * 0.4),
        born: performance.now(),
        colour: COLOURS[colourIndex],
      });
      if (blobs.length > MAX_BLOBS) blobs.splice(0, blobs.length - MAX_BLOBS);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType && event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      const { clientX: x, clientY: y } = event;
      if (last) {
        const dx = x - last.x;
        const dy = y - last.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 4) return;
        const speed = distance;
        // Interpolate densely so fast movement is a continuous ink
        // trail, not sparse dots.
        const steps = Math.min(
          MAX_STEPS_PER_MOVE,
          Math.max(1, Math.floor(distance / SPAWN_SPACING_PX)),
        );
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
