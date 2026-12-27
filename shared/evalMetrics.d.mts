// Declarations for shared/evalMetrics.mjs. The shared modules stay
// JavaScript; keep these in sync with the implementation.
export interface EvalCase {
  question: string;
  expectDocument?: string | null;
  expectContains?: string;
}
export interface EvalChunk {
  documentId?: string | null;
  document_id?: string | null;
  content: string;
}
export interface EvalResult {
  question: string;
  unanswerable: boolean;
  hit: boolean;
  rank: number | null;
  reciprocalRank: number;
  latencyMs: number;
}
export interface EvalReport {
  k: number;
  total: number;
  answerable: number;
  unanswerable: number;
  unanswerableCorrect: number;
  hits: number;
  recallAtK: number;
  mrr: number;
  latencyP50Ms: number;
  latencyP95Ms: number;
  results: EvalResult[];
}
export function evaluateCases(
  cases: EvalCase[],
  retrieve: (question: string) => EvalChunk[],
  k?: number,
  now?: () => number
): EvalReport;
export function percentile(sortedValues: number[], p: number): number;
