import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cpSync } from 'node:fs';

// Self-host PDF.js standard fonts/CMaps (CSP forbids CDNs).
const pdfjsAssets = {
  name: 'pdfjs-assets',
  generateBundle() {
    cpSync('node_modules/pdfjs-dist/standard_fonts', 'dist/pdfjs/standard_fonts', { recursive: true });
    cpSync('node_modules/pdfjs-dist/cmaps', 'dist/pdfjs/cmaps', { recursive: true });
  },
};

export default defineConfig({
  plugins: [react(), pdfjsAssets],
  build: {
    // Split stable vendor code so app updates do not bust the whole
    // cache on free-tier bandwidth.
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          markdown: ['react-markdown', 'remark-gfm'],
          supabase: ['@supabase/supabase-js'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{js,jsx,ts,tsx}'],
    coverage: {
      provider: 'v8',
      // Gate the server + shared retrieval code, where a regression
      // is a security/correctness issue, not just a UI glitch.
      include: ['netlify/functions/**/*.mjs', 'shared/**/*.mjs'],
      reporter: ['text', 'json-summary'],
      thresholds: { lines: 80, functions: 85, branches: 65, statements: 80 },
    },
  },
});
