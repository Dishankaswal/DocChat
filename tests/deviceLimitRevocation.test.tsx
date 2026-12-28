// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { syntheticPassword } from './helpers/credentials';
import { matchMediaMock } from './helpers/dom.ts';

// Turnstile stand-in: a button that delivers a token, and a mount
// counter so tests can prove the widget is remounted for a fresh
// single-use token after every attempt.
const turnstileState = vi.hoisted(() => ({ mounts: 0 }));
vi.mock('../src/components/Turnstile.tsx', () => ({
  TURNSTILE_SITE_KEY: 'test-site-key',
  default: ({ onToken }: { onToken: (token: string) => void }) => {
    turnstileState.mounts += 1;
    return (
      <button type="button" onClick={() => onToken(`token-${turnstileState.mounts}`)}>
        Verify human
      </button>
    );
  },
}));

import DeviceLimit from '../src/components/DeviceLimit.tsx';

const sessions = [
  { handle: 'h1', deviceLabel: 'Chrome on Windows', status: 'active' as const, isCurrent: false, lastSeenAt: '2026-12-28T00:00:00Z' },
  { handle: 'h2', deviceLabel: 'Chrome on macOS', status: 'active' as const, isCurrent: true, lastSeenAt: '2026-12-28T01:00:00Z' },
];

function setup(overrides = {}) {
  const props = {
    sessions,
    maxSessions: 2,
    onRevoke: vi.fn(async () => ({ status: 'active', code: 'ok', error: '' })),
    onRevokeOthers: vi.fn(async () => ({ status: 'active', code: 'ok', error: '' })),
    onRetry: vi.fn(async () => {}),
    onSignOut: vi.fn(),
    ...overrides,
  };
  render(<DeviceLimit {...props} />);
  return props;
}

function enterPassword() {
  fireEvent.change(screen.getByLabelText('Enter your current password'), {
    target: { value: syntheticPassword('a') },
  });
}

afterEach(() => cleanup());

describe('device-limit revocation', () => {
  it('never submits without a live CAPTCHA token', async () => {
    window.matchMedia = matchMediaMock(false);
    const props = setup();
    expect(screen.getByLabelText<HTMLInputElement>('Enter your current password').placeholder)
      .toBe('Current password');
    enterPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(/Complete the verification below/)).toBeTruthy();
    expect(props.onRevoke).not.toHaveBeenCalled();
  });

  it('revokes one device with password and token, then requires a fresh token', async () => {
    window.matchMedia = matchMediaMock(false);
    const props = setup({
      onRevoke: vi.fn(async () => ({ status: 'blocked', code: 'device_limit', error: '' })),
    });
    const mountsBefore = turnstileState.mounts;
    enterPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Verify human' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(props.onRevoke).toHaveBeenCalledTimes(1));
    expect(props.onRevoke).toHaveBeenCalledWith('h1', syntheticPassword('a'), expect.stringMatching(/^token-/));
    // Widget remounted so the spent token cannot be resubmitted.
    await waitFor(() => expect(turnstileState.mounts).toBeGreaterThan(mountsBefore));
    enterPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText(/Complete the verification below/)).toBeTruthy();
    expect(props.onRevoke).toHaveBeenCalledTimes(1);
  });

  it('surfaces a blocked target-not-found result instead of failing silently', async () => {
    window.matchMedia = matchMediaMock(false);
    const props = setup({
      onRevoke: vi.fn(async () => ({
        status: 'blocked',
        code: 'target_not_found',
        error: 'That device is no longer signed in.',
      })),
    });
    enterPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Verify human' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByText('That device is no longer signed in.')).toBeTruthy();
    expect(props.onRevoke).toHaveBeenCalledTimes(1);
  });

  it('revokes all other devices and resets the token after a failure', async () => {
    window.matchMedia = matchMediaMock(false);
    const props = setup({
      onRevokeOthers: vi.fn(async () => {
        throw new Error('Complete the verification below and try again.');
      }),
    });
    enterPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Verify human' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out all other devices' }));
    expect(await screen.findByText(/Complete the verification below/)).toBeTruthy();
    expect(props.onRevokeOthers).toHaveBeenCalledTimes(1);
    // Retry without re-verifying is blocked client-side.
    enterPassword();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out all other devices' }));
    await waitFor(() => expect(props.onRevokeOthers).toHaveBeenCalledTimes(1));
  });
});
