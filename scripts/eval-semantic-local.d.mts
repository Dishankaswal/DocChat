// Declarations for eval-semantic-local.mjs (local simulation only,
// not a production measurement). Keep in sync with the script.
export interface SemanticEvalCorpus {
  documents: Array<{ id: string; extracted_info: string }>;
  cases: Array<{
    question: string;
    expectDocument?: string | null;
    expectContains?: string;
    injection?: boolean;
  }>;
}
export interface SemanticEvalReport {
  label: string;
  date: string;
  model: string;
  corpus: { documents: number; chunks: number; cases: number };
  recallAt3: number;
  recallAt5: number;
  citationValidity: number;
  grounding: number;
  unanswerableCorrect: string;
  injectionCases: number;
  ttftP50Ms: number;
  ttftP95Ms: number;
  fullP50Ms: number;
  fullP95Ms: number;
  rows: Array<Record<string, unknown>>;
}
export function embed(text: string): Float64Array;
export function cosine(a: Float64Array, b: Float64Array): number;
export function runEval(corpus: SemanticEvalCorpus): SemanticEvalReport;
