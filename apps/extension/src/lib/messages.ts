/**
 * Messages between the parts of the extension.
 *
 * - The offscreen document runs the detectors (rules and the NER model in a worker), once for the
 *   whole browser, so the side panel and paste masking share one copy of the model.
 * - The background script creates the offscreen document, routes requests to it and owns the mapping,
 *   which it keeps in chrome.storage.session (memory only: see lib/store.ts).
 * - The side panel and the content scripts on AI sites talk to the background script.
 */
import { browser, type Browser } from 'wxt/browser';
import type { MaskedSpan, Span, StandIn } from '@hahoe/core';
import type { Finds } from '@hahoe/en';
import type { Unreadable } from '@hahoe/files';
import type { Language } from '@hahoe/texts/language';
import type { ModelState, ModelStates } from '@hahoe/ui/models';

/**
 * What to do with an uploaded picture or PDF, known by an id its content script made up: hand it over in
 * parts, read its text, paint the values over, fetch the result in parts, and forget it.
 */
export type PagesStep =
  | { do: 'put'; data: string }
  /** Whether the models that read it have to be downloaded first */
  | { do: 'models' }
  | { do: 'read'; name: string; fileType: string }
  /** language: that of the screens, for the name of the copy. This document cannot read the settings. */
  | { do: 'save'; name: string; spans: MaskedSpan[]; language: Language }
  | { do: 'get'; part: number }
  | { do: 'drop' };

export interface PagesAnswer {
  text?: string;
  unreadable?: Unreadable;
  /** The models that read it are not downloaded yet */
  download?: boolean;
  /** The models could not be downloaded */
  failed?: 'download';
  file?: { name: string; type: string; parts: number };
  data?: string;
}

/** Requests to the background script, with what each one answers */
export interface Requests {
  /** Start the model early that the next text most likely needs. Answers how far each model is. */
  warmup: { req: { type: 'warmup' }; res: { models: ModelStates } };
  /**
   * Find spans for the side panel without waiting for the model. Each panel sends its own channel id;
   * spans is null when a newer text from the same panel replaced this one. models: how far each was then.
   */
  detect: {
    req: { type: 'detect'; text: string; dictionary: string; channel: string };
    res: { spans: Span[] | null; models: ModelStates };
  };
  /** Whether a model that this text needs has to be downloaded first, so that the user is told what the wait is for (modelMissing) */
  missing: { req: { type: 'missing'; text: string }; res: { missing: boolean } };
  /**
   * Mask pasted text, or the text of an uploaded file, with the stored mapping, waiting for the model
   * first. spans: the values masked, with their placeholders, for masking the file the text came from.
   * model: how far those are that the text needs.
   * until: the time (Date.now) after which nobody waits for the answer, so nothing is added to the mapping.
   */
  paste: {
    req: { type: 'paste'; text: string; until?: number };
    res: { masked: string; marks: [number, number][]; spans: MaskedSpan[]; count: number; model: ModelState };
  };
  /**
   * Find personal data in a message typed on an AI site, before it is sent, without waiting for the
   * model: spans the user's settings mask, outside placeholders already in the text. Checks made while
   * the user types share one channel per page; spans is null when a newer text replaced this one.
   * send: the text is about to go out. It then waits for the model for English, which begins to load only once a text
   * needs it, while the one for Korean does as soon as the user goes to the chat box.
   */
  check: {
    req: { type: 'check'; text: string; channel?: string; send?: boolean };
    res: { spans: Span[] | null; model: ModelState };
  };
  /**
   * Put the original values back into text copied on an AI site. html, when given, is restored with
   * escaped values. The answer goes to the clipboard only, never into the page.
   */
  restore: {
    req: { type: 'restore'; text: string; html?: string };
    res: { text: string; html?: string; restored: number; unknown: number };
  };
  /**
   * The made-up values in the mapping, without what they stand for, so that a site's page can tell which
   * text to ask about. The page's own scripts do not see them here, and have them in the chat anyway.
   */
  standIns: { req: { type: 'standIns' }; res: { entries: StandIn[] } };
  /** Open the side panel of the tab, for a click in a notice on it */
  openPanel: { req: { type: 'openPanel' }; res: Record<string, never> };
  /** Read and paint an uploaded picture or PDF (offscreen/pages.ts) */
  pages: { req: { type: 'pages'; id: string; step: PagesStep }; res: PagesAnswer };
  /** Mask text with the chosen spans and add its placeholders to the stored mapping */
  commit: { req: { type: 'commit'; text: string; spans: Span[] }; res: { masked: string } };
  /** Forget the stored mapping */
  reset: { req: { type: 'reset' }; res: Record<string, never> };
  /** Take in a mapping from a locked file (MaskSession.adopt), or start over with it. Never from a site. */
  adopt: { req: { type: 'adopt'; mapping: unknown; replace: boolean }; res: { added: number; clashes: number } };
}

