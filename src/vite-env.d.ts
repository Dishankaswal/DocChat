/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_KEY: string;
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// Injected at build time from Netlify's COMMIT_REF (see
// vite.config.js); 'unknown' outside a Netlify build.
declare const __DOCCHAT_DEPLOYED_REVISION__: string;
