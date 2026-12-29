import type { Page } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';
import { expect, openPanel, openSettings, paste, peekText, serveSites, test } from './fixtures';

const ORIGINALS = ['홍길동', '010-1234-5678', 'gildong.hong@example.com'];

test.beforeEach(async ({ context }) => serveSites(context));

/** Paste so the mapping holds [이름1], [전화1] and [이메일1], then show an answer that uses them. */
async function chatWithAnswer(page: Page) {
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', '홍길동 고객님(010-1234-5678, gildong.hong@example.com)께 보낼 안내 메일을 써 주세요.');
  await expect(page.locator('#editor')).toContainText('[이름1] 고객님([전화1], [이메일1])');
  await page.evaluate(() => {
    document.getElementById('answer')!.innerHTML = '<p><strong>[이름1]</strong> 고객님께 [전화1]로 연락드리겠습니다. [이름9]는 모릅니다.</p>';
  });
}

/** The middle of the first place `text` shows in the answer */
async function centerOf(page: Page, text: string): Promise<{ x: number; y: number }> {
  return page.evaluate((text) => {
    const walker = document.createTreeWalker(document.getElementById('answer')!, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const i = (n as Text).data.indexOf(text);
      if (i === -1) continue;
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + text.length);
      const r = range.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    throw new Error(`${text} is not in the answer`);
  }, text);
}

async function pageNeverSawOriginals(page: Page) {
  const html = await page.locator('body').innerHTML();
  for (const value of ORIGINALS) expect(html).not.toContain(value);
}

test('shows the original value while the pointer rests on a placeholder', async ({ page }) => {
  await chatWithAnswer(page);
  const phone = await centerOf(page, '[전화1]');
  await page.mouse.move(phone.x, phone.y);
  await expect.poll(() => peekText(page)).toBe('010-1234-5678');
  await pageNeverSawOriginals(page);

  // Off the placeholder, the bubble goes
  await page.mouse.move(phone.x, phone.y + 200);
  await expect.poll(() => peekText(page)).toBe('');

  // A placeholder the mapping does not have shows nothing
  const unknown = await centerOf(page, '[이름9]');
  await page.mouse.move(unknown.x, unknown.y);
  await page.waitForTimeout(800);
  expect(await peekText(page)).toBe('');
});

test('shows the original value of a placeholder in a draft the user can edit', async ({ page }) => {
  await chatWithAnswer(page);
  // Like Claude's email drafts: a text box in the answer, scrolled down a little
  const spot = await page.evaluate(() => {
    const draft = document.createElement('textarea');
    draft.style.cssText = 'box-sizing: content-box; border: 0; padding: 8px; width: 360px; height: 72px; font: 16px/24px sans-serif;';
    draft.value = `${'안내 문장입니다.\n'.repeat(4)}[이름1] 고객님, 안녕하세요.\n[전화1]로 연락드리겠습니다.`;
    document.getElementById('answer')!.append(draft);
    // Three of the six lines show: the last three
    draft.scrollTop = 72;
    // [전화1] starts the sixth line: its top, less how far the box is scrolled
    const r = draft.getBoundingClientRect();
    return { x: r.left + 8 + 12, y: r.top + 8 + 5 * 24 - 72 + 12 };
  });
  await page.mouse.move(spot.x, spot.y);
  await expect.poll(() => peekText(page)).toBe('010-1234-5678');
  await pageNeverSawOriginals(page);

  // Past the end of the line there is no placeholder
  await page.mouse.move(spot.x + 300, spot.y);
  await expect.poll(() => peekText(page)).toBe('');
});

test('shows nothing for pointer moves the page makes up', async ({ page }) => {
  await chatWithAnswer(page);
  const name = await centerOf(page, '[이름1]');
  await page.evaluate(({ x, y }) => {
    for (let i = 0; i < 5; i++) window.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
  }, name);
  await page.waitForTimeout(800);
  expect(await peekText(page)).toBe('');
});

test('shows the original value of a placeholder selected with the keyboard', async ({ page }) => {
  await chatWithAnswer(page);
  await page.locator('#editor').click();
  await page.keyboard.press('ControlOrMeta+Home');
  for (let i = 0; i < '[이름1]'.length; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect.poll(() => peekText(page)).toBe('홍길동');
  await pageNeverSawOriginals(page);

  // Esc closes it
  await page.keyboard.press('Escape');
  await expect.poll(() => peekText(page)).toBe('');
});

test('lists each placeholder in a short selection with its value', async ({ page }) => {
  await chatWithAnswer(page);
  const name = await centerOf(page, '[이름1]');
  const phone = await centerOf(page, '[전화1]');
  await page.mouse.move(name.x - 20, name.y);
  await page.mouse.down();
  await page.mouse.move(phone.x + 20, phone.y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(() => peekText(page)).toBe('[이름1] 홍길동[전화1] 010-1234-5678');
});

test('shows nothing once the setting is off', async ({ context, page, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: '자리표시자에 마우스를 올리면 원래 값 보기' }).uncheck();
  await chatWithAnswer(page);
  const phone = await centerOf(page, '[전화1]');
  await page.mouse.move(phone.x, phone.y);
  await page.waitForTimeout(800);
  expect(await peekText(page)).toBe('');
});

test('takes the value of a selection down when the user leaves the window or turns the setting off', async ({ context, page, extensionId }) => {
  await chatWithAnswer(page);
  const select = async () => {
    await page.locator('#editor').click();
    await page.keyboard.press('ControlOrMeta+Home');
    for (let i = 0; i < '[이름1]'.length; i++) await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => peekText(page)).toBe('홍길동');
  };
  await select();
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect.poll(() => peekText(page)).toBe('');

  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, 'AI 사이트에서');
  await page.bringToFront();
  await select();
  await panel.getByRole('switch', { name: '자리표시자에 마우스를 올리면 원래 값 보기' }).evaluate((input: HTMLInputElement) => input.click());
  await expect.poll(() => peekText(page)).toBe('');
});