export type Request = Requests[keyof Requests]['req'];

/** Sent by the background script to a tab to see whether its paste script is running */
export const PING = 'hahoe-ping';

/**
 * The only requests content scripts on AI sites may send. They never get the mapping itself, only the
 * restored form of text the user copied.
 */
export const SITE_REQUESTS: ReadonlySet<string> = new Set<keyof Requests>(['warmup', 'missing', 'paste', 'check', 'restore', 'standIns', 'pages', 'openPanel']);

/** How long a paste waits for a model before it is masked with what is there */
export const MODEL_WAIT_MS = 30_000;
/**
 * The same for a message being sent, when the model only has to load. What the rules found is shown after it, so
 * it is well below the time the page gives the whole check (send-check.ts).
 */
export const SEND_WAIT_MS = 8_000;

/** Requests from the background script to the offscreen document. `wait`: how long a text waits for a model, in ms. */
export type OffscreenRequest =
  | { target: 'offscreen'; type: 'status' }
  | { target: 'offscreen'; type: 'pages'; id: string; step: PagesStep }
  | { target: 'offscreen'; type: 'detect'; text: string; dictionary: string; channel: string; wait: number };

/** With the language of the screens, which the offscreen document cannot look up */
export type OffscreenMessage = OffscreenRequest & { screens: Finds };

/**
 * Sent by the offscreen document after it has had no request for a while. The model takes about
 * 200 MB, so the background script closes the document; it opens again, in about a second, when
 * the next request comes.
 */
export const OFFSCREEN_IDLE = 'hahoe-offscreen-idle';

/** Sent by the offscreen document to every extension page when a model gets on */
export interface ModelStatus {
  type: 'model-status';
  models: ModelStates;
}

/** Errors do not cross the message boundary, so handlers answer with this instead */
interface Failure {
  error: string;
}

const failed = (res: unknown): res is Failure => typeof res === 'object' && res !== null && 'error' in res;

export async function ask<K extends keyof Requests>(req: Requests[K]['req'] & { type: K }): Promise<Requests[K]['res']> {
  const res: unknown = await browser.runtime.sendMessage(req);
  if (failed(res)) throw new Error(res.error);
  // Chrome can run a background script from before an update next to the new scripts of a page. It does not know every request.
  if (res === undefined) throw new Error(`The background script does not know "${req.type}". Reload the extension.`);
  return res as Requests[K]['res'];
}

/** Whether masking this text waits for a download. Never for Korean, whose model ships with the extension. */
export const waitsForDownload = async (text: string): Promise<boolean> => (await ask({ type: 'missing', text })).missing;

/** Ask the offscreen document, retrying while it is still starting up and has no listener yet. */
export async function askOffscreen<R>(req: OffscreenMessage): Promise<R> {
  for (let attempt = 1; ; attempt++) {
    let res: unknown;
    try {
      res = await browser.runtime.sendMessage(req);
    } catch (err) {
      // The document exists but has not added its listener yet
      if (!/Receiving end does not exist|message port closed/.test(String(err)) || attempt >= 50) throw err;
    }
    if (failed(res)) throw new Error(res.error);
    if (res !== undefined) return res as R;
    if (attempt >= 50) throw new Error('The offscreen document did not answer');
    await new Promise((r) => setTimeout(r, 100));
  }
}

/**
 * Answer runtime messages that `accept` picks with an async handler.
 * Chrome keeps the channel open only if the listener returns true and calls sendResponse later.
 */
export function serve<M>(
  accept: (msg: unknown) => msg is M,
  handle: (msg: M, sender: Browser.runtime.MessageSender) => Promise<unknown>,
): void {
  browser.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!accept(msg)) return false;
    handle(msg, sender).then(sendResponse, (err: unknown) => {
      console.error(err);
      sendResponse({ error: err instanceof Error ? err.message : String(err) } satisfies Failure);
    });
    return true;
  });
}
