import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runEval } from '../scripts/eval-semantic-local.mjs';

describe('local semantic eval simulation', () => {
  it('covers at least 3 documents and 20 labelled cases including injection', () => {
    const corpus = JSON.parse(readFileSync('eval/semantic-cases.json', 'utf8'));
    expect(corpus.documents.length).toBeGreaterThanOrEqual(3);
    expect(corpus.cases.length).toBeGreaterThanOrEqual(20);
    const report = runEval(corpus);
    expect(report.label).toContain('not production pgvector');
    expect(report.injectionCases).toBeGreaterThanOrEqual(1);
    expect(report.recallAt3).toBeGreaterThan(0.5);
    expect(report.citationValidity).toBeGreaterThan(0.5);
  });
});
