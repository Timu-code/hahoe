/**
 * Pictures and PDFs uploaded on AI sites. A content script cannot run the models that read them, so it
 * hands the file over in parts, gets the text, and after masking it gets the painted file back in parts.
 * Loaded when the first such file comes, since PDF.js comes with it.
 */
import { browser } from 'wxt/browser';
import { wrap, type Remote } from 'comlink';
import { UnreadableFile, type MaskedFile } from '@hahoe/files';
import { openPages, type Pages } from '@hahoe/files/pages';
import { decodeParts, encodePart, partsOf } from '../../lib/base64';
import type { PagesAnswer, PagesStep } from '../../lib/messages';
import { OCR_PATHS } from '@hahoe/files/ocr-model';
import { setLanguage } from '@hahoe/texts';
import { DownloadFailed, haveFiles, siteFile } from '@hahoe/ui/site-files';
import type { OcrWorkerApi } from '../../lib/ocr.worker';

/** Pages of a PDF read at most: the user waits for the upload meanwhile */
const MAX_PAGES = 40;
/** A file nobody asked about for this long is dropped, as when its tab was closed */
const FORGET_MS = 10 * 60_000;

// PDF.js draws a page over several frames, and a document that never shows gets no frames
window.requestAnimationFrame = (run) => window.setTimeout(() => run(performance.now()), 0);

interface Held {
  parts: string[];
  pages?: Pages;
  masked?: MaskedFile;
  timer?: ReturnType<typeof setTimeout>;
}
const held = new Map<string, Held>();

function drop(id: string) {
  const file = held.get(id);
  clearTimeout(file?.timer);
  file?.pages?.close();
  held.delete(id);
}

const root = () => browser.runtime.getURL('/');

/** Reading one page takes seconds. A worker that has not answered by then will not. */
const READ_MS = 3 * 60_000;

async function startReader(): Promise<{ read: Remote<OcrWorkerApi>['read']; stop: () => void }> {
  const worker = new Worker(new URL('../../lib/ocr.worker.ts', import.meta.url), { type: 'module', name: 'hahoe-ocr' });
  const failed = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (e) => reject(new Error(e.message || 'The reading worker failed to start')), { once: true });
  });
  failed.catch(() => {});
  const api = wrap<OcrWorkerApi>(worker);
  try {
    await Promise.race([api.init(root()), failed]);
  } catch (err) {
    worker.terminate();
    throw err;
  }
  // Without an answer the files after this one would wait for ever
  const read = ((...args: Parameters<typeof api.read>) => {
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('The reading worker gives no answer')), READ_MS)));
    return Promise.race([api.read(...args), failed, late]).finally(() => clearTimeout(timer));
  }) as typeof api.read;
  return { read, stop: () => worker.terminate() };
}

/** Files are read and painted one at a time: each takes the memory of its pages and the models */
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.catch(() => {});
  return run;
}

async function read(file: Held, name: string, type: string): Promise<PagesAnswer> {
  let reader: ReturnType<typeof startReader> | undefined;
  try {
    // Downloaded here first, so a failure is told apart from a file that cannot be read. The worker then finds them in the cache.
    try {
      for (const path of OCR_PATHS.keys()) await siteFile(path);
    } catch (err) {
      if (!(err instanceof DownloadFailed)) throw err;
      console.error(err);
      file.parts = [];
      return { failed: 'download' };
    }
    const bytes = decodeParts(file.parts);
    file.parts = [];
    file.pages = await openPages(
      { name, type, bytes },
      {
        read: async (image, known) => (await (reader ??= startReader())).read(image, known),
        pdfWorker: async () => new Worker(browser.runtime.getURL('/pdf/pdf.worker.mjs' as '/'), { type: 'module', name: 'hahoe-pdf' }),
        pdfFiles: `${root()}pdf/`,
        maxPages: MAX_PAGES,
      },
    );
    return { text: file.pages.text };
  } catch (err) {
    if (err instanceof UnreadableFile) return { unreadable: err.reason };
    throw err;
  } finally {
    void reader?.then((r) => r.stop()).catch(() => {});
  }
}

export async function handlePages(id: string, step: PagesStep): Promise<PagesAnswer> {
  if (step.do === 'drop') {
    drop(id);
    return {};
  }
  if (step.do === 'models') return { download: !(await haveFiles(OCR_PATHS.keys())) };
  const file: Held = held.get(id) ?? { parts: [] };
  if (!held.has(id)) {
    if (step.do !== 'put') throw new Error('The file is not here any more');
    held.set(id, file);
  }
  clearTimeout(file.timer);
  try {
    switch (step.do) {
      case 'put':
        file.parts.push(step.data);
        return {};
      case 'read':
        return await inTurn(() => read(file, step.name, step.fileType));
      case 'save': {
        file.masked = await inTurn(() => {
          setLanguage(step.language);
          return file.pages!.save(step.name, step.spans);
        });
        const { name, type, bytes } = file.masked;
        return { file: { name, type, parts: partsOf(bytes) } };
      }
      case 'get':
        return { data: encodePart(file.masked!.bytes, step.part) };
      default:
        throw new Error('Not a step');
    }
  } finally {
    if (held.get(id) === file) file.timer = setTimeout(() => drop(id), FORGET_MS);
  }
}
