import { wrap, type Remote } from 'comlink';
import type { ModelWorkerApi } from './model.worker';

/**
 * Load the NER model in a worker. Extension pages can start a worker from their own URL, so no
 * blob URL is needed as on the web page.
 */
export async function startModel(): Promise<Remote<ModelWorkerApi>> {
  const worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module', name: 'hahoe-model' });
  const failed = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (e) => reject(new Error(e.message || 'The model worker failed to start')), {
      once: true,
    });
  });
  const api = wrap<ModelWorkerApi>(worker);
  // The page's own origin is the extension root, which holds models/ and ort/
  await Promise.race([api.init(new URL('/', location.href).href), failed]);
  return api;
}
