/**
 * Routes requests from the side panel and the AI sites to the offscreen document, which runs the
 * detectors, and owns the mapping (lib/store.ts).
 */
import { browser, type Browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { mask, MaskSession, type Span } from '@hahoe/core';
import { ko } from '@hahoe/ko';
import { askOffscreen, serve, SITE_REQUESTS, type Request, type Requests } from '../lib/messages';
import * as store from '../lib/store';

const OFFSCREEN = 'offscreen.html';
const KINDS: ReadonlySet<string> = new Set<keyof Requests>(['warmup', 'detect', 'paste', 'commit', 'reset']);

let creating: Promise<void> | null = null;

/** Create the offscreen document unless it is already open. */
async function ensureOffscreen(): Promise<void> {
  const open = await browser.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [browser.runtime.getURL(`/${OFFSCREEN}`)],
  });
  if (open.length > 0) return;
  creating ??= browser.offscreen
    .createDocument({
      url: OFFSCREEN,
      reasons: ['WORKERS'],
      justification: 'Runs the personal data detection model in a worker for the side panel and for pasting on AI sites.',
    })
    .finally(() => (creating = null));
  await creating;
}

/** Each change to the mapping reads and writes storage, so changes run one at a time. */
let queue: Promise<unknown> = Promise.resolve();

function serial<T>(change: () => Promise<T>): Promise<T> {
  const run = queue.then(change);
  // A failed change must not block the ones after it
  queue = run.catch(() => {});
  return run;
}

/** Mask text with the stored mapping and store the placeholders it adds. */
function commit(text: string, spans: readonly Span[]): Promise<string> {
  return serial(async () => {
    const session = await store.getMapping();
    const { masked } = mask(text, spans, session);
    await store.setMapping(session);
    return masked;
  });
}

async function handle(req: Request): Promise<Requests[keyof Requests]['res']> {
  switch (req.type) {
    case 'warmup':
      await ensureOffscreen();
      return askOffscreen<Requests['warmup']['res']>({ target: 'offscreen', type: 'status' });
    case 'detect':
      await ensureOffscreen();
      return askOffscreen<Requests['detect']['res']>({
        target: 'offscreen',
        type: 'detect',
        text: req.text,
        dictionary: req.dictionary,
        channel: `panel:${req.channel}`,
        waitForModel: false,
      });
    case 'paste': {
      await ensureOffscreen();
      const [dictionary, types] = await Promise.all([store.getDictionary(), store.getEnabledTypes()]);
      const found = await askOffscreen<Requests['detect']['res']>({
        target: 'offscreen',
        type: 'detect',
        text: req.text,
        dictionary,
        // Every paste gets its own channel, so nothing else can cancel its scan
        channel: `paste:${crypto.randomUUID()}`,
        waitForModel: true,
      });
      const spans = (found.spans ?? []).filter((s) => types.has(s.type));
      return { masked: await commit(req.text, spans), count: spans.length, model: found.model };
    }
    case 'commit':
      return { masked: await commit(req.text, req.spans) };
    case 'reset':
      await serial(() => store.setMapping(new MaskSession(ko)));
      return {};
  }
}

/**
 * Extension pages may send anything. Content scripts on AI sites, whose sender URL is the site's,
 * may only send what SITE_REQUESTS lists.
 */
function allowed(req: Request, sender: Browser.runtime.MessageSender): boolean {
  if (sender.id !== browser.runtime.id) return false;
  return sender.url?.startsWith(browser.runtime.getURL('/')) === true || SITE_REQUESTS.has(req.type);
}

export default defineBackground(() => {
  // The toolbar button opens the side panel instead of a popup
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  serve(
    (msg): msg is Request => {
      const m = msg as { type?: unknown; target?: unknown } | null;
      return typeof m?.type === 'string' && KINDS.has(m.type) && m.target === undefined;
    },
    async (req, sender) => {
      if (!allowed(req, sender)) throw new Error(`"${req.type}" is not allowed from a content script`);
      return handle(req);
    },
  );
});
