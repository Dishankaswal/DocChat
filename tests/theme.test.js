import { describe, expect, it } from 'vitest';
import { resolveTheme } from '../src/utils/theme.js';

describe('resolveTheme', () => {
  it('defaults to light (white workspace)', () => {
    expect(resolveTheme(null)).toBe('light');
    expect(resolveTheme(undefined)).toBe('light');
    expect(resolveTheme('blue')).toBe('light');
    expect(resolveTheme('light')).toBe('light');
  });

  it('keeps dark only when explicitly chosen', () => {
    expect(resolveTheme('dark')).toBe('dark');
  });
});
