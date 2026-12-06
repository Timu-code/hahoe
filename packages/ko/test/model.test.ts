import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import { describe, expect, it } from 'vitest';
import { createModelDetector, MODEL_ID } from '../src/model';

// Get the model files with `npm run fetch-model`. These tests are skipped without them.
const modelsDir = fileURLToPath(new URL('../../../apps/web/public/models/', import.meta.url));
const hasModel = existsSync(`${modelsDir}${MODEL_ID}/onnx/model_quantized.onnx`);

describe.skipIf(!hasModel)('NER model (real run)', () => {
  env.allowRemoteModels = false;
  env.localModelPath = modelsDir;

  it('finds a name and a phone number at their offsets', async () => {
    const detector = await createModelDetector();
    const text = '김민준 씨한테 010-1234-5678로 연락해줘';
    const spans = await detector.detect(text);
    const got = spans.map((s) => [s.type, text.slice(s.start, s.end)]);
    expect(got).toContainEqual(['NAME', '김민준']);
    expect(got).toContainEqual(['PHONE', '010-1234-5678']);
  });

  it('keeps offsets right when long text is split into chunks', async () => {
    const detector = await createModelDetector({ maxChars: 60 });
    const filler = '오늘 회의에서는 다음 분기 일정과 예산을 함께 검토했습니다. ';
    const text = filler.repeat(3) + '담당은 이서연 매니저이고 연락처는 010-9876-5432입니다.';
    const spans = await detector.detect(text);
    const got = spans.map((s) => [s.type, text.slice(s.start, s.end)]);
    expect(got).toContainEqual(['NAME', '이서연']);
    expect(got).toContainEqual(['PHONE', '010-9876-5432']);
  });
});
