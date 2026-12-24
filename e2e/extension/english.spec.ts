import type { BrowserContext } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';
import { expect, paste, serveSites, test, toastText } from './fixtures';

// The extension in English is only in a build made for it:
// HAHOE_ENGLISH=1 npm run build:extension && HAHOE_ENGLISH=1 npx playwright test english --project=extension
test.skip(!process.env.HAHOE_ENGLISH, 'the default build is in Korean only');

declare const chrome: { storage: { local: { set(items: Record<string, unknown>): Promise<void> } } };

/** The browser of the tests may be in either language */
const startInKorean = (context: BrowserContext) => context.serviceWorkers()[0]!.evaluate(() => chrome.storage.local.set({ language: 'ko' }));

test('a language chosen in the settings turns the pages and the AI sites that are open', async ({ context, page, extensionId }) => {
  await serveSites(context);
  await startInKorean(context);
  const [options, panel] = [await context.newPage(), await context.newPage()];
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', '정민준 고객님 010-9999-8888');
  await expect(page.locator('#editor')).toContainText('[전화1]');

  await options.locator('#settings-language').selectOption('en');
  for (const p of [options, panel]) await expect(p.locator('html')).toHaveAttribute('lang', 'en');
  await paste(page, '#editor', '박서준 고객님 010-7777-6666');
  await expect(page.locator('#editor')).toContainText('[PHONE2]');
  await expect.poll(() => toastText(page)).toContain('Masked personal data');
});

test('a side panel with a text in it says in the language asked for what a change clears', async ({ context, page, extensionId }) => {
  await startInKorean(context);
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.locator('textarea').first().fill('정민준 고객님');
  await page.locator('.gear').click();
  await page.locator('#settings-language').selectOption('en');
  await expect(page.locator('#language-note')).toContainText('the text you typed in the panel');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await page.getByRole('button', { name: 'Change now' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
