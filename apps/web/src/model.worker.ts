/**
 * Runs the NER model off the main thread, so typing stays smooth while long text is scanned.
 * main.ts starts it inside a blob worker (see startModelWorker) so the page's CSP still applies here.
 */
import { expose } from 'comlink';
import { env } from '@huggingface/transformers';
import type { Detector, Span } from '@hahoe/core';
import { createModelDetector } from '@hahoe/ko/model';

export interface InitOptions {
  /** URL of the site root, where models/ and ort/ live */
  base: string;
  /** Let transformers.js keep its own copy in Cache Storage. Off when the service worker already caches the files. */
  browserCache: boolean;
}

let detector: Detector | null = null;

const api = {
  async init(opts: InitOptions, progress?: (info: unknown) => void): Promise<void> {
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
    wasm.numThreads = 1;
    detector = await createModelDetector({ progress });
  },

  async detect(text: string): Promise<Span[]> {
    if (!detector) throw new Error('The model is not loaded yet');
    return detector.detect(text);
  },
};

export type ModelWorkerApi = typeof api;

expose(api);
