/**
 * How far the model of each language is. The page and the extension run their models in a worker (model-worker.ts), and
 * load the one of a language once a text needs it: most people write in one language, and a model takes a download on the
 * page and memory everywhere.
 */
import type { Finds } from '@hahoe/en';

/** off: the user turned the models off in the settings, so only the rules run */
export type ModelState = 'loading' | 'ready' | 'failed' | 'off';
/** A language that no text has needed yet is not in it */
export type ModelStates = Partial<Record<Finds, ModelState>>;

export const MODELS_OFF: ModelStates = { ko: 'off', en: 'off' };

export interface LoadOptions {
  /** A model that failed is tried once more, if it started to load at least so many ms ago. Left out, it is not. */
  again?: number;
  /** Wait for a model no longer than so many ms after it started to load. It goes on loading. */
  patience?: number;
}

/** How far finding is for a text in these languages: as far as the model that is behind */
export function stateOf(models: ModelStates, languages: readonly Finds[]): ModelState {
  const states = languages.map((l) => models[l] ?? 'loading');
  return (['off', 'failed', 'loading'] as const).find((s) => states.includes(s)) ?? 'ready';
}

/**
 * `start` starts the worker, and aborting its signal stops that, also while it loads a model. `changed` is called when a
 * model gets on, with its language once it is ready.
 */
export function setUpModels<Worker extends { load(language: Finds): Promise<void> }>(
  start: (signal: AbortSignal) => Promise<Worker>,
  changed: (ready?: Finds) => void,
) {
  let states = MODELS_OFF;
  const loads = new Map<Finds, { since: number; done: Promise<void> }>();
  let worker: { started: Promise<Worker>; stop: AbortController } | null = null;
  let running: Worker | null = null;

  function set(language: Finds, state: ModelState) {
    states = { ...states, [language]: state };
    changed(state === 'ready' ? language : undefined);
  }

  function end() {
    worker?.stop.abort();
    worker = running = null;
  }

  async function loadOne(language: Finds) {
    if (!worker) {
      const stop = new AbortController();
      worker = { stop, started: start(stop.signal) };
    }
    const { started, stop } = worker;
    set(language, 'loading');
    try {
      const models = await started;
      await models.load(language);
      if (stop.signal.aborted) return;
      running = models;
      set(language, 'ready');
    } catch (err) {
      if (stop.signal.aborted) return; // turned off, or broken by a scan, while it loaded
      console.error(err);
      set(language, 'failed');
      // The next try gets a new worker, unless this one is of use to the model of another language
      if (!running && !Object.values(states).includes('loading')) end();
    }
  }

  return {
    /** The worker once a model is ready in it, for texts in any language */
    get running() {
      return running;
    },
    get states() {
      return states;
    },
    state: (languages: readonly Finds[]) => stateOf(states, languages),

    /** Done once each of these models is ready or has failed */
    async load(languages: readonly Finds[], { again = Infinity, patience = Infinity }: LoadOptions = {}): Promise<void> {
      if (states === MODELS_OFF) return;
      const now = performance.now();
      const waits = languages.map((l) => {
        let load = loads.get(l);
        if (!load || (states[l] === 'failed' && now - load.since >= again)) loads.set(l, (load = { since: now, done: loadOne(l) }));
        const { since, done } = load;
        // A timer cannot take Infinity
        return patience === Infinity ? done : Promise.race([done, new Promise<void>((r) => setTimeout(r, since + patience - now))]);
      });
      await Promise.all(waits);
    },

    /** Off, the worker is gone with its memory, and the rules go on finding what has a fixed form */
    turn(on: boolean): void {
      end();
      loads.clear();
      states = on ? {} : MODELS_OFF;
      changed();
    },

    /** A scan went wrong, after which the worker is of no use any more */
    fail(): void {
      end();
      states = Object.fromEntries(Object.keys(states).map((l) => [l, 'failed'])) as ModelStates;
      changed();
    },
  };
}
