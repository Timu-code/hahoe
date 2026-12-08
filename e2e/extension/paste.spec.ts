import { readFile } from 'node:fs/promises';
import type { BrowserContext, Page } from '@playwright/test';
import { box, expect, openPanel, test } from './fixtures';

const SITES = [
  { name: 'ChatGPT', url: 'https://chatgpt.com/' },
  { name: 'Claude', url: 'https://claude.ai/new' },
  { name: 'Gemini', url: 'https://gemini.google.com/app' },
];

const EXAMPLE = `안녕하세요, 고객지원팀 이서연입니다.
홍길동 고객님(010-1234-5678, gildong.hong@example.com)께서 3월 12일 주문 건의 환불을 요청하셨습니다.
환불 계좌: 국민은행 123456-78-901234 (예금주: 홍길동)`;
const ORIGINALS = ['이서연', '홍길동', '010-1234-5678', 'gildong.hong@example.com', '123456-78-901234'];

declare global {
  interface Window {
    /** Every paste the stand-in page's own listeners saw (ai-site.html) */
    seen: string[];
  }
}

/** Serve the stand-in page at the real addresses, so the content script runs as it would there. */
async function serveSites(context: BrowserContext) {
  const html = await readFile(new URL('./ai-site.html', import.meta.url), 'utf8');
  for (const site of SITES) {
    const { origin } = new URL(site.url);
    await context.route(`${origin}/**`, (route) => route.fulfill({ contentType: 'text/html; charset=utf-8', body: html }));
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  }
}

/** A real paste: the text goes on the clipboard and Ctrl+V puts it into the box. */
async function paste(page: Page, selector: string, text: string) {
  await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  await page.click(selector);
  await page.keyboard.press('ControlOrMeta+V');
}

const seen = (page: Page) => page.evaluate(() => window.seen);

test.beforeEach(async ({ context }) => serveSites(context));

for (const site of SITES) {
  test(`masks text pasted into the ${site.name} chat box`, async ({ context, page, extensionId }) => {
    await page.goto(site.url);
    await paste(page, '#editor', EXAMPLE);
    const editor = page.locator('#editor');
    // Names are found by the model only, so this waits for it
    await expect(editor).toContainText('[이름2]');
    const text = await editor.innerText();
    for (const value of ORIGINALS) expect(text).not.toContain(value);
    // The page's own paste listeners only ever saw the masked text
    expect(await seen(page)).toHaveLength(1);
    for (const value of ORIGINALS) expect((await seen(page))[0]).not.toContain(value);
    await expect(page.locator('hahoe-toast')).toBeAttached();

    // The side panel has the mapping and restores the AI's answer with it
    const panel = await context.newPage();
    await openPanel(panel, extensionId);
    await expect(panel.locator('tbody')).toContainText('홍길동');
    await box(panel, 'h-answer').fill('[이름2] 고객님께 [전화1]로 연락드리겠습니다. - [이름1]');
    await expect(box(panel, 'h-restored')).toHaveValue('홍길동 고객님께 010-1234-5678로 연락드리겠습니다. - 이서연');
  });
}

test('masks a paste into a plain text box', async ({ page }) => {
  await page.goto(SITES[0]!.url);
  await paste(page, '#plain', '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#plain')).toHaveValue('연락처는 [전화1]입니다.');
  // Text boxes get the text as typing, so the page sees no paste event at all
  expect(await seen(page)).toEqual([]);
});

test('gives a value the same placeholder on every site', async ({ page }) => {
  await page.goto(SITES[0]!.url);
  await paste(page, '#editor', '연락처 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('연락처 [전화1]');
  await page.goto(SITES[1]!.url);
  await paste(page, '#editor', '새 번호 010-9999-8888, 예전 번호 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('새 번호 [전화2], 예전 번호 [전화1]');
});

test('pastes the text unchanged when automatic masking is off', async ({ context, page, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await panel.getByRole('checkbox', { name: /자동으로 가리기/ }).uncheck();
  await page.goto(SITES[2]!.url);
  await paste(page, '#editor', '연락처 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('연락처 010-1234-5678');
  await expect(panel.locator('tbody')).toHaveCount(0);
});
