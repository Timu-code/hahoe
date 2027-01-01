/**
 * Routes requests from the side panel and the AI sites to the offscreen document, which runs the
 * detectors, and owns the mapping (lib/store.ts).
 */
import { browser, type Browser, type PublicPath } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { findPlaceholders, mask, MaskSession, restore, unlink, type MaskedSpan, type PlaceholderAt, type Span } from '@hahoe/core';
import { LABELS, labels } from '@hahoe/ko';
import { LANGUAGE } from '@hahoe/texts';
import { inParts, languagesFor } from '@hahoe/ui/detectors';
import { PACK } from '@hahoe/ui/language';
import { stateOf } from '@hahoe/ui/models';
import { modelMissing } from '@hahoe/ui/site-files';
import { askOffscreen, MODEL_WAIT_MS, OFFSCREEN_IDLE, PING, SEND_WAIT_MS, serve, SITE_REQUESTS, type OffscreenRequest, type PagesAnswer, type Request, type Requests } from '../lib/messages';
import { followLanguage, languageReady } from '../lib/language';
import { markRanges } from '../lib/marks';
import { SITES } from '../lib/sites';
import { bringsEnglish } from '../lib/news';
import * as store from '../lib/store';

const OFFSCREEN = 'offscreen.html';
/** Where WXT puts src/entrypoints/ai.content.ts, and the two that run in the page's own world. PublicPath fails the type check if they move. */
const PASTE_SCRIPT = '/content-scripts/ai.js' satisfies PublicPath;
const PAGE_SCRIPTS = ['/content-scripts/ai-clipboard.js', '/content-scripts/ai-files.js'] satisfies PublicPath[];
/** Every kind of request, as a record so that the type check misses none */
const KINDS = new Set(Object.keys({ warmup: 0, detect: 0, missing: 0, paste: 0, check: 0, restore: 0, standIns: 0, commit: 0, reset: 0, pages: 0, adopt: 0, openPanel: 0 } satisfies Record<keyof Requests, 0>));

const OWN_NAMES = new Set(Object.keys(LABELS).flatMap(labels).map((name) => name.toLowerCase()));
/**
 * What Hahoe writes for a value: a name of a kind, in any language, and a number that a chat can come to. '[SSN 123456789]'
 * and '[phone: 2125550147]' look much the same, and hold the value itself.
 */
const isOwn = ({ key }: PlaceholderAt) => /^[^\d]*\d{1,5}$/.test(key) && OWN_NAMES.has(key.replace(/\d+$/, ''));

const escapeHtml = (v: string) =>
  v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

let creating: Promise<void> | null = null;
let closing: Promise<void> | null = null;
/** Requests on their way to the offscreen document or waiting for its answer */
let inFlight = 0;

/**
 * The offscreen document cannot read storage, so whether it starts the model is in its address.
 * Off, it runs the rules only and never loads the model.
 */
const offscreenUrl = async () => ((await store.getSwitch('useModel')) ? OFFSCREEN : `${OFFSCREEN}?model=off`);

/** Create the offscreen document unless one with the current model setting is open. */
async function ensureOffscreen(): Promise<void> {
  // A document being closed cannot answer; open a new one once it is gone
  if (closing) await closing;
  const url = await offscreenUrl();
  // An extension has at most one offscreen document, whatever its address
  const [open] = await browser.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (open) {
    // Opened before the model was turned on or off: replace it, unless another request still uses it
    if (open.documentUrl === browser.runtime.getURL(`/${url}`) || inFlight > 1 || creating) return;
    await closeOffscreen();
  }
  creating ??= browser.offscreen
    .createDocument({
      url,
      reasons: ['WORKERS'],
      justification: 'Runs the personal data detection model in a worker for the side panel and for pasting on AI sites, and reads uploaded pictures and PDFs.',
    })
    .finally(() => (creating = null));
  await creating;
}

