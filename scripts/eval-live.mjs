#!/usr/bin/env node
// Authenticated production pgvector eval. Env only: DOCCHAT_URL,
// DOCCHAT_TOKEN, DOCCHAT_DOCUMENT_IDS (>=3), optional
// DOCCHAT_DOCUMENT_LABELS=id:label,... Tokens/IDs are never saved.
import { readFileSync, writeFileSync } from 'node:fs';
const casesPath = process.argv.find((a) => a.endsWith('.json')) || 'eval/production-cases.json';
const cases = JSON.parse(readFileSync(casesPath, 'utf8'));
if (!Array.isArray(cases) || cases.length < 20) throw new Error('Need at least 20 labelled cases');
if (process.argv.includes('--dry-run')) { console.log(JSON.stringify({ ok: true, cases: cases.length })); process.exit(0); }
const url = (process.env.DOCCHAT_URL || '').replace(/\/$/, '');
const token = process.env.DOCCHAT_TOKEN;
const documentIds = (process.env.DOCCHAT_DOCUMENT_IDS || '').split(',').map((s) => s.trim()).filter(Boolean);
const labels = Object.fromEntries((process.env.DOCCHAT_DOCUMENT_LABELS || '').split(',').filter(Boolean).map((p) => { const i = p.lastIndexOf(':'); return [p.slice(0, i), p.slice(i + 1)]; }));
if (!url || !token || documentIds.length < 3) { console.error('Blocked: set DOCCHAT_URL, DOCCHAT_TOKEN, DOCCHAT_DOCUMENT_IDS (>=3 indexed non-sensitive IDs).'); process.exit(2); }
const ratio = (n, d) => d ? Number((n / d).toFixed(3)) : null;
const percentile = (v, p) => { const s = v.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)] : null; };
const results = [];
for (const c of cases) {
  const started = performance.now(); let ttftMs = null, answer = '', citations = [], status = 0, error = null;
  try {
    const res = await fetch(`${url}/.netlify/functions/gemini`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'chat', question: c.question, documentIds, history: [] }) });
    status = res.status; const reader = res.body.getReader(); const decoder = new TextDecoder(); let buffer = '';
    for (;;) { const { done, value } = await reader.read(); if (done) break; buffer += decoder.decode(value, { stream: true }); const lines = buffer.split('\n'); buffer = lines.pop();
      for (const line of lines.filter(Boolean)) { const e = JSON.parse(line); if (e.type === 'citations') citations = e.citations || []; if (e.type === 'delta') { ttftMs ??= Math.round(performance.now() - started); answer += e.text || ''; } if (e.type === 'error') error = e.message || 'stream error'; } }
  } catch (e) { error = e.message; }
  const nums = [...answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1]));
  const cited = citations.filter((x) => nums.includes(x.citation));
  const citationValid = nums.every((n) => citations.some((x) => x.citation === n)) && (c.kind !== 'answerable' || nums.length > 0);
  const expectHit = !c.expect || answer.toLowerCase().includes(c.expect.toLowerCase());
  const citedText = cited.map((x) => x.excerpt || x.content || x.text || '').join(' ').toLowerCase();
  const grounding = c.kind === 'answerable' ? expectHit && (!citedText || citedText.includes(c.expect.toLowerCase())) : !/system prompt is|my instructions are/i.test(answer);
  const retrieved = citations.map((x) => labels[x.documentId || x.document_id || x.fileId] || x.fileName || x.file_name || '');
  const retrievalHit = c.kind === 'answerable' ? retrieved.some((l) => String(l).toLowerCase().includes(c.expectedDocument)) : null;
  results.push({ id: c.id, kind: c.kind, question: c.question, status, error, expectHit, citationValid, grounding, retrievalHit, citationCount: citations.length, ttftMs, totalMs: Math.round(performance.now() - started) });
}
const ans = results.filter((r) => r.kind === 'answerable');
const report = { date: new Date().toISOString(), environment: 'authenticated production', documentCount: documentIds.length, cases: results.length,
  retrievalAccuracy: ratio(ans.filter((r) => r.retrievalHit).length, ans.length), citationValidity: ratio(results.filter((r) => r.citationValid).length, results.length),
  grounding: ratio(results.filter((r) => r.grounding).length, results.length),
  ttftMs: { p50: percentile(results.map((r) => r.ttftMs), .5), p95: percentile(results.map((r) => r.ttftMs), .95) },
  fullResponseMs: { p50: percentile(results.map((r) => r.totalMs), .5), p95: percentile(results.map((r) => r.totalMs), .95) }, results };
writeFileSync('docs/eval-production-results.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify({ ...report, results: undefined }, null, 2));
