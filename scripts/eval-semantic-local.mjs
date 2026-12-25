#!/usr/bin/env node
// Local semantic-retrieval simulation. This is NOT the production
// authenticated pgvector path and NOT a Gemini measurement: no user
// token or document IDs were available, and no local Postgres/pgvector
// was present. It embeds chunks with a deterministic hashing
// bag-of-words vector and ranks by cosine similarity, mirroring the
// shape of match_document_chunks (top-k with a similarity threshold),
// so recall/citation/grounding behaviour can be regression-tested
// offline. Production numbers still require scripts/eval-live.mjs
// with a real token against indexed documents.
import { readFileSync, writeFileSync } from 'node:fs';
import { chunkText } from '../shared/rag.mjs';
import { percentile } from '../shared/evalMetrics.mjs';

const DIM = 256;
const THRESHOLD = 0.25;
const STOP = new Set('the a an and or of to in is are was were what how much many does do did when where which who whom can could should would i you he she it we they my your his her its our their me him them us this that these those for with on at by from as be been being have has had not no yes if then than so such into about over under per each any all'.split(' '));

export function embed(text) {
  const vector = new Float64Array(DIM);
  for (const token of text.toLowerCase().match(/[a-z0-9]+/g) || []) {
    if (STOP.has(token)) continue;
    let hash = 2166136261;
    for (const ch of token) hash = Math.imul(hash ^ ch.charCodeAt(0), 16777619);
    vector[Math.abs(hash) % DIM] += 1;
  }
  const norm = Math.hypot(...vector) || 1;
  return vector.map((v) => v / norm);
}

export function cosine(a, b) {
  let sum = 0;
  for (let i = 0; i < DIM; i += 1) sum += a[i] * b[i];
  return sum;
}

export function runEval(corpus) {
  const chunks = corpus.documents.flatMap((doc) =>
    chunkText(doc.extracted_info, { maxChars: 220, overlap: 40 }).map(({ content }) => ({
      documentId: doc.id,
      content,
      vector: embed(content),
    }))
  );
  const rows = corpus.cases.map((testCase) => {
    const started = performance.now();
    const query = embed(testCase.question);
    const ranked = chunks
      .map((chunk) => ({ ...chunk, similarity: cosine(query, chunk.vector) }))
      .filter((chunk) => chunk.similarity >= THRESHOLD)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, 5);
    const ttftMs = performance.now() - started;
    // Grounding: labelled span present in the cited top-3 set.
    // Citation validity: the top citation itself carries the span.
    const fullMs = performance.now() - started;
    if (!testCase.expectDocument) {
      const hit = ranked.length === 0;
      return { question: testCase.question, kind: 'unanswerable', hit, citationValid: hit, grounded: hit, ttftMs, fullMs };
    }
    const rank = ranked.findIndex(
      (chunk) => chunk.documentId === testCase.expectDocument && chunk.content.includes(testCase.expectContains)
    );
    const cited = ranked[0];
    return {
      question: testCase.question,
      kind: testCase.injection ? 'prompt-injection' : 'answerable',
      hitAt3: rank !== -1 && rank < 3,
      hitAt5: rank !== -1,
      rank: rank === -1 ? null : rank + 1,
      citationValid: Boolean(cited) && cited.documentId === testCase.expectDocument && cited.content.includes(testCase.expectContains),
      grounded: ranked.slice(0, 3).some((chunk) => chunk.content.includes(testCase.expectContains)),
      ttftMs,
      fullMs,
    };
  });
  const answerable = rows.filter((r) => r.kind !== 'unanswerable');
  const unanswerable = rows.filter((r) => r.kind === 'unanswerable');
  const lat = (key) => rows.map((r) => r[key]).sort((a, b) => a - b);
  return {
    label: 'local deterministic embedding simulation; not production pgvector, not Gemini',
    date: new Date().toISOString().slice(0, 10),
    model: 'hashing bag-of-words, 256 dims, cosine, threshold 0.25 (simulation only)',
    corpus: { documents: corpus.documents.length, chunks: chunks.length, cases: rows.length },
    recallAt3: answerable.filter((r) => r.hitAt3).length / answerable.length,
    recallAt5: answerable.filter((r) => r.hitAt5).length / answerable.length,
    citationValidity: answerable.filter((r) => r.citationValid).length / answerable.length,
    grounding: answerable.filter((r) => r.grounded).length / answerable.length,
    unanswerableCorrect: `${unanswerable.filter((r) => r.hit).length}/${unanswerable.length}`,
    injectionCases: rows.filter((r) => r.kind === 'prompt-injection').length,
    ttftP50Ms: percentile(lat('ttftMs'), 50),
    ttftP95Ms: percentile(lat('ttftMs'), 95),
    fullP50Ms: percentile(lat('fullMs'), 50),
    fullP95Ms: percentile(lat('fullMs'), 95),
    rows,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const corpus = JSON.parse(readFileSync(new URL('../eval/semantic-cases.json', import.meta.url), 'utf8'));
  const report = runEval(corpus);
  console.log(JSON.stringify({ ...report, rows: undefined }, null, 2));
  if (process.argv.includes('--write')) {
    writeFileSync(new URL('../docs/eval-semantic-local-results.json', import.meta.url), `${JSON.stringify(report, null, 2)}\n`);
  }
}
