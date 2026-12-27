/**
 * The offscreen document: the one place that runs the detectors, for the side panel and for paste
 * masking on AI sites alike. The background script creates it and forwards requests to it.
 * Offscreen documents can only use chrome.runtime, so the mapping stays with the background script.
 */
import { browser } from 'wxt/browser';
import { createDictionaryDetector, detectAll, type Detector } from '@hahoe/core';
import type { Finds } from '@hahoe/en';
import { createRules, languagesFor } from '@hahoe/ui/detectors';
import { setUpModels, type LoadOptions } from '@hahoe/ui/models';
import { OFFSCREEN_IDLE, serve, type ModelStatus, type OffscreenMessage, type Requests } from '../../lib/messages';
import { startModels } from '../../lib/model-client';

/** How long a paste waits for a model before it is masked with what is there */
const MODEL_WAIT_MS = 30_000;
/**
 * The model for English is downloaded at first, which may take longer than that, or fail for the time without a
 * connection. So no text waits for it past that long after it began to load, and one that comes later tries again.
 */
const DOWNLOADED: LoadOptions = { patience: MODEL_WAIT_MS, again: 60_000 };
/** How long without a request before this document asks to be closed, which frees the model's memory */
const IDLE_MS = 5 * 60_000;

let busy = 0;
let idleTimer: ReturnType<typeof setTimeout> | undefined;
/** Start counting idle time again from now */
function stillNeeded() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    if (busy === 0) browser.runtime.sendMessage({ type: OFFSCREEN_IDLE }).catch(() => {});
  }, IDLE_MS);
}
stillNeeded();

const rules = createRules();
const models = setUpModels(startModels, () => {
  // No page may be listening, which is fine
  browser.runtime.sendMessage({ type: 'model-status', models: models.states } satisfies ModelStatus).catch(() => {});
});
// The background script opens this document with ?model=off when the user turned the models off
models.turn(new URLSearchParams(location.search).get('model') !== 'off');
const load = (languages: readonly Finds[]) => models.load(languages, languages.includes('en') ? DOWNLOADED : {});
const inTime = (loaded: Promise<void>) => Promise.race([loaded, new Promise<void>((r) => setTimeout(r, MODEL_WAIT_MS))]);

const dictionary = (words: string): Detector => createDictionaryDetector(words.split(/[,，\n]/).map((text) => ({ text })));

async function detect(req: Extract<OffscreenMessage, { type: 'detect' }>): Promise<Requests['detect']['res']> {
  const needed = languagesFor(req.text, req.screens);
  const loaded = load(needed);
  if (req.waitForModel) {
    await inTime(loaded);
    // The model that ships with the extension finds some of the names in English too
    if (needed.includes('en') && models.state(needed) !== 'ready') await inTime(load(['ko']));
  }
  const base = [dictionary(req.dictionary), rules];
  const { running: ner, states } = models;
  if (!ner) return { spans: await detectAll(req.text, base), models: states };
  try {
    /** A newer text on the same channel took over */
    let replaced = false;
    const fromModel: Detector = {
      name: 'hahoe-models',
      source: 'model',
      detect: async (text) => {
        // detectAll may look at a text twice, and a second look would stop the scan of the newer one
        if (replaced) return [];
        const found = await ner.detect(text, req.channel, req.screens);
        replaced = found === null;
        return found ?? [];
      },
    };
    const spans = await detectAll(req.text, [...base, fromModel]);
    return { spans: replaced ? null : spans, models: states };
  } catch (err) {
    // If the model fails, carry on with the rules and say so
    console.error(err);
    models.fail();
    return { spans: await detectAll(req.text, base), models: models.states };
  }
}

serve(
  (msg): msg is OffscreenMessage => (msg as OffscreenMessage | null)?.target === 'offscreen',
  async (msg) => {
    busy++;
    try {
      if (msg.type === 'detect') return await detect(msg);
      // A text is about to come, most likely in the language of the screens
      if (!models.running) void load([msg.screens]);
      if (msg.type === 'status') return { models: models.states };
      return await (await import('./pages')).handlePages(msg.id, msg.step);
    } finally {
      busy--;
      stillNeeded();
    }
  },
);
