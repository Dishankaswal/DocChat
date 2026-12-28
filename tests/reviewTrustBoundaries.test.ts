import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const deleteUser = vi.fn(async () => ({ error: null }));
let storageObjects: string[] = [];
let avatarObjects: string[] = [];
let avatarListError: { message: string; statusCode: string } | null = null;
const removedFrom: string[] = [];
let removeError: Error | null = null;
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: { id: 'u1', email: 'a@b.co' } }, error: null }),
      signInWithPassword: async () => ({ data: { user: { id: 'u1' } }, error: null }),
      admin: { deleteUser, signOut: async () => ({ error: null }) },
    },
    storage: { from: (bucket: string) => ({
      list: async () => bucket === 'avatars' && avatarListError
        ? { data: null, error: avatarListError }
        : {
            data: (bucket === 'avatars' ? avatarObjects : storageObjects)
              .splice(0, 1000).map((name) => ({ name })),
            error: null,
          },
      remove: async (paths: string[]) => {
        removedFrom.push(...paths.map((path) => `${bucket}:${path}`));
        return { error: removeError };
      },
    }) },
    rpc: async () => ({ data: true, error: null }),
    from: () => ({ delete: () => ({ eq: async () => ({ error: null }) }) }),
  }),
}));
const handler = (await import('../netlify/functions/delete-account.mjs')).default;
const req = () => new Request('https://x.test/', { method: 'POST',
  headers: { authorization: 'Bearer t', 'content-type': 'application/json' },
  body: JSON.stringify({ confirm: 'DELETE', password: 'pw' }) });

describe('account deletion cleanup', () => {
  it('pages past 1000 storage objects before deleting the user', async () => {
    process.env.SUPABASE_URL = 'https://x.supabase.co';
    process.env.VITE_SUPABASE_KEY = 'pub'; process.env.SUPABASE_SECRET_KEY = 'sec';
    storageObjects = Array.from({ length: 1001 }, (_, i) => `f${i}`);
    avatarObjects = []; avatarListError = null;
    removeError = null; deleteUser.mockClear();
    const res = await handler(req());
    expect(res.status).toBe(200); expect(deleteUser).toHaveBeenCalledOnce();
  });
  it('also removes profile pictures from the avatars bucket', async () => {
    storageObjects = ['doc.txt'];
    avatarObjects = ['photo.png', 'orphan.jpg'];
    avatarListError = null; removeError = null;
    removedFrom.length = 0; deleteUser.mockClear();
    const res = await handler(req());
    expect(res.status).toBe(200);
    expect(removedFrom).toContain('documents:u1/doc.txt');
    expect(removedFrom).toContain('avatars:u1/photo.png');
    expect(removedFrom).toContain('avatars:u1/orphan.jpg');
    expect(deleteUser).toHaveBeenCalledOnce();
  });
  it('still deletes when the avatars bucket migration is not applied yet', async () => {
    storageObjects = [];
    avatarObjects = [];
    avatarListError = { message: 'Bucket not found', statusCode: '404' };
    removeError = null; deleteUser.mockClear();
    const res = await handler(req());
    expect(res.status).toBe(200);
    expect(deleteUser).toHaveBeenCalledOnce();
    avatarListError = null;
  });
  it('returns 500 and keeps the user when storage removal fails', async () => {
    storageObjects = ['f1']; avatarObjects = []; avatarListError = null;
    removeError = new Error('storage down'); deleteUser.mockClear();
    const res = await handler(req());
    expect(res.status).toBe(500); expect(deleteUser).not.toHaveBeenCalled();
  });
});

describe('quota and history trust boundaries', () => {
  const src = readFileSync('netlify/functions/gemini.mjs', 'utf8');
  it('fails closed without an in-memory quota fallback', () => {
    expect(src).not.toContain('fallbackDaily');
    expect(src).toContain('unavailable: true');
    expect(src).toContain("503");
  });
  it('never promotes client assistant history to model turns', () => {
    expect(src).not.toContain("turn.role === 'assistant' ? 'model'");
    expect(src).toContain("filter((turn) => turn.role === 'user')");
  });
});
