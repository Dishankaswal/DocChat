import { useEffect, useLayoutEffect, useRef } from 'react';

/** Structural subset of Navigator the platform check reads. */
export interface NavigatorLike {
  userAgentData?: { platform?: string } | null;
  platform?: string;
  userAgent?: string;
}

export interface KeyboardShortcutsOptions {
  onNewChat?: () => void;
  onFocusComposer?: () => void;
  enabled?: boolean;
}

// True on macOS/iOS where the modifier is Command, false on
// Windows/Linux where it is Ctrl, null when it cannot be told.
export function isMacPlatform(
  nav: NavigatorLike | null = typeof navigator !== 'undefined' ? navigator : null
): boolean | null {
  if (!nav) return null;
  const platform = nav.userAgentData?.platform || nav.platform || '';
  if (/mac|iphone|ipad|ipod/i.test(platform)) return true;
  if (/win|linux|android|cros/i.test(platform)) return false;
  const ua = nav.userAgent || '';
  if (/macintosh|iphone|ipad|ipod/i.test(ua)) return true;
  if (/windows|linux|android|cros/i.test(ua)) return false;
  return null;
}

export function shortcutModifierLabel(isMac: boolean | null = isMacPlatform()): string {
  if (isMac === true) return '⌘';
  if (isMac === false) return 'Ctrl';
  return '⌘ / Ctrl';
}

// Application-wide shortcuts for the authenticated shell:
// Cmd/Ctrl+K starts a new chat, Cmd/Ctrl+/ focuses the composer.
// One shared listener; handlers are read through a ref so the
// listener never goes stale and never needs re-registering.
// Note: some browsers reserve Cmd/Ctrl+K for the address bar and
// may intercept it before the page sees the event; that cannot be
// overridden from the web page.
export function useKeyboardShortcuts({
  onNewChat,
  onFocusComposer,
  enabled = true,
}: KeyboardShortcutsOptions): void {
  const handlersRef = useRef<Pick<KeyboardShortcutsOptions, 'onNewChat' | 'onFocusComposer'>>({
    onNewChat,
    onFocusComposer,
  });
  useLayoutEffect(() => {
    handlersRef.current = { onNewChat, onFocusComposer };
  });

  useEffect(() => {
    if (!enabled) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing || event.keyCode === 229) return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key?.toLowerCase();
      const isNewChat = key === 'k';
      const isFocus = key === '/';
      if (!isNewChat && !isFocus) return;
      // Never hijack shortcuts while a modal dialog is open, so
      // destructive confirmations (delete account/document) and
      // other dialogs keep full keyboard control.
      const target = event.target;
      if (
        target instanceof Element &&
        target.closest('[role="alertdialog"], [role="dialog"][aria-modal="true"]')
      ) {
        return;
      }
      if (document.querySelector('[role="alertdialog"]')) return;
      event.preventDefault();
      if (isNewChat) handlersRef.current.onNewChat?.();
      else handlersRef.current.onFocusComposer?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
}
