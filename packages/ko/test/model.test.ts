import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import { describe, expect, it } from 'vitest';
import { createModelDetector, MODEL_ID } from '../src/model';

// 모델 파일은 `npm run fetch-model`로 받는다. 없으면 건너뛴다.
const modelsDir = fileURLToPath(new URL('../../../apps/web/public/models/', import.meta.url));
const hasModel = existsSync(`${modelsDir}${MODEL_ID}/onnx/model_quantized.onnx`);

describe.skipIf(!hasModel)('탐지 모델 (실제 실행)', () => {
  env.allowRemoteModels = false;
  env.localModelPath = modelsDir;

  it('이름과 전화번호를 원문 위치로 찾는다', async () => {
    const detector = await createModelDetector();
    const text = '김민준 씨한테 010-1234-5678로 연락해줘';
    const spans = await detector.detect(text);
    const got = spans.map((s) => [s.type, text.slice(s.start, s.end)]);
    expect(got).toContainEqual(['NAME', '김민준']);
    expect(got).toContainEqual(['PHONE', '010-1234-5678']);
  });

  it('긴 글을 잘라 넣어도 위치가 맞다', async () => {
    const detector = await createModelDetector({ maxChars: 60 });
    const filler = '오늘 회의에서는 다음 분기 일정과 예산을 함께 검토했습니다. ';
    const text = filler.repeat(3) + '담당은 이서연 매니저이고 연락처는 010-9876-5432입니다.';
    const spans = await detector.detect(text);
    const got = spans.map((s) => [s.type, text.slice(s.start, s.end)]);
    expect(got).toContainEqual(['NAME', '이서연']);
    expect(got).toContainEqual(['PHONE', '010-9876-5432']);
  });
});
