import { useEffect, useRef, useState, type CSSProperties } from 'react';
import './AnimatedLogo.css';

// Interactive DocChat logo mark, shared by every surface that shows
// the brand (landing, authentication, demo, workspace sidebar and the
// device-limit screen). The tile, wordmark and layout stay fixed;
// only the document glyph animates. Static at rest: hovering or
// clicking the brand replays a single 600ms line redraw (second line
// staggered by 80ms, paper lifting 1px) that settles within 700ms
// and never loops. Reduced-motion preferences disable the animation.
//
// The caller keeps ownership of size, colour, placement and
// navigation through `className`/`style` and the surrounding brand
// element. By default the trigger is that surrounding brand element,
// so hovering the wordmark animates too; standalone marks (no brand
// wrapper) pass trigger="self". Clicks are never intercepted, so
// navigation proceeds with no artificial delay.

export interface AnimatedLogoProps {
  className?: string;
  style?: CSSProperties;
  trigger?: 'brand' | 'self';
}

const SETTLE_MS = 700;

export default function AnimatedLogo({ className, style, trigger = 'brand' }: AnimatedLogoProps) {
  const markRef = useRef<HTMLSpanElement>(null);
  const [playing, setPlaying] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);
  const playingRef = useRef(false);

  useEffect(() => {
    const mark = markRef.current;
    if (!mark) return undefined;
    const target: HTMLElement = trigger === 'self' ? mark : (mark.parentElement ?? mark);

    const play = () => {
      // Ignore retriggers while a replay is running so a tap that
      // fires both pointerenter and click cannot restart or flicker.
      if (playingRef.current) return;
      playingRef.current = true;
      setPlaying(true);
      timerRef.current = window.setTimeout(() => {
        playingRef.current = false;
        setPlaying(false);
      }, SETTLE_MS);
    };

    target.addEventListener('pointerenter', play);
    target.addEventListener('click', play);
    target.addEventListener('focusin', play);
    return () => {
      target.removeEventListener('pointerenter', play);
      target.removeEventListener('click', play);
      target.removeEventListener('focusin', play);
      window.clearTimeout(timerRef.current);
      playingRef.current = false;
    };
  }, [trigger]);

  return (
    <span
      ref={markRef}
      className={`animated-logo${className ? ` ${className}` : ''}${playing ? ' is-playing' : ''}`}
      style={style}
      aria-hidden="true"
      data-animated-logo=""
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        focusable="false"
      >
        <path
          className="animated-logo-paper"
          d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z M14 3v5h5"
        />
        <path className="animated-logo-line animated-logo-line-one" pathLength={10} d="M9 13h6" />
        <path className="animated-logo-line animated-logo-line-two" pathLength={10} d="M9 17h4" />
      </svg>
    </span>
  );
}
