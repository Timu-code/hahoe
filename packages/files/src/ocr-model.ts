/**
 * Loads the two models that read pictures (ocr.ts), in a worker. The web page takes the files from its own
 * site; the extension downloads them the first time and passes its own way to get them.
 */

import type * as Ort from 'onnxruntime-web';
import { charactersFrom, type OcrModels, type Tensor } from './ocr';
import OCR_FILES from './ocr-files.json' with { type: 'json' };

/**
 * Each file the models need, by its path under the site (scripts/fetch-model.mjs puts it there), with its SHA-256.
 * The path names the revision: an extension that is already installed asks for the files it was built with, also
 * after the site has moved on to other models.
 */
export const OCR_PATHS: ReadonlyMap<string, string> = new Map(
  OCR_FILES.flatMap(({ id, revision, files }) => Object.entries(files).map(([file, sha]) => [`models/${id}/${revision}/${file}`, sha] as const)),
);
/** In the order of ocr-files.json */
const [FIND, READ, CHARACTERS] = [...OCR_PATHS.keys()] as [string, string, string];

/** Gets one of OCR_PATHS */
export type GetFile = (path: string) => Promise<ArrayBuffer>;

/** Each file from below `base` */
export const fromSite =
  (base: string): GetFile =>
  async (path) => {
    const res = await fetch(new URL(path, base));
    if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status})`);
    return res.arrayBuffer();
  };

export async function loadOcrModels(ort: typeof Ort, get: GetFile): Promise<OcrModels> {
  const session = async (path: string) => {
    const model = await ort.InferenceSession.create(new Uint8Array(await get(path)), {
      executionProviders: ['wasm'],
      logSeverityLevel: 3,
    });
    return async ({ data, dims }: Tensor): Promise<Tensor> => {
      const result = (await model.run({ [model.inputNames[0]!]: new ort.Tensor('float32', data, dims) }))[model.outputNames[0]!]!;
      return { data: result.data as Float32Array, dims: result.dims };
    };
  };
  const [find, read, yml] = await Promise.all([session(FIND), session(READ), get(CHARACTERS).then((b) => new TextDecoder().decode(b))]);
  return { find, read, characters: charactersFrom(yml) };
}
