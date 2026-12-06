import { proxy, wrap } from 'comlink';
import type { Detector } from '@hahoe/core';
import type { InitOptions, ModelWorkerApi } from './model.worker';
import workerUrl from './model.worker.ts?worker&url';

/**
 * Start the model worker inside a blob URL.
 * A worker loaded from its own URL takes its CSP from its HTTP response, and GitHub Pages sends none:
 * the policy only lives in this page's <meta> tag. A blob worker inherits the page's policy instead,
 * so connect-src 'self' keeps covering the model code. The blob only imports the real worker script.
 */
function startModelWorker(): Worker {
  const src = new URL(workerUrl, document.baseURI).href;
  const blob = new Blob([`import ${JSON.stringify(src)};\n`], { type: 'text/javascript' });
  return new Worker(URL.createObjectURL(blob), { type: 'module', name: 'hahoe-model' });
}

/** Load the NER model in a worker and return a detector that forwards to it. */
export async function loadModelDetector(opts: InitOptions, progress?: (info: unknown) => void): Promise<Detector> {
  const worker = startModelWorker();
  const failed = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (e) => reject(new Error(e.message || 'The model worker failed to start')), {
      once: true,
    });
  });
  const api = wrap<ModelWorkerApi>(worker);
  await Promise.race([api.init(opts, progress ? proxy(progress) : undefined), failed]);
  return {
    name: 'koelectra-ko-pii-ner',
    source: 'model',
    detect: (text) => api.detect(text),
  };
}
