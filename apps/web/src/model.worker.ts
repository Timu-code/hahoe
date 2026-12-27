/**
 * Runs the NER models off the main thread, so typing stays smooth while long text is scanned.
 * model-client.ts starts it inside a blob worker (see startWorker) so the page’s CSP still applies here.
 */
import { expose } from 'comlink';
import { env } from '@huggingface/transformers';
import { wasmThreads } from '@hahoe/ko/model';
import { OFFERED } from '@hahoe/texts/language';
import { createModels } from '@hahoe/ui/model-worker';
import { downloadEnglish, SITE_FILES, siteFile } from '@hahoe/ui/site-files';
import { startThreadsFromBlob } from './blob-worker';

export interface InitOptions {
  /** URL of the site root, where models/ and ort/ live */
  base: string;
  /** Let transformers.js keep its own copy in Cache Storage. Off when the service worker already caches the files. */
  browserCache: boolean;
  /** Start the runtime's threads from a blob: the window of the Windows program cannot load a script for them by its address */
  blobThreads: boolean;
  /** Download the model for English from the demo site once a text needs it: the Windows program holds only the one for Korean */
  downloads: boolean;
}

let downloads = false;

const api = {
  async init(opts: InitOptions): Promise<void> {
    downloads = opts.downloads;
    // Load the models and the WASM runtime from this site only (no external requests, but for what the program downloads).
    // See npm run fetch-model.
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    // transformers.js 4 skips the local lookup when localModelPath is an http(s) URL, so keep it relative.
    // A blob worker cannot resolve relative URLs, so resolve them against the site root here.
    env.localModelPath = 'models/';
    const resolve = (path: string) => new URL(path, opts.base);
    env.fetch = async (input, init) => {
      const path = String(input);
      return OFFERED && downloads && SITE_FILES.has(path) ? new Response(await siteFile(path)) : fetch(resolve(path), init);
    };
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
  },
  ...createModels(async () => {
    if (downloads) await downloadEnglish();
  }),
};

export type ModelWorkerApi = typeof api;

expose(api);
