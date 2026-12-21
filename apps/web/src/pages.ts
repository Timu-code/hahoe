/** Opens pictures and PDFs. Loaded with PDF.js when one is opened first, so other visitors do not download it. */
import { proxy, wrap, type Remote } from 'comlink';
import type { DocumentFile } from '@hahoe/files';
import { openPages, type Pages, type PagesTools } from '@hahoe/files/pages';
import { startWorker } from './blob-worker';
import type { OcrWorkerApi } from './ocr.worker';
import ocrWorkerUrl from './ocr.worker.ts?worker&url';

async function startReader(base: string, blobThreads: boolean): Promise<{ api: Remote<OcrWorkerApi>; stop: () => void }> {
  const worker = await startWorker(ocrWorkerUrl, 'ocr');
  const failed = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (e) => reject(new Error(e.message || 'The reading worker failed to start')), { once: true });
  });
  failed.catch(() => {});
  const api = wrap<OcrWorkerApi>(worker);
  await Promise.race([api.init({ base, blobThreads }), failed]);
  return { api, stop: () => worker.terminate() };
}

/** PDF.js's worker, from a blob like the others, so the page's policy covers it (src/blob-worker.ts) */
async function pdfWorker(base: string): Promise<Worker> {
  const res = await fetch(new URL('pdf/pdf.worker.mjs', base));
  if (!res.ok) throw new Error(`Could not load the PDF worker (HTTP ${res.status})`);
  const url = URL.createObjectURL(new Blob([await res.text()], { type: 'text/javascript' }));
  return new Worker(url, { type: 'module', name: 'hahoe-pdf' });
}

export async function open(file: DocumentFile, opts: { base: string; blobThreads: boolean; progress: PagesTools['progress'] }): Promise<Pages> {
  let reader: ReturnType<typeof startReader> | undefined;
  try {
    return await openPages(file, {
      async read(image, known, progress) {
        reader ??= startReader(opts.base, opts.blobThreads);
        const { api } = await reader;
        return api.read(image, known, proxy(progress));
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
