// Verbatim text extraction for text-based PDFs using PDF.js (already
// a dependency for the source viewer). Scanned PDFs with no text
// layer return null so the caller can fall back to AI extraction,
// which is then labelled as such.
export function formatPdfPages(pages: string[]): string {
  return pages
    .map((text, i) => `[[page ${i + 1}]]\n\n${text.trim()}`)
    .join('\n\n');
}

export function hasUsableTextLayer(pages: string[]): boolean {
  const chars = pages.reduce((sum, t) => sum + t.replace(/\s/g, '').length, 0);
  return pages.length > 0 && chars >= Math.max(100, pages.length * 20);
}

export async function extractPdfText(file: File): Promise<string | null> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({
    data, standardFontDataUrl: '/pdfjs/standard_fonts/',
    cMapUrl: '/pdfjs/cmaps/', cMapPacked: true,
  });
  const pdf = await task.promise;
  const pages: string[] = [];
  for (let n = 1; n <= pdf.numPages; n += 1) {
    const page = await pdf.getPage(n);
    const content = await page.getTextContent();
    let text = '';
    for (const item of content.items) {
      // Marked-content items carry no text; only TextItem has str.
      if (!('str' in item)) continue;
      text += item.str;
      text += item.hasEOL ? '\n' : ' ';
    }
    pages.push(text);
  }
  await task.destroy();
  return hasUsableTextLayer(pages) ? formatPdfPages(pages) : null;
}
