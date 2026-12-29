import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test as base, type BrowserContext, type CDPSession, type Page } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';

/** The part of the extension API that scriptReady calls inside the panel page */
declare const chrome: {
  storage: { local: { set(items: Record<string, unknown>): Promise<void> } };
  tabs: {
    query(q: { url: string[] }): Promise<{ id?: number }[]>;
    sendMessage(tabId: number, msg: unknown): Promise<unknown>;
  };
};

/**
 * The built extension (npm run build:extension) loaded into Playwright's Chromium.
 * Chrome and Edge no longer load unpacked extensions from the command line, so this needs
 * `npx playwright install --no-shell chromium` once.
 */
const extensionDir = fileURLToPath(new URL('../../apps/extension/.output/chrome-mv3', import.meta.url));
const webPublic = fileURLToPath(new URL('../../apps/web/public/', import.meta.url));

/** The demo site the extension downloads models from (packages/ui/src/site-files.ts) */
const DEMO_SITE = 'https://timu-code.github.io/hahoe/';
/**
 * The tests never reach the demo site: both of its names lead to a server here that hangs up after a moment, which
 * leaves the notice of the download on screen long enough to be read. Playwright cannot route requests of the
 * offscreen document, so a test that needs one of the models puts it in the extension's cache first.
 */
const hangUp = createServer((socket) => {
  socket.on('error', () => {});
  setTimeout(() => socket.destroy(), 500);
});
await new Promise<void>((resolve) => hangUp.listen(0, '127.0.0.1', resolve));
hangUp.unref();
const { port: hangUpPort } = hangUp.address() as AddressInfo;
const NO_DEMO_SITE = `--host-resolver-rules=${['timu-code.github.io', 'hahoe.timu.kr'].map((host) => `MAP ${host} 127.0.0.1:${hangUpPort}`).join(', ')}`;

/** Put files of this checkout, by their path under the site, where the extension keeps those it downloaded */
async function cacheFiles(context: BrowserContext, extensionId: string, paths: string[]) {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/welcome.html`);
  for (const path of paths) {
    const bytes = await readFile(join(webPublic, path));
    await page.evaluate(() => ((window as unknown as { parts: string[] }).parts = []));
    for (let at = 0; at < bytes.length; at += 4 << 20) {
      const part = bytes.subarray(at, at + (4 << 20)).toString('base64');
      await page.evaluate((p) => (window as unknown as { parts: string[] }).parts.push(p), part);
    }
    await page.evaluate(
      async ({ url }) => {
        const parts = (window as unknown as { parts: string[] }).parts;
        const bytes = parts.map((p) => Uint8Array.from(atob(p), (c) => c.charCodeAt(0)));
        await (await caches.open('hahoe-ocr-models')).put(url, new Response(new Blob(bytes)));
      },
      { url: DEMO_SITE + path },
    );
  }
  await page.close();
}

/** The models that read pictures */
export async function cacheOcrModels(context: BrowserContext, extensionId: string) {
  const { default: models } = await import('../../packages/files/src/ocr-files.json', { with: { type: 'json' } });
  await cacheFiles(context, extensionId, models.flatMap(({ id, revision, files }) => Object.keys(files).map((name) => `models/${id}/${revision}/${name}`)));
}

/** The model for English texts */
export async function cacheEnglishModel(context: BrowserContext, extensionId: string) {
  const { default: model } = await import('../../packages/en/src/model-files.json', { with: { type: 'json' } });
  await cacheFiles(context, extensionId, Object.keys(model.files).map((name) => `models/${model.id}-${model.revision.slice(0, 7)}/${name}`));
}

/** The locale of the tests only reaches pages. The scripts without a page would follow the system the tests run on. */
const inKorean = (context: BrowserContext) => context.serviceWorkers()[0]!.evaluate(() => chrome.storage.local.set({ language: 'ko' }));

export const test = base.extend<{ context: BrowserContext; extensionId: string }>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      locale: 'ko-KR',
      args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`, NO_DEMO_SITE],
    });
    // Out of the way of the tabs the tests open
    await (await welcomePage(context)).close();
    await inKorean(context);
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await use(new URL(worker.url()).host);
  },
});

export { expect };

/** The welcome page the extension opens once, right after it is installed */
export const isWelcome = (page: Page) => page.url().endsWith('/welcome.html');

