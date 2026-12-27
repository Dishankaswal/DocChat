export interface PdfTextItemLike {
  str?: string;
  transform: number[];
  width?: number;
  height?: number;
}

export interface PdfViewportLike {
  width: number;
  height: number;
}

export interface ExcerptHighlight {
  left: number;
  top: number;
  width: number;
  height: number;
}

const norm = (s: string | null | undefined): string => (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function excerptHighlights(
  items: PdfTextItemLike[] | null | undefined,
  excerpt: string | null | undefined,
  viewport: PdfViewportLike | null | undefined
): ExcerptHighlight[] {
  const target = norm(excerpt);
  if (!target || !viewport) return [];
  const out: ExcerptHighlight[] = [];
  for (const item of items || []) {
    const text = norm(item.str);
    if (text.length < 12 || !target.includes(text)) continue;
    const [a, b, c, d, e, f] = item.transform;
    const height = Math.hypot(b, d) || item.height || 10;
    const width = item.width || Math.hypot(a, c) * text.length;
    out.push({
      left: (e / viewport.width) * 100,
      top: ((f - height) / viewport.height) * 100,
      width: (width / viewport.width) * 100,
      height: ((height * 1.25) / viewport.height) * 100,
    });
  }
  return out;
}
