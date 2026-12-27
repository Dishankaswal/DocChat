import { describe, expect, it } from 'vitest';
import {
  isMissingCitationsColumn,
  messageToRow,
  rowToMessage,
  sanitizeCitations,
} from '../src/utils/citationPersistence.ts';

describe('citation persistence', () => {
  it('round-trips citations through a saved message row', () => {
    const msg: import('../src/types/domain.ts').ChatMessage = {
      role: 'assistant',
      content: 'Rent is due on the 1st [1].',
      citations: [
        { citation: 1, documentId: 'd1', fileName: 'lease.pdf', chunkIndex: 2, content: 'Rent due 1st', similarity: 0.91 },
      ],
    };
    expect(rowToMessage(messageToRow('chat1', msg))).toEqual(msg);
  });

  it('caps count, content length and clamps similarity', () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      citation: i + 1, fileName: 'a.txt', chunkIndex: i,
      content: 'x'.repeat(5000), similarity: 5,
    }));
    const out = sanitizeCitations(many);
    expect(out).toHaveLength(8);
    expect(out[0].content).toHaveLength(2000);
    expect(out[0].similarity).toBe(1);
  });

  it('drops junk and never stores citations on user messages', () => {
    expect(sanitizeCitations([null, {}, { content: '  ' }])).toEqual([]);
    expect(messageToRow('c', { role: 'user', content: 'hi', citations: [{ citation: 1, documentId: 'd', fileName: 'x.txt', chunkIndex: 0, content: 'x', similarity: 1 }] }).citations).toEqual([]);
  });

  it('detects the pre-migration missing-column error', () => {
    expect(isMissingCitationsColumn({ message: "Could not find the 'citations' column in the schema cache" })).toBe(true);
    expect(isMissingCitationsColumn({ message: 'permission denied' })).toBe(false);
  });
});
