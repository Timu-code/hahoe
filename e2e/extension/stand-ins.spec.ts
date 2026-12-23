import type { Page } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';
import { box, clickInPreview, expect, openPanel, openSettings, openStep, paste, peekText, previewText, readClipboard, sent, serveSites, test, toastText } from './fixtures';

test.beforeEach(async ({ context }) => serveSites(context));

/** Turn made-up values on in the side panel's settings, and paste two values into the chat box */
async function chat(page: Page, panel: Page, extensionId: string) {
  await openPanel(panel, extensionId);
  await openSettings(panel);
  await panel.getByRole('group', { name: '가명으로 바꾸기' }).getByRole('checkbox').check();
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', '홍길동 고객님(010-1234-5678)께 보낼 안내문');
  await expect(page.locator('#editor')).toContainText(/[가-힣]{3} 고객님\(010-0000-\d{4}\)께 보낼 안내문/);
  const [, name, phone] = /([가-힣]{3}) 고객님\(([\d-]+)\)/u.exec(await page.locator('#editor').innerText())!;
  expect(name).not.toBe('홍길동');
  return { name: name!, phone: phone! };
}

async function answer(page: Page, html: string) {
  await page.evaluate((html) => (document.getElementById('answer')!.innerHTML = html), html);
}

test('pastes made-up values, and restores a copy that has nothing but them', async ({ context, page, extensionId }) => {
  const { name, phone } = await chat(page, await context.newPage(), extensionId);
  await page.bringToFront();
  await answer(page, `<p><strong>${name.slice(1)}</strong> 님께 ${phone}로 연락드리겠습니다.</p>`);
  await page.evaluate(() => getSelection()!.selectAllChildren(document.getElementById('answer')!));
  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(() => toastText(page)).toContain('2곳을 원래 값으로');
  expect((await readClipboard(page)).text).toContain('길동 님께 010-1234-5678로 연락드리겠습니다.');
  const html = await page.locator('body').innerHTML();
  for (const value of ['홍길동', '1234-5678']) expect(html).not.toContain(value);
});

test('restores a copy after a typed message was masked as it went out', async ({ context, page, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel);
  await panel.getByRole('group', { name: '가명으로 바꾸기' }).getByRole('checkbox').check();
  await page.goto(SITES[0]!.home);
  await page.locator('#editor').pressSequentially('고객 연락처는 010-1234-5678입니다');
  await page.locator('#editor').press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  await clickInPreview(page, '가려서 보내기');
  await expect.poll(() => sent(page)).toHaveLength(1);
  const [phone] = /010-0000-\d{4}/.exec((await sent(page))[0]!)!;
  // The user never left the page since
  await answer(page, `<p>${phone}로 연락드리겠습니다.</p>`);
  await page.evaluate(() => getSelection()!.selectAllChildren(document.getElementById('answer')!));
  await page.keyboard.press('ControlOrMeta+C');
  await expect.poll(() => toastText(page)).toContain('1곳을 원래 값으로');
  expect((await readClipboard(page)).text).toContain('010-1234-5678로 연락드리겠습니다.');
});

test('shows the original of a made-up value under the pointer', async ({ context, page, extensionId }) => {
  const { name } = await chat(page, await context.newPage(), extensionId);
  await page.bringToFront();
  await answer(page, `<p><span id="who">${name}</span> 고객님, 안녕하세요.</p>`);
  const box = (await page.locator('#who').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(() => peekText(page)).toBe('홍길동');
});

test('does not ask about its own made-up values before a message goes out', async ({ context, page, extensionId }) => {
  const { name, phone } = await chat(page, await context.newPage(), extensionId);
  await page.bringToFront();
  await page.locator('#editor').press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  expect((await sent(page))[0]).toContain(`${name} 고객님(${phone})께`);
  expect(await previewText(page)).toBe('');
});

test('lists the made-up values in the mapping, and the placeholders again once turned off', async ({ context, page, extensionId }) => {
  const panel = await context.newPage();
  const { name } = await chat(page, panel, extensionId);
  await panel.bringToFront();
  await panel.keyboard.press('Escape');
  await openStep(panel, '대응표');
  const row = panel.locator('.tile').first();
  await expect(row).toHaveText(`홍길동 ${name}`);
  await openSettings(panel);
  await panel.getByRole('group', { name: '가명으로 바꾸기' }).getByRole('checkbox').uncheck();
  await panel.keyboard.press('Escape');
  await expect(row).toHaveText('홍길동 [이름1]');
});

test('colours a made-up value as one word in the side panel, with no letter taken for a bracket', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  await box(page, 'h-source').fill('홍길동 고객님께 보낼 안내문');
  const mark = page.locator('mark.on');
  await expect(mark).toHaveText('[이름1]');
  await expect(mark.locator('i')).toHaveText(['[', ']']);
  await openSettings(page);
  await page.getByRole('group', { name: '가명으로 바꾸기' }).getByRole('checkbox').check();
  await page.keyboard.press('Escape');
  await expect(mark).toHaveText(/^[가-힣]{3}$/);
  await expect(mark.locator('i')).toHaveCount(0);
});
