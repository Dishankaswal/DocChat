import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|html)$/.test(name) ? [path] : [];
  });
}

describe('user-visible copy style', () => {
  it('does not use em dashes in UI strings', () => {
    const offenders: string[] = [];
    for (const path of sourceFiles(new URL('../src', import.meta.url).pathname)) {
      const withoutComments = readFileSync(path, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      if (withoutComments.includes('\u2014')) offenders.push(path);
    }
    expect(offenders).toEqual([]);
  });
});
