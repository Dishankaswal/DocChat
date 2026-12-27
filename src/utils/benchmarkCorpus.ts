// Browser-side frozen-benchmark loading and corpus resolution for
// /app/eval. The manifest, cases and corpus texts are bundled from
// eval/ and verified with the same validateBenchmark preflight the
// CLI uses. Corpus documents are resolved from the signed-in user's
// own file_uploads rows (RLS-scoped) and must hash-match the frozen
// manifest before any benchmark request is sent. Document IDs and
// extracted text stay in memory only: never displayed, exported or
// logged.
import type { SupabaseClient } from '@supabase/supabase-js';
import supabase from '../supabaseClient';
import type { Database } from '../types/database';
import {
  validateBenchmark,
  type BenchmarkCase,
  type BenchmarkManifest,
} from '../../shared/evalBenchmark.mjs';
import manifestJson from '../../eval/production-benchmark.json';
import casesJson from '../../eval/production-cases.json';
import casesRaw from '../../eval/production-cases.json?raw';
import leaseText from '../../eval/production-corpus/lease.txt?raw';
import policyText from '../../eval/production-corpus/policy.txt?raw';
import handbookText from '../../eval/production-corpus/handbook.txt?raw';

export interface ProductionBenchmarkManifest extends BenchmarkManifest {
  benchmark: string;
  parameters: Record<string, unknown>;
}

export const benchmarkManifest =
  manifestJson as ProductionBenchmarkManifest;
export const benchmarkCases = casesJson as BenchmarkCase[];
export const benchmarkCorpusTexts: Record<string, string> = {
  lease: leaseText,
  policy: policyText,
  handbook: handbookText,
};

export async function sha256Hex(
  text: string,
  subtle: SubtleCrypto = crypto.subtle
): Promise<string> {
  const digest = await subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text)
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

/** Verify the bundled benchmark exactly as the CLI preflight does. */
export async function verifyBundledBenchmark(): Promise<string[]> {
  const hashes: Record<string, string> = {};
  for (const doc of benchmarkManifest.corpus.documents) {
    hashes[doc.file] = await sha256Hex(benchmarkCorpusTexts[doc.label] || '');
  }
  hashes[benchmarkManifest.cases.file] = await sha256Hex(casesRaw);
  return validateBenchmark({
    manifest: benchmarkManifest,
    corpusTexts: benchmarkCorpusTexts,
    cases: benchmarkCases,
    hashes,
  });
}

export interface BenchmarkCorpusRow {
  id: string;
  file_name: string;
  file_size: number;
  extracted_info: string;
  indexed_at: string | null;
  chunk_count: number;
  ingestion_status: string;
  extraction_method: string | null;
}

export interface ResolvedBenchmarkCorpus {
  documentIds: string[];
  labelsById: Record<string, string>;
}

/**
 * Resolve exactly one indexed, hash-verified corpus document per
 * frozen label, in manifest order. Any missing, duplicate,
 * not-indexed or hash-mismatched document aborts the run. Error
 * messages name labels only, never IDs or document text.
 */
export async function resolveBenchmarkCorpus(
  rows: BenchmarkCorpusRow[],
  manifest: ProductionBenchmarkManifest = benchmarkManifest,
  corpusTexts: Record<string, string> = benchmarkCorpusTexts
): Promise<ResolvedBenchmarkCorpus> {
  const documentIds: string[] = [];
  const labelsById: Record<string, string> = {};
  for (const doc of manifest.corpus.documents) {
    const fileName = doc.file.split('/').pop() || doc.file;
    const matches = rows.filter((row) => row.file_name === fileName);
    if (matches.length === 0) {
      throw new Error(`Benchmark corpus document "${doc.label}" was not found.`);
    }
    if (matches.length > 1) {
      throw new Error(
        `Benchmark corpus document "${doc.label}" matches more than one uploaded file.`
      );
    }
    const row = matches[0];
    if (row.ingestion_status !== 'ready') {
      throw new Error(`Benchmark corpus document "${doc.label}" is not ready.`);
    }
    if (!row.indexed_at || !(row.chunk_count > 0)) {
      throw new Error(
        `Benchmark corpus document "${doc.label}" is not indexed.`
      );
    }
    if (row.extraction_method !== 'verbatim') {
      throw new Error(
        `Benchmark corpus document "${doc.label}" was not extracted verbatim.`
      );
    }
    const expectedBytes = new TextEncoder().encode(
      corpusTexts[doc.label] || ''
    ).length;
    if (row.file_size !== expectedBytes) {
      throw new Error(
        `Benchmark corpus document "${doc.label}" does not match the frozen file size.`
      );
    }
    const actualHash = await sha256Hex(row.extracted_info || '');
    if (actualHash !== doc.sha256) {
      throw new Error(
        `Benchmark corpus document "${doc.label}" failed hash verification against the frozen manifest.`
      );
    }
    documentIds.push(row.id);
    labelsById[row.id] = doc.label;
  }
  return { documentIds, labelsById };
}

/** Fetch candidate corpus rows for the signed-in user and resolve. */
export async function fetchBenchmarkCorpus(
  userId: string,
  client: SupabaseClient<Database> = supabase
): Promise<ResolvedBenchmarkCorpus> {
  const fileNames = benchmarkManifest.corpus.documents.map(
    (doc) => doc.file.split('/').pop() || doc.file
  );
  const { data, error } = await client
    .from('file_uploads')
    .select(
      'id, file_name, file_size, extracted_info, indexed_at, chunk_count, ingestion_status, extraction_method'
    )
    .eq('user_id', userId)
    .in('file_name', fileNames);
  if (error) {
    throw new Error('Could not load benchmark corpus documents.');
  }
  return resolveBenchmarkCorpus(data || []);
}
