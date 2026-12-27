import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { retrieveLocally } from '../shared/rag.mjs';
import { evaluateCases } from '../shared/evalMetrics.mjs';
import { buildDemoAnswer, SAMPLE_DOCUMENT } from '../src/data/sampleDocument.ts';
import { withCitations } from '../shared/rag.mjs';

const { documents, cases } = JSON.parse(
  readFileSync(new URL('../eval/cases.json', import.meta.url), 'utf8')
);

describe('RAG evaluation harness', () => {
  it('meets the recall bar on the bundled sample cases', () => {
    const report = evaluateCases(
      cases,
      (q: string) => retrieveLocally(q, documents, 3),
      3
    );
    expect(report.recallAtK).toBeGreaterThanOrEqual(0.8);
    expect(report.mrr).toBeGreaterThan(0.5);
  });

  it('production corpus and cases agree, and lexical retrieval finds every answerable fact', () => {
    const productionCases = JSON.parse(
      readFileSync(new URL('../eval/production-cases.json', import.meta.url), 'utf8')
    );
    const corpus = Object.fromEntries(
      ['lease', 'policy', 'handbook'].map((label) => [
        label,
        readFileSync(
          new URL(`../eval/production-corpus/${label}.txt`, import.meta.url),
          'utf8'
        ),
      ])
    );
    const documents = Object.entries(corpus).map(([label, text]) => ({
      id: label,
      file_name: `${label}.txt`,
      extracted_info: text,
    }));
    expect(productionCases).toHaveLength(24);
    for (const testCase of productionCases) {
      if (testCase.kind === 'answerable') {
        // Guards against running the eval with a mismatched case set:
        // every expected fact must exist in its labelled document.
        expect(corpus[testCase.expectedDocument]).toContain(testCase.expect);
        const found = retrieveLocally(
          testCase.question,
          documents.filter((d) => d.id === testCase.expectedDocument)
        );
        expect(found.length, testCase.id).toBeGreaterThan(0);
        expect(found[0].content).toContain(testCase.expect);
      } else {
        expect(retrieveLocally(testCase.question, documents)).toEqual([]);
      }
    }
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
