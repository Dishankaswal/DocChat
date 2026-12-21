// Retrieval evaluation metrics shared by the eval script and tests.
// Answerable cases pass at k when an expected chunk appears in the
// top k. Unanswerable cases (expectDocument: null) pass only when
// retrieval returns nothing, so the app can honestly say the
// documents do not cover the question instead of guessing.
export function evaluateCases(cases, retrieve, k = 3, now = () => performance.now()) {
  const results = cases.map((testCase) => {
    const started = now();
    const chunks = retrieve(testCase.question).slice(0, k);
    const latencyMs = Math.max(0, now() - started);
    if (!testCase.expectDocument) {
      const hit = chunks.length === 0;
      return {
        question: testCase.question,
        unanswerable: true,
        hit,
        rank: hit ? 1 : null,
        reciprocalRank: hit ? 1 : 0,
        latencyMs,
      };
    }
    const rank = chunks.findIndex(
      (chunk) =>
        (chunk.documentId ?? chunk.document_id) === testCase.expectDocument &&
        chunk.content.includes(testCase.expectContains)
    );
    return {
      question: testCase.question,
      unanswerable: false,
      hit: rank !== -1,
      rank: rank === -1 ? null : rank + 1,
      reciprocalRank: rank === -1 ? 0 : 1 / (rank + 1),
      latencyMs,
    };
  });
  const answerable = results.filter((r) => !r.unanswerable);
  const unanswerable = results.filter((r) => r.unanswerable);
  const hits = answerable.filter((r) => r.hit).length;
  const latencies = results.map((r) => r.latencyMs).sort((a, b) => a - b);
  return {
    k,
    total: results.length,
    answerable: answerable.length,
    unanswerable: unanswerable.length,
    unanswerableCorrect: unanswerable.filter((r) => r.hit).length,
    hits,
    recallAtK: answerable.length ? hits / answerable.length : 0,
    mrr: answerable.length
      ? answerable.reduce((sum, r) => sum + r.reciprocalRank, 0) / answerable.length
      : 0,
    latencyP50Ms: percentile(latencies, 50),
    latencyP95Ms: percentile(latencies, 95),
    results,
  };
}

export function percentile(sortedValues, p) {
  if (!sortedValues.length) return 0;
  const index = Math.min(
    sortedValues.length - 1,
    Math.ceil((p / 100) * sortedValues.length) - 1
  );
  return sortedValues[Math.max(0, index)];
}
