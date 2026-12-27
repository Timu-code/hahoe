import { wrap } from 'comlink';
import type { Span } from '@hahoe/core';
import type { Finds } from '@hahoe/en';
import type { ModelWorkerApi } from './model.worker';

/** The worker the models run in */
export interface ExtensionModels {
  load(language: Finds): Promise<void>;
  /** Null when a newer text on the same channel took over */
  detect(text: string, channel: string, screens: Finds): Promise<Span[] | null>;
}

/**
 * Start the worker of the NER models, and stop it once the signal is aborted. Extension pages can start a worker from
 * their own URL, so no blob URL is needed as on the web page.
 */
export async function startModels(signal: AbortSignal): Promise<ExtensionModels> {
  const worker = new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module', name: 'hahoe-model' });
  const failed = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (e) => reject(new Error(e.message || 'The model worker failed to start')), {
      once: true,
    });
    signal.addEventListener('abort', () => {
      worker.terminate();
      reject(signal.reason);
    }, { once: true });
  });
  // Only the races below read this
  failed.catch(() => {});
  const api = wrap<ModelWorkerApi>(worker);
  // The page's own origin is the extension root, which holds models/ and ort/
  await Promise.race([api.init(new URL('/', location.href).href), failed]);
  return {
    load: (language) => Promise.race([api.load(language), failed]),
    // A stopped worker answers no more, and a paste may be waiting for it
    detect: (text, channel, screens) => Promise.race([api.detect(text, channel, screens), failed]),
  };
}
