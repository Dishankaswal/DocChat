import { describe, expect, it } from 'vitest';
import {
  buildCitedContext,
  chunkText,
  chunkTextWithMeta,
  mergeRetrievalResults,
  sanitizeAnswerCitations,
  cosineSimilarity,
  extractCitationNumbers,
  isValidEmbedding,
  rankChunks,
  retrieveLocally,
  withCitations,
} from '../shared/rag.mjs';

describe('chunkText', () => {
  it('returns no chunks for empty text', () => {
    expect(chunkText('')).toEqual([]);
    expect(chunkText('   \n\n ')).toEqual([]);
    expect(chunkText(null)).toEqual([]);
  });

  it('keeps short documents in a single chunk', () => {
    const chunks = chunkText('DocChat answers questions about documents.');
    expect(chunks).toHaveLength(1);
    expect(chunks[0].index).toBe(0);
    expect(chunks[0].content).toContain('DocChat');
    expect(chunks[0].tokenEstimate).toBeGreaterThan(0);
  });

  it('splits long text into bounded overlapping chunks', () => {
    const paragraph = 'Retrieval quality matters for grounded answers. '.repeat(60);
    const text = `${paragraph}\n\n${paragraph}\n\n${paragraph}`;
    const chunks = chunkText(text, { maxChars: 600, overlap: 80 });
    expect(chunks.length).toBeGreaterThan(3);
    for (const chunk of chunks) {
      expect(chunk.content.length).toBeLessThanOrEqual(600);
    }
    expect(chunks.map((chunk) => chunk.index)).toEqual(
      chunks.map((_, i) => i)
    );
  });

  it('caps the number of chunks per document', () => {
    const text = 'word '.repeat(100_000);
    expect(chunkText(text, { maxChunks: 5 })).toHaveLength(5);
  });

  it('is deterministic for re-indexing', () => {
    const text = 'Alpha beta gamma.\n\nDelta epsilon zeta. '.repeat(40);
    expect(chunkText(text)).toEqual(chunkText(text));
  });
});

describe('rankChunks / retrieveLocally', () => {
  const documents = [
    {
      id: 'doc-1',
      file_name: 'lease.pdf',
      extracted_info:
        'The lease rent is 450 dollars per week. Bond is four weeks rent.',
    },
    {
      id: 'doc-2',
      file_name: 'recipes.txt',
      extracted_info: 'Pasta needs salted boiling water and ten minutes.',
    },
  ];

  it('ranks the relevant document first', () => {
    const results = retrieveLocally('How much is the weekly rent?', documents);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].fileName).toBe('lease.pdf');
    expect(results[0].documentId).toBe('doc-1');
  });

  it('returns nothing when no terms match', () => {
    expect(retrieveLocally('quantum chromodynamics', documents)).toEqual([]);
  });

  it('boosts exact phrase matches', () => {
    const ranked = rankChunks('salted boiling water', [
      { content: 'water water water' },
      { content: 'use salted boiling water for pasta' },
    ]);
    expect(ranked[0].content).toContain('salted boiling water');
  });

  it('respects the result limit', () => {
    const chunks = Array.from({ length: 20 }, (_, i) => ({
      content: `rent payment note ${i}`,
    }));
    expect(rankChunks('rent', chunks, 3)).toHaveLength(3);
  });
});

describe('citations', () => {
  it('numbers sources and builds a grounded context', () => {
    const { cited, context } = buildCitedContext([
      { fileName: 'a.pdf', chunkIndex: 0, content: 'Rent is $450.' },
      { fileName: 'b.pdf', chunkIndex: 2, content: 'Bond is $1,800.' },
    ]);
    expect(cited.map((chunk) => chunk.citation)).toEqual([1, 2]);
    expect(context).toContain('<untrusted_document_sources>');
    expect(context).toContain('<source id="1" file="a.pdf" section="1">');
    expect(context).toContain('<source id="2" file="b.pdf" section="3">');
  });

  it('extracts citation numbers from an answer in order', () => {
    expect(
      extractCitationNumbers('Rent is $450 [1]. Bond [2] equals rent [1].')
    ).toEqual([1, 2]);
    expect(extractCitationNumbers('No citations here.')).toEqual([]);
  });

  it('withCitations does not mutate the input', () => {
    const input = [{ content: 'x' }];
    const output = withCitations(input);
    expect(input[0]).not.toHaveProperty('citation');
    expect(output[0].citation).toBe(1);
  });
});

describe('embeddings helpers', () => {
  it('validates embedding shape', () => {
    expect(isValidEmbedding(new Array(768).fill(0.1))).toBe(true);
    expect(isValidEmbedding([0.1, 0.2])).toBe(false);
    expect(isValidEmbedding(new Array(768).fill(NaN))).toBe(false);
    expect(isValidEmbedding('nope')).toBe(false);
  });

  it('computes cosine similarity', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBeCloseTo(-1);
    expect(cosineSimilarity([1], [1, 2])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });
});

describe('audit Phase A retrieval helpers', () => {
  it('signals truncation instead of silently dropping chunks', () => {
    const text = Array.from({ length: 30 }, (_, i) => `Paragraph ${i} ${'x'.repeat(200)}`).join('\n\n');
    const meta = chunkTextWithMeta(text, { maxChunks: 3 });
    expect(meta.chunks).toHaveLength(3);
    expect(meta.truncated).toBe(true);
    expect(chunkTextWithMeta('short').truncated).toBe(false);
  });

  it('merges semantic and local results without duplicates', () => {
    const merged = mergeRetrievalResults(
      [{ documentId: 'a', chunkIndex: 0 }],
      [{ documentId: 'a', chunkIndex: 0 }, { documentId: 'b', chunkIndex: 1 }]
    );
    expect(merged.map((c) => c.documentId)).toEqual(['a', 'b']);
  });

  it('interleaves hybrid results so lexical matches are not crowded out', () => {
    const semantic = Array.from({ length: 8 }, (_, i) => ({
      documentId: 's', chunkIndex: i,
    }));
    const merged = mergeRetrievalResults(semantic, [
      { documentId: 'policy', chunkIndex: 0 },
    ]);
    expect(merged).toHaveLength(8);
    expect(merged[1]).toMatchObject({ documentId: 'policy', chunkIndex: 0 });
  });

  it('removes citation markers outside the retrieved set', () => {
    expect(sanitizeAnswerCitations('Rent [1]. Fake [9].', [{ citation: 1 }]))
      .toBe('Rent [1]. Fake .');
  });
});
