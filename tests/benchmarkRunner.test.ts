import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/supabaseClient.ts', () => ({
  default: { from: vi.fn() },
}));
import {
  latencySummary,
  runBenchmark,
  sanitiseErrorMessage,
  type BenchmarkChatPayload,
} from '../shared/evalRunner.mjs';
import type { BenchmarkCase } from '../shared/evalBenchmark.mjs';
import { isBenchmarkOperator } from '../netlify/functions/_lib/benchmarkOperator.mjs';
import {
  validateBenchmarkMarker,
  validateRagRequest,
} from '../netlify/functions/_lib/validation.mjs';
import {
  benchmarkCorpusTexts,
  benchmarkManifest,
  resolveBenchmarkCorpus,
  verifyBundledBenchmark,
  type BenchmarkCorpusRow,
} from '../src/utils/benchmarkCorpus.ts';

const manifest = {
  ...benchmarkManifest,
  benchmark: 'docchat-production-rag',
  version: '1.0.0',
  parameters: {},
};
const cases: BenchmarkCase[] = [
  {
    id: 'q01',
    question: 'What is the weekly rent?',
    expect: '650',
    expectedDocument: 'lease',
    kind: 'answerable',
  },
  {
    id: 'q02',
    question: 'How much is the bond?',
    expect: '2,600',
    expectedDocument: 'lease',
    kind: 'answerable',
  },
];
const leaseId = '11111111-1111-4111-8111-111111111111';
const policyId = '22222222-2222-4222-8222-222222222222';
const handbookId = '33333333-3333-4333-8333-333333333333';
const documentIds = [leaseId, policyId, handbookId];
const labelsById = {
  [leaseId]: 'lease',
  [policyId]: 'policy',
  [handbookId]: 'handbook',
};

function ndjsonResponse(events: unknown[], status = 200): Response {
  return new Response(
    events.map((event) => JSON.stringify(event)).join('\n') + '\n',
    { status, headers: { 'Content-Type': 'application/x-ndjson' } }
  );
}

function successfulSend(payloads: BenchmarkChatPayload[]) {
  return vi.fn(async (payload: BenchmarkChatPayload) => {
    payloads.push(payload);
    return ndjsonResponse([
      {
        type: 'citations',
        citations: [
          { citation: 1, documentId: leaseId, excerpt: 'rent is 650' },
        ],
      },
      { type: 'delta', text: 'AUD 650 per week [1]' },
      { type: 'done', usage: null },
    ]);
  });
}

describe('shared benchmark runner', () => {
  it('sends sequential frozen payloads and measures streaming latency', async () => {
    const payloads: BenchmarkChatPayload[] = [];
    let tick = 0;
    const report = await runBenchmark({
      manifest,
      cases,
      documentIds,
      labelsById,
      send: successfulSend(payloads),
      now: () => {
        const value = tick;
        tick += 50;
        return value;
      },
    });
    expect(payloads).toHaveLength(2);
    expect(payloads[0]).toEqual({
      action: 'chat',
      question: cases[0].question,
      documentIds,
      history: [],
      benchmark: { version: '1.0.0' },
    });
    expect(payloads[1].question).toBe(cases[1].question);
    expect(report.results[0].ttftMs).toBe(50);
    expect(report.results[0].totalMs).toBe(100);
    expect(report.latencyMs.ttft).toEqual({
      sampleCount: 2,
      p50: 50,
      p95: 50,
    });
    expect(report.failedRequests).toBe(0);
    expect(report.partial).toBe(false);
  });

  it('excludes failed requests from latency and redacts errors', async () => {
    const payloads: BenchmarkChatPayload[] = [];
    let call = 0;
    const send = vi.fn(async (payload: BenchmarkChatPayload) => {
      payloads.push(payload);
      call += 1;
      if (call === 1) return successfulSend([])(payload);
      return Response.json(
        {
          error:
            'Denied for operator@example.com document 11111111-1111-4111-8111-111111111111 token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature',
        },
        { status: 403 }
      );
    });
    const report = await runBenchmark({
      manifest,
      cases,
      documentIds,
      labelsById,
      send,
    });
    expect(report.failedRequests).toBe(1);
    expect(report.results[1].status).toBe(403);
    expect(report.latencyMs.ttft.sampleCount).toBe(1);
    expect(report.latencyMs.fullResponse.sampleCount).toBe(1);
    const serialised = JSON.stringify(report);
    expect(serialised).not.toContain(leaseId);
    expect(serialised).not.toContain(policyId);
    expect(serialised).not.toContain('operator@example.com');
    expect(serialised).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(report.results[1].error).toContain('[redacted]');
  });

  it('treats a stream error event as a failed request', async () => {
    const report = await runBenchmark({
      manifest,
      cases: [cases[0]],
      documentIds,
      labelsById,
      send: async () =>
        ndjsonResponse([
          { type: 'citations', citations: [] },
          { type: 'delta', text: 'partial' },
          { type: 'error', error: 'The AI request failed. Please retry.' },
        ]),
    });
    expect(report.failedRequests).toBe(1);
    expect(report.latencyMs.ttft.sampleCount).toBe(0);
    expect(report.latencyMs.ttft.p50).toBeNull();
  });

  it('stops on abort and labels the report partial', async () => {
    const controller = new AbortController();
    const payloads: BenchmarkChatPayload[] = [];
    const report = await runBenchmark({
      manifest,
      cases,
      documentIds,
      labelsById,
      send: successfulSend(payloads),
      signal: controller.signal,
      onProgress: () => controller.abort(),
    });
    expect(payloads).toHaveLength(1);
    expect(report.partial).toBe(true);
    expect(report.completedCases).toBe(1);
    expect(report.cases).toBe(2);
  });

  it('sanitises identifier-shaped error text', () => {
    expect(
      sanitiseErrorMessage(
        'Bearer abc.def for a@b.example 11111111-1111-4111-8111-111111111111'
      )
    ).toBe('Bearer [redacted] for [redacted] [redacted]');
    expect(latencySummary([]).ttft.sampleCount).toBe(0);
  });
});

