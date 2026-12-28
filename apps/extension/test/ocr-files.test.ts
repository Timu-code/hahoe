import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OCR_PATHS } from '@hahoe/files/ocr-model';
import { haveOcrFiles, NEW_SITE, OCR_SITE, OcrDownloadFailed, ocrFile } from '../src/lib/ocr-files';

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** A stand-in for the Cache API, as the offscreen document has it */
function fakeCaches() {
  const stored = new Map<string, ArrayBuffer>();
  const cache = {
    match: async (url: string) => (stored.has(url) ? new Response(stored.get(url)!.slice(0)) : undefined),
    put: async (url: string, res: Response) => void stored.set(url, await res.arrayBuffer()),
    delete: async (url: string) => stored.delete(url),
  };
  return { stored, caches: { open: async () => cache } };
}

describe('the models that read pictures', () => {
  // The real files are big: one path stands in with bytes of its own, the others are not fetched here
  const path = [...OCR_PATHS.keys()].find((p) => p.endsWith('.yml'))!;
  const bytes = readFileSync(new URL(`../../web/public/${path}`, import.meta.url));
  let store: ReturnType<typeof fakeCaches>;
  let fetched: { url: string; init?: RequestInit }[];
  let answer: () => Response;

  beforeEach(() => {
    store = fakeCaches();
    fetched = [];
    answer = () => new Response(new Uint8Array(bytes));
    vi.stubGlobal('caches', store.caches);
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      fetched.push({ url, init });
      return answer();
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('lists the files of scripts/fetch-model.mjs, which the demo site serves, each under its revision', () => {
    expect([...OCR_PATHS.keys()]).toEqual([
      'models/PaddlePaddle/PP-OCRv6_tiny_det_onnx/2ba1506c0380b8f0b03dd142459aac66d4421f6c/inference.onnx',
      'models/PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx/5c6f574b8e2230adf4287b33e736d71b9fabd28e/inference.onnx',
      'models/PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx/5c6f574b8e2230adf4287b33e736d71b9fabd28e/inference.yml',
    ]);
    expect(OCR_PATHS.get(path)).toBe(sha(bytes));
  });

  it('downloads a file once, with no cookies or referrer, and keeps it', async () => {
    expect(new Uint8Array(await ocrFile(path))).toEqual(new Uint8Array(bytes));
    expect(fetched).toEqual([{ url: OCR_SITE + path, init: { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' } }]);
    expect(new Uint8Array(await ocrFile(path))).toEqual(new Uint8Array(bytes));
    expect(fetched).toHaveLength(1);
    // The other two are not there yet
    expect(await haveOcrFiles()).toBe(false);
  });

  it('keeps nothing that is not the file expected, and downloads again over a kept one that changed', async () => {
    answer = () => new Response('<html>Not found</html>');
    await expect(ocrFile(path)).rejects.toBeInstanceOf(OcrDownloadFailed);
    expect(store.stored.size).toBe(0);
    answer = () => new Response('', { status: 404 });
    await expect(ocrFile(path)).rejects.toThrow('HTTP 404');
    answer = () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(ocrFile(path)).rejects.toBeInstanceOf(OcrDownloadFailed);

    store.stored.set(OCR_SITE + path, new TextEncoder().encode('broken').buffer);
    answer = () => new Response(new Uint8Array(bytes));
    expect(new Uint8Array(await ocrFile(path))).toEqual(new Uint8Array(bytes));
    expect(sha(new Uint8Array(store.stored.get(OCR_SITE + path)!))).toBe(sha(bytes));
  });

  it.each([
    ['only leads to the new one', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['is gone', () => new Response('', { status: 404 })],
    ['has another file', () => new Response('<html>Moved</html>')],
  ])('downloads from the new address when the old one %s, and keeps the file', async (_, old) => {
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      fetched.push({ url, init });
      return url.startsWith(OCR_SITE) ? old() : new Response(new Uint8Array(bytes));
    });
    expect(new Uint8Array(await ocrFile(path))).toEqual(new Uint8Array(bytes));
    expect(fetched.map((f) => f.url)).toEqual([OCR_SITE + path, NEW_SITE + path]);
    expect(fetched[1]!.init).toEqual({ credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    await ocrFile(path);
    expect(fetched).toHaveLength(2);
  });

  it('asks for no other file', async () => {
    await expect(ocrFile('models/Timu-code/hahoe-ko-pii-ner/onnx/model_quantized.onnx')).rejects.toThrow('Not a file');
    expect(fetched).toEqual([]);
  });
});
