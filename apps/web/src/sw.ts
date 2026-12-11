/**
 * The service worker. vite-plugin-pwa bundles it and fills in the precache list (see vite.config.ts).
 *
 * It keeps offline copies of the page, the NER model and the WASM runtime, and serves them with the
 * headers that make the page cross-origin isolated. GitHub Pages cannot send these headers, and without
 * them there is no SharedArrayBuffer, so ONNX Runtime would run the model on one thread only.
 * The first visit is not isolated: the service worker only takes over once the page has loaded.
 */
import { clientsClaim } from 'workbox-core';
import { addPlugins, cleanupOutdatedCaches, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';

declare const self: typeof globalThis & { __WB_MANIFEST: (string | PrecacheEntry)[] };

/** The response with the isolation headers. Every file the page loads is its own, so require-corp blocks nothing. */
function isolated(response: Response): Response {
  // An opaque or network error response cannot be rebuilt; the precache holds neither
  if (response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

addPlugins([{ handlerWillRespond: async ({ response }) => isolated(response) }]);
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
// Control the page on the first visit, so it can wait for the precache before loading the model (src/offline.ts).
// A new version still waits until every tab is closed: there is no skipWaiting.
clientsClaim();
