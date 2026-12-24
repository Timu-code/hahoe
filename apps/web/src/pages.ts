/** Opens pictures and PDFs. Loaded with PDF.js when one is opened first, so other visitors do not download it. */
import { proxy, wrap, type Remote } from 'comlink';
import type { DocumentFile } from '@hahoe/files';
import { openPages, type Pages, type PagesTools } from '@hahoe/files/pages';
import { blobOf, startWorker } from './blob-worker';
import type { OcrWorkerApi } from './ocr.worker';
import ocrWorkerUrl from './ocr.worker.ts?worker&url';

async function startReader(base: string, blobThreads: boolean): Promise<{ api: Remote<OcrWorkerApi>; stop: () => void }> {
  const worker = await startWorker(ocrWorkerUrl, 'ocr');
  const failed = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (e) => reject(new Error(e.message || 'The reading worker failed to start')), { once: true });
  });
  failed.catch(() => {});
  const api = wrap<OcrWorkerApi>(worker);
  try {
    await Promise.race([api.init({ base, blobThreads }), failed]);
  } catch (err) {
    worker.terminate();
    throw err;
  }
  return { api, stop: () => worker.terminate() };
}

/** PDF.js's worker, from a blob like the others, so the page's policy covers it (src/blob-worker.ts) */
async function pdfWorker(base: string): Promise<Worker> {
  return new Worker(await blobOf(new URL('pdf/pdf.worker.mjs', base).href), { type: 'module', name: 'hahoe-pdf' });
}

export async function open(file: DocumentFile, opts: { base: string; blobThreads: boolean; progress: PagesTools['progress'] }): Promise<Pages> {
  let reader: ReturnType<typeof startReader> | undefined;
  try {
    return await openPages(file, {
      async read(image, known, progress) {
        reader ??= startReader(opts.base, opts.blobThreads);
        const { api } = await reader;
        // Progress comes over a channel of its own. In Safari it can arrive after the text, and would then stay on the screen.
        let reading = true;
        const show = (done: number, total: number) => {
          if (reading) progress(done, total);
        };
        try {
          return await api.read(image, known, proxy(show));
        } finally {
          reading = false;
        }
      },
      pdfWorker: () => pdfWorker(opts.base),
      pdfFiles: new URL('pdf/', opts.base).href,
      progress: opts.progress,
    });
  } finally {
    // The models take memory and are rarely needed twice in a row
    void reader?.then((r) => r.stop()).catch(() => {});
  }
}
