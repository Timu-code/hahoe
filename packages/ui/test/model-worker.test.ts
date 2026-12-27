import type { Span } from '@hahoe/core';
import { expect, it, vi } from 'vitest';
import { createModels } from '../src/model-worker';

/** Ends the scan of the last stretch of a text */
let finish: (found: Span[]) => void;
vi.mock('@hahoe/ko/model', () => ({
  // The model looks at the signal before each stretch, so the last one always runs to its end
  createModelDetector: async () => ({ detect: () => new Promise<Span[]>((resolve) => (finish = resolve)) }),
}));

it('answers a scan that a newer one replaced during its last stretch as stopped', async () => {
  const models = createModels();
  await models.load('ko');
  const older = models.detect('가', 'panel', 'ko');
  const finishOlder = finish;
  const newer = models.detect('나', 'panel', 'ko');
  finishOlder([]);
  finish([]);
  // An answer would make detectAll look at the text once more, and that would stop the newer scan
  expect(await older).toBeNull();
  expect(await newer).toEqual([]);
});

it('opens the model for English only once its files are there', async () => {
  // As in a build that offers English
  vi.resetModules();
  vi.stubGlobal('__HAHOE_ENGLISH__', true);
  const createModelDetector = vi.fn();
  vi.doMock('@hahoe/ko/model', () => ({ createModelDetector }));
  const download = vi.fn(async () => {}).mockRejectedValueOnce(new Error('offline'));
  const models = (await import('../src/model-worker')).createModels(download);
  await models.load('ko');
  expect(download).not.toHaveBeenCalled();
  await expect(models.load('en')).rejects.toThrow('offline');
  expect(createModelDetector).toHaveBeenCalledTimes(1);
  await models.load('en');
  expect(createModelDetector).toHaveBeenCalledTimes(2);
  vi.unstubAllGlobals();
});
