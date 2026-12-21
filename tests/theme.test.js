import { describe, expect, it } from 'vitest';
import { resolveTheme } from '../src/utils/theme.js';

describe('resolveTheme', () => {
  it('keeps an explicit saved choice', () => {
    expect(resolveTheme('light', false)).toBe('light');
    expect(resolveTheme('dark', true)).toBe('dark');
  });

  it('follows the system preference when nothing is saved', () => {
    expect(resolveTheme(null, true)).toBe('light');
    expect(resolveTheme(null, false)).toBe('dark');
  });

  it('ignores invalid saved values', () => {
    expect(resolveTheme('blue', true)).toBe('light');
    expect(resolveTheme(undefined, false)).toBe('dark');
  });
});
