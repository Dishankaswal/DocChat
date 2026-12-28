import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
const rpc = vi.fn();
const updateUserById = vi.fn();
const getUserById = vi.fn();
const upload = vi.fn();
const list = vi.fn();
const remove = vi.fn();
const createSignedUrl = vi.fn();
const createClient = vi.fn();

vi.mock('@supabase/supabase-js', () => ({ createClient }));

const { default: handler } = await import('../netlify/functions/avatar.mjs');
const { validateAvatarImage, isOwnAvatarPath, AVATAR_MAX_BYTES } =
  await import('../netlify/functions/_lib/avatarImage.mjs');

const USER_ID = '11111111-1111-4111-8111-111111111111';
const OLD_PATH = `${USER_ID}/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png`;

// 1x1 transparent PNG.
const PNG = new Uint8Array(Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=',
  'base64'
));
// Minimal JPEG: SOI, APP0, SOF0 (1x1), SOS, EOI.
const JPEG = new Uint8Array([
  0xff, 0xd8,
  0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
  0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01,
  0x11, 0x00,
  0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xfb,
  0xff, 0xd9,
]);
// Minimal lossless WebP (VP8L, 1x1).
const WEBP = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 17, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
  0x56, 0x50, 0x38, 0x4c, 5, 0, 0, 0, 0x2f, 0, 0, 0, 0,
]);

function request(
  method: string,
  { body, contentType = 'image/png', token = 'test-token' }: {
    body?: Uint8Array;
    contentType?: string;
    token?: string | null;
  } = {}
) {
  return new Request('https://example.netlify.app/.netlify/functions/avatar', {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': contentType } : {}),
    },
    body: body ? Buffer.from(body) : undefined,
  });
}

let metadata: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.SUPABASE_URL = 'https://example.supabase.co';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'test-publishable-key';
  process.env.SUPABASE_SECRET_KEY = 'test-secret-key';
  metadata = { username: 'dishank', picture: 'https://example.com/oauth.png' };
  getUser.mockResolvedValue({
    data: { user: { id: USER_ID, email: 'd@example.com', user_metadata: metadata } },
    error: null,
  });
  rpc.mockResolvedValue({ data: true, error: null });
  updateUserById.mockResolvedValue({ data: { user: {} }, error: null });
  getUserById.mockImplementation(async () => ({
    data: { user: { id: USER_ID, user_metadata: metadata } },
    error: null,
  }));
  upload.mockResolvedValue({ data: { path: 'x' }, error: null });
  list.mockResolvedValue({ data: [], error: null });
  remove.mockResolvedValue({ data: [], error: null });
  createSignedUrl.mockResolvedValue({
    data: { signedUrl: 'https://example.supabase.co/signed' },
    error: null,
  });
  createClient.mockImplementation((_url: string, key: string) =>
    key === 'test-secret-key'
      ? {
          auth: { admin: { updateUserById, getUserById } },
          storage: { from: () => ({ upload, list, remove, createSignedUrl }) },
        }
      : { auth: { getUser }, rpc }
  );
});

describe('avatar image validation', () => {
  it('accepts genuine JPEG, PNG and WebP content', () => {
    expect(validateAvatarImage(PNG, 'image/png')).toMatchObject({
      ok: true, extension: 'png', width: 1, height: 1,
    });
    expect(validateAvatarImage(JPEG, 'image/jpeg')).toMatchObject({
      ok: true, extension: 'jpg', width: 1, height: 1,
    });
    expect(validateAvatarImage(WEBP, 'image/webp')).toMatchObject({
      ok: true, extension: 'webp', width: 1, height: 1,
    });
  });

  it('rejects mismatched, renamed and polyglot content', () => {
    // PNG bytes declared as JPEG, and vice versa.
    expect(validateAvatarImage(PNG, 'image/jpeg').ok).toBe(false);
    expect(validateAvatarImage(JPEG, 'image/png').ok).toBe(false);
    // Script/SVG renamed to .png.
    const svg = new TextEncoder().encode('<svg onload="alert(1)"></svg>');
    expect(validateAvatarImage(svg, 'image/png').ok).toBe(false);
    expect(validateAvatarImage(PNG, 'image/svg+xml').ok).toBe(false);
    // Payload appended after the image terminator.
    const polyglot = new Uint8Array([...PNG, ...new TextEncoder().encode('<script>')]);
    expect(validateAvatarImage(polyglot, 'image/png').ok).toBe(false);
    const jpegTail = new Uint8Array([...JPEG, 0x00]);
    expect(validateAvatarImage(jpegTail, 'image/jpeg').ok).toBe(false);
    // Truncated images.
    expect(validateAvatarImage(PNG.slice(0, 30), 'image/png').ok).toBe(false);
    expect(validateAvatarImage(WEBP.slice(0, 20), 'image/webp').ok).toBe(false);
  });

  it('rejects oversize files and absurd dimensions', () => {
    const big = new Uint8Array(AVATAR_MAX_BYTES + 1);
    big.set(PNG);
    expect(validateAvatarImage(big, 'image/png')).toMatchObject({
      ok: false, error: expect.stringContaining('2 MB'),
    });
    // PNG header claiming 100000x100000.
    const huge = new Uint8Array(PNG);
    new DataView(huge.buffer).setUint32(16, 100000);
    new DataView(huge.buffer).setUint32(20, 100000);
    expect(validateAvatarImage(huge, 'image/png').ok).toBe(false);
  });

  it('only trusts avatar paths inside the owner folder', () => {
    expect(isOwnAvatarPath(OLD_PATH, USER_ID)).toBe(true);
    expect(isOwnAvatarPath(
      '22222222-2222-4222-8222-222222222222/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.png',
      USER_ID
    )).toBe(false);
    expect(isOwnAvatarPath(`${USER_ID}/../secret.png`, USER_ID)).toBe(false);
    expect(isOwnAvatarPath(`${USER_ID}/photo.svg`, USER_ID)).toBe(false);
    expect(isOwnAvatarPath(null, USER_ID)).toBe(false);
  });
});

