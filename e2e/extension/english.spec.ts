import { resolve } from 'node:path';
import type { BrowserContext } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';
import { box, cacheEnglishModel, cacheOcrModels, drop, expect, openPanel, paste, previewText, readClipboard, received, sent, serveSites, test, toastText, typeInto } from './fixtures';

// The extension in English is only in a build made for it:
// HAHOE_ENGLISH=1 npm run build:extension && HAHOE_ENGLISH=1 npx playwright test english --project=extension
test.skip(!process.env.HAHOE_ENGLISH, 'the default build is in Korean only');

declare const chrome: {
  storage: { local: { set(items: Record<string, unknown>): Promise<void> } };
  offscreen: { closeDocument(): Promise<void> };
  runtime: { sendMessage(msg: { type?: string; waitForModel?: boolean }): Promise<{ models?: Record<string, string> }> };
};

/** The tests cannot reach the demo site, so the model lies where the extension keeps it once it was downloaded */
test.beforeEach(({ context, extensionId }) => cacheEnglishModel(context, extensionId));
/** As before the first English text */
const forgetModel = (context: BrowserContext) => context.serviceWorkers()[0]!.evaluate(() => caches.delete('hahoe-ocr-models'));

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

  await options.locator('[data-opens=screen]').click();
  await options.locator('#settings-language').selectOption('en');
  for (const p of [options, panel]) await expect(p.locator('html')).toHaveAttribute('lang', 'en');
  await panel.locator('.gear').click();
  await expect(panel.getByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', 'https://timu-code.github.io/hahoe/privacy.en.html');
  const welcome = await context.newPage();
  await welcome.goto(`chrome-extension://${extensionId}/welcome.html`);
  await expect(welcome.getByRole('link', { name: 'privacy policy' })).toHaveAttribute('href', 'https://timu-code.github.io/hahoe/privacy.en.html');
  await page.bringToFront();
  await paste(page, '#editor', '박서준 고객님 010-7777-6666');
  await expect(page.locator('#editor')).toContainText('[PHONE2]');
  await expect.poll(() => toastText(page)).toContain('Masked personal data');
});

