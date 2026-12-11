import { AutoModelForTokenClassification, AutoTokenizer } from '@huggingface/transformers';
import type { Detector, Span } from '@hahoe/core';
import { alignTokens, chunkText, type TokenPrediction, groupEntities } from './align';
import { refineModelSpans } from './refine';

import { MODEL_ID } from './model-id';

export { MODEL_ID, MODEL_REVISION } from './model-id';

export interface ModelDetectorOptions {
  modelId?: string;
  /** q8: onnx/model_quantized.onnx(14.7MB, uint8) */
  dtype?: 'q8' | 'int8' | 'uint8' | 'fp16' | 'fp32' | 'q4f16';
  /** Characters fed to the model at once */
  maxChars?: number;
  /** Entities scoring below this are dropped */
  minScore?: number;
  /** Clean up spans that cut words or do not look like their type (refine.ts). Default true. */
  refine?: boolean;
  /**
   * transformers.js progress callback. With transformers.js 4 this also makes it request every model file
   * once more up front to size the total, so leave it out unless those requests are cheap.
   */
  progress?: (info: unknown) => void;
}

export interface DetectOptions {
  /** Once aborted, stop before the next chunk and reject with the signal's reason */
  signal?: AbortSignal;
}

export interface ModelDetector extends Detector {
  detect(text: string, opts?: DetectOptions): Promise<Span[]>;
}

/**
 * Threads for ONNX Runtime's WASM backend in this context: half the logical cores, at most 4 (also
 * ONNX Runtime's own default), when the context is cross-origin isolated. Without isolation there is
 * no SharedArrayBuffer, so only 1.
 */
export function wasmThreads(): number {
  if (!globalThis.crossOriginIsolated) return 1;
  return Math.min(4, Math.max(1, Math.floor((globalThis.navigator?.hardwareConcurrency ?? 2) / 2)));
}

/** Chunks whose results are kept, so that after a small edit only the changed chunks run again */
const CACHE_SIZE = 1000;

/**
 * Detector backed by the Korean PII NER model.
 * The caller sets where the model files live through the transformers.js env
 * (web: /models/ on the same site, eval: apps/web/public/models/).
 */
export async function createModelDetector(opts: ModelDetectorOptions = {}): Promise<ModelDetector> {
  const id = opts.modelId ?? MODEL_ID;
  const maxChars = opts.maxChars ?? 300;
  const minScore = opts.minScore ?? 0.5;

  // transformers.js types differ by model, so they are typed loosely here and only here.
  const tokenizer: any = await AutoTokenizer.from_pretrained(id, { progress_callback: opts.progress as any });
  const model: any = await AutoModelForTokenClassification.from_pretrained(id, {
    dtype: opts.dtype ?? 'q8',
    progress_callback: opts.progress as any,
  });
  const id2label: Record<string, string> = model.config.id2label;
  // Token strings by id, to align tokens with the text (the tokenizer returns no offsets).
  const idToToken = new Map<number, string>();
  for (const [token, tokenId] of tokenizer.get_vocab() as Map<string, number>) idToToken.set(tokenId, token);

  async function detectChunk(text: string): Promise<Span[]> {
    const inputs = tokenizer(text, { truncation: true, max_length: 512 });
    const { logits } = await model(inputs);
    const [, n, numLabels] = logits.dims as number[];
    const data = logits.data as Float32Array;
    const ids = Array.from(inputs.input_ids.data as ArrayLike<bigint | number>, Number);
    const tokens = ids.map((i) => idToToken.get(i) ?? '[UNK]');
    const offsets = alignTokens(text, tokens);

    const preds: TokenPrediction[] = [];
    for (let i = 0; i < n!; i++) {
      const row = data.subarray(i * numLabels!, (i + 1) * numLabels!);
      let best = 0;
      for (let j = 1; j < row.length; j++) if (row[j]! > row[best]!) best = j;
      let denom = 0;
      for (let j = 0; j < row.length; j++) denom += Math.exp(row[j]! - row[best]!);
      preds.push({ offset: offsets[i] ?? null, label: id2label[best] ?? 'O', score: 1 / denom });
    }
    return groupEntities(preds)
      .filter((e) => e.score >= minScore)
      .map((e) => ({ start: e.start, end: e.end, type: e.type, source: 'model' as const, score: e.score }));
  }

  // Chunk text → spans relative to the chunk. The model sees one chunk at a time, so a chunk's result
  // does not depend on the text around it. The least recently used entry goes first.
  const cache = new Map<string, Span[]>();
  async function detectCached(text: string): Promise<Span[]> {
    const hit = cache.get(text);
    if (hit) {
      cache.delete(text);
      cache.set(text, hit);
      return hit;
    }
    const spans = await detectChunk(text);
    cache.set(text, spans);
    if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);
    return spans;
  }

  return {
    name: 'hahoe-ko-pii-ner',
    source: 'model',
    async detect(text, detectOpts = {}) {
      const spans: Span[] = [];
      for (const chunk of chunkText(text, maxChars)) {
        detectOpts.signal?.throwIfAborted();
        for (const s of await detectCached(chunk.text)) {
          spans.push({ ...s, start: s.start + chunk.start, end: s.end + chunk.start });
        }
      }
      return opts.refine === false ? spans : refineModelSpans(text, spans);
    },
  };
}
