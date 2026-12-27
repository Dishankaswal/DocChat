import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_BYTES,
  MAX_TEXT_FILE_BYTES,
  formatBytes,
  truncateStoredText,
  validateFile,
} from '../src/utils/fileValidation.ts';

const file = (name: string, type: string, size: number) => ({ name, type, size });

describe('validateFile', () => {
  it('accepts supported PDF, image and text files', () => {
    expect(validateFile(file('a.pdf', 'application/pdf', 1000))).toEqual({
      ok: true,
      kind: 'pdf',
    });
    expect(validateFile(file('a.png', 'image/png', 1000))).toMatchObject({ kind: 'image' });
    expect(validateFile(file('a.md', '', 1000))).toMatchObject({ kind: 'text' });
  });

  it('rejects DOCX and mismatched MIME types', () => {
    expect(
      validateFile(
        file(
          'a.docx',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          1000
        )
      ).ok
    ).toBe(false);
    expect(validateFile(file('a.pdf', 'text/html', 1000)).ok).toBe(false);
  });

  it('enforces free-tier friendly size limits', () => {
    expect(
      validateFile(file('a.pdf', 'application/pdf', MAX_FILE_BYTES + 1)).ok
    ).toBe(false);
    expect(
      validateFile(file('a.txt', 'text/plain', MAX_TEXT_FILE_BYTES + 1)).ok
    ).toBe(false);
  });

  it('rejects empty and missing files', () => {
    expect(validateFile(null).ok).toBe(false);
    expect(validateFile(file('a.txt', 'text/plain', 0)).ok).toBe(false);
  });
});

describe('helpers', () => {
  it('formats bytes', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });

  it('truncates stored text with a note', () => {
    expect(truncateStoredText('short')).toBe('short');
    const truncated = truncateStoredText('x'.repeat(20), 5);
    expect(truncated.startsWith('xxxxx')).toBe(true);
    expect(truncated).toContain('Truncated by DocChat');
  });
});
