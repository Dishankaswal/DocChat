// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import SettingsPage from '../src/components/chat/SettingsPage.tsx';
import { createAuthRepository } from '../src/data/authRepository.ts';
import { validateAvatarFile, ownAvatarPath } from '../src/utils/avatar.ts';
import { fakeSupabaseClient } from './helpers/fakeClient.ts';
import { matchMediaMock, must } from './helpers/dom.ts';

vi.mock('../src/supabaseClient.ts', () => ({
  default: { auth: {}, from: vi.fn(), rpc: vi.fn() },
}));
vi.mock('../src/utils/sessionLimit.ts', () => ({
  getCachedSessions: () => null,
  prefetchSessions: (client: { list: () => unknown }) => client.list(),
  invalidateSessionsCache: () => {},
  createSessionLimit: () => ({
    register: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    heartbeat: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    list: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    release: async () => ({ status: 'released', sessions: [], maxSessions: 2 }),
    revoke: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
    revokeOthers: async () => ({ status: 'active', sessions: [], maxSessions: 2 }),
  }),
  decodeOwnSessionId: () => 'test-session',
  startSessionHeartbeat: () => () => {},
}));

const USER_ID = '11111111-1111-4111-8111-111111111111';
const AVATAR_PATH = `${USER_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png`;

let imageLoads = true;

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = matchMediaMock(false);
  imageLoads = true;
  URL.createObjectURL = vi.fn(() => 'blob:preview');
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal('Image', class {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 200;
    naturalHeight = 200;
    set src(_value: string) {
      queueMicrotask(() => (imageLoads ? this.onload?.() : this.onerror?.()));
    }
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext')
    .mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockReturnValue('data:image/png;base64,preview');
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function settingsProps(overrides = {}) {
  return {
    userDisplayName: 'Dishank Aswal',
    username: 'dishankaswal',
    userEmail: 'dishank@example.com',
    settingsTab: 'account',
    onSignOut: vi.fn(),
    onAccountDeleted: vi.fn(),
    deleteAccount: vi.fn(),
    updateUsername: vi.fn(async (value: string) => value),
    uploadAvatar: vi.fn(async () => ({
      avatarPath: AVATAR_PATH,
      avatarUrl: 'https://example.supabase.co/signed',
    })),
    removeAvatar: vi.fn(async () => ({ avatarPath: null, avatarUrl: null })),
    onAvatarChange: vi.fn(),
    ...overrides,
  };
}

function fileInput(container: HTMLElement): HTMLInputElement {
  return must(container.querySelector<HTMLInputElement>('input[type="file"]'));
}

function chooseFile(container: HTMLElement, file: File) {
  fireEvent.change(fileInput(container), { target: { files: [file] } });
}

const pngFile = () => new File([new Uint8Array([0x89, 0x50])], 'me.png', {
  type: 'image/png',
});

describe('profile photo controls', () => {
  it('shows initials, upload actions and the format helper by default', () => {
    const { container } = render(<SettingsPage {...settingsProps()} />);
    expect(must(container.querySelector('.settings-avatar')).textContent).toBe('DA');
    expect(screen.getByRole('button', { name: 'Upload photo' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Upload profile photo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.getByText('JPEG, PNG or WebP · Maximum 2 MB')).toBeTruthy();
    expect(fileInput(container).accept).toBe('image/jpeg,image/png,image/webp');
    const status = must(container.querySelector('.settings-avatar-status'));
    expect(status.getAttribute('aria-live')).toBe('polite');
  });

  it('previews, saves and syncs the new photo', async () => {
    const props = settingsProps();
    const { container } = render(<SettingsPage {...props} />);
    const uploadButton = screen.getByRole('button', { name: 'Upload photo' });
    uploadButton.focus();
    chooseFile(container, pngFile());
    const dialog = await screen.findByRole('dialog', { name: 'Preview profile photo' });
    expect(must(dialog.querySelector('.settings-avatar-preview')).getAttribute('src'))
      .toBe('data:image/png;base64,preview');
    fireEvent.click(screen.getByRole('button', { name: 'Save photo' }));
    await waitFor(() => expect(props.uploadAvatar).toHaveBeenCalledOnce());
    expect(props.onAvatarChange).toHaveBeenCalledWith({
      avatarPath: AVATAR_PATH,
      avatarUrl: 'https://example.supabase.co/signed',
    });
    await screen.findByText('Profile photo updated.');
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(uploadButton));
  });

  it('cancel and Escape close the preview without uploading', async () => {
    const props = settingsProps();
    const { container } = render(<SettingsPage {...props} />);
    chooseFile(container, pngFile());
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    chooseFile(container, pngFile());
    const dialog = await screen.findByRole('dialog');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.uploadAvatar).not.toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });

  it('rejects wrong types, oversize and undecodable files inline', async () => {
    const props = settingsProps();
    const { container } = render(<SettingsPage {...props} />);
    chooseFile(container, new File(['<svg/>'], 'me.svg', { type: 'image/svg+xml' }));
    expect((await screen.findByRole('alert')).textContent)
      .toContain('JPEG, PNG or WebP');
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'big.png', {
      type: 'image/png',
    });
    chooseFile(container, big);
    expect((await screen.findByRole('alert')).textContent).toContain('2 MB');
    imageLoads = false;
    chooseFile(container, pngFile());
    expect((await screen.findByRole('alert')).textContent)
      .toContain('could not be opened');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(props.uploadAvatar).not.toHaveBeenCalled();
  });

  it('keeps the preview open with the server error when saving fails', async () => {
    const props = settingsProps({
      uploadAvatar: vi.fn(async () => {
        throw new Error('Profile photo storage is not available yet. Please try again later.');
      }),
    });
    const { container } = render(<SettingsPage {...props} />);
    chooseFile(container, pngFile());
    await screen.findByRole('dialog');
    fireEvent.click(screen.getByRole('button', { name: 'Save photo' }));
    expect((await screen.findByRole('alert')).textContent)
      .toContain('not available yet');
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(props.onAvatarChange).not.toHaveBeenCalled();
  });

  it('removes only a custom photo and returns focus to the upload control', async () => {
    const props = settingsProps({
      avatarUrl: 'https://example.supabase.co/signed',
      hasCustomAvatar: true,
    });
    const { container } = render(<SettingsPage {...props} />);
    expect(must(container.querySelector('img.settings-avatar')).getAttribute('src'))
      .toBe('https://example.supabase.co/signed');
    expect(screen.getByRole('button', { name: 'Change photo' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(props.removeAvatar).toHaveBeenCalledOnce());
    expect(props.onAvatarChange).toHaveBeenCalledWith({
      avatarPath: null, avatarUrl: null,
    });
    await screen.findByText('Profile photo removed.');
    await waitFor(() => expect(document.activeElement)
      .toBe(screen.getByRole('button', { name: 'Change photo' })));
  });

  it('offers no Remove for an OAuth-only picture', () => {
    render(<SettingsPage {...settingsProps({
      avatarUrl: 'https://example.com/oauth.png',
      hasCustomAvatar: false,
    })} />);
    expect(screen.getByRole('button', { name: 'Change photo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  });

  it('matches the reference dimensions in both themes via tokens', () => {
    const css = readFileSync('src/styles/settings.css', 'utf8');
    expect(css).toContain('width: 66px;\n  height: 66px;');
    expect(css).toContain('width: 26px;\n  height: 26px;');
    expect(css).toContain('width: 128px;\n  height: 128px;');
    expect(css).toContain('background: var(--primary);');
    expect(css).toContain('color: var(--destructive);');
    expect(css).toContain('margin: 12px 0 0 86px;');
  });
});

describe('avatar repository', () => {
  const session = { access_token: 'token-1' };

  it('validates before sending and posts the raw file with auth', async () => {
    const fetchImpl = vi.fn(async () => Response.json({
      avatarPath: AVATAR_PATH,
      avatarUrl: 'https://example.supabase.co/signed',
    }));
    const repo = createAuthRepository(fakeSupabaseClient({
      auth: {
        getSession: async () => ({ data: { session } }),
        refreshSession: async () => ({ data: { session }, error: null }),
      },
    }), 'https://example.test');
    await expect(repo.uploadAvatar(pngFile(), fetchImpl))
      .resolves.toEqual({
        avatarPath: AVATAR_PATH,
        avatarUrl: 'https://example.supabase.co/signed',
      });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      'Content-Type': 'image/png',
      Authorization: 'Bearer token-1',
    });
    await expect(repo.uploadAvatar(
      new File(['x'], 'x.gif', { type: 'image/gif' }), fetchImpl
    )).rejects.toThrow('JPEG, PNG or WebP');
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it('refreshes once after a 401 and surfaces server errors', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: 'Unauthorized' }, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ removed: true }));
    const refreshSession = vi.fn(async () => ({
      data: { session: { access_token: 'token-2' } }, error: null,
    }));
    const repo = createAuthRepository(fakeSupabaseClient({
      auth: {
        getSession: async () => ({ data: { session } }),
        refreshSession,
      },
    }), 'https://example.test');
    await expect(repo.removeAvatar(fetchImpl))
      .resolves.toEqual({ avatarPath: null, avatarUrl: null });
    expect(refreshSession).toHaveBeenCalledOnce();
    const [, init] = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
    expect(init.method).toBe('DELETE');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer token-2' });

    const failing = vi.fn(async () => Response.json(
      { error: 'That file is not a valid JPEG, PNG or WebP image.' },
      { status: 400 }
    ));
    await expect(repo.uploadAvatar(pngFile(), failing))
      .rejects.toThrow('not a valid');
  });

  it('signs only own-folder avatar paths', async () => {
    const createSignedUrl = vi.fn(async () => ({
      data: { signedUrl: 'https://example.supabase.co/signed' }, error: null,
    }));
    const repo = createAuthRepository(fakeSupabaseClient({
      auth: {},
      storage: { from: () => ({ createSignedUrl }) },
    }), 'https://example.test');
    await expect(repo.avatarSignedUrl(AVATAR_PATH, USER_ID))
      .resolves.toBe('https://example.supabase.co/signed');
    expect(createSignedUrl).toHaveBeenCalledWith(AVATAR_PATH, 3600);
    await expect(repo.avatarSignedUrl(
      '22222222-2222-4222-8222-222222222222/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png',
      USER_ID
    )).resolves.toBeNull();
    await expect(repo.avatarSignedUrl('../../etc/passwd', USER_ID))
      .resolves.toBeNull();
    expect(createSignedUrl).toHaveBeenCalledOnce();
  });

  it('client validation mirrors the server limits', () => {
    expect(validateAvatarFile(pngFile())).toBe('');
    expect(validateAvatarFile(new File([], 'e.png', { type: 'image/png' })))
      .toContain('JPEG');
    expect(ownAvatarPath(AVATAR_PATH, USER_ID)).toBe(AVATAR_PATH);
    expect(ownAvatarPath(AVATAR_PATH, 'someone-else')).toBeNull();
  });
});
