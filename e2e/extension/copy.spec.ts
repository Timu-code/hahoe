import type { Page } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';
import { expect, openPanel, paste, serveSites, test } from './fixtures';

const ORIGINALS = ['홍길동', '010-1234-5678', 'gildong.hong@example.com'];
/** An answer as the AI might write it, with placeholders and some formatting */
const ANSWER = '<p><strong>[이름1]</strong> 고객님께 [전화1]로 연락드리겠습니다.</p><p>메일: [이메일1]</p>';

test.beforeEach(async ({ context }) => serveSites(context));

/** Paste so the mapping holds [이름1], [전화1] and [이메일1], then show an answer that uses them. */
async function chatWithAnswer(page: Page) {
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', '홍길동 고객님(010-1234-5678, gildong.hong@example.com)께 보낼 안내 메일을 써 주세요.');
  await expect(page.locator('#editor')).toContainText('[이름1] 고객님([전화1], [이메일1])');
  await page.evaluate((html) => {
    document.getElementById('answer')!.innerHTML = html;
    // The paste above put the original text on the clipboard through the page; only later writes count
    window.written = [];
  }, ANSWER);
}

const clipboardText = (page: Page) => page.evaluate(() => navigator.clipboard.readText());
const clipboardHtml = (page: Page) =>
  page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    return item?.types.includes('text/html') ? (await item.getType('text/html')).text() : null;
  });

/** The originals reached the clipboard only: not the page, nor anything the page wrote */
async function pageNeverSawOriginals(page: Page) {
  const seenByPage = [await page.locator('body').innerHTML(), ...(await page.evaluate(() => window.written))].join('\n');
  for (const value of ORIGINALS) expect(seenByPage).not.toContain(value);
}

test('restores the placeholders in an answer the user selects and copies', async ({ page }) => {
  await chatWithAnswer(page);
  await page.evaluate(() => getSelection()!.selectAllChildren(document.getElementById('answer')!));
  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(() => clipboardText(page)).toContain('홍길동 고객님께 010-1234-5678로 연락드리겠습니다.');
  expect(await clipboardText(page)).toContain('메일: gildong.hong@example.com');
  // Formatting is kept: the HTML is restored too
  expect(await clipboardHtml(page)).toContain('<strong>홍길동</strong>');
  await pageNeverSawOriginals(page);
});

test("restores the site's own version of a copy", async ({ page }) => {
  await chatWithAnswer(page);
  await page.evaluate(() => {
    (window as Window & { quoteCopies?: boolean }).quoteCopies = true;
    getSelection()!.selectAllChildren(document.getElementById('answer')!);
  });
  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(() => clipboardText(page)).toMatch(/^> 홍길동 고객님께 010-1234-5678로/);
  await pageNeverSawOriginals(page);
});

test('restores what the site copy buttons put on the clipboard', async ({ page }) => {
  await chatWithAnswer(page);
  await page.click('#copy-text');
  await expect.poll(() => clipboardText(page)).toContain('홍길동 고객님께 010-1234-5678로 연락드리겠습니다.');

  await page.evaluate(() => navigator.clipboard.writeText('-'));
  await page.click('#copy-markdown');
  await expect.poll(() => clipboardText(page)).toContain('홍길동 고객님께 010-1234-5678로 연락드리겠습니다.');

  await page.evaluate(() => navigator.clipboard.writeText('-'));
  await page.click('#copy-rich');
  await expect.poll(() => clipboardHtml(page)).toContain('<strong>홍길동</strong> 고객님께 010-1234-5678로');
  expect(await clipboardText(page)).toContain('메일: gildong.hong@example.com');
  // What the page wrote itself still had the placeholders
  expect((await page.evaluate(() => window.written)).join('\n')).toContain('<strong>[이름1]</strong> 고객님께 [전화1]로');
  await pageNeverSawOriginals(page);
});

test('does not write the clipboard when the page alone says it copied something', async ({ page }) => {
  await chatWithAnswer(page);
  await page.evaluate(() => navigator.clipboard.writeText('-'));
  // No click or key press for a while: the page fakes the clipboard watcher's event
  await page.waitForTimeout(2500);
  await page.evaluate(() =>
    document.dispatchEvent(new CustomEvent('hahoe-page-copied', { detail: JSON.stringify({ text: '[이름1] [전화1]' }) })),
  );
  await page.waitForTimeout(1000);
  expect(await clipboardText(page)).toBe('-');
});

test('leaves copies alone when restoring is off', async ({ context, page, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await panel.getByRole('checkbox', { name: /원래 값으로 되돌리기/ }).uncheck();
  await chatWithAnswer(page);
  await page.click('#copy-text');
  await page.waitForTimeout(1000);
  // Exactly what the page wrote (Windows turns line breaks into \r\n on the clipboard)
  expect((await clipboardText(page)).replace(/\r\n/g, '\n')).toBe((await page.evaluate(() => window.written))[0]);
  expect(await clipboardText(page)).toContain('[이름1] 고객님께 [전화1]로');
});
