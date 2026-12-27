// Declarations for shared/evalRunner.mjs. The shared modules stay
// JavaScript; keep these in sync with the implementation.
import type {
  BenchmarkCase,
  BenchmarkManifest,
  CaseScore,
  ScoreSummary,
} from './evalBenchmark.mjs';

export interface BenchmarkCaseResult extends CaseScore {
  id: string;
  kind: BenchmarkCase['kind'];
  expectedDocument: string | null;
  status: number;
  error: string | null;
  retrievalLabelHit: boolean | null;
  citationCount: number;
  ttftMs: number | null;
  totalMs: number;
}

export interface LatencyPercentiles {
  sampleCount: number;
  p50: number | null;
  p95: number | null;
}

export interface BenchmarkReport {
  benchmark: string;
  benchmarkVersion: string;
  date: string;
  environment: string;
  runner: string;
  deployedRevision: string;
  parameters: Record<string, unknown>;
  documentCount: number;
  cases: number;
  completedCases: number;
  partial: boolean;
  metrics: ScoreSummary;
  failedRequests: number;
  latencyMs: {
    ttft: LatencyPercentiles;
    fullResponse: LatencyPercentiles;
  };
  limitations: string[];
  privacy: string;
  results: BenchmarkCaseResult[];
}

export interface BenchmarkChatPayload {
  action: 'chat';
  question: string;
  documentIds: string[];
  history: never[];
  benchmark: { version: string };
}

export function sanitiseErrorMessage(
  message: string | null | undefined
): string | null;
export function latencySummary(
  results: Array<{
    successful: boolean;
    ttftMs: number | null;
    totalMs: number;
  }>
): BenchmarkReport['latencyMs'];
export function runBenchmark(options: {
  manifest: BenchmarkManifest & {
    benchmark: string;
    parameters: Record<string, unknown>;
  };
  cases: BenchmarkCase[];
  documentIds: string[];
  labelsById: Record<string, string>;
  send: (
    payload: BenchmarkChatPayload,
    options: { signal?: AbortSignal }
  ) => Promise<Response>;
  signal?: AbortSignal;
  onProgress?: (progress: {
    completed: number;
    total: number;
    caseId: string;
  }) => void;
  now?: () => number;
  runner?: string;
  deployedRevision?: string;
  date?: string;
}): Promise<BenchmarkReport>;