/** Ask the offscreen document, opening it first if needed. It is not closed while a request is out. */
async function viaOffscreen<R>(req: OffscreenRequest, screens = LANGUAGE): Promise<R> {
  inFlight++;
  try {
    await ensureOffscreen();
    return await askOffscreen<R>({ ...req, screens });
  } finally {
    inFlight--;
  }
}

function closeOffscreen(): Promise<void> {
  closing ??= browser.offscreen
    .closeDocument()
    .catch(() => {}) // already closed
    .finally(() => (closing = null));
  return closing;
}

/**
 * After the model is turned on or off, close a document opened with the old setting if nothing uses it.
 * Turning the model off frees its memory this way; the next request opens a document with the new setting.
 */
async function closeIfStale(): Promise<void> {
  const url = browser.runtime.getURL(`/${await offscreenUrl()}`);
  const [open] = await browser.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  // Checked after the awaits: a request that came meanwhile replaces the document itself
  if (open && open.documentUrl !== url && inFlight === 0 && !creating && !closing) await closeOffscreen();
}

/** Close the offscreen document after it said it was idle, unless something needs it meanwhile. */
function closeIdleOffscreen(): void {
  if (inFlight > 0 || creating || closing) return;
  void closeOffscreen();
}

/** Each change to the mapping reads and writes storage, so changes run one at a time. */
let queue: Promise<unknown> = Promise.resolve();

function serial<T>(change: () => Promise<T>): Promise<T> {
  const run = queue.then(change);
  // A failed change must not block the ones after it
  queue = run.catch(() => {});
  return run;
}

/**
 * Mask text with the stored mapping and store the placeholders it adds. marks: where they are in the
 * masked text. spans: the values masked, with their placeholders.
 */
/** Links to an address or a number, which are values themselves */
const CONTACT_LINK = /\shref\s*=\s*["']?(?:mailto|tel|sms):/i;

/** Restores the text of copied HTML. The address of a link or a picture stays masked: opened, it would go out to a site. */
function restoreHtml(html: string, session: MaskSession) {
  const tags: string[] = [];
  const bare = html.replace(/<\/?[a-z](?:"[^"]*"|'[^']*'|[^'">])*>/gi, (tag) => (CONTACT_LINK.test(tag) ? tag : `<\uE000${tags.push(tag) - 1}\uE001>`));
  const r = restore(bare, session, { escape: escapeHtml });
  return { ...r, text: r.text.replace(/<\uE000(\d+)\uE001>/g, (_, i) => tags[Number(i)]!) };
}

function commit(text: string, spans: readonly Span[], until = Infinity): Promise<{ masked: string; marks: [number, number][]; spans: MaskedSpan[] }> {
  return serial(async () => {
    const [session, partial] = await Promise.all([store.getMapping(), store.getPartialTypes()]);
    const r = mask(text, spans, session, { partial });
    // Whoever asked has stopped waiting and will not use the answer, so its values stay out of the mapping
    if (Date.now() > until) throw new Error('No answer in time');
    await store.setMapping(session);
    return { masked: r.masked, marks: markRanges(r.spans), spans: r.spans };
  });
}

