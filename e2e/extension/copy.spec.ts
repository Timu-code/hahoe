import type { Page } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';
import { expect, launchWithoutExtension, openPanel, openSettings, paste, readClipboard, scriptReady, serveSites, test, toastText } from './fixtures';

/** The part of the extension API the update test calls inside the panel page */
declare const chrome: {
  runtime: { sendMessage(msg: unknown): Promise<unknown> };
};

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

const clipboardText = async (page: Page) => (await readClipboard(page)).text;
const clipboardHtml = async (page: Page) => (await readClipboard(page)).html;

/** The originals reached the clipboard only: not the page, nor anything the page wrote */
async function pageNeverSawOriginals(page: Page) {
  const seenByPage = [await page.locator('body').innerHTML(), ...(await page.evaluate(() => window.written))].join('\n');
  for (const value of ORIGINALS) expect(seenByPage).not.toContain(value);
}

test('a placeholder the formatting splits is restored in plain text', async ({ page }) => {
  await chatWithAnswer(page);
  await page.evaluate(() => (document.getElementById('answer')!.innerHTML = '<p>[이<strong>름1</strong>] 고객님께 [전화1]로</p>'));
  await page.locator('#copy-rich').click();
  await expect.poll(() => toastText(page)).toContain('2곳을 원래 값으로');
  expect(await readClipboard(page)).toEqual({ text: '홍길동 고객님께 010-1234-5678로', html: null });
});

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

test('says so when some placeholders of a copy are not in the mapping', async ({ page }) => {
  await chatWithAnswer(page);
  // An address was never masked, so the mapping has none at all
  await page.evaluate(() => (document.getElementById('answer')!.innerHTML = '<p>[이름1]은 [주소3]에 삽니다.</p>'));
  await page.click('#copy-text');
  await expect.poll(() => toastText(page)).toContain('1곳을 원래 값으로 되돌렸습니다. 대응표에 없는 자리표시자 1곳은 그대로 두었습니다.');
  expect(await clipboardText(page)).toContain('홍길동은 [주소3]에 삽니다.');
});

test('does not restore copies on a site that may read the clipboard', async ({ context, page }) => {
  // The site could read the restored values back, so the copy keeps its placeholders
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(SITES[0]!.home).origin });
  await chatWithAnswer(page);
  // The notice after the paste says so beforehand
  await expect.poll(() => toastText(page)).toContain('답변은 사이드 패널에서 되돌릴 수 있습니다.');
  await page.evaluate(() => getSelection()!.selectAllChildren(document.getElementById('answer')!));
  await page.keyboard.press('ControlOrMeta+C');
  expect(await clipboardText(page)).toContain('[이름1] 고객님께 [전화1]로 연락드리겠습니다.');
  await page.click('#copy-text');
  expect(await clipboardText(page)).toContain('[이름1] 고객님께 [전화1]로 연락드리겠습니다.');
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
  await page.click('#copy-command');
  await expect.poll(() => clipboardText(page)).toContain('홍길동 고객님께 010-1234-5678로 연락드리겠습니다.');

  await page.evaluate(() => navigator.clipboard.writeText('-'));
  await page.click('#copy-rich');
  await expect.poll(() => clipboardHtml(page)).toContain('<strong>홍길동</strong> 고객님께 010-1234-5678로');
  expect(await clipboardText(page)).toContain('메일: gildong.hong@example.com');
  // What the page wrote itself still had the placeholders
  expect((await page.evaluate(() => window.written)).join('\n')).toContain('<strong>[이름1]</strong> 고객님께 [전화1]로');
  await pageNeverSawOriginals(page);
});

test('adds the wraps an older copy of the clipboard watcher in the tab did not have', async ({ page }) => {
  // An older version, still in a tab that was open before an update, wrapped the Clipboard API only
  await page.addInitScript(() => {
    (Clipboard.prototype as unknown as Record<symbol, boolean>)[Symbol.for('hahoe.clipboard')] = true;
  });
  await chatWithAnswer(page);
  await page.evaluate(() => navigator.clipboard.writeText('-'));
  await page.click('#copy-command');
  await expect.poll(() => clipboardText(page)).toContain('홍길동 고객님께 010-1234-5678로 연락드리겠습니다.');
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
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: /원래 값으로 되돌리기/ }).uncheck();
  await chatWithAnswer(page);
  await page.click('#copy-text');
  await page.waitForTimeout(1000);
  // Exactly what the page wrote (Windows turns line breaks into \r\n on the clipboard)
  expect((await clipboardText(page)).replace(/\r\n/g, '\n')).toBe((await page.evaluate(() => window.written))[0]);
  expect(await clipboardText(page)).toContain('[이름1] 고객님께 [전화1]로');
});

