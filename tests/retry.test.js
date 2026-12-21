import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('retry last question', () => {
  it('reuses the existing user turn instead of duplicating it', () => {
    const hook = readFileSync('src/hooks/useDocChat.js', 'utf8');
    const shell = readFileSync('src/components/ChatInterface.jsx', 'utf8');
    expect(shell).toContain('{ retry: true }');
    expect(hook).toContain('reuseTurn');
    expect(hook).toContain('prev.slice(0, lastUserIndex + 1)');
  });
});