async function handle(req: Exclude<Request, { type: 'openPanel' }>): Promise<Requests[keyof Requests]['res']> {
  await languageReady;
  switch (req.type) {
    case 'warmup':
      return viaOffscreen<Requests['warmup']['res']>({ target: 'offscreen', type: 'status' });
    case 'detect': {
      const r = await viaOffscreen<Requests['detect']['res']>({
        target: 'offscreen',
        type: 'detect',
        text: req.text,
        dictionary: req.dictionary,
        channel: `panel:${req.channel}`,
        wait: 0,
      });
      return { ...r, spans: r.spans && (await store.getMapping()).notOwn(req.text, r.spans) };
    }
    case 'missing':
      return { missing: (await store.getSwitch('useModel')) && (await modelMissing(languagesFor(req.text, LANGUAGE))) };
    case 'paste': {
      // The language of the screens can change while this waits. What is looked for and what is said of it go by one.
      const screens = LANGUAGE;
      const [dictionary, types, partial] = await Promise.all([store.getDictionary(), store.getEnabledTypes(), store.getPartialTypes()]);
      const found = await viaOffscreen<Requests['detect']['res']>({
        target: 'offscreen',
        type: 'detect',
        text: req.text,
        dictionary,
        // Every paste gets its own channel, so nothing else can cancel its scan
        channel: `paste:${crypto.randomUUID()}`,
        wait: MODEL_WAIT_MS,
      }, screens);
      const spans = inParts(req.text, (await store.getMapping()).notOwn(req.text, found.spans ?? []), partial).filter((s) => types.has(s.type));
      return { ...(await commit(req.text, spans, req.until)), count: spans.length, model: stateOf(found.models, languagesFor(req.text, screens)) };
    }
    case 'check': {
      const screens = LANGUAGE;
      const languages = languagesFor(req.text, screens);
      const [dictionary, types] = await Promise.all([store.getDictionary(), store.getEnabledTypes()]);
      const wait = !req.send ? 0 : (await modelMissing(languages)) ? MODEL_WAIT_MS : SEND_WAIT_MS;
      const found = await viaOffscreen<Requests['detect']['res']>({
        target: 'offscreen',
        type: 'detect',
        text: req.text,
        dictionary,
        channel: `check:${req.channel ?? crypto.randomUUID()}`,
        wait,
      }, screens);
      const model = stateOf(found.models, languages);
      if (!found.spans) return { spans: null, model };
      // What was masked before is in the text as placeholders, which are not personal data. The model may take one for
      // a value, with a letter beside it. A rule that finds one has read what is typed around it: 'Password: xx[NAME1]zz'.
      const held = findPlaceholders(req.text).filter(isOwn);
      const { numbers } = await store.getMapping();
      /** Higher than any number given out, so the user wrote it: [CVC 123] */
      const typed = ({ key }: PlaceholderAt) => Number(/\d+$/.exec(key)) > Math.max(0, ...Object.values(numbers));
      const spans = (await store.getMapping()).notOwn(req.text, found.spans).filter((s) => types.has(s.type) && !held.some((p) => (s.source === 'rule' ? p.start <= s.start && s.end <= p.end && !typed(p) : s.start < p.end && p.start < s.end)));
      return { spans, model };
    }
    case 'standIns': {
      const { entries } = await store.getMapping();
      return { entries: entries.flatMap(({ type, shown }) => (shown ? [{ type, original: shown, shown }] : [])) };
    }
    case 'pages':
      return viaOffscreen<PagesAnswer>({ target: 'offscreen', type: 'pages', id: req.id, step: req.step });
    case 'restore': {
      const session = await store.getMapping();
      const { text, html: linked } = unlink(req.text, req.html ?? '', session);
      const r = restore(text, session);
      const rich = req.html === undefined ? undefined : restoreHtml(linked, session);
      // A placeholder split over tags stays in the HTML. Then only the plain text goes out, with every value in it.
      const html = rich && rich.restored >= r.restored ? rich.text : undefined;
      return { text: r.text, html, restored: r.restored, unknown: r.unknown.length };
    }
    case 'commit':
      return { masked: (await commit(req.text, req.spans)).masked };
    case 'reset':
      // The count goes on, so an answer from before never gets the value of someone else
      await serial(async () => store.setMapping(new MaskSession(PACK, (await store.getMapping()).numbers)));
      return {};
    case 'adopt':
      return serial(async () => {
        if (req.replace) {
          // The count goes on, as after starting over
          const session = MaskSession.fromMapping(PACK, req.mapping, (await store.getMapping()).numbers);
          await store.setMapping(session);
          return { added: session.size, clashes: 0 };
        }
        const session = await store.getMapping();
        const r = session.adopt(req.mapping);
        // Nothing added can still be made-up names for values that are here
        if (r.clashes === 0) await store.setMapping(session);
        return r;
      });
  }
}

