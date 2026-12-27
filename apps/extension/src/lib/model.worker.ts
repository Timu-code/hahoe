/**
 * Runs the NER models off the main thread of the offscreen document.
 * The WASM runtime and the model for Korean ship inside the extension. The one for English, in a build that has it, is
 * downloaded the first time (packages/ui/src/site-files.ts).
 */
import { expose } from 'comlink';
import { env } from '@huggingface/transformers';
import { wasmThreads } from '@hahoe/ko/model';
import { OFFERED } from '@hahoe/texts/language';
import { createModels } from '@hahoe/ui/model-worker';
import { downloadEnglish, SITE_FILES, siteFile } from '@hahoe/ui/site-files';

const api = {
  /** base: the extension root (chrome-extension://<id>/), where models/ and ort/ live */
  init(base: string): void {
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    // Same setup as apps/web/src/model.worker.ts: a relative model path, resolved against the root here
    env.localModelPath = 'models/';
    env.fetch = async (input, init) => {
      const path = String(input);
      return OFFERED && SITE_FILES.has(path) ? new Response(await siteFile(path)) : fetch(new URL(path, base), init);
    };
    // The files are already on disk in the extension or in its cache, so no second copy in Cache Storage
    env.useBrowserCache = false;
    const wasm = env.backends.onnx.wasm!;
    wasm.wasmPaths = new URL('ort/', base).href;
    // Several threads, as the extension pages are cross-origin isolated (see the manifest in wxt.config.ts)
    wasm.numThreads = wasmThreads();
  },
  ...createModels(downloadEnglish),
};

export type ModelWorkerApi = typeof api;

expose(api);