export async function welcomePage(context: BrowserContext): Promise<Page> {
  await expect.poll(() => context.pages().some(isWelcome)).toBe(true);
  return context.pages().find(isWelcome)!;
}

/** The text of the side panel's step with this heading id: a box to write in, or the view of the result */
export const box = (page: Page, heading: string) => page.locator(`section[aria-labelledby="${heading}"] :is(textarea, .view)`);

/** Unfold the mapping under the conversation, unless it is open */
export async function openMapping(page: Page) {
  const fold = page.getByRole('heading', { name: /^대응표/ }).getByRole('button');
  if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click();
  await expect(fold).toHaveAttribute('aria-expanded', 'true');
}

/** Open the settings behind the side panel's gear button, at one of their parts */
export async function openSettings(page: Page, part?: SettingsPart) {
  await page.getByRole('button', { name: '설정', exact: true }).click();
  await expect(page.getByRole('heading', { name: '설정', exact: true })).toBeFocused();
  if (part) await openPart(page, part);
}

type SettingsPart = '켜 둘 사이트' | 'AI 사이트에서' | '찾기' | '가릴 종류' | '바꾸는 방식' | '화면' | '단축키와 설정 파일';

/** Open a part of the settings, from their list or from another part */
export async function openPart(page: Page, part: SettingsPart) {
  const back = page.locator('.parts').getByRole('button', { name: '돌아가기' });
  if (await back.isVisible()) await back.click();
  await page.getByRole('navigation', { name: '설정' }).getByRole('button', { name: new RegExp(`^${part}`) }).click();
  await expect(page.getByRole('heading', { name: part, exact: true })).toBeVisible();
}

/** The side panel page, opened in a tab: the toolbar button cannot be clicked from a test */
export async function openPanel(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(page.getByRole('status')).toContainText('준비됨');
}

/**
 * The DevTools port Chromium was given by --remote-debugging-port=0. It writes the port file once
 * DevTools listens, which on a slow machine can be a moment after the launch has returned.
 */