/**
 * Add the paste script to an AI site tab that has no live copy of it. Chrome only adds content
 * scripts to pages loaded after the extension was installed, enabled or updated, so without this a
 * paste or file in a tab that was already open would go through unmasked. Added this late, after the
 * page's own scripts, the paste script cannot mask safely, so the flag makes it block pastes and
 * uploads and ask for the tab to be reloaded (see ai.content.ts).
 */
async function coverTab(tabId: number): Promise<void> {
  const live = await browser.tabs.sendMessage(tabId, { type: PING }, { frameId: 0 }).then(
    (r: unknown) => r === true,
    () => false,
  );
  if (live) return;
  try {
    await browser.scripting.executeScript({
      target: { tabId },
      func: () => {
        (globalThis as { hahoeLate?: boolean }).hahoeLate = true;
      },
    });
    await browser.scripting.executeScript({ target: { tabId }, files: [PASTE_SCRIPT] });
    await browser.scripting.executeScript({ target: { tabId }, world: 'MAIN', files: PAGE_SCRIPTS });
  } catch (err) {
    console.warn(`Could not add the paste script to tab ${tabId}`, err);
  }
}

const SITE_URLS = SITES.flatMap((s) => s.matches);

/** Waits until the tab finished loading, 30 seconds at most. False if the tab is gone. */
async function loaded(tabId: number): Promise<boolean> {
  for (let i = 0; i < 60; i++) {
    const tab = await browser.tabs.get(tabId).catch(() => null);
    if (!tab) return false;
    if (tab.status === 'complete') return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return true;
}

/**
 * Tabs open when the background script starts. A tab still loading is covered once it has loaded,
 * since the page may get the script from Chrome after all. A discarded tab reloads, and so gets
 * the script, when it is opened again.
 */
async function coverOpenTabs(): Promise<void> {
  const tabs = await browser.tabs.query({ url: SITE_URLS, discarded: false });
  await Promise.all(
    tabs.map(async ({ id }) => {
      if (id !== undefined && (await loaded(id))) await coverTab(id);
    }),
  );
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
  followLanguage();
  // The toolbar button opens the side panel instead of a popup
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  // Say what text Hahoe handles and where it stays, once, on install (not on updates)
  browser.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
    if (reason === 'install') void browser.tabs.create({ url: browser.runtime.getURL('/welcome.html') });
    if (reason === 'update' && previousVersion && bringsEnglish(previousVersion, browser.runtime.getManifest().version)) void store.setNews(true);
  });
  void coverOpenTabs();
  store.onSwitchChange('useModel', () => void closeIfStale());
  browser.runtime.onMessage.addListener((msg: unknown, sender) => {
    // Its address may end in ?model=off (offscreenUrl)
    const fromOffscreen = sender.id === browser.runtime.id && sender.url?.split('?')[0] === browser.runtime.getURL(`/${OFFSCREEN}`);
    if (fromOffscreen && (msg as { type?: unknown } | null)?.type === OFFSCREEN_IDLE) closeIdleOffscreen();
    return false;
  });
  serve(
    (msg): msg is Request => {
      const m = msg as { type?: unknown; target?: unknown } | null;
      return typeof m?.type === 'string' && KINDS.has(m.type) && m.target === undefined;
    },
    async (req, sender) => {
      if (!allowed(req, sender)) throw new Error(`"${req.type}" is not allowed from a content script`);
      if (req.type === 'openPanel') {
        // At once, before anything is waited for: Chrome opens it only while it counts as an answer to the click
        await browser.sidePanel.open({ tabId: sender.tab!.id! });
        return {};
      }
      return handle(req);
    },
  );
});
