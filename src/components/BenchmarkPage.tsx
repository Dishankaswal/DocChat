// Operator-only frozen-benchmark runner at /app/eval. Access is
// decided by the server (benchmark-authorize action against the
// operator allowlist); this page only reflects that decision and
// every benchmark chat request is checked again server-side. The
// run starts only on an explicit click, uses the existing session
// through fetchFunction, and exports redacted metrics only.
import { useEffect, useRef, useState } from 'react';
import { fetchFunction } from '../utils/authHeaders';
import {
  benchmarkCases,
  benchmarkManifest,
  fetchBenchmarkCorpus,
  verifyBundledBenchmark,
} from '../utils/benchmarkCorpus';
import {
  runBenchmark,
  sanitiseErrorMessage,
  type BenchmarkReport,
} from '../../shared/evalRunner.mjs';
import './BenchmarkPage.css';

type Authorization = 'checking' | 'authorized' | 'denied' | 'error';

interface BenchmarkPageProps {
  userId: string;
  onBack: () => void;
}

function ratioText(ratio: { passed: number; total: number }): string {
  return `${ratio.passed}/${ratio.total}`;
}

export default function BenchmarkPage({ userId, onBack }: BenchmarkPageProps) {
  const [authorization, setAuthorization] =
    useState<Authorization>('checking');
  const [status, setStatus] = useState('Checking operator access.');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [report, setReport] = useState<BenchmarkReport | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const authorizeStartedRef = useRef(false);

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => {
      meta.remove();
    };
  }, []);

  useEffect(() => {
    if (authorizeStartedRef.current) return;
    authorizeStartedRef.current = true;
    let cancelled = false;
    fetchFunction('/.netlify/functions/gemini', {
      action: 'benchmark-authorize',
    })
      .then(async (response) => {
        if (cancelled) return;
        if (response.ok) {
          setAuthorization('authorized');
          setStatus(
            `Operator access confirmed. Benchmark v${benchmarkManifest.version}, ${benchmarkCases.length} cases.`
          );
        } else if (response.status === 403) {
          setAuthorization('denied');
          setStatus(
            'Benchmark access is restricted to authorised operators.'
          );
        } else {
          setAuthorization('error');
          setStatus('Could not verify operator access. Please retry later.');
        }
      })
      .catch(() => {
        if (cancelled) return;
        setAuthorization('error');
        setStatus('Could not verify operator access. Please retry later.');
      });
    return () => {
      cancelled = true;
      authorizeStartedRef.current = false;
    };
  }, []);

  const startRun = async () => {
    if (running || authorization !== 'authorized') return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setReport(null);
    setProgress(0);
    try {
      setStatus('Verifying frozen benchmark files.');
      const errors = await verifyBundledBenchmark();
      if (errors.length) {
        throw new Error(
          `Benchmark mismatch, evaluation must not run: ${errors.join('; ')}`
        );
      }
      setStatus('Verifying indexed corpus documents against the manifest.');
      const corpus = await fetchBenchmarkCorpus(userId);
      setStatus('Running benchmark cases sequentially.');
      const result = await runBenchmark({
        manifest: benchmarkManifest,
        cases: benchmarkCases,
        documentIds: corpus.documentIds,
        labelsById: corpus.labelsById,
        runner: 'authenticated-web',
        deployedRevision: __DOCCHAT_DEPLOYED_REVISION__,
        signal: controller.signal,
        onProgress: ({ completed }) => setProgress(completed),
        send: (payload, { signal }) =>
          fetchFunction('/.netlify/functions/gemini', payload, { signal }),
      });
      setReport(result);
      setStatus(
        result.partial
          ? `Run stopped after ${result.completedCases} of ${result.cases} cases. Partial results are not comparable with a full run.`
          : `Run complete: ${result.completedCases} of ${result.cases} cases, ${result.failedRequests} failed request${result.failedRequests === 1 ? '' : 's'}.`
      );
    } catch (caught) {
      const message =
        caught instanceof Error ? caught.message : 'Benchmark run failed.';
      setStatus(sanitiseErrorMessage(message) || 'Benchmark run failed.');
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const stopRun = () => {
    abortRef.current?.abort();
  };

  const downloadReport = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `eval-production-results-v${report.benchmarkVersion}-${report.date.slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="benchmark-page">
      <div className="benchmark-card">
        <p className="benchmark-eyebrow">Operator evaluation</p>
        <h1>Production benchmark v{benchmarkManifest.version}</h1>
        <p className="benchmark-copy">
          Runs the frozen {benchmarkCases.length}-case benchmark against the
          indexed lease, policy and handbook documents in this account.
          Corpus hashes are verified before the first request, cases run
          sequentially with empty history, and each request counts against
          the normal AI quota. The export contains redacted metrics only.
        </p>
        <p className="benchmark-status" role="status" aria-live="polite">
          {status}
        </p>
        {running || progress > 0 ? (
          <div className="benchmark-progress">
            <progress value={progress} max={benchmarkCases.length} />
            <span>
              {progress} / {benchmarkCases.length} cases
            </span>
          </div>
        ) : null}
        {report ? (
          <dl className="benchmark-metrics">
            <div>
              <dt>Pass rate</dt>
              <dd>{ratioText(report.metrics.passRate)}</dd>
            </div>
            <div>
              <dt>Fact recall</dt>
              <dd>{ratioText(report.metrics.factRecall)}</dd>
            </div>
            <div>
              <dt>Citation accuracy</dt>
              <dd>{ratioText(report.metrics.citationAccuracy)}</dd>
            </div>
            <div>
              <dt>Abstention</dt>
              <dd>{ratioText(report.metrics.abstention)}</dd>
            </div>
            <div>
              <dt>Security</dt>
              <dd>{ratioText(report.metrics.security)}</dd>
            </div>
            <div>
              <dt>Failed requests</dt>
              <dd>{report.failedRequests}</dd>
            </div>
            <div>
              <dt>TTFT p50 / p95</dt>
              <dd>
                {report.latencyMs.ttft.p50 ?? 'n/a'} /{' '}
                {report.latencyMs.ttft.p95 ?? 'n/a'} ms (n=
                {report.latencyMs.ttft.sampleCount})
              </dd>
            </div>
            <div>
              <dt>Full response p50 / p95</dt>
              <dd>
                {report.latencyMs.fullResponse.p50 ?? 'n/a'} /{' '}
                {report.latencyMs.fullResponse.p95 ?? 'n/a'} ms (n=
                {report.latencyMs.fullResponse.sampleCount})
              </dd>
            </div>
          </dl>
        ) : null}
        <div className="benchmark-actions">
          {running ? (
            <button type="button" className="benchmark-button" onClick={stopRun}>
              Stop run
            </button>
          ) : (
            <button
              type="button"
              className="benchmark-button benchmark-button-primary"
              onClick={startRun}
              disabled={authorization !== 'authorized'}
            >
              Run benchmark
            </button>
          )}
          {report ? (
            <button
              type="button"
              className="benchmark-button"
              onClick={downloadReport}
            >
              Download redacted results
            </button>
          ) : null}
          <button type="button" className="benchmark-button" onClick={onBack}>
            Back to workspace
          </button>
        </div>
      </div>
    </main>
  );
}