async function devToolsPort(profile: string): Promise<{ port: string; path: string }> {
  const file = join(profile, 'DevToolsActivePort');
  for (let tries = 0; ; tries++) {
    const [port, path] = (await readFile(file, 'utf8').catch(() => '')).trim().split('\n');
    if (port && path) return { port, path };
    if (tries === 100) throw new Error(`Chromium did not write ${file} within 10 s`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/**
 * Chromium with no extension yet, for tabs that are open before the extension is installed.
 * install() loads the built extension through the DevTools protocol, as installing or updating it
 * from chrome://extensions would; calling it again reloads the extension like an update.
 * The welcome page the first install opens is closed, unless keepWelcome is set.
 */
export async function launchWithoutExtension({ keepWelcome = false } = {}) {
  const profile = await mkdtemp(join(tmpdir(), 'hahoe-e2e-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    locale: 'ko-KR',
    args: ['--enable-unsafe-extension-debugging', '--remote-debugging-port=0', NO_DEMO_SITE],
    // Playwright turns extensions off unless it loads them itself
    ignoreDefaultArgs: ['--disable-extensions'],
  });
  const { port, path } = await devToolsPort(profile);
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 1;
  let installs = 0;
  async function install(): Promise<string> {
    const id = nextId++;
    const reply = new Promise<{ result?: { id: string }; error?: { message: string } }>((resolve) => {
      const onMessage = (e: MessageEvent) => {
        const msg = JSON.parse(String(e.data));
        if (msg.id !== id) return;
        socket.removeEventListener('message', onMessage);
        resolve(msg);
      };
      socket.addEventListener('message', onMessage);
    });
    socket.send(JSON.stringify({ id, method: 'Extensions.loadUnpacked', params: { path: extensionDir } }));
    const { result, error } = await reply;
    if (!result) throw new Error(`Could not load the extension: ${error?.message}`);
    if (installs++ === 0) {
      const welcome = await welcomePage(context);
      await inKorean(context);
      if (!keepWelcome) await welcome.close();
    }
    return result.id;
  }
  async function close() {
    socket.close();
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
  return { context, install, close };
}

/** Wait until a paste script answers in a site tab that was open before the extension was installed or updated */
export async function scriptReady(context: BrowserContext, extensionId: string, site = SITES[0]!) {
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect
    .poll(() =>
      panel.evaluate(async (url) => {
        const [tab] = await chrome.tabs.query({ url });
        return chrome.tabs.sendMessage(tab!.id!, { type: 'hahoe-ping' }).catch(() => false);
      }, site.matches),
    )
    .toBe(true);
  await panel.close();
}

declare global {
  interface Window {
    /** Every paste or drop of text the stand-in page's own listeners saw (ai-site.html) */
    seen: string[];
    /** Everything the stand-in page's own JavaScript world wrote to the clipboard (ai-site.html) */
    written: string[];
    /** Keys the page heard, where a test listens for them */
    keys?: string[];
    /** Every file the stand-in page's own listeners got, with its bytes once read (ai-site.html) */
    files: { name: string; type: string; bytes: number[] | null }[];
    /** Every message the stand-in page sent (ai-site.html) */
    sent: string[];
    /** Open an upload dialog like Claude's (ai-site.html) */
    openUploadBox: () => void;
    /** Every drag the stand-in page heard end, as "drop 1" or "dragleave 0" with the number of files (ai-site.html) */
    drags: string[];
  }
}

/** Serve the stand-in page (ai-site.html) at the real addresses, so the content scripts run as they would there. */
export async function serveSites(context: BrowserContext) {
  const html = await readFile(new URL('./ai-site.html', import.meta.url), 'utf8');
  for (const site of SITES) {
    const { origin } = new URL(site.home);
    await context.route(`${origin}/**`, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    // Write only: a site that may read the clipboard gets no restored copies (see readClipboard)
    await context.grantPermissions(['clipboard-write'], { origin });
  }
  await context.route(`${CLIPBOARD_READER}**`, (route) => route.fulfill({ contentType: 'text/html', body: '<title>reader</title>' }));
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(CLIPBOARD_READER).origin });
}

/** A page of its own that may read the clipboard, since the AI sites may not */
const CLIPBOARD_READER = 'https://clipboard-reader.test/';

/**
 * What is on the clipboard, read from a page of another site. Reading needs the reading page to have
 * focus, and so does a restore writing the clipboard: a short wait first lets one under way finish.
 */
export async function readClipboard(page: Page): Promise<{ text: string; html: string | null }> {
  await page.waitForTimeout(300);
  const reader = await page.context().newPage();
  try {
    await reader.goto(CLIPBOARD_READER);
    await reader.bringToFront();
    return await reader.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      const get = async (type: string) => (item?.types.includes(type) ? (await item.getType(type)).text() : null);
      return { text: (await get('text/plain')) ?? '', html: await get('text/html') };
    });
  } finally {
    await reader.close();
    await page.bringToFront();
  }
}

/** A real paste: the text goes on the clipboard and Ctrl+V puts it into the box. */
export async function paste(page: Page, selector: string, text: string) {
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.click(selector);
  await page.keyboard.press('ControlOrMeta+V');
}

/**
 * Drop text, or files given by path, onto an element as if dragged from another window: Chrome gets
 * the drag from outside, as from the operating system, so the page's events are real ones.
 */
export async function drop(page: Page, selector: string, text: string, files: string[] = []) {
  const box = (await page.locator(selector).boundingBox())!;
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const items = text ? [{ mimeType: 'text/plain', data: text }] : [];
  const data = { items, files, dragOperationsMask: 1 };
  const cdp = await page.context().newCDPSession(page);
  try {
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
      await cdp.send('Input.dispatchDragEvent', { type, ...at, data });
    }
  } finally {
    await cdp.detach();
  }
}

export const seen = (page: Page) => page.evaluate(() => window.seen);

/** The files the stand-in page got, once it has got `count` of them and read them all */
export async function received(page: Page, count: number): Promise<{ name: string; type: string; bytes: Uint8Array<ArrayBuffer> }[]> {
  await page.waitForFunction((n) => window.files.length >= n && window.files.every((f) => f.bytes !== null), count);
  const files = await page.evaluate(() => window.files);
  return files.map((f) => ({ ...f, bytes: new Uint8Array(f.bytes!) }));
}

interface DomNode {
  nodeId: number;
  nodeName: string;
  nodeType: number;
  nodeValue: string;
  attributes?: string[];
  children?: DomNode[];
  shadowRoots?: DomNode[];
}

