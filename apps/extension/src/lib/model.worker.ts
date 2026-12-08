/**
 * Runs the NER model off the panel's main thread, so typing stays smooth while long text is scanned.
 * The model and the WASM runtime ship inside the extension: nothing is downloaded, and the
 * extension's CSP (connect-src 'self') would block any download anyway.
 */
import { expose } from 'comlink';
import { env } from '@huggingface/transformers';
import type { Span } from '@hahoe/core';
import { createModelDetector, type ModelDetector } from '@hahoe/ko/model';

let detector: ModelDetector | null = null;
/** The scan in progress. A newer text aborts it, so edits to a long text do not queue up scans. */
let current: AbortController | null = null;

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
    wasm.numThreads = 1;
    detector = await createModelDetector();
  },

  /** Spans in text, or null if a newer call replaced this one before it finished. */
  async detect(text: string): Promise<Span[] | null> {
    if (!detector) throw new Error('The model is not loaded yet');
    current?.abort();
    const controller = new AbortController();
    current = controller;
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