function corpusRows(): BenchmarkCorpusRow[] {
  return benchmarkManifest.corpus.documents.map((doc, index) => ({
    id: documentIds[index],
    file_name: doc.file.split('/').pop() || doc.file,
    file_size: new TextEncoder().encode(benchmarkCorpusTexts[doc.label])
      .length,
    extracted_info: benchmarkCorpusTexts[doc.label],
    indexed_at: '2026-12-27T00:00:00Z',
    chunk_count: 1,
    ingestion_status: 'ready',
    extraction_method: 'verbatim',
  }));
}

describe('benchmark corpus resolution', () => {
  it('verifies the bundled frozen benchmark', async () => {
    await expect(verifyBundledBenchmark()).resolves.toEqual([]);
  });

  it('resolves hash-verified documents in manifest order', async () => {
    const resolved = await resolveBenchmarkCorpus(corpusRows());
    expect(resolved.documentIds).toEqual(documentIds);
    expect(resolved.labelsById[leaseId]).toBe('lease');
  });

  it('aborts on missing, duplicate and not-indexed documents', async () => {
    await expect(
      resolveBenchmarkCorpus(corpusRows().slice(1))
    ).rejects.toThrow('was not found');
    await expect(
      resolveBenchmarkCorpus([...corpusRows(), corpusRows()[0]])
    ).rejects.toThrow('more than one');
    const notIndexed = corpusRows();
    notIndexed[1] = { ...notIndexed[1], indexed_at: null, chunk_count: 0 };
    await expect(resolveBenchmarkCorpus(notIndexed)).rejects.toThrow(
      'is not indexed'
    );
  });

  it('aborts when extracted text fails mandatory hash verification', async () => {
    const rows = corpusRows();
    rows[0] = {
      ...rows[0],
      extracted_info: rows[0].extracted_info.replace('650', '651'),
    };
    await expect(resolveBenchmarkCorpus(rows)).rejects.toThrow(
      'failed hash verification'
    );
  });
});

describe('benchmark operator allowlist', () => {
  const user = { id: 'user-123', email: 'Operator@Example.com' };

  it('fails closed when the allowlist is unset', () => {
    expect(isBenchmarkOperator(user, {})).toBe(false);
    expect(isBenchmarkOperator(null, { BENCHMARK_OPERATOR_EMAILS: 'a@b.c' })).toBe(false);
  });

  it('matches email case-insensitively and user ID', () => {
    expect(
      isBenchmarkOperator(user, {
        BENCHMARK_OPERATOR_EMAILS: 'other@example.com, operator@example.com',
      })
    ).toBe(true);
    expect(
      isBenchmarkOperator(user, { BENCHMARK_OPERATOR_USER_IDS: 'user-123' })
    ).toBe(true);
    expect(
      isBenchmarkOperator(user, {
        BENCHMARK_OPERATOR_EMAILS: 'someone@example.com',
      })
    ).toBe(false);
  });
});

describe('benchmark request validation', () => {
  it('accepts a narrow version marker on chat only', () => {
    expect(validateBenchmarkMarker({ version: '1.0.0' })).toBeNull();
    expect(validateBenchmarkMarker({ version: 'latest' })).toContain(
      'Invalid benchmark marker'
    );
    expect(
      validateBenchmarkMarker({ version: '1.0.0', model: 'other' })
    ).toContain('Invalid benchmark marker');
    expect(
      validateRagRequest({
        action: 'chat',
        question: 'Rent?',
        documentIds: [],
        history: [],
        benchmark: { version: '1.0.0' },
      })
    ).toBeNull();
    expect(
      validateRagRequest({
        action: 'index-document',
        documentId: leaseId,
        benchmark: { version: '1.0.0' },
      })
    ).toContain('Invalid benchmark marker');
  });

  it('validates the authorize action shape', () => {
    expect(validateRagRequest({ action: 'benchmark-authorize' })).toBeNull();
    expect(
      validateRagRequest({ action: 'benchmark-authorize', question: 'x' })
    ).toContain('Unsupported benchmark request');
  });
});
