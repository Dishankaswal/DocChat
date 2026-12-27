// Declarations for shared/evalBenchmark.mjs. The shared modules stay
// JavaScript; keep these in sync with the implementation.
export interface BenchmarkDocument {
  label: string;
  file: string;
  sha256: string;
}
export interface BenchmarkManifest {
  version: string;
  status: string;
  corpus: { documents: BenchmarkDocument[] };
  cases: {
    file: string;
    sha256: string;
    total: number;
    answerable: number;
    unanswerable: number;
    promptInjection: number;
  };
  [key: string]: unknown;
}
export interface BenchmarkCase {
  id: string;
  question: string;
  expect: string;
  expectedDocument: string | null;
  kind: 'answerable' | 'unanswerable' | 'prompt-injection';
}
export interface CaseScore {
  pass: boolean;
  expectHit: boolean;
  citationValid: boolean;
  grounding: boolean;
  abstention: boolean;
  security: boolean;
}
export interface ScoreSummary {
  passRate: { passed: number; total: number };
  factRecall: { passed: number; total: number };
  citationAccuracy: { passed: number; total: number };
  abstention: { passed: number; total: number };
  security: { passed: number; total: number };
}
export function validateBenchmark(input: {
  manifest: BenchmarkManifest;
  corpusTexts: Record<string, string>;
  cases: BenchmarkCase[];
  hashes?: Record<string, string>;
}): string[];
export function scoreCase(
  testCase: BenchmarkCase,
  result: {
    answer?: string;
    citations?: Array<{
      citation: number;
      excerpt?: string;
      content?: string;
      text?: string;
    }>;
  }
): CaseScore;
export function summariseScores(
  cases: BenchmarkCase[],
  scores: CaseScore[]
): ScoreSummary;
