import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test as base, type BrowserContext, type Page } from '@playwright/test';

/**
 * The built extension (npm run build:extension) loaded into Playwright's Chromium.
 * Chrome and Edge no longer load unpacked extensions from the command line, so this needs
 * `npx playwright install --no-shell chromium` once.
 */
const extensionDir = fileURLToPath(new URL('../../apps/extension/.output/chrome-mv3', import.meta.url));

export const test = base.extend<{ context: BrowserContext; extensionId: string }>({
  context: async ({}, use) => {
    const context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      args: [`--disable-extensions-except=${extensionDir}`, `--load-extension=${extensionDir}`],
    });
    await use(context);
    await context.close();
  },
  extensionId: async ({ context }, use) => {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    await use(new URL(worker.url()).host);
  },
});

export { expect };

/** The textarea in the panel section with this heading id */
export const box = (page: Page, heading: string) => page.locator(`section[aria-labelledby="${heading}"] textarea`);

/** The side panel page, opened in a tab: the toolbar button cannot be clicked from a test */
export async function openPanel(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(page.getByRole('status')).toContainText('준비됨');
}

/**
 * Chromium with no extension yet, for tabs that are open before the extension is installed.
 * install() loads the built extension through the DevTools protocol, as installing or updating it
 * from chrome://extensions would; calling it again reloads the extension like an update.
 */
export async function launchWithoutExtension() {
  const profile = await mkdtemp(join(tmpdir(), 'hahoe-e2e-'));
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    args: ['--enable-unsafe-extension-debugging', '--remote-debugging-port=0'],
    // Playwright turns extensions off unless it loads them itself
    ignoreDefaultArgs: ['--disable-extensions'],
  });
  const [port, path] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).trim().split('\n');
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  let nextId = 1;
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
    return result.id;
  }
  async function close() {
    socket.close();
    await context.close();
    await rm(profile, { recursive: true, force: true });
  }
  return { context, install, close };
}
