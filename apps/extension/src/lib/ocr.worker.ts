/** Reads the text in pictures off the main thread of the offscreen document, with models downloaded the first time (packages/ui/src/site-files.ts) */
import { expose } from 'comlink';
import * as ort from 'onnxruntime-web';
import { readLines, type OcrModels, type Pixels, type ReadOptions, type TextLine } from '@hahoe/files/ocr';
import { loadOcrModels } from '@hahoe/files/ocr-model';
import { wasmThreads } from '@hahoe/ko/threads';
import { siteFile } from '@hahoe/ui/site-files';

let models: OcrModels | null = null;

const api = {
  /** base: the extension root, as in model.worker.ts */
  async init(base: string): Promise<void> {
    ort.env.wasm.wasmPaths = new URL('ort/', base).href;
    ort.env.wasm.numThreads = wasmThreads();
    models = await loadOcrModels(ort, siteFile);
  },
  async read(image: Pixels, known: ReadOptions['known']): Promise<TextLine[]> {
    if (!models) throw new Error('The reading models are not loaded yet');
    return readLines(image, models, { known });
  },
};

export type OcrWorkerApi = typeof api;

expose(api);
