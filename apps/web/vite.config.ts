import { defineConfig, type Plugin } from 'vite';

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
  plugins: [csp()],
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
