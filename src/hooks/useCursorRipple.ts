import { useEffect, type RefObject } from 'react';

// Shared blue click ripple for the landing and sign-in pages. The
// ripple element is appended to body and removed after the animation,
// so navigation never leaves duplicates behind. Fine pointers only,
// and never with reduced motion.
export function useCursorRipple(
  rootRef: RefObject<HTMLElement | null>,
  className: string = 'lp-ripple'
): void {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const fine = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!fine || reduced) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
      // Native behaviour inside form fields and the Turnstile widget.
      if (
        event.target instanceof Element &&
        event.target.closest('input, textarea, select, .turnstile-widget, iframe')
      ) {
        return;
      }
      const ripple = document.createElement('span');
      ripple.className = className;
      ripple.style.left = `${event.clientX}px`;
      ripple.style.top = `${event.clientY}px`;
      ripple.setAttribute('aria-hidden', 'true');
      document.body.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 240);
    };
    root.addEventListener('pointerdown', onPointerDown);
    return () => root.removeEventListener('pointerdown', onPointerDown);
  }, [rootRef, className]);
}
