// Shared presentation for the document selection budget. The
// numerator is the sum of estimated tokens for documents selected
// in the current conversation; the denominator is DocChat's
// application-level selection limit, not a billing or model quota.
export function formatTokenCount(value: unknown): string {
  return Math.max(0, Math.round(Number(value) || 0)).toLocaleString('en-AU');
}

export interface DocumentContextSummary {
  tokens: number;
  limit: number | null;
  percent: number | null;
  percentLabel: string | null;
  progressPercent: number;
  isEmpty: boolean;
  isNearLimit: boolean;
  isOverLimit: boolean;
}

export function documentContextSummary(
  selectedTokens: unknown,
  limit: number,
  selectedCount: number | null = null
): DocumentContextSummary {
  const tokens = Math.max(0, Math.round(Number(selectedTokens) || 0));
  const hasLimit = Number.isFinite(limit) && limit > 0;
  const percent = hasLimit ? (tokens / limit) * 100 : null;
  const isEmpty = selectedCount === null ? tokens === 0 : selectedCount === 0;
  let percentLabel: string | null = null;
  if (percent !== null && !isEmpty) {
    if (percent > 0 && percent < 0.01) percentLabel = '<0.01%';
    else {
      percentLabel = `${percent.toLocaleString('en-AU', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      })}%`;
    }
  }
  return {
    tokens,
    limit: hasLimit ? limit : null,
    percent,
    percentLabel,
    progressPercent: percent === null ? 0 : Math.min(100, Math.max(0, percent)),
    isEmpty,
    isNearLimit: percent !== null && percent >= 90 && percent <= 100,
    isOverLimit: percent !== null && percent > 100,
  };
}
