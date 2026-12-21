/**
 * Runs the NER model off the main thread, so typing stays smooth while long text is scanned.
 * main.ts starts it inside a blob worker (see startModelWorker) so the page's CSP still applies here.
 */
import { expose } from 'comlink';
import { env } from '@huggingface/transformers';
import type { Span } from '@hahoe/core';
import { createModelDetector, wasmThreads, type ModelDetector } from '@hahoe/ko/model';

export interface InitOptions {
  /** URL of the site root, where models/ and ort/ live */
  base: string;
  /** Let transformers.js keep its own copy in Cache Storage. Off when the service worker already caches the files. */
  browserCache: boolean;
  /** Start the runtime's threads from a blob: the window of the Windows program cannot load a script for them by its address */
  blobThreads: boolean;
}

/** ONNX Runtime starts each thread as `new Worker(address of this script)`: give it the script itself instead */
async function startThreadsFromBlob(script: URL): Promise<void> {
  const res = await fetch(script);
  if (!res.ok) throw new Error(`Could not load the runtime (HTTP ${res.status})`);
  const blob = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
  const FromAddress = globalThis.Worker;
  globalThis.Worker = class extends FromAddress {
    constructor(url: string | URL, options?: WorkerOptions) {
      super(String(url) === script.href ? blob : url, options);
    }
  };
}

let detector: ModelDetector | null = null;
/**
 * The scan in progress for each channel. A newer text on the same channel aborts it, so edits to a long text
 * do not queue up scans, while a paste from the Windows program is never cut short by them.
 */
const current = new Map<string, AbortController>();

const api = {
  async init(opts: InitOptions): Promise<void> {
    // Load the model and the WASM runtime from this site only (no external requests). See npm run fetch-model.
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    // transformers.js 4 skips the local lookup when localModelPath is an http(s) URL, so keep it relative.
    // A blob worker cannot resolve relative URLs, so resolve them against the site root here.
    env.localModelPath = 'models/';
    const resolve = (path: string) => new URL(path, opts.base);
    env.fetch = (input, init) => fetch(resolve(String(input)), init);
    // Cache Storage keys hit the same problem, so wrap the cache transformers.js would open itself.
    env.useBrowserCache = false;
    env.useCustomCache = opts.browserCache;
    if (opts.browserCache) {
      const cache = await caches.open(env.cacheKey);
      env.customCache = {
        match: (key) => cache.match(resolve(key)),
        put: (key, response) => cache.put(resolve(key), response),
      };
    }
    const wasm = env.backends.onnx.wasm!;
    wasm.wasmPaths = new URL('ort/', opts.base).href;
    // Several threads once the service worker serves the page with the isolation headers (src/sw.ts)
    wasm.numThreads = wasmThreads();
    if (opts.blobThreads) await startThreadsFromBlob(new URL('ort/ort-wasm-simd-threaded.mjs', opts.base));
    detector = await createModelDetector();
  },

  /** Spans in text, or null if a newer call on the same channel replaced this one before it finished. */
  async detect(text: string, channel: string): Promise<Span[] | null> {
    if (!detector) throw new Error('The model is not loaded yet');
    current.get(channel)?.abort();
    const controller = new AbortController();
    current.set(channel, controller);
    try {
      return await detector.detect(text, { signal: controller.signal });
    } catch (err) {
      if (controller.signal.aborted) return null;
      throw err;
    }
  },
};

export type ModelWorkerApi = typeof api;

expose(api);
