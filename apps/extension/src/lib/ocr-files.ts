/**
 * The models that read pictures do not ship inside the extension: most people never upload one, and they
 * would double its size. They are downloaded from the demo site the first time a picture or a PDF is
 * uploaded, checked against the SHA-256 the extension was built with, and kept in the extension's cache.
 * Only these fixed files are requested. Nothing of the user goes along.
 */
import { OCR_PATHS } from '@hahoe/files/ocr-model';

/** The demo site, which serves the same files (scripts/fetch-model.mjs). In the CSP's connect-src too. */
export const OCR_SITE = 'https://timu-code.github.io/hahoe/';
/**
 * The address the demo site moves to. The old one will then only lead to it, which a fetch from an extension may not
 * follow: GitHub sends that answer without CORS headers. So this one is asked when the other has no answer.
 */
export const NEW_SITE = 'https://hahoe.timu.kr/';
const CACHE = 'hahoe-ocr-models';

/** The models could not be downloaded or did not match */
export class OcrDownloadFailed extends Error {
  constructor(path: string, why: string) {
    super(`Could not download ${path}: ${why}`);
    this.name = 'OcrDownloadFailed';
  }
}

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

const urlOf = (path: string) => new URL(path, OCR_SITE).href;

/** Whether every file is in the cache already, so nothing has to be downloaded */
export async function haveOcrFiles(): Promise<boolean> {
  const cache = await caches.open(CACHE);
  for (const path of OCR_PATHS.keys()) if (!(await cache.match(urlOf(path)))) return false;
  return true;
}

/** One of the files, from the cache or else downloaded. Throws OcrDownloadFailed. */
export async function ocrFile(path: string): Promise<ArrayBuffer> {
  const want = OCR_PATHS.get(path);
  if (!want) throw new Error(`Not a file of the reading models: ${path}`);
  const url = urlOf(path);
  const cache = await caches.open(CACHE);
  const kept = await cache.match(url);
  if (kept) {
    const bytes = await kept.arrayBuffer();
    if ((await sha256(bytes)) === want) return bytes;
    await cache.delete(url);
  }
  const bytes = await download(OCR_SITE, path, want).catch(() => download(NEW_SITE, path, want));
  await cache.put(url, new Response(bytes));
  return bytes;
}

async function download(site: string, path: string, want: string): Promise<ArrayBuffer> {
  let res: Response;
  try {
    // No cookies, no referrer: the request says no more than which file
    res = await fetch(site + path, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch (err) {
    throw new OcrDownloadFailed(path, err instanceof Error ? err.message : String(err));
  }
  if (!res.ok) throw new OcrDownloadFailed(path, `HTTP ${res.status}`);
  const bytes = await res.arrayBuffer();
  if ((await sha256(bytes)) !== want) throw new OcrDownloadFailed(path, 'the file is not the one expected');
  return bytes;
}