const inside = (node: DomNode) => [...(node.shadowRoots ?? []), ...(node.children ?? [])];
const textIn = (node: DomNode): string => (node.nodeType === 3 ? node.nodeValue : inside(node).map(textIn).join(''));
const findNode = (node: DomNode, test: (n: DomNode) => boolean): DomNode | undefined =>
  test(node) ? node : inside(node).map((n) => findNode(n, test)).find(Boolean);

/**
 * Hahoe's own element on the page (HAHOE-TOAST, HAHOE-PREVIEW or HAHOE-PEEK), if it shows. It lives in a closed
 * shadow root, out of the page's reach and so out of a locator's: the DevTools protocol can see inside it.
 */
async function shown<T>(page: Page, tag: string, use: (el: DomNode | undefined, cdp: CDPSession) => Promise<T>): Promise<T> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { root } = (await cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as { root: DomNode };
    const host = findNode(root, (n) => n.nodeName === tag);
    // Its box is the shadow root's only child, and hidden it stays in place with display: none
    const box = host?.shadowRoots?.[0]?.children?.[0];
    const style = box?.attributes?.[box.attributes.indexOf('style') + 1] ?? '';
    return await use(host && !style.includes('display: none') ? host : undefined, cdp);
  } finally {
    await cdp.detach();
  }
}

/** The text of the notice Hahoe shows on the page, or '' while none shows */
export const toastText = (page: Page) => shown(page, 'HAHOE-TOAST', async (el) => (el ? textIn(el) : ''));

/** The text of the paste preview, or '' while none shows */
export const previewText = (page: Page) => shown(page, 'HAHOE-PREVIEW', async (el) => (el ? textIn(el) : ''));

/** The text of the bubble with original values, or '' while none shows */
export const peekText = (page: Page) => shown(page, 'HAHOE-PEEK', async (el) => (el ? textIn(el) : ''));

/** Type a message into a chat box of the stand-in page, as a user would */
export async function typeInto(page: Page, selector: string, text: string) {
  await page.locator(selector).click();
  await page.keyboard.type(text);
}

/** Every message the stand-in page sent */
export const sent = (page: Page) => page.evaluate(() => window.sent);

/** Click one of the paste preview's buttons with the mouse, as a user would */
export const clickInPreview = (page: Page, label: string) => clickIn(page, 'HAHOE-PREVIEW', label);

/** Click a button in the notice */
export const clickInToast = (page: Page, label: string) => clickIn(page, 'HAHOE-TOAST', label);

async function clickIn(page: Page, tag: string, label: string) {
  const find = () =>
    shown(page, tag, async (el, cdp) => {
      const button = el && findNode(el, (n) => n.nodeName === 'BUTTON' && textIn(n) === label);
      if (!button) throw new Error(`${tag} shows no ${label} button`);
      const { model } = (await cdp.send('DOM.getBoxModel', { nodeId: button.nodeId })) as { model: { content: number[] } };
      const [x1, y1, , , x2, y2] = model.content as [number, number, number, number, number, number];
      return { x: (x1 + x2) / 2, y: (y1 + y2) / 2 };
    });
  let at = await find();
  // It slides in, and a click on the place where it was a moment ago misses it
  for (let before; before?.x !== at.x || before.y !== at.y; ) {
    before = at;
    await page.waitForTimeout(100);
    at = await find();
  }
  await page.mouse.click(at.x, at.y);
}

/**
 * Have the offscreen document say it is idle, as it does after five minutes without a request
 * (OFFSCREEN_IDLE in lib/messages.ts). Tests cannot open that document as a page, so this runs the
 * message inside it through the DevTools protocol.
 */
export async function sayIdleFromOffscreen(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { targetInfos } = await cdp.send('Target.getTargets');
    const target = targetInfos.find((t) => t.url.endsWith('/offscreen.html'));
    if (!target) throw new Error('The offscreen document is not open');
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: false });
    const evaluated = new Promise<void>((resolve) =>
      cdp.on('Target.receivedMessageFromTarget', (e) => {
        if ((JSON.parse(e.message) as { id?: number }).id === 1) resolve();
      }),
    );
    // Not awaited: the document may be closed before an answer could come back
    const expression = "void chrome.runtime.sendMessage({ type: 'hahoe-offscreen-idle' }).catch(() => {})";
    await cdp.send('Target.sendMessageToTarget', {
      sessionId,
      message: JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression } }),
    });
    await evaluated;
  } finally {
    await cdp.detach();
  }
}