test('a side panel with a text in it says in the language asked for what a change clears', async ({ context, page, extensionId }) => {
  await startInKorean(context);
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.locator('textarea').first().fill('정민준 고객님');
  await page.locator('.gear').click();
  await page.locator('[data-opens=screen]').click();
  await page.locator('#settings-language').selectOption('en');
  await expect(page.locator('#language-note')).toContainText('the text you typed in the panel');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await page.getByRole('button', { name: 'Change now' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('reads a paste with the model of its own language, whatever the screens are in', async ({ context, page }) => {
  await serveSites(context);
  await startInKorean(context);
  await page.goto(SITES[0]!.home);
  // The names are found by a model only
  await paste(page, '#editor', 'Hi, this is Daniel Brooks. Please call Emily Carter at 212-555-0147 about 214 Maple Street, Springfield, IL 62704.');
  await expect(page.locator('#editor')).toContainText('Hi, this is [이름1]. Please call [이름2] at [전화1] about [주소1].');
  await paste(page, '#editor', '정민준 고객님께 다시 연락해 주세요.');
  await expect(page.locator('#editor')).toContainText('[이름3] 고객님께 다시 연락해 주세요.');
});

test('downloads the model with the first English text, and goes on without it when it cannot', async ({ context, page, extensionId }) => {
  await serveSites(context);
  await startInKorean(context);
  await forgetModel(context);
  await page.goto(SITES[0]!.home);
  // The demo site hangs up in the tests (fixtures.ts), so the download fails. Every notice on the way:
  const notices = new Set<string>();
  const text = 'Please call Emily Carter at 212-555-0147 about the late delivery.';
  await paste(page, '#editor', text);
  await expect
    .poll(async () => {
      notices.add(await toastText(page));
      return [...notices].join('\n');
    }, { intervals: [20], timeout: 30_000 })
    .toContain('영어 탐지 모델을 아직 받지 못해서');
  expect([...notices].join('\n')).toContain('영어 글을 읽는 탐지 모델을 처음 한\u00a0번 받는 중입니다');
  await expect(page.locator('#editor')).toContainText('[전화1]');
  // A Korean text needs none of it
  await paste(page, '#editor', '정민준 고객님께 다시 연락해 주세요.');
  await expect(page.locator('#editor')).toContainText(/\[이름\d\] 고객님께 다시 연락해 주세요/);

  // With the connection back, in a new offscreen document: the one before tries again after a minute (models.test.ts)
  await cacheEnglishModel(context, extensionId);
  await context.serviceWorkers()[0]!.evaluate(() => chrome.offscreen.closeDocument());
  await page.bringToFront();
  await page.locator('#editor').evaluate((el) => (el.textContent = ''));
  await paste(page, '#editor', text);
  await expect(page.locator('#editor')).toContainText(/call \[이름\d\] at \[전화1\]/);
  await expect.poll(() => toastText(page)).toContain('개인정보 2곳을 가렸습니다');
});

test('a typed message waits for the model when it has to be downloaded first', async ({ context, page }) => {
  await serveSites(context);
  await startInKorean(context);
  await forgetModel(context);
  await page.goto(SITES[0]!.home);
  await context.serviceWorkers()[0]!.evaluate(() => {
    const answer = ({ waitForModel }: { waitForModel?: boolean }) => ({ spans: [], models: { en: waitForModel ? 'ready' : 'loading' } });
    chrome.runtime.sendMessage = async (msg) => answer(msg);
  });
  await typeInto(page, '#editor', 'Please make the minutes of this week shorter.');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  // Sent before the model was there, it would say that only the rules looked at it
  await page.waitForTimeout(500);
  expect(await toastText(page)).toBe('');
});

test('a typed message waits for the model also when that only has to be opened', async ({ context, page }) => {
  await serveSites(context);
  await startInKorean(context);
  await page.goto(SITES[0]!.home);
  // Only the model finds the name, and this is the first English text. Without the model the message would go out at once.
  await typeInto(page, '#editor', 'Please tell Emily Carter that the parcel is late.');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page), { timeout: 30_000 }).toContain('Emily Carter');
  expect(await sent(page)).toEqual([]);
});

test('the side panel stays ready when a new offscreen document has not opened the model for its text', async ({ context, page, extensionId }) => {
  await startInKorean(context);
  await openPanel(page, extensionId);
  await page.locator('textarea').first().fill('Please call Emily Carter at 212-555-0147.');
  await expect(box(page, 'h-masked')).toHaveText('Please call [이름1] at [전화1].');
  await expect(page.getByRole('status')).toContainText('준비됨');
  // As after some minutes without a request, and then a visit to an AI site
  await context.serviceWorkers()[0]!.evaluate(() => chrome.offscreen.closeDocument());
  await expect.poll(() => page.evaluate(async () => (await chrome.runtime.sendMessage({ type: 'warmup' })).models?.ko)).toBe('ready');
  await expect(page.getByRole('status')).toContainText('준비됨');
});

test('restores a copy that names somebody only by the last name of a made-up one', async ({ context, page }) => {
  await serveSites(context);
  await context.serviceWorkers()[0]!.evaluate(() => chrome.storage.local.set({ language: 'en', standIns: true }));
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', 'Please write to Emily Carter (212-555-0147) about the late delivery.');
  await expect(page.locator('#editor')).toContainText(/write to [A-Z][a-z]+ [A-Z][a-z]+ \(\d{3}-555-01\d\d\) about/);
  const [, last] = /to \w+ (\w+)/.exec(await page.locator('#editor').innerText())!;
  expect(last).not.toBe('Carter');
  await page.evaluate((text) => (document.getElementById('answer')!.textContent = text), `Dear Ms. ${last}, we are sorry.`);
  await page.evaluate(() => getSelection()!.selectAllChildren(document.getElementById('answer')!));
  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(async () => (await readClipboard(page)).text).toContain('Dear Ms. Carter, we are sorry.');
});

test('keeps the city and the state of an address that is masked in part, pasted or in the side panel', async ({ context, page, extensionId }) => {
  await serveSites(context);
  await context.serviceWorkers()[0]!.evaluate(() => chrome.storage.local.set({ language: 'en', partialTypes: ['ADDRESS'] }));
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', 'Please send it to 350 Fifth Avenue, New York, NY 10118 by Friday.');
  await expect(page.locator('#editor')).toContainText('Please send it to [ADDRESS1], New York, NY [ZIPCODE1] by Friday.');
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.getByRole('button', { name: 'Example' }).click();
  await expect(box(page, 'h-masked')).toContainText('goes to [ADDRESS2], Springfield, IL [ZIPCODE2].');
});

test('names the masked copy of a picture in the language of the screens, not in that of the browser', async ({ context, page, extensionId }) => {
  await cacheOcrModels(context, extensionId);
  await serveSites(context);
  for (const [language, name] of [['en', 'inquiry (masked).png'], ['ko', 'inquiry (가림).png']] as const) {
    await context.serviceWorkers()[0]!.evaluate((l) => chrome.storage.local.set({ language: l }), language);
    await page.goto(SITES[0]!.home);
    await drop(page, '#editor', '', [resolve('e2e/fixtures/inquiry.png')]);
    expect((await received(page, 1))[0]!.name).toBe(name);
  }
});

test('masks the example of the side panel in English', async ({ context, page, extensionId }) => {
  await context.serviceWorkers()[0]!.evaluate(() => chrome.storage.local.set({ language: 'en' }));
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await page.getByRole('button', { name: 'Example' }).click();
  await expect(box(page, 'h-masked')).toHaveText(
    /^Hello, this is \[NAME1\] from .*customer \[NAME2\] \(\[PHONE1\], \[EMAIL1\]\) asked .* goes to \[ADDRESS1\]\.\s.*email to \[NAME2\] about it\.$/s,
  );
  await expect(page.getByRole('status')).toContainText('Ready');
});
