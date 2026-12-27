import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createModelDetector, MODEL_ID, wasmThreads } from '../src/model';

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

  it('reads what stands behind more marks than the model takes at once', async () => {
    const detector = await createModelDetector({ maxChars: 600 });
    const text = `${`${'='.repeat(75)}\n`.repeat(7)}담당은 이서연 매니저입니다.`;
    const spans = await detector.detect(text);
    expect(spans.map((s) => [s.type, text.slice(s.start, s.end)])).toContainEqual(['NAME', '이서연']);
  });

  it('gives the same spans when chunks come from the cache', async () => {
    const detector = await createModelDetector({ maxChars: 60 });
    const head = '오늘 회의에서는 다음 분기 일정과 예산을 함께 검토했습니다.\n담당은 이서연 매니저입니다.\n';
    const first = await detector.detect(head);
    const again = await detector.detect(head);
    expect(again).toEqual(first);
    // An edit at the end leaves the earlier chunks and their offsets as they were
    const longer = await detector.detect(head + '연락처는 010-9876-5432입니다.');
    expect(longer.filter((s) => s.end <= head.length)).toEqual(first);
  });

  it('stops when the signal is aborted', async () => {
    const detector = await createModelDetector();
    const controller = new AbortController();
    controller.abort();
    await expect(detector.detect('김민준 씨한테 연락해줘', { signal: controller.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('wasmThreads', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses one thread without cross-origin isolation', () => {
    vi.stubGlobal('crossOriginIsolated', false);
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
    expect(wasmThreads()).toBe(1);
  });

  it('uses half the logical cores, from 1 to 4, when isolated', () => {
    vi.stubGlobal('crossOriginIsolated', true);
    for (const [cores, threads] of [[1, 1], [2, 1], [4, 2], [8, 4], [16, 4]]) {
      vi.stubGlobal('navigator', { hardwareConcurrency: cores });
      expect(wasmThreads()).toBe(threads);
    }
  });
});
