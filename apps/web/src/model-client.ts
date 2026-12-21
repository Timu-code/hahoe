import { wrap } from 'comlink';
import type { Detector } from '@hahoe/core';
import type { InitOptions, ModelWorkerApi } from './model.worker';
import workerUrl from './model.worker.ts?worker&url';

/**
 * Start the model worker inside a blob URL.
 * A worker loaded from its own URL takes its CSP from its HTTP response, and GitHub Pages sends none:
 * the policy only lives in this page's <meta> tag. A blob worker inherits the page's policy instead,
 * so connect-src 'self' keeps covering the model code.
 *
 * In the build the blob holds the worker code itself, fetched by this page. Firefox does not send a
 * blob worker's imports through the service worker, so importing the script from the blob fails offline.
 * This works because the built worker is a single file with no relative imports (the end-to-end tests
 * would catch a change). The dev server splits the worker into modules with root-relative imports,
 * which a blob URL cannot resolve, so in dev the blob imports the script instead.
 */
async function startModelWorker(): Promise<Worker> {
  const src = new URL(workerUrl, document.baseURI).href;
  let code = `import ${JSON.stringify(src)};\n`;
  if (import.meta.env.PROD) {
    const res = await fetch(src);
    if (!res.ok) throw new Error(`Could not load the model worker (HTTP ${res.status})`);
    code = await res.text();
  }
  const blob = new Blob([code], { type: 'text/javascript' });
  return new Worker(URL.createObjectURL(blob), { type: 'module', name: 'hahoe-model' });
}

/** The model for the page, and for the shortcuts of the Windows program, whose text must be scanned whole or not at all */
export interface PageModel extends Detector {
  forShortcut: Detector;
}

/**
 * Load the NER model in a worker and return a detector that forwards to it.
 * Aborting the signal stops the worker, whether it is still loading or already running, and frees its memory.
 * A detection still running then never settles; main.ts has moved on to a newer one by then.
 */
export async function loadModelDetector(opts: InitOptions, signal: AbortSignal): Promise<PageModel> {
  const worker = await startModelWorker();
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
