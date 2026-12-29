import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ENGLISH_PATHS } from '@hahoe/en/model-files';
import { OCR_PATHS } from '@hahoe/files/ocr-model';
import { DEMO_SITE, DownloadFailed, haveFiles, modelMissing, NEW_SITE, SITE_FILES, siteFile } from '../src/site-files';

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** A stand-in for the Cache API, as the offscreen document has it */
function fakeCaches() {
  const stored = new Map<string, ArrayBuffer>();
  const cache = {
    match: async (url: string) => (stored.has(url) ? new Response(stored.get(url)!.slice(0)) : undefined),
    put: async (url: string, res: Response) => void stored.set(url, await res.arrayBuffer()),
    delete: async (at: string | { url: string }) => stored.delete(typeof at === 'string' ? at : at.url),
    keys: async () => [...stored.keys()].map((url) => ({ url })),
  };
  return { stored, caches: { open: async () => cache } };
}

describe('the files that are downloaded', () => {
  // The real files are big: one path stands in with bytes of its own, the others are not fetched here
  const path = [...OCR_PATHS.keys()].find((p) => p.endsWith('.yml'))!;
  const bytes = readFileSync(new URL(`../../../apps/web/public/${path}`, import.meta.url));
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

  it('lists the files that read pictures, which the demo site serves (scripts/fetch-model.mjs), each under its revision', () => {
    expect([...OCR_PATHS.keys()]).toEqual([
      'models/PaddlePaddle/PP-OCRv6_tiny_det_onnx/2ba1506c0380b8f0b03dd142459aac66d4421f6c/inference.onnx',
      'models/PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx/5c6f574b8e2230adf4287b33e736d71b9fabd28e/inference.onnx',
      'models/PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx/5c6f574b8e2230adf4287b33e736d71b9fabd28e/inference.yml',
    ]);
    expect(OCR_PATHS.get(path)).toBe(sha(bytes));
  });

  it('downloads a file once, with no cookies or referrer, and keeps it', async () => {
    expect(new Uint8Array(await siteFile(path))).toEqual(new Uint8Array(bytes));
    expect(fetched).toEqual([{ url: DEMO_SITE + path, init: { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', signal: expect.any(AbortSignal) } }]);
    expect(new Uint8Array(await siteFile(path))).toEqual(new Uint8Array(bytes));
    expect(fetched).toHaveLength(1);
    expect(await haveFiles([path])).toBe(true);
    // The other two are not there yet
    expect(await haveFiles(OCR_PATHS.keys())).toBe(false);
  });

  it('gives up what an earlier version of the extension downloaded, once a file of this one is there', async () => {
    const [kept, old] = [...OCR_PATHS.keys()].filter((p) => p !== path);
    store.stored.set(DEMO_SITE + kept!, new ArrayBuffer(1));
    store.stored.set(DEMO_SITE + old!.replace(/[0-9a-f]{40}/, 'an-older-revision'), new ArrayBuffer(1));
    await siteFile(path);
    expect([...store.stored.keys()].sort()).toEqual([DEMO_SITE + kept!, DEMO_SITE + path].sort());
  });

  it('keeps nothing that is not the file expected, and downloads again over a kept one that changed', async () => {
    answer = () => new Response('<html>Not found</html>');
    await expect(siteFile(path)).rejects.toBeInstanceOf(DownloadFailed);
    expect(store.stored.size).toBe(0);
    answer = () => new Response('', { status: 404 });
    await expect(siteFile(path)).rejects.toThrow('HTTP 404');
    answer = () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(siteFile(path)).rejects.toBeInstanceOf(DownloadFailed);

    store.stored.set(DEMO_SITE + path, new TextEncoder().encode('broken').buffer);
    answer = () => new Response(new Uint8Array(bytes));
    expect(new Uint8Array(await siteFile(path))).toEqual(new Uint8Array(bytes));
    expect(sha(new Uint8Array(store.stored.get(DEMO_SITE + path)!))).toBe(sha(bytes));
  });

  it.each([
    ['only leads to the new one', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['is gone', () => new Response('', { status: 404 })],
    ['has another file', () => new Response('<html>Moved</html>')],
  ])('downloads from the new address when the old one %s, and keeps the file', async (_, old) => {
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      fetched.push({ url, init });
      return url.startsWith(DEMO_SITE) ? old() : new Response(new Uint8Array(bytes));
    });
    expect(new Uint8Array(await siteFile(path))).toEqual(new Uint8Array(bytes));
    expect(fetched.map((f) => f.url)).toEqual([DEMO_SITE + path, NEW_SITE + path]);
    expect(fetched[1]!.init).toEqual({ ...fetched[0]!.init, signal: expect.any(AbortSignal) });
    await siteFile(path);
    expect(fetched).toHaveLength(2);
  });

  it.each([
    ['never answers', 20_000, false],
    ['stops in the middle of a file', 600_000, true],
  ])('downloads from the new address when the old one %s, with its whole time left', async (_, wait, begins) => {
    vi.useFakeTimers();
    // Node keeps the time of its own AbortSignal.timeout, which the clock of the test does not move
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const over = new AbortController();
      setTimeout(() => over.abort(), ms);
      return over.signal;
    });
    try {
      vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
        fetched.push({ url, init });
        if (!url.startsWith(DEMO_SITE)) return new Response(new Uint8Array(bytes));
        const aborted = new Promise<never>((_, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted'))));
        return begins ? ({ ok: true, arrayBuffer: () => aborted } as unknown as Response) : aborted;
      });
      const file = siteFile(path);
      await vi.waitFor(() => expect(fetched).toHaveLength(1));
      await vi.advanceTimersByTimeAsync(wait);
      expect(new Uint8Array(await file)).toEqual(new Uint8Array(bytes));
      expect(fetched[1]).toMatchObject({ url: NEW_SITE + path, init: { signal: { aborted: false } } });
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  });

  it('asks for no other file', async () => {
    await expect(siteFile('models/Timu-code/hahoe-ko-pii-ner/onnx/model_quantized.onnx')).rejects.toThrow('Not a file');
    expect(fetched).toEqual([]);
  });

  it('has the model for English among them, in a folder of its revision that transformers.js finds', () => {
    expect([...SITE_FILES.keys()]).toEqual([...OCR_PATHS.keys(), ...ENGLISH_PATHS.keys()]);
    // An id with a third part would be looked for without models/ before it
    for (const p of ENGLISH_PATHS.keys()) expect(p).toMatch(/^models\/Timu-code\/hahoe-en-pii-ner-[0-9a-z]{3,7}\/(config|tokenizer|tokenizer_config|onnx\/model_quantized)\.(json|onnx)$/);
  });

  it('says whether the model for a text has to be downloaded first', async () => {
    expect(await modelMissing(['ko'])).toBe(false);
    expect(await modelMissing(['ko', 'en'])).toBe(true);
    for (const p of ENGLISH_PATHS.keys()) store.stored.set(DEMO_SITE + p, new ArrayBuffer(1));
    expect(await modelMissing(['ko', 'en'])).toBe(false);
    expect(fetched).toEqual([]);
  });
});
