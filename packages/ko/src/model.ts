import { AutoModelForTokenClassification, AutoTokenizer, Tensor } from '@huggingface/transformers';
import type { Detector, Span } from '@hahoe/core';
import { alignTokens, chunkText, type Entity, PLAIN_TYPES, type TokenPrediction, groupEntities, groupWords, tokenTypes } from './align';
import { refineModelSpans } from './refine';

import { MODEL_ID } from './model-id';

export { MODEL_ID, MODEL_REVISION } from './model-id';
export { wasmThreads } from './threads';

export interface ModelDetectorOptions {
  modelId?: string;
  /** q8: onnx/model_quantized.onnx(14.7MB, uint8) */
  dtype?: 'q8' | 'int8' | 'uint8' | 'fp16' | 'fp32' | 'q4f16';
  /** Left out, transformers.js decides (WASM in a browser). 'auto' is for a runtime given to it, as eval/runtime.ts does. */
  device?: 'auto';
  /** Characters fed to the model at once */
  maxChars?: number;
  /** Entities scoring below this are dropped */
  minScore?: number;
  /**
   * Clean up spans that cut words or do not look like their type. By default this is done for Korean (refine.ts). A model
   * of another language brings its own clean-up, and false leaves the spans as they are.
   */
  refine?: boolean | ((text: string, spans: readonly Span[]) => Span[]);
  /**
   * Read the labels word by word (align.ts) and not token by token. Not for Korean, where a name and its particle are one
   * word. Default false.
   */
  words?: boolean;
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

/** Chunks whose results are kept, so that after a small edit only the changed chunks run again */
const CACHE_SIZE = 1000;

/** The models read no more than this many tokens at once */
const MAX_TOKENS = 512;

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
    device: opts.device,
    progress_callback: opts.progress as any,
  });
  const id2label: Record<string, string> = model.config.id2label;
  const labels = Object.values(id2label);
  // Token strings by id, to align tokens with the text (the tokenizer returns no offsets).
  const idToToken = new Map<number, string>();
  for (const [token, tokenId] of tokenizer.get_vocab() as Map<string, number>) idToToken.set(tokenId, token);
  const idsOf = (s: string) => Array.from(tokenizer(s).input_ids.data as ArrayLike<bigint | number>, Number);
  const uncased = idsOf('A').join() === idsOf('a').join();
  const typed = model.config.type_vocab_size > PLAIN_TYPES;

  async function detectChunk(asWritten: string): Promise<Span[]> {
    // Written out in a text, these would be signs to the model and not words. As long as before, so each place stays.
    const text = asWritten.replace(/\[(CLS|SEP|MASK|PAD|UNK)\]/g, '($1)');
    const inputs = tokenizer(text);
    // In a row of marks every character is a token. Cut off at the limit, the values behind it would never be looked at.
    if (inputs.input_ids.dims[1] > MAX_TOKENS) return detectPieces(text, Math.ceil(text.length / 2));
    const ids = Array.from(inputs.input_ids.data as ArrayLike<bigint | number>, Number);
    const offsets = alignTokens(text, ids.map((i) => idToToken.get(i) ?? '[UNK]'), uncased);
    if (typed) inputs.token_type_ids = new Tensor('int64', BigInt64Array.from(tokenTypes(text, offsets), BigInt), inputs.input_ids.dims);
    const { logits } = await model(inputs);
    const [, n, numLabels] = logits.dims as number[];
    const data = logits.data as Float32Array;

    const preds: (TokenPrediction & { chances: Float32Array })[] = [];
    for (let i = 0; i < n!; i++) {
      const row = data.subarray(i * numLabels!, (i + 1) * numLabels!);
      let best = 0;
      for (let j = 1; j < row.length; j++) if (row[j]! > row[best]!) best = j;
      const top = row[best]!;
      let denom = 0;
      for (let j = 0; j < row.length; j++) denom += Math.exp(row[j]! - top);
      const chances = opts.words ? row.map((x) => Math.exp(x - top) / denom) : row;
      preds.push({ offset: offsets[i] ?? null, label: id2label[best] ?? 'O', score: 1 / denom, chances });
    }
    const found: Entity[] = opts.words ? groupWords(text, preds, labels) : groupEntities(preds);
    return found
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

  async function detectPieces(text: string, most: number, signal?: AbortSignal): Promise<Span[]> {
    const spans: Span[] = [];
    for (const chunk of chunkText(text, most)) {
      signal?.throwIfAborted();
      for (const s of await detectCached(chunk.text)) {
        spans.push({ ...s, start: s.start + chunk.start, end: s.end + chunk.start });
      }
    }
    return spans;
  }

  return {
    name: 'hahoe-ko-pii-ner',
    source: 'model',
    async detect(text, detectOpts = {}) {
      const spans = await detectPieces(text, maxChars, detectOpts.signal);
      if (opts.refine === false) return spans;
      return (typeof opts.refine === 'function' ? opts.refine : refineModelSpans)(text, spans);
    },
  };
}
