/** Loads the two models that read pictures (ocr.ts), in a worker. The files come from the site or the extension itself. */

import type * as Ort from 'onnxruntime-web';
import { charactersFrom, type OcrModels, type Tensor } from './ocr';

/** Kept in step with scripts/fetch-model.mjs, which puts them under models/ */
const FIND = 'models/PaddlePaddle/PP-OCRv6_tiny_det_onnx/inference.onnx';
const READ = 'models/PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx/inference.onnx';
const CHARACTERS = 'models/PaddlePaddle/korean_PP-OCRv5_mobile_rec_onnx/inference.yml';

export async function loadOcrModels(ort: typeof Ort, base: string): Promise<OcrModels> {
  const load = async (path: string) => {
    const res = await fetch(new URL(path, base));
    if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status})`);
    return res;
  };
  const session = async (path: string) => {
    const model = await ort.InferenceSession.create(new Uint8Array(await (await load(path)).arrayBuffer()), {
      executionProviders: ['wasm'],
      logSeverityLevel: 3,
    });
    return async ({ data, dims }: Tensor): Promise<Tensor> => {
      const result = (await model.run({ [model.inputNames[0]!]: new ort.Tensor('float32', data, dims) }))[model.outputNames[0]!]!;
      return { data: result.data as Float32Array, dims: result.dims };
    };
  };
  const [find, read, yml] = await Promise.all([session(FIND), session(READ), load(CHARACTERS).then((r) => r.text())]);
  return { find, read, characters: charactersFrom(yml) };
}
