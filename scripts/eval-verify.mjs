#!/usr/bin/env node
// Verify the frozen production benchmark without credentials: manifest,
// corpus, cases and SHA-256 hashes must all agree, or this exits 1 and
// no evaluation run may proceed. Usage: npm run eval:verify
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateBenchmark } from '../shared/evalBenchmark.mjs';

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function loadBenchmark(root = REPO_ROOT) {
  const manifest = JSON.parse(
    readFileSync(join(root, 'eval/production-benchmark.json'), 'utf8')
  );
  const corpusTexts = {};
  const hashes = {};
  const hashFile = (file) => {
    hashes[file] = createHash('sha256')
      .update(readFileSync(join(root, file)))
      .digest('hex');
  };
  for (const doc of manifest.corpus.documents) {
    corpusTexts[doc.label] = readFileSync(join(root, doc.file), 'utf8');
    hashFile(doc.file);
  }
  const cases = JSON.parse(readFileSync(join(root, manifest.cases.file), 'utf8'));
  hashFile(manifest.cases.file);
  return { manifest, corpusTexts, cases, hashes };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const benchmark = loadBenchmark();
  const errors = validateBenchmark(benchmark);
  if (errors.length) {
    console.error('Benchmark mismatch, evaluation must not run:');
    for (const error of errors) console.error(`- ${error}`);
    process.exit(1);
  }
  console.log(
    JSON.stringify(
      {
        ok: true,
        benchmark: benchmark.manifest.benchmark,
        version: benchmark.manifest.version,
        corpus: benchmark.manifest.corpus.documents.map((d) => d.label),
        cases: benchmark.cases.length,
      },
      null,
      2
    )
  );
}
