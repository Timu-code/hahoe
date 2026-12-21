/**
 * The service worker. vite-plugin-pwa bundles it and fills in the precache list (see vite.config.ts).
 *
 * It keeps offline copies of the page, the NER model and the WASM runtime, and serves them with the
 * headers that make the page cross-origin isolated. GitHub Pages cannot send these headers, and without
 * them there is no SharedArrayBuffer, so ONNX Runtime would run the model on one thread only.
 * The first visit is not isolated: the service worker only takes over once the page has loaded.
 *
 * The page is saved when the service worker installs. The model and the runtime (29 MB unpacked), and
 * what reads pictures and PDFs (up to 20 MB), are saved the first time the page loads them, so a visitor who turns the model off never downloads them,
 * not even when a new version replaces them.
 *
 * It also takes the text shared to the installed app from another app (share_target in vite.config.ts).
 */
import { clientsClaim } from 'workbox-core';
import { addPlugins, cleanupOutdatedCaches, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';

declare const self: typeof globalThis & { __WB_MANIFEST: (string | PrecacheEntry)[]; registration: { scope: string } };

/** The parts of the service worker events used here: the project's types are the page's, not a worker's */
interface WaitingEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}
interface RequestEvent extends WaitingEvent {
  request: Request;
  respondWith(response: Response | Promise<Response>): void;
}
interface PostedEvent extends WaitingEvent {
  data: unknown;
  /** A page has its address; another service worker or a message port has none */
  source: { url?: string; postMessage(message: unknown): void } | null;
}

/** The response with the isolation headers. Every file the page loads is its own, so require-corp blocks nothing. */
function isolated(response: Response): Response {
  // An opaque or network error response cannot be rebuilt; the precache holds neither
  if (response.status === 0) return response;
  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/** Files only the models need, or only an opened picture or PDF does, saved on first use */
const MODEL_CACHE = 'hahoe-model';
const forModel = (url: string) => /^(models|ort|pdf)\/|^assets\/(pages|ocr\.worker)-/.test(url);
const entries = self.__WB_MANIFEST.map((e) => (typeof e === 'string' ? { url: e, revision: null } : e));
/**
 * Address of each model file, and the key it is saved under. The key holds the file's revision, so a new
 * model or runtime is downloaded again instead of served from the old copy.
 */
const modelFiles = new Map(
  entries
    .filter((e) => forModel(e.url))
    .map((e) => {
      const url = new URL(e.url, self.registration.scope).href;
      return [url, e.revision ? `${url}?rev=${e.revision}` : url] as const;
    }),
);

async function modelFile(event: RequestEvent, key: string): Promise<Response> {
  const cache = await caches.open(MODEL_CACHE);
  const saved = await cache.match(key);
  if (saved) return isolated(saved);
  const response = await fetch(event.request);
  if (response.ok) event.waitUntil(cache.put(key, response.clone()));
  // The runtime starts its threads from ort/*.mjs, and they need the headers too
  return isolated(response);
}

/**
 * Text shared from another app. Android posts it to the app as a form, and only this worker answers the
 * post: GitHub Pages cannot take one, and a GET would put the text in the address and the history.
 * The worker opens the page and hands the text over once the page asks, so it is never saved or sent.
 */
const SHARE = new URL('share', self.registration.scope).href;
let shareWaiting: { text: Promise<string>; done: () => void } | null = null;

function sharedText(form: FormData): string {
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };
  const text = field('text');
  // Apps often repeat the subject or the link in the text
  return [field('title'), text, field('url')].filter((part, i) => part && (i === 1 || !text.includes(part))).join('\n');
}

function receiveShare(event: RequestEvent) {
  const text = event.request.formData().then(sharedText, () => '');
  event.respondWith(Response.redirect(`${self.registration.scope}#shared`, 303));
  event.waitUntil(
    new Promise<void>((resolve) => {
      shareWaiting?.done();
      // Dropped if the page never asks for it
      const timer = setTimeout(() => done(), 60_000);
      const done = () => {
        clearTimeout(timer);
        if (shareWaiting?.done === done) shareWaiting = null;
        resolve();
      };
      shareWaiting = { text, done };
    }),
  );
}

// The page opened with #shared asks for the text (src/share.ts). It gets an empty one if none is waiting.
// Only a page of this app gets it: other projects on the same site can message this worker too.
self.addEventListener('message', (e: Event) => {
  const event = e as PostedEvent;
  const source = event.source;
  if (event.data !== 'share-ready' || !source?.url?.startsWith(self.registration.scope)) return;
  const waiting = shareWaiting;
  shareWaiting = null;
  const text = waiting ? waiting.text : Promise.resolve('');
  event.waitUntil(text.then((t) => source.postMessage({ type: 'shared', text: t })).finally(() => waiting?.done()));
});

self.addEventListener('fetch', (e) => {
  const event = e as RequestEvent;
  if (event.request.method === 'POST' && event.request.url === SHARE) return receiveShare(event);
  const key = modelFiles.get(event.request.url);
  if (key && event.request.method === 'GET') event.respondWith(modelFile(event, key));
});

// A new version takes over only once every tab is closed, so no page still needs the old copies
self.addEventListener('activate', (e) => {
  (e as WaitingEvent).waitUntil(
    (async () => {
      const keep = new Set(modelFiles.values());
      const cache = await caches.open(MODEL_CACHE);
      for (const request of await cache.keys()) if (!keep.has(request.url)) await cache.delete(request);
    })(),
  );
});

addPlugins([{ handlerWillRespond: async ({ response }) => isolated(response) }]);
precacheAndRoute(entries.filter((e) => !forModel(e.url)));
cleanupOutdatedCaches();
// Control the page on the first visit, so the model it loads goes through this worker and is saved.
// A new version still waits until every tab is closed: there is no skipWaiting.
clientsClaim();
