/**
 * The offscreen document: the one place that runs the detectors, for the side panel and for paste
 * masking on AI sites alike. The background script creates it and forwards requests to it.
 * Offscreen documents can only use chrome.runtime, so the mapping stays with the background script.
 */
import { browser } from 'wxt/browser';
import { createDictionaryDetector, detectAll, type Detector, type Span } from '@hahoe/core';
import { createKoRuleDetector } from '@hahoe/ko';
import type { Remote } from 'comlink';
import { OFFSCREEN_IDLE, serve, type ModelStatus, type OffscreenRequest } from '../../lib/messages';
import { startModel } from '../../lib/model-client';
import type { ModelWorkerApi } from '../../lib/model.worker';
import type { ModelState } from '../../lib/panel';

/** How long a paste waits for the model before it is masked with the rules alone */
const MODEL_WAIT_MS = 30_000;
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

const rules = createKoRuleDetector();
/** The background script opens this document with ?model=off when the user turned the model off */
const useModel = new URLSearchParams(location.search).get('model') !== 'off';
let model: Remote<ModelWorkerApi> | null = null;
let state: ModelState = useModel ? 'loading' : 'off';

function setState(next: ModelState) {
  state = next;
  // No page may be listening, which is fine
  browser.runtime.sendMessage({ type: 'model-status', model: next } satisfies ModelStatus).catch(() => {});
}
// A side panel that saw the model ready in a document closed since then learns it is loading again, or off
setState(state);

const ready = useModel
  ? startModel().then(
      (m) => {
        model = m;
        setState('ready');
      },
      (err: unknown) => {
        console.error(err);
        setState('failed');
      },
    )
  : Promise.resolve();

const dictionary = (words: string): Detector => createDictionaryDetector(words.split(/[,，\n]/).map((text) => ({ text })));

async function detect(req: Extract<OffscreenRequest, { type: 'detect' }>): Promise<{ spans: Span[] | null; model: ModelState }> {
  if (req.waitForModel) await Promise.race([ready, new Promise((r) => setTimeout(r, MODEL_WAIT_MS))]);
  const base = [dictionary(req.dictionary), rules];
  const ner = model;
  if (!ner) return { spans: await detectAll(req.text, base), model: state };
  try {
    /** A newer text on the same channel took over */
    let replaced = false;
    const fromModel: Detector = {
      name: 'hahoe-ko-pii-ner',
      source: 'model',
      detect: async (text) => {
        // detectAll may look at a text twice, and a second look would stop the scan of the newer one
        if (replaced) return [];
        const found = await ner.detect(text, req.channel);
        replaced = found === null;
        return found ?? [];
      },
    };
    const spans = await detectAll(req.text, [...base, fromModel]);
    return { spans: replaced ? null : spans, model: state };
  } catch (err) {
    // If the model fails, carry on with the rules and say so
    console.error(err);
    model = null;
    setState('failed');
    return { spans: await detectAll(req.text, base), model: state };
  }
}

serve(
  (msg): msg is OffscreenRequest => (msg as OffscreenRequest | null)?.target === 'offscreen',
  async (msg) => {
    busy++;
    try {
      if (msg.type === 'status') return { model: state };
      if (msg.type === 'pages') return await (await import('./pages')).handlePages(msg.id, msg.step);
      return await detect(msg);
    } finally {
      busy--;
      stillNeeded();
    }
  },
);
