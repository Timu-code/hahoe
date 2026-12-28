/**
 * Models that do not ship inside the extension or the Windows program, as many people never need them. The extension goes
 * without those that read pictures, which would double its size, and both without the one for English texts, in a build that
 * has English. They are downloaded from the demo site when first needed, checked against the SHA-256 that the extension or
 * the program was built with, and kept in its cache.
 * Only these fixed files are requested. Nothing of the user goes along.
 */
import type { Finds } from '@hahoe/en';
import { ENGLISH_PATHS } from '@hahoe/en/model-files';
import { OCR_PATHS } from '@hahoe/files/ocr-model';
import { OFFERED } from '@hahoe/texts/language';

/** The demo site, which serves the same files (scripts/fetch-model.mjs). In the CSP's connect-src of both too. */
export const DEMO_SITE = 'https://timu-code.github.io/hahoe/';
/**
 * The address the demo site moves to. The old one will then only lead to it, which a fetch from the extension or the
 * program may not follow: GitHub sends that answer without CORS headers. So this one is asked when the other has no answer.
 */
export const NEW_SITE = 'https://hahoe.timu.kr/';
/** Named after those that read pictures, the first that were kept in it */
const CACHE = 'hahoe-ocr-models';

/** A download that is not done by then is given up. One that came to a stop would go on for ever, and never be tried again. */
const GIVE_UP_MS = 10 * 60_000;

/** Every file, by its path under the site, with its SHA-256 */
export const SITE_FILES: ReadonlyMap<string, string> = OFFERED ? new Map([...OCR_PATHS, ...ENGLISH_PATHS]) : OCR_PATHS;

/** A file could not be downloaded or did not match */
export class DownloadFailed extends Error {
  constructor(path: string, why: string) {
    super(`Could not download ${path}: ${why}`);
    this.name = 'DownloadFailed';
  }
}

async function sha256(bytes: ArrayBuffer): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}

const urlOf = (path: string) => new URL(path, DEMO_SITE).href;

/** Whether all of these are in the cache already, so nothing has to be downloaded */
export async function haveFiles(paths: Iterable<string>): Promise<boolean> {
  const cache = await caches.open(CACHE);
  for (const path of paths) if (!(await cache.match(urlOf(path)))) return false;
  return true;
}

/** Whether a model for these languages has to be downloaded first. The one for Korean ships with both. */
export const modelMissing = async (languages: readonly Finds[]): Promise<boolean> =>
  OFFERED && languages.includes('en') && !(await haveFiles(ENGLISH_PATHS.keys()));

/**
 * Gets the files of the model for English into the cache, before Transformers.js looks for them: once a file was not there,
 * it takes it for missing as long as it runs, and a later try would fail as well. Throws DownloadFailed.
 */
export async function downloadEnglish(): Promise<void> {
  if (OFFERED) for (const path of ENGLISH_PATHS.keys()) if (!(await haveFiles([path]))) await siteFile(path);
}

/** One of the files, from the cache or else downloaded. Throws DownloadFailed. */
export async function siteFile(path: string): Promise<ArrayBuffer> {
  const want = SITE_FILES.get(path);
  if (!want) throw new Error(`Not a file that is downloaded: ${path}`);
  const url = urlOf(path);
  const cache = await caches.open(CACHE);
  const kept = await cache.match(url);
  if (kept) {
    const bytes = await kept.arrayBuffer();
    if ((await sha256(bytes)) === want) return bytes;
    await cache.delete(url);
  }
  // For both addresses together
  const signal = AbortSignal.timeout(GIVE_UP_MS);
  const bytes = await download(DEMO_SITE, path, want, signal).catch(() => download(NEW_SITE, path, want, signal));
  await cache.put(url, new Response(bytes));
  // What an earlier version used is of no use any more
  for (const old of await cache.keys()) if (!SITE_FILES.has(old.url.slice(DEMO_SITE.length))) await cache.delete(old);
  return bytes;
}

async function download(site: string, path: string, want: string, signal: AbortSignal): Promise<ArrayBuffer> {
  let res: Response;
  let bytes: ArrayBuffer;
  try {
    // No cookies, no referrer: the request says no more than which file
    res = await fetch(site + path, { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal });
    bytes = await res.arrayBuffer();
  } catch (err) {
    throw new DownloadFailed(path, err instanceof Error ? err.message : String(err));
  }
  if (!res.ok) throw new DownloadFailed(path, `HTTP ${res.status}`);
  if ((await sha256(bytes)) !== want) throw new DownloadFailed(path, 'the file is not the one expected');
  return bytes;
}
