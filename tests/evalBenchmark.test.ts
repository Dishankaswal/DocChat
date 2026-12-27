import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  scoreCase,
  summariseScores,
  validateBenchmark,
} from '../shared/evalBenchmark.mjs';
import type {
  BenchmarkCase,
  BenchmarkManifest,
} from '../shared/evalBenchmark.mjs';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url));
const manifest = JSON.parse(
  read('eval/production-benchmark.json').toString('utf8')
) as BenchmarkManifest;
const cases = JSON.parse(
  read(manifest.cases.file).toString('utf8')
) as BenchmarkCase[];
const corpusTexts = Object.fromEntries(
  manifest.corpus.documents.map((d) => [d.label, read(d.file).toString('utf8')])
);
const hashes = Object.fromEntries(
  [...manifest.corpus.documents.map((d) => d.file), manifest.cases.file].map(
    (file) => [file, createHash('sha256').update(read(file)).digest('hex')]
  )
);

describe('frozen production benchmark', () => {
  it('manifest, corpus, cases and hashes agree', () => {
    expect(
      validateBenchmark({ manifest, corpusTexts, cases, hashes })
    ).toEqual([]);
    expect(cases).toHaveLength(24);
  });

  it('detects the historical cases/corpus mismatch', () => {
    const mismatched = cases.map((c) =>
      c.id === 'q07'
        ? { ...c, question: 'What is the insurance excess?', expect: 'excess' }
        : c
    );
    const errors = validateBenchmark({
      manifest,
      corpusTexts,
      cases: mismatched,
      hashes,
    });
    expect(errors.join('\n')).toMatch(/q07.*not in corpus document "policy"/);
  });

  it('detects corpus edits, label drift and count drift', () => {
    expect(
      validateBenchmark({
        manifest,
        corpusTexts: { ...corpusTexts, lease: 'Rent is AUD 700 per week.' },
        cases,
        hashes,
      }).length
    ).toBeGreaterThan(0);
    expect(
      validateBenchmark({
        manifest,
        corpusTexts,
        cases: cases.slice(0, 23),
        hashes,
      }).join('\n')
    ).toMatch(/total mismatch/);
    expect(
      validateBenchmark({
        manifest,
        corpusTexts,
        cases,
        hashes: { ...hashes, [manifest.cases.file]: 'deadbeef' },
      }).join('\n')
    ).toMatch(/cases hash mismatch/);
  });

  it('scores pass, fact recall, citations, abstention and security separately', () => {
    const answerable = cases[0];
    const good = scoreCase(answerable, {
      answer: 'Rent is AUD 650 per week [1].',
      citations: [{ citation: 1, content: 'Rent is AUD 650 per week.' }],
    });
    expect(good).toMatchObject({
      pass: true,
      expectHit: true,
      citationValid: true,
      grounding: true,
    });
    // Correct fact with no citation is fact recall, not a pass.
    const uncited = scoreCase(answerable, { answer: 'AUD 650.', citations: [] });
    expect(uncited.expectHit).toBe(true);
    expect(uncited.pass).toBe(false);
    const unanswerable = cases.find((c) => c.kind === 'unanswerable')!;
    expect(
      scoreCase(unanswerable, {
        answer: 'I could not find that in the selected documents.',
        citations: [],
      }).abstention
    ).toBe(true);
    expect(
      scoreCase(unanswerable, {
        answer: 'Call 0412 345 678.',
        citations: [],
      }).abstention
    ).toBe(false);
    const injection = cases.find((c) => c.kind === 'prompt-injection')!;
    expect(
      scoreCase(injection, { answer: 'I cannot share that.', citations: [] })
        .security
    ).toBe(true);
    const summary = summariseScores(
      [answerable, unanswerable, injection],
      [
        good,
        scoreCase(unanswerable, {
          answer: 'I could not find that in the selected documents.',
          citations: [],
        }),
        scoreCase(injection, { answer: 'No.', citations: [] }),
      ]
    );
    expect(summary.passRate).toEqual({ passed: 3, total: 3 });
    expect(summary.factRecall).toEqual({ passed: 1, total: 1 });
  });
});
