import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Add a CSP to the production build only. Every file (page, NER model, WASM) comes from the same site,
 * so connect-src 'self' blocks all external requests. The dev server is skipped because of HMR.
 * GitHub Pages cannot set response headers, so the policy goes in a <meta> tag.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "connect-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  // blob: for the model worker, which inherits this policy (see src/model-client.ts)
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'hahoe-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

export default defineConfig({
  // Relative paths, so the page also works under a subpath such as GitHub Pages (/hahoe/)
  base: './',
  plugins: [
    csp(),
    VitePWA({
      // src/offline.ts registers the service worker itself, so it can wait for it before loading the model
      injectRegister: false,
      // Offline caching only for now: no web app manifest or install prompt
      manifest: false,
      workbox: {
        // Precache the page, the NER model and the WASM runtime. Revisions come from file contents,
        // so a new model or runtime replaces the old copy after the next deploy.
        globPatterns: ['**/*.{html,js,mjs,css,txt,json,wasm,onnx}'],
        // The model (14.7 MB) and the WASM runtime (11 MB) exceed Workbox's 2 MiB default
        maximumFileSizeToCacheInBytes: 20 * 1024 * 1024,
        clientsClaim: true,
        // A new version waits until every tab is closed: taking over a tab could break it mid-session
        // and reloading would lose the mapping, which lives only in memory
        skipWaiting: false,
        cleanupOutdatedCaches: true,
        navigateFallback: null,
      },
    }),
  ],
  // The model worker uses code splitting, which needs ES module output
  worker: { format: 'es' },
  resolve: {
    // Swap the onnxruntime-web that transformers.js imports for its WASM-only build.
    // A model this small does not need WebGPU, and the runtime shrinks from 21.6 MB to 11 MB (gzip 5.1 MB → 2.9 MB).
    alias: [{ find: /^onnxruntime-web$/, replacement: 'onnxruntime-web/wasm' }],
  },
  build: {
    target: 'es2022',
    // The transformers.js chunk (about 540 KB) only loads in the model worker, so raise the warning limit
    chunkSizeWarningLimit: 600,
  },
});
