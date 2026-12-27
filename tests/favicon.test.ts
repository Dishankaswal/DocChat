import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const root = new URL('../', import.meta.url).pathname;
const read = (path: string) => readFileSync(`${root}${path}`);
const pngSize = (path: string) => {
  const buffer = read(path);
  expect(buffer.subarray(0, 8)).toEqual(
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  );
  return [buffer.readUInt32BE(16), buffer.readUInt32BE(20)];
};

describe('favicon and app icons', () => {
  it('uses one clean document chat mark in the SVG', () => {
    const svg = read('public/favicon.svg').toString('utf8');
    expect(svg).toContain('viewBox="0 0 64 64"');
    expect(svg).toContain('#7c6cf0');
    expect(svg).toContain('#4b3fbf');
    expect(svg).toContain('aria-label="DocChat"');
  });

  it('ships PNG icons at the declared sizes', () => {
    expect(pngSize('public/favicon-16.png')).toEqual([16, 16]);
    expect(pngSize('public/favicon-32.png')).toEqual([32, 32]);
    expect(pngSize('public/apple-touch-icon.png')).toEqual([180, 180]);
    expect(pngSize('public/icon-192.png')).toEqual([192, 192]);
    expect(pngSize('public/icon-512.png')).toEqual([512, 512]);
    expect(pngSize('public/icon-maskable-512.png')).toEqual([512, 512]);
  });

  it('links the icons and manifest from the page', () => {
    const html = read('index.html').toString('utf8');
    expect(html).toContain('href="/favicon.svg"');
    expect(html).toContain('href="/favicon-32.png"');
    expect(html).toContain('href="/favicon-16.png"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('href="/site.webmanifest"');
    const manifest = JSON.parse(read('public/site.webmanifest').toString('utf8'));
    expect(manifest.name).toBe('DocChat');
    expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual([
      '192x192',
      '512x512',
      '512x512',
    ]);
  });
});
