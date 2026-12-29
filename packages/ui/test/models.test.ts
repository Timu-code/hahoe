import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Finds } from '@hahoe/en';
import { setUpModels, stateOf } from '../src/models';

/** Workers that load a model when told to: `answer[language]()` once it is loaded, or with an error */
function workers() {
  const started: { stopped: boolean; answer: Partial<Record<Finds, (err?: Error) => void>> }[] = [];
  const start = async (signal: AbortSignal) => {
    const worker = { stopped: false, answer: {} } as (typeof started)[number];
    started.push(worker);
    signal.addEventListener('abort', () => (worker.stopped = true));
    return {
      load: (language: Finds) => new Promise<void>((done, reject) => (worker.answer[language] = (err) => (err ? reject(err) : done()))),
    };
  };
  return { started, start };
}

const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});
/** Lets the promises that are done go on */
const settle = () => new Promise((r) => setTimeout(r));

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('stateOf', () => {
  it('is as far as the model that is behind', () => {
    expect(stateOf({ ko: 'ready' }, ['ko'])).toBe('ready');
    expect(stateOf({ ko: 'ready' }, ['ko', 'en'])).toBe('loading');
    expect(stateOf({ ko: 'ready', en: 'failed' }, ['ko', 'en'])).toBe('failed');
    expect(stateOf({ ko: 'ready', en: 'failed' }, ['ko'])).toBe('ready');
    expect(stateOf({}, ['ko'])).toBe('loading');
  });
});

describe('setUpModels', () => {
  it('loads the model of a language once, in one worker for all, when a text needs it', async () => {
    const { started, start } = workers();
    const ready: (Finds | undefined)[] = [];
    const models = setUpModels(start, (language) => language && ready.push(language));
    models.turn(true);
    expect(started).toHaveLength(0);
    const ko = models.load(['ko']);
    void models.load(['ko']);
    await settle();
    expect(models.running).toBeNull();
    started[0]!.answer.ko!();
    await ko;
    expect(models.running).not.toBeNull();
    expect(models.state(['ko'])).toBe('ready');

    const both = models.load(['ko', 'en']);
    await settle();
    expect(models.state(['ko', 'en'])).toBe('loading');
    expect(models.state(['ko'])).toBe('ready');
    started[0]!.answer.en!();
    await both;
    expect(ready).toEqual(['ko', 'en']);
    expect(started).toHaveLength(1);
  });

  it('tries a model that failed once more only when asked to, and keeps the other one', async () => {
    quiet();
    const { started, start } = workers();
    const models = setUpModels(start, () => {});
    models.turn(true);
    const ko = models.load(['ko']);
    const en = models.load(['en']);
    await settle();
    started[0]!.answer.ko!();
    started[0]!.answer.en!(new Error('offline'));
    await Promise.all([ko, en]);
    expect(models.states).toEqual({ ko: 'ready', en: 'failed' });
    await models.load(['en']);
    expect(models.state(['en'])).toBe('failed');
    const again = models.load(['ko', 'en'], { again: 0 });
    await settle();
    started[0]!.answer.en!();
    await again;
    expect(models.state(['ko', 'en'])).toBe('ready');
    expect(started).toHaveLength(1);
  });

  it('tries a model that failed once more with a text that comes long enough after', async () => {
    quiet();
    vi.useFakeTimers();
    const { started, start } = workers();
    const models = setUpModels(start, () => {});
    models.turn(true);
    const both = models.load(['ko', 'en']);
    await vi.advanceTimersByTimeAsync(0);
    started[0]!.answer.ko!();
    started[0]!.answer.en!(new Error('offline'));
    await both;
    await vi.advanceTimersByTimeAsync(59_000);
    await models.load(['en'], { again: 60_000 });
    expect(models.state(['en'])).toBe('failed');
    await vi.advanceTimersByTimeAsync(1000);
    const again = models.load(['en'], { again: 60_000 });
    await vi.advanceTimersByTimeAsync(0);
    expect(models.state(['en'])).toBe('loading');
    started[0]!.answer.en!();
    await again;
    expect(models.state(['ko', 'en'])).toBe('ready');
  });

  it('waits for a slow model only so long after it started to load, not from each text anew', async () => {
    vi.useFakeTimers();
    const { started, start } = workers();
    const models = setUpModels(start, () => {});
    models.turn(true);
    const waited: number[] = [];
    const text = async () => {
      const from = performance.now();
      await models.load(['en'], { patience: 30_000 });
      waited.push(performance.now() - from);
    };
    void text();
    await vi.advanceTimersByTimeAsync(20_000);
    void text();
    await vi.advanceTimersByTimeAsync(20_000);
    void text();
    await vi.advanceTimersByTimeAsync(0);
    expect(waited).toEqual([30_000, 10_000, 0]);
    expect(models.state(['en'])).toBe('loading');
    // It went on loading
    started[0]!.answer.en!();
    await vi.advanceTimersByTimeAsync(0);
    expect(models.state(['en'])).toBe('ready');
  });

  it('starts a new worker after one that no model could be loaded in', async () => {
    quiet();
    const { started, start } = workers();
    const models = setUpModels(start, () => {});
    models.turn(true);
    const first = models.load(['ko']);
    await settle();
    started[0]!.answer.ko!(new Error('offline'));
    await first;
    expect(started[0]!.stopped).toBe(true);
    const again = models.load(['ko'], { again: 0 });
    await settle();
    started[1]!.answer.ko!();
    await again;
    expect(models.state(['ko'])).toBe('ready');
  });

  it('says that a worker could not be started', async () => {
    quiet();
    const models = setUpModels(() => Promise.reject(new Error('no worker')), () => {});
    models.turn(true);
    await models.load(['ko', 'en']);
    expect(models.states).toEqual({ ko: 'failed', en: 'failed' });
  });

  it('stops all of it when turned off, also while a model loads', async () => {
    const { started, start } = workers();
    const models = setUpModels(start, () => {});
    expect(models.state(['ko'])).toBe('off');
    await models.load(['ko']);
    expect(started).toHaveLength(0);
    models.turn(true);
    const load = models.load(['ko']);
    await settle();
    models.turn(false);
    expect(started[0]!.stopped).toBe(true);
    started[0]!.answer.ko!();
    await load;
    expect(models.running).toBeNull();
    expect(models.state(['ko'])).toBe('off');
    models.turn(true);
    void models.load(['ko']);
    await settle();
    expect(started).toHaveLength(2);
    expect(models.state(['ko'])).toBe('loading');
  });

  it('gives up the worker after a scan went wrong, and all models that were in it', async () => {
    const { started, start } = workers();
    const models = setUpModels(start, () => {});
    models.turn(true);
    const load = models.load(['ko', 'en']);
    await settle();
    started[0]!.answer.ko!();
    await settle();
    models.fail();
    started[0]!.answer.en!();
    await load;
    expect(started[0]!.stopped).toBe(true);
    expect(models.running).toBeNull();
    expect(models.states).toEqual({ ko: 'failed', en: 'failed' });
  });
});
