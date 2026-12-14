import type { Page } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';
import { clickInPreview, expect, openPanel, openSettings, previewText, sent, serveSites, test, toastText } from './fixtures';

const MESSAGE = '홍길동 고객님께 010-1234-5678로 전화해 달라고 전해 주세요.';

test.beforeEach(async ({ context }) => serveSites(context));

/** Type a message into a chat box of the stand-in page, as a user would */
async function typeInto(page: Page, selector: string, text: string) {
  await page.locator(selector).click();
  await page.keyboard.type(text);
}

test('a message with personal data in it is masked before it is sent', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.keyboard.press('Enter');

  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  expect(await previewText(page)).toContain('010-1234-5678');
  expect(await sent(page)).toEqual([]);

  // Enter picks 가려서 보내기
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  const [message] = await sent(page);
  expect(message).toContain('[전화1]');
  expect(message).not.toContain('010-1234-5678');
  expect(await previewText(page)).toBe('');
});

test('a message is not sent when the chat box would not take the masked text', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.evaluate(() => ((window as { dropPastes?: boolean }).dropPastes = true));
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');

  await page.keyboard.press('Enter');
  await expect.poll(() => toastText(page)).toContain('보내지 않았습니다');
  expect(await sent(page)).toEqual([]);
  await expect(page.locator('#editor')).toContainText('010-1234-5678');
});

test('a message without personal data goes out at once', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[1]!.home);
  await typeInto(page, '#editor', '이번 주 회의록을 세 줄로 줄여 주세요.');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toEqual(['이번 주 회의록을 세 줄로 줄여 주세요.']);
  expect(await previewText(page)).toBe('');
});

test('placeholders from an earlier paste are not asked about', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', '[이름1] 고객님께 [전화1]로 연락드린다고 써 주세요.');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toEqual(['[이름1] 고객님께 [전화1]로 연락드린다고 써 주세요.']);
});

test('the user can send it as it is, or go back and edit it', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[2]!.home);
  await typeInto(page, '#plain', MESSAGE);
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');

  // Escape picks 고치기: nothing goes out and the text stays, with the caret in it
  await page.keyboard.press('Escape');
  expect(await previewText(page)).toBe('');
  expect(await sent(page)).toEqual([]);
  await expect(page.locator('#plain')).toHaveValue(MESSAGE);
  await expect(page.locator('#plain')).toBeFocused();

  await page.locator('#send').click();
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  await clickInPreview(page, '그대로 보내기');
  await expect.poll(() => sent(page)).toEqual([MESSAGE]);
});

test('the send button is checked too', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[1]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.locator('#send').click();
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  await clickInPreview(page, '가려서 보내기');
  await expect.poll(() => sent(page)).toHaveLength(1);
  expect((await sent(page))[0]).not.toContain('010-1234-5678');
});

test('Enter in a text box away from the send button only starts a new line', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  // Like a settings dialog: a text box with no send button close by
  await page.evaluate(() => {
    let parent: HTMLElement = document.body;
    for (let i = 0; i < 8; i++) parent = parent.appendChild(document.createElement('div'));
    parent.innerHTML = '<textarea id="note" aria-label="note"></textarea>';
  });
  await typeInto(page, '#note', '홍길동 010-1234-5678');
  await page.keyboard.press('Enter');
  await expect(page.locator('#note')).toHaveValue('홍길동 010-1234-5678\n');
  await page.waitForTimeout(500);
  expect(await previewText(page)).toBe('');
  expect(await sent(page)).toEqual([]);
});

test('a send the page makes up itself is left alone', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.evaluate(() => document.getElementById('send')!.click());
  await expect.poll(() => sent(page)).toEqual([MESSAGE]);
  expect(await toastText(page)).toBe('');
});

test('turned off in the settings, messages go out unchecked', async ({ context, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel);
  await panel.getByRole('checkbox', { name: '보내기 전에 직접 친 글 확인하기' }).uncheck();

  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toEqual([MESSAGE]);
  expect(await previewText(page)).toBe('');
});
