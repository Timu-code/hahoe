import { wrap } from 'comlink';
import type { Detector } from '@hahoe/core';
import type { Finds } from '@hahoe/en';
import { LANGUAGE } from '@hahoe/texts';
import type { InitOptions, ModelWorkerApi } from './model.worker';
import { startWorker } from './blob-worker';
import workerUrl from './model.worker.ts?worker&url';

/** The worker the models run in, and what finds with those that are loaded */
export interface PageModels {
  load(language: Finds): Promise<void>;
  /** For the text of the page, where a newer text ends the scan of an older one */
  page: Detector;
  /** For the shortcuts of the Windows program, whose text must be scanned whole or not at all */
  shortcut: Detector;
}

/**
 * Start the worker of the NER models. Aborting the signal stops it, whether it is loading a model or running one, and
 * frees its memory. A detection for the page still running then never settles; main.ts has moved on to a newer one by then.
 */
export async function startModels(opts: InitOptions, signal: AbortSignal): Promise<PageModels> {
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
  // Only the races below read this; while no model loads, an abort just stops the worker
  failed.catch(() => {});
  const api = wrap<ModelWorkerApi>(worker);
  await Promise.race([api.init(opts), failed]);
  const kind = { name: 'hahoe-models', source: 'model' } as const;
  return {
    load: (language) => Promise.race([api.load(language), failed]),
    // null means a newer text replaced this one; main.ts drops that result anyway
    page: { ...kind, detect: async (text) => (await api.detect(text, 'page', LANGUAGE)) ?? [] },
    shortcut: {
      ...kind,
      detect: async (text) => {
        const spans = await Promise.race([api.detect(text, 'shortcut', LANGUAGE), failed]);
        if (!spans) throw new Error('A newer shortcut took over');
        return spans;
      },
    },
  };
}
