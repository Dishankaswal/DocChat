// Retrieval evaluation metrics shared by the eval script and tests.
// A case passes at k when an expected chunk appears in the top k.
export function evaluateCases(cases, retrieve, k = 3) {
  const results = cases.map((testCase) => {
    const chunks = retrieve(testCase.question).slice(0, k);
    const rank = chunks.findIndex(
      (chunk) =>
        (chunk.documentId ?? chunk.fileId ?? chunk.file_id) === testCase.expectDocument &&
        chunk.content.includes(testCase.expectContains)
    );
    return {
      question: testCase.question,
      hit: rank !== -1,
      rank: rank === -1 ? null : rank + 1,
      reciprocalRank: rank === -1 ? 0 : 1 / (rank + 1),
    };
  });
  const hits = results.filter((r) => r.hit).length;
  return {
    k,
    total: results.length,
    hits,
    recallAtK: results.length ? hits / results.length : 0,
    mrr: results.length
      ? results.reduce((sum, r) => sum + r.reciprocalRank, 0) / results.length
      : 0,
    results,
  };
}
