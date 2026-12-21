import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { retrieveLocally } from '../shared/rag.mjs';
import { evaluateCases } from '../shared/evalMetrics.mjs';
import { buildDemoAnswer, SAMPLE_DOCUMENT } from '../src/data/sampleDocument.js';
import { withCitations } from '../shared/rag.mjs';

const { documents, cases } = JSON.parse(
  readFileSync(new URL('../eval/cases.json', import.meta.url), 'utf8')
);

describe('RAG evaluation harness', () => {
  it('meets the recall bar on the bundled sample cases', () => {
    const report = evaluateCases(
      cases,
      (q) => retrieveLocally(q, documents, 3),
      3
    );
    expect(report.recallAtK).toBeGreaterThanOrEqual(0.8);
    expect(report.mrr).toBeGreaterThan(0.5);
  });

  it('demo local fallback answers cite the sample document', () => {
    const cited = withCitations(
      retrieveLocally('How much is the rent?', [SAMPLE_DOCUMENT], 3)
    );
    const answer = buildDemoAnswer(cited, 'How much is the rent?');
    expect(answer).toContain('650');
    expect(answer).toMatch(/\[1\]/);
    expect(buildDemoAnswer([])).toContain('does not mention');
  });
});
