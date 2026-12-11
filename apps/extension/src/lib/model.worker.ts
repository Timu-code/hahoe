/**
 * Runs the NER model off the main thread of the offscreen document.
 * The model and the WASM runtime ship inside the extension: nothing is downloaded, and the
 * extension's CSP (connect-src 'self') would block any download anyway.
 */
import { expose } from 'comlink';
import { env } from '@huggingface/transformers';
import type { Span } from '@hahoe/core';
import { createModelDetector, type ModelDetector } from '@hahoe/ko/model';

let detector: ModelDetector | null = null;
/**
 * The scan in progress for each channel. A newer text on the same channel aborts the older scan, so
 * edits in the side panel do not queue up, while a paste on an AI site is never cut short by them.
 */
const current = new Map<string, AbortController>();

const api = {
  /** base: the extension root (chrome-extension://<id>/), where models/ and ort/ live */
  async init(base: string): Promise<void> {
    env.allowRemoteModels = false;
    env.allowLocalModels = true;
    // Same setup as apps/web/src/model.worker.ts: a relative model path, resolved against the root here
    env.localModelPath = 'models/';
    env.fetch = (input, init) => fetch(new URL(String(input), base), init);
    // The files are already on disk in the extension, so no second copy in Cache Storage
    env.useBrowserCache = false;
    const wasm = env.backends.onnx.wasm!;
    wasm.wasmPaths = new URL('ort/', base).href;
    // Several threads only when the page is cross-origin isolated (see the manifest in wxt.config.ts);
    // half the logical cores, at most 4, which is also ONNX Runtime's own default.
    wasm.numThreads = crossOriginIsolated ? Math.min(4, Math.max(1, Math.floor(navigator.hardwareConcurrency / 2))) : 1;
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
    } finally {
      if (current.get(channel) === controller) current.delete(channel);
    }
  },
};

export type ModelWorkerApi = typeof api;

expose(api);
