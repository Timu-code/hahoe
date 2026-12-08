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
