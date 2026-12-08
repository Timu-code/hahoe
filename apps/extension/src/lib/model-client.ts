import { wrap } from 'comlink';
import type { Detector } from '@hahoe/core';
import type { ModelWorkerApi } from './model.worker';

/**
 * Load the NER model in a worker and return a detector that forwards to it.
 * Extension pages can start a worker from their own URL, so no blob URL is needed as on the web page.
 */
export async function loadModelDetector(): Promise<Detector> {
  const worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module', name: 'hahoe-model' });
  const failed = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (e) => reject(new Error(e.message || 'The model worker failed to start')), {
      once: true,
    });
  });
  const api = wrap<ModelWorkerApi>(worker);
  // The panel's own origin is the extension root, which holds models/ and ort/
  await Promise.race([api.init(new URL('/', location.href).href), failed]);
  return {
    name: 'koelectra-ko-pii-ner',
    source: 'model',
    // null means a newer text replaced this one; the panel drops that result anyway
    detect: async (text) => (await api.detect(text)) ?? [],
  };
}
