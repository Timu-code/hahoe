/**
 * The offscreen document: the one place that runs the detectors, for the side panel and for paste
 * masking on AI sites alike. The background script creates it and forwards requests to it.
 * Offscreen documents can only use chrome.runtime, so the mapping stays with the background script.
 */
import { browser } from 'wxt/browser';
import { createDictionaryDetector, detectAll, type Detector, type Span } from '@hahoe/core';
import { createKoRuleDetector } from '@hahoe/ko';
import type { Remote } from 'comlink';
import { serve, type ModelStatus, type OffscreenRequest } from '../../lib/messages';
import { startModel } from '../../lib/model-client';
import type { ModelWorkerApi } from '../../lib/model.worker';
import type { ModelState } from '../../lib/panel';

/** How long a paste waits for the model before it is masked with the rules alone */
const MODEL_WAIT_MS = 30_000;

const rules = createKoRuleDetector();
let model: Remote<ModelWorkerApi> | null = null;
let state: ModelState = 'loading';

function setState(next: ModelState) {
  state = next;
  // No page may be listening, which is fine
  browser.runtime.sendMessage({ type: 'model-status', model: next } satisfies ModelStatus).catch(() => {});
}

const ready = startModel().then(
  (m) => {
    model = m;
    setState('ready');
  },
  (err: unknown) => {
    console.error(err);
    setState('failed');
  },
);

const dictionary = (words: string): Detector => createDictionaryDetector(words.split(/[,，\n]/).map((text) => ({ text })));

async function detect(req: Extract<OffscreenRequest, { type: 'detect' }>): Promise<{ spans: Span[] | null; model: ModelState }> {
  if (req.waitForModel) await Promise.race([ready, new Promise((r) => setTimeout(r, MODEL_WAIT_MS))]);
  const base = [dictionary(req.dictionary), rules];
  if (!model) return { spans: await detectAll(req.text, base), model: state };
  try {
    const found = await model.detect(req.text, req.channel);
    if (found === null) return { spans: null, model: state };
    const fromModel: Detector = { name: 'koelectra-ko-pii-ner', source: 'model', detect: async () => found };
    return { spans: await detectAll(req.text, [...base, fromModel]), model: state };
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
  async (msg) => (msg.type === 'status' ? { model: state } : detect(msg)),
);
