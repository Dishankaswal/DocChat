import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { formatPdfPages, hasUsableTextLayer } from '../src/utils/pdfText.js';
import { extractionLabel } from '../src/components/chat/DocumentsPage.jsx';

describe('verbatim extraction', () => {
  it('keeps exact page text with page markers', () => {
    const pages = ['Rent is AUD 650 per week.', 'Bond is AUD 2,600.'];
    expect(formatPdfPages(pages)).toContain('[[page 1]]\n\nRent is AUD 650 per week.');
    expect(formatPdfPages(pages)).toContain('[[page 2]]\n\nBond is AUD 2,600.');
  });
  it('detects scanned PDFs without a text layer', () => {
    expect(hasUsableTextLayer(['', ' '])).toBe(false);
    expect(hasUsableTextLayer(['x'.repeat(150)])).toBe(true);
  });
  it('labels only AI extraction', () => {
    expect(extractionLabel({ extraction_method: 'ai' })).toBe('AI-extracted');
    expect(extractionLabel({ extraction_method: 'verbatim' })).toBeNull();
  });
  it('text files no longer get a citable AI summary', () => {
    const hook = readFileSync('src/hooks/useDocChat.js', 'utf8');
    expect(hook).not.toContain('SUMMARY:');
    expect(hook).toContain("method: 'verbatim'");
  });
});
