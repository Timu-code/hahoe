/** Reads the text in pictures off the main thread. main.ts starts it when a picture or a PDF is opened (src/pages.ts). */
import { expose } from 'comlink';
import * as ort from 'onnxruntime-web';
import { readLines, type OcrModels, type Pixels, type ReadOptions, type TextLine } from '@hahoe/files/ocr';
import { fromSite, loadOcrModels } from '@hahoe/files/ocr-model';
import { wasmThreads } from '@hahoe/ko/threads';
import { startThreadsFromBlob } from './blob-worker';
import type { InitOptions } from './model.worker';

let models: OcrModels | null = null;

const api = {
  async init({ base, blobThreads }: Pick<InitOptions, 'base' | 'blobThreads'>): Promise<void> {
    ort.env.wasm.wasmPaths = new URL('ort/', base).href;
    ort.env.wasm.numThreads = wasmThreads();
    if (blobThreads) await startThreadsFromBlob(new URL('ort/ort-wasm-simd-threaded.mjs', base));
    models = await loadOcrModels(ort, fromSite(base));
  },
  async read(image: Pixels, known: ReadOptions['known'], progress: ReadOptions['progress']): Promise<TextLine[]> {
    if (!models) throw new Error('The reading models are not loaded yet');
    return readLines(image, models, { known, progress });
  },
};

export type OcrWorkerApi = typeof api;

expose(api);
