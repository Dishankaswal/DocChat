import { describe, expect, it } from 'vitest';
import { errorMessage } from '../src/utils/errorMessage.ts';

describe('errorMessage', () => {
  it('preserves Error and Supabase-style messages', () => {
    expect(errorMessage(new Error('Boom'))).toBe('Boom');
    expect(errorMessage({ message: 'Row level security' })).toBe('Row level security');
    expect(errorMessage('plain failure')).toBe('plain failure');
  });

  it('falls back for empty or unknown values', () => {
    expect(errorMessage(new Error(''), 'Fallback')).toBe('Fallback');
    expect(errorMessage(null, 'Fallback')).toBe('Fallback');
    expect(errorMessage({ message: 42 }, 'Fallback')).toBe('Fallback');
    expect(errorMessage(undefined)).toBe('');
  });
});
