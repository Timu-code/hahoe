import { wrap } from 'comlink';
import type { Detector } from '@hahoe/core';
import type { InitOptions, ModelWorkerApi } from './model.worker';
import { startWorker } from './blob-worker';
import workerUrl from './model.worker.ts?worker&url';

/** The model for the page, and for the shortcuts of the desktop program, whose text must be scanned whole or not at all */
export interface PageModel extends Detector {
  forShortcut: Detector;
}

/**
 * Load the NER model in a worker and return a detector that forwards to it.
 * Aborting the signal stops the worker, whether it is still loading or already running, and frees its memory.
 * A detection still running then never settles; main.ts has moved on to a newer one by then.
 */
export async function loadModelDetector(opts: InitOptions, signal: AbortSignal): Promise<PageModel> {
  const worker = await startWorker(workerUrl, 'model');
  const failed = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (e) => reject(new Error(e.message || 'The model worker failed to start')), {
      once: true,
    });
    const stop = () => {
      worker.terminate();
      reject(signal.reason);
    };
    if (signal.aborted) stop();
    else signal.addEventListener('abort', stop, { once: true });
  });
  // Only the race below reads this; once the model has loaded, an abort just stops the worker
  failed.catch(() => {});
  const api = wrap<ModelWorkerApi>(worker);
  await Promise.race([api.init(opts), failed]);
  const kind = { name: 'hahoe-ko-pii-ner', source: 'model' } as const;
  return {
    ...kind,
    // null means a newer text replaced this one; main.ts drops that result anyway
    detect: async (text) => (await api.detect(text, 'page')) ?? [],
    forShortcut: {
      ...kind,
      detect: async (text) => {
        const spans = await api.detect(text, 'shortcut');
        if (!spans) throw new Error('A newer shortcut took over');
        return spans;
      },
    },
  };
}
