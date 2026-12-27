// Minimal browser globals DocChat integrates with.
import type { ResolvedTheme, ThemePreference } from './domain';

export interface TurnstileRenderOptions {
  sitekey: string;
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
  theme?: ResolvedTheme | 'auto';
  [key: string]: unknown;
}

export interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string;
  remove: (widgetId: string) => void;
  reset?: (widgetId?: string) => void;
}

export interface ThemeChangeDetail {
  preference: ThemePreference;
  resolved: ResolvedTheme;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

declare module 'react' {
  interface CSSProperties {
    [key: `--${string}`]: string | number;
  }
}