test('after an update, only the new script answers a copy in a tab that was open', async () => {
  const { context, install, close } = await launchWithoutExtension();
  try {
    await serveSites(context);
    const page = await context.newPage();
    await install();
    await page.goto(SITES[0]!.home);

    // The update cuts the script in the tab off from the extension and adds the new version late
    const extensionId = await install();
    await scriptReady(context, extensionId);
    // The update cleared the mapping; fill it again from the panel's side of the extension
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'paste', text: '연락처 010-1234-5678' }));
    await panel.close();

    await page.evaluate(() => {
      document.getElementById('answer')!.innerHTML = '<p>[전화1]로 연락드리겠습니다.</p>';
      getSelection()!.selectAllChildren(document.getElementById('answer')!);
    });
    await page.keyboard.press('ControlOrMeta+C');
    await expect.poll(() => clipboardText(page)).toContain('010-1234-5678로 연락드리겠습니다.');
    await page.waitForTimeout(500);
    // One notice, from the new script: the old one does not ask for a reload over a copy that worked
    expect(await page.locator('hahoe-toast').count()).toBe(1);
  } finally {
    await close();
  }
});

test('brings back placeholders that the site turned into a link', async ({ page }) => {
  await chatWithAnswer(page);
  // [이름1]([전화1]) is a link in Markdown
  await page.evaluate(() => (document.getElementById('answer')!.innerHTML = '<p>문의는 <a href="[전화1]"><span>이름1</span></a>에게 주세요.</p>'));
  await page.locator('#copy-rich').click();
  await expect.poll(() => clipboardText(page)).toBe('문의는 홍길동(010-1234-5678)에게 주세요.');
  expect(await clipboardHtml(page)).toContain('<span>홍길동</span>(010-1234-5678)에게');
  await page.evaluate(() => getSelection()!.selectAllChildren(document.getElementById('answer')!));
  await page.evaluate(() => (window.written = []));
  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(() => toastText(page)).toContain('2곳을 원래 값으로');
  expect(await clipboardText(page)).toBe('문의는 홍길동(010-1234-5678)에게 주세요.');
  await pageNeverSawOriginals(page);
});

test('brings back the name from a selection when the site takes the link out of the copy', async ({ page }) => {
  await chatWithAnswer(page);
  await page.evaluate(() => {
    (window as Window & { unwrapCopies?: boolean }).unwrapCopies = true;
    const answer = document.getElementById('answer')!;
    answer.innerHTML = '<p>문의는 <span data-copy-unwrap="" style="color: inherit">이름1</span>에게 주세요.</p>';
    getSelection()!.selectAllChildren(answer);
  });
  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(() => clipboardText(page)).toBe('문의는 홍길동에게 주세요.');
  await pageNeverSawOriginals(page);
});

test('does not give a copied answer the number of a selection that reads the same', async ({ page }) => {
  await chatWithAnswer(page);
  await page.evaluate(() => {
    const answer = document.getElementById('answer')!;
    answer.innerHTML = '<p><a href="[전화1]">이름1</a></p>';
    getSelection()!.selectAllChildren(answer);
  });
  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(() => clipboardText(page)).toBe('홍길동(010-1234-5678)');
  await page.evaluate(() => {
    document.getElementById('answer')!.innerHTML = '<p>이름1</p>';
  });
  await page.locator('#copy-rich').click();
  await page.waitForTimeout(500);
  expect(await clipboardText(page)).toBe('이름1');
  await pageNeverSawOriginals(page);
});

test('leaves a placeholder in the address of a link or a picture alone, but not in a mail link', async ({ page }) => {
  await chatWithAnswer(page);
  await page.evaluate(() => {
    document.getElementById('answer')!.innerHTML =
      '<p><a href="https://example.com/?q=[이름1]">[이름1]</a> <a href="mailto:[이메일1]">메일</a> <img alt="" src="data:image/gif;x=[전화1],"></p>';
  });
  await page.locator('#copy-rich').click();
  await expect.poll(() => clipboardHtml(page)).toContain('>홍길동</a>');
  const html = await clipboardHtml(page);
  expect(html).toContain('mailto:gildong.hong@example.com');
  expect(html).not.toMatch(/q=(?:홍길동|%ED)|010-1234-5678/);
});