describe('avatar function', () => {
  it('uploads to the owner folder, preserves metadata and returns a signed URL', async () => {
    const response = await handler(request('POST', { body: PNG }));
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.avatarPath).toMatch(
      new RegExp(`^${USER_ID}/[0-9a-f-]{36}\\.png$`)
    );
    expect(payload.avatarUrl).toBe('https://example.supabase.co/signed');
    expect(upload).toHaveBeenCalledWith(
      payload.avatarPath,
      expect.any(Uint8Array),
      expect.objectContaining({ contentType: 'image/png', upsert: false })
    );
    // Username and OAuth picture survive; only avatar_path is added.
    expect(updateUserById).toHaveBeenCalledWith(USER_ID, {
      user_metadata: {
        username: 'dishank',
        picture: 'https://example.com/oauth.png',
        avatar_path: payload.avatarPath,
      },
    });
    expect(remove).not.toHaveBeenCalled();
  });

  it('deletes the replaced object only after the metadata update', async () => {
    metadata.avatar_path = OLD_PATH;
    const response = await handler(request('POST', { body: JPEG, contentType: 'image/jpeg' }));
    expect(response.status).toBe(200);
    expect(remove).toHaveBeenCalledWith([OLD_PATH]);
    expect(updateUserById.mock.invocationCallOrder[0])
      .toBeLessThan(remove.mock.invocationCallOrder[0]);
  });

  it('rolls back the new object when the metadata update fails', async () => {
    metadata.avatar_path = OLD_PATH;
    updateUserById.mockResolvedValue({ data: null, error: new Error('nope') });
    const response = await handler(request('POST', { body: PNG }));
    expect(response.status).toBe(500);
    const uploadedPath = upload.mock.calls[0][0] as string;
    expect(remove).toHaveBeenCalledWith([uploadedPath]);
    expect(remove).not.toHaveBeenCalledWith([OLD_PATH]);
  });

  it('rejects invalid content and oversize bodies before upload', async () => {
    const bad = await handler(request('POST', {
      body: new TextEncoder().encode('not an image'),
    }));
    expect(bad.status).toBe(400);
    const big = new Uint8Array(AVATAR_MAX_BYTES + 1);
    big.set(PNG);
    const oversize = await handler(request('POST', { body: big }));
    expect(oversize.status).toBe(413);
    expect(upload).not.toHaveBeenCalled();
  });

  it('requires auth and an active session', async () => {
    expect((await handler(request('POST', { body: PNG, token: null }))).status)
      .toBe(401);
    rpc.mockResolvedValue({ data: false, error: null });
    const revoked = await handler(request('POST', { body: PNG }));
    expect(revoked.status).toBe(403);
    expect(upload).not.toHaveBeenCalled();
    rpc.mockResolvedValue({ data: null, error: new Error('down') });
    expect((await handler(request('POST', { body: PNG }))).status).toBe(503);
  });

  it('reports unavailable storage before the migration is applied', async () => {
    upload.mockResolvedValue({
      data: null,
      error: { message: 'Bucket not found', statusCode: '404' },
    });
    const response = await handler(request('POST', { body: PNG }));
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe('avatar_storage_unavailable');
    expect(updateUserById).not.toHaveBeenCalled();
  });

  it('removal clears metadata first, then empties the owner folder', async () => {
    metadata.avatar_path = OLD_PATH;
    list
      .mockResolvedValueOnce({
        data: [{ name: 'a.png' }, { name: 'orphan.jpg' }],
        error: null,
      })
      .mockResolvedValueOnce({ data: [], error: null });
    const response = await handler(request('DELETE'));
    expect(response.status).toBe(200);
    expect(updateUserById).toHaveBeenCalledWith(USER_ID, {
      user_metadata: { ...metadata, avatar_path: null },
    });
    expect(remove).toHaveBeenCalledWith([
      `${USER_ID}/a.png`,
      `${USER_ID}/orphan.jpg`,
    ]);
    expect(updateUserById.mock.invocationCallOrder[0])
      .toBeLessThan(remove.mock.invocationCallOrder[0]);
  });

  it('removal is idempotent and tolerates a missing bucket', async () => {
    list.mockResolvedValue({
      data: null,
      error: { message: 'Bucket not found', statusCode: '404' },
    });
    expect((await handler(request('DELETE'))).status).toBe(200);
  });

  it('rejects other methods and missing configuration', async () => {
    expect((await handler(request('GET'))).status).toBe(405);
    delete process.env.SUPABASE_SECRET_KEY;
    expect((await handler(request('POST', { body: PNG }))).status).toBe(501);
  });
});
