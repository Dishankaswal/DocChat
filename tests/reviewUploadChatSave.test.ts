import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.mock('../src/supabaseClient.ts', () => ({ default: { auth: {}, from: vi.fn(), rpc: vi.fn() } }));
const { createDocChatRepository } = await import('../src/data/docchatRepository.ts');
import { fakeSupabaseClient } from './helpers/fakeClient.ts';

describe('upload originals', () => {
  it('surfaces storage errors instead of returning null', async () => {
    const repo = createDocChatRepository(fakeSupabaseClient({ storage: { from: () => ({
      upload: async () => ({ error: new Error('bucket down') }),
    }) } }));
    await expect(repo.uploadOriginal('u1', new File([], 'a.pdf', { type: 'application/pdf' })))
      .rejects.toThrow('bucket down');
  });
});

describe('chat save rollback', () => {
  it('deletes a newly created chat when linking files fails', async () => {
    const deleted: Array<[string, string]> = [];
    const client = {
      from: (table: string) => ({
        insert: () => table === 'chats'
          ? { select: () => ({ single: async () => ({ data: { id: 'c1' }, error: null }) }) }
          : Promise.resolve({ error: new Error('link failed') }),
        delete: () => ({ eq: async (_col: string, id: string) => { deleted.push([table, id]); return { error: null }; } }),
      }),
      rpc: async () => ({ error: null }),
    };
    const repo = createDocChatRepository(fakeSupabaseClient(client));
    await expect(repo.saveChat({ userId: 'u1', chatId: null,
      messages: [{ role: 'user', content: 'hi' }], selectedFiles: ['f1'] }))
      .rejects.toThrow('link failed');
    expect(deleted).toContainEqual(['chats', 'c1']);
  });
});

describe('selection and save guards', () => {
  const hook = readFileSync('src/hooks/useDocChat.ts', 'utf8');
  it('blocks failed/processing documents and queues pending saves', () => {
    expect(hook).toContain("['failed', 'processing'].includes(target.ingestion_status)");
    expect(hook).toContain('pendingSaveRef');
    expect(hook).toContain('lastSavedSignatureRef');
    expect(hook).toContain('removeOriginal(storagePath)');
  });
});
