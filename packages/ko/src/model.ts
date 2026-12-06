import { AutoModelForTokenClassification, AutoTokenizer } from '@huggingface/transformers';
import type { Detector, Span } from '@hahoe/core';
import { alignTokens, chunkText, type TokenPrediction, groupEntities } from './align';

export const MODEL_ID = 'atonlee/koelectra-ko-pii-ner';
/** 받는 파일을 고정한다(scripts/fetch-model.mjs와 같아야 한다). */
export const MODEL_REVISION = '1e75c01e707232401883cf364151bbe2e560c708';

export interface ModelDetectorOptions {
  modelId?: string;
  /** q8: onnx/model_quantized.onnx(14.7MB, uint8) */
  dtype?: 'q8' | 'int8' | 'uint8' | 'fp16' | 'fp32' | 'q4f16';
  /** 한 번에 모델에 넣는 글자 수 */
  maxChars?: number;
  /** 이보다 점수가 낮은 개체는 버린다 */
  minScore?: number;
  progress?: (info: unknown) => void;
}

/**
 * 한국어 개인정보 NER 모델로 찾는 탐지기.
 * 모델 파일 위치는 호출하는 쪽에서 transformers.js의 env로 정한다
 * (웹: 같은 사이트의 /models/, 평가: apps/web/public/models/).
 */
export async function createModelDetector(opts: ModelDetectorOptions = {}): Promise<Detector> {
  const id = opts.modelId ?? MODEL_ID;
  const maxChars = opts.maxChars ?? 300;
  const minScore = opts.minScore ?? 0.5;

  // transformers.js 타입은 모델마다 달라 여기서만 느슨하게 다룬다.
  const tokenizer: any = await AutoTokenizer.from_pretrained(id, { progress_callback: opts.progress as any });
  const model: any = await AutoModelForTokenClassification.from_pretrained(id, {
    dtype: opts.dtype ?? 'q8',
    progress_callback: opts.progress as any,
  });
  const id2label: Record<string, string> = model.config.id2label;

  async function detectChunk(text: string): Promise<Span[]> {
    const inputs = tokenizer(text, { truncation: true, max_length: 512 });
    const { logits } = await model(inputs);
    const [, n, numLabels] = logits.dims as number[];
    const data = logits.data as Float32Array;
    const ids = Array.from(inputs.input_ids.data as ArrayLike<bigint | number>, Number);
    const tokens: string[] = tokenizer.model.convert_ids_to_tokens(ids);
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

  return {
    name: 'koelectra-ko-pii-ner',
    source: 'model',
    async detect(text) {
      const spans: Span[] = [];
      for (const chunk of chunkText(text, maxChars)) {
        for (const s of await detectChunk(chunk.text)) {
          spans.push({ ...s, start: s.start + chunk.start, end: s.end + chunk.start });
        }
      }
      return spans;
    },
  };
}
