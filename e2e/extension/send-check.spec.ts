import type { BrowserContext, Page } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';
import { clickInPreview, expect, openPanel, openSettings, previewText, sent, serveSites, test, toastText, typeInto } from './fixtures';

const MESSAGE = '홍길동 고객님께 010-1234-5678로 전화해 달라고 전해 주세요.';

test.beforeEach(async ({ context }) => serveSites(context));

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

test('a number in brackets is not taken for a placeholder', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', '[전화: 01012345678] 이 번호로 문자를 보내 주세요.');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  expect(await sent(page)).toEqual([]);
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
  await clickInPreview(page, '개인정보 포함해 보내기');
  await expect.poll(() => sent(page)).toEqual([MESSAGE]);
});

test('an Enter that is held down sends nothing until it is pressed again', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.keyboard.down('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  // Pressed again without being let go, a key repeats
  for (let i = 0; i < 5; i++) await page.keyboard.down('Enter');
  expect(await previewText(page)).toContain('보내기 전에 확인');
  expect(await sent(page)).toEqual([]);

  await page.keyboard.up('Enter');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  expect((await sent(page))[0]).toContain('[전화1]');
});

test('Enter on a button reached with Tab picks that button', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  // The next Tab goes into the box, to its first button
  await page.evaluate(() => {
    const host = document.querySelector('hahoe-preview')!;
    const before = document.createElement('button');
    host.before(before);
    before.focus();
  });
  await page.keyboard.press('Tab'); // 고치기
  expect(await previewText(page)).toContain('Enter 고치기, Esc 고치기');
  await page.keyboard.press('Enter');
  expect(await previewText(page)).toBe('');
  await page.waitForTimeout(500);
  expect(await sent(page)).toEqual([]);
  await expect(page.locator('#editor')).toContainText('010-1234-5678');
});

/** Makes every check fail: the background script reads its settings for each one */
const breakChecks = (context: BrowserContext, broken: boolean) =>
  context.serviceWorkers()[0]!.evaluate((on) => {
    type Get = () => Promise<unknown>;
    const w = self as unknown as { storageGet?: Get; chrome: { storage: { local: { get: Get } } } };
    const { local } = w.chrome.storage;
    w.storageGet ??= local.get.bind(local);
    local.get = on ? () => Promise.reject(new Error('broken')) : w.storageGet;
  }, broken);

test('a message that could not be checked waits until it is checked or sent on purpose', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await breakChecks(context, true);
  await typeInto(page, '#editor', MESSAGE);
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('확인하지 못했습니다');

  // Enter only tries again, however often it is pressed
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('확인하지 못했습니다');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('확인하지 못했습니다');
  expect(await sent(page)).toEqual([]);

  // Once checks work again, the same box goes on to what was found
  await breakChecks(context, false);
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  await page.keyboard.press('Escape');
  expect(await sent(page)).toEqual([]);

  await breakChecks(context, true);
  await page.keyboard.type(' 꼭');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('확인하지 못했습니다');
  await clickInPreview(page, '그대로 보내기');
  await expect.poll(() => sent(page)).toHaveLength(1);
});

test('trying the check again never sends what was typed in another box meanwhile', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await breakChecks(context, true);
  await typeInto(page, '#editor', '이번 주 회의록을 세 줄로 줄여 주세요.');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('확인하지 못했습니다');
  await typeInto(page, '#plain', MESSAGE);
  await breakChecks(context, false);
  await clickInPreview(page, '다시 확인');
  await expect.poll(() => previewText(page)).toBe('');
  await page.waitForTimeout(500);
  expect(await sent(page)).toEqual([]);
});

test('trying the check again never sends what was already in another box the user went to', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await breakChecks(context, true);
  await typeInto(page, '#plain', MESSAGE);
  await typeInto(page, '#editor', '이번 주 회의록을 세 줄로 줄여 주세요.');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('확인하지 못했습니다');
  await page.locator('#plain').focus();
  await breakChecks(context, false);
  await clickInPreview(page, '다시 확인');
  await expect.poll(() => previewText(page)).toBe('');
  await page.waitForTimeout(500);
  expect(await sent(page)).toEqual([]);
});

test('a check that never answers ends in the same question, not in a chat box that cannot send', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await context.serviceWorkers()[0]!.evaluate(() => {
    const { runtime } = (self as unknown as { chrome: { runtime: { sendMessage: (m: unknown) => Promise<unknown> } } }).chrome;
    runtime.sendMessage = () => new Promise(() => {});
  });
  await typeInto(page, '#editor', MESSAGE);
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('확인하지 못했습니다');
  await clickInPreview(page, '그대로 보내기');
  await expect.poll(() => sent(page)).toEqual([MESSAGE]);
});

/** Holds every answer about personal data until it is let go: nothing found */
const holdChecks = (context: BrowserContext) =>
  context.serviceWorkers()[0]!.evaluate(() => {
    const w = self as unknown as { letGo: () => void; chrome: { runtime: { sendMessage: (m: unknown) => Promise<unknown> } } };
    const gone = new Promise<void>((r) => (w.letGo = r));
    w.chrome.runtime.sendMessage = async () => {
      await gone;
      return { spans: [], models: { ko: 'ready' } };
    };
  });
const letGo = (context: BrowserContext) => context.serviceWorkers()[0]!.evaluate(() => (self as unknown as { letGo: () => void }).letGo());

test('a message changed and sent again during a check is checked next', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await holdChecks(context);
  await typeInto(page, '#editor', '회의록을 줄여 주세요.');
  await page.keyboard.press('Enter');
  await page.keyboard.type(' 세 줄로요.');
  await page.keyboard.press('Enter');
  await expect.poll(() => toastText(page)).toContain('고친 글을 이어서 확인하고 있습니다');
  // The notice of a check that takes long does not come over it
  await page.waitForTimeout(500);
  expect(await toastText(page)).toContain('고친 글을 이어서 확인하고 있습니다');
  expect(await sent(page)).toEqual([]);
  await letGo(context);
  await expect.poll(() => sent(page)).toEqual(['회의록을 줄여 주세요. 세 줄로요.']);
  await expect.poll(() => toastText(page)).not.toContain('이어서 확인');
});

test('a send that waits never sends what was typed in another box meanwhile', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await holdChecks(context);
  await typeInto(page, '#editor', '회의록을 줄여 주세요.');
  await page.keyboard.press('Enter');
  await page.keyboard.type(' 세 줄로요.');
  await page.keyboard.press('Enter');
  await typeInto(page, '#plain', MESSAGE);
  await letGo(context);
  await page.waitForTimeout(800);
  expect(await sent(page)).toEqual([]);
});

test('the send button checks the box the user is in, not the one typed in last', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#plain', MESSAGE);
  await typeInto(page, '#editor', '회의록을 줄여 주세요.');
  await page.waitForTimeout(1500); // the check made while typing is done
  await page.locator('#plain').focus();
  await page.locator('#send').click();
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  expect(await sent(page)).toEqual([]);
});

test('the send button checks the text of every box it may send', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await typeInto(page, '#plain', '회의록을 줄여 주세요.');
  await page.waitForTimeout(1500); // the check made while typing is done, and found nothing in this one
  await page.locator('#send').click();
  await expect.poll(() => previewText(page)).toContain('010-1234-5678');
  expect(await sent(page)).toEqual([]);
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  await expect(page.locator('#editor')).not.toContainText('010-1234-5678');
});

test('what is typed around a placeholder, or looks like one, is asked about', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', 'Password: xx[NAME1]zz');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  expect(await sent(page)).toEqual([]);
});

test('an empty box the user went to does not let the text of another one out', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.locator('chat-box textarea').focus();
  await page.locator('#send').click();
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  expect(await sent(page)).toEqual([]);
});

test('going to another box while the text is being masked sends neither', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#plain', '둘째 010-9876-5432');
  await typeInto(page, '#editor', MESSAGE);
  await page.evaluate(() => {
    const editor = document.getElementById('editor')!;
    editor.addEventListener('paste', () => {
      editor.append('.');
      document.getElementById('plain')!.focus();
    });
  });
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  await page.keyboard.press('Enter');
  await expect(page.locator('#editor')).toContainText('[전화1]');
  await page.waitForTimeout(800);
  expect(await sent(page)).toEqual([]);
});

test('a text sent as it is from one box is asked about again in another', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#plain', MESSAGE);
  await typeInto(page, '#editor', MESSAGE);
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  await clickInPreview(page, '개인정보 포함해 보내기');
  await expect.poll(() => sent(page)).toEqual([MESSAGE]);
  await page.locator('#plain').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  expect(await sent(page)).toEqual([MESSAGE]);
});

test('a text found clean is checked again once the settings have changed', async ({ context, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, '가릴 종류');
  const phone = panel.getByRole('checkbox', { name: /^전화/ }).first();
  await phone.uncheck();
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', '전화는 010-1234-5678');
  await page.waitForTimeout(1500); // the check made while typing is done
  await phone.check();
  await page.bringToFront();
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  expect(await sent(page)).toEqual([]);
});

test('a small number that is masked does not hold the message back', async ({ context, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, '가릴 종류');
  await panel.getByRole('checkbox', { name: /^수량/ }).check();
  await expect(panel.locator('.status')).toHaveAttribute('data-state', 'ready', { timeout: 60_000 });
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', '무게는 1 kg이고 인원은 5명입니다. 문의는 010-1234-5678로 받습니다.');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toHaveLength(1);
  const [message] = await sent(page);
  expect(message).toContain('[수량1]');
  expect(message).toContain('[전화1]');
});

test('nothing is sent from a box that has left the page', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await holdChecks(context);
  await typeInto(page, '#plain', '회의록을 줄여 주세요.');
  await page.keyboard.press('Enter');
  await expect.poll(() => toastText(page)).toContain('확인하는 중');
  await page.evaluate(() => document.getElementById('plain')!.remove());
  await letGo(context);
  await expect.poll(() => toastText(page)).toBe('');
  await page.waitForTimeout(500);
  expect(await sent(page)).toEqual([]);
});

test('editing the text closes the question about it, and the next Enter sends the new one', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', '회의록 010-1234-5678');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  await page.keyboard.press('Backspace');
  await expect.poll(() => previewText(page)).toBe('');
  for (let i = 0; i < 13; i++) await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toEqual(['회의록']);
});

test('the Enter that ends a composition picks nothing and sends nothing', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 229 });
  await page.waitForTimeout(500);
  expect(await previewText(page)).toContain('보내기 전에 확인');
  expect(await sent(page)).toEqual([]);
});

/**
 * Type the last syllable with an input method and press Enter while it is still being composed, as Chrome on Windows
 * reports it with a Korean one: a keydown the input method takes, the end of the composition, then the Enter itself.
 */
async function composeAndEnter(context: BrowserContext, page: Page, steps: string[], last: string) {
  const cdp = await context.newCDPSession(page);
  const enter = { key: 'Enter', code: 'Enter' };
  for (const text of steps) {
    await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  }
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...enter, windowsVirtualKeyCode: 229 });
  // That keydown belongs to the input method: nothing is asked about or sent on it
  await page.waitForTimeout(500);
  expect(await previewText(page)).toBe('');
  expect(await sent(page)).toEqual([]);
  await cdp.send('Input.insertText', { text: last });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...enter, windowsVirtualKeyCode: 13, text: '\r' });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter, windowsVirtualKeyCode: 13 });
}

for (const selector of ['#editor', '#plain']) {
  test(`Enter on a syllable still being composed in ${selector} asks once, about the whole text`, async ({ context }) => {
    const page = await context.newPage();
    await page.goto(SITES[0]!.home);
    await typeInto(page, selector, '010-1234-5678로 전화해 주세');
    await page.evaluate(() => {
      const w = window as { composed?: string[] };
      w.composed = [];
      for (const type of ['compositionstart', 'compositionend']) addEventListener(type, () => w.composed!.push(type), true);
    });
    await composeAndEnter(context, page, ['ㅇ', '요'], '요');

    await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
    expect(await page.evaluate(() => (window as { composed?: string[] }).composed)).toEqual(['compositionstart', 'compositionend']);
    expect(await sent(page)).toEqual([]);
    await page.keyboard.press('Enter');
    await expect.poll(() => sent(page)).toEqual(['[전화1]로 전화해 주세요']);
  });
}

test('a clean text sent while its last syllable is being composed goes out once and whole', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', '회의록을 줄여 주세');
  await composeAndEnter(context, page, ['ㅇ', '요'], '요');
  await expect.poll(() => sent(page)).toEqual(['회의록을 줄여 주세요']);
  await page.waitForTimeout(500);
  expect(await sent(page)).toHaveLength(1);
  expect(await previewText(page)).toBe('');
});

test('a warning comes back once the question that took its place is answered', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.evaluate(() => (document.getElementById('answer')!.textContent = '[주소9]로 보냈습니다.'));
  await page.locator('#copy-text').click();
  await expect.poll(() => toastText(page)).toContain('대응표에 없는');
  await page.locator('#editor').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
  expect(await toastText(page)).toBe('');
  await page.keyboard.press('Escape');
  await expect.poll(() => toastText(page)).toContain('대응표에 없는');
});

test('asks before sending when the model failed, since names were not looked for', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await context.serviceWorkers()[0]!.evaluate(() => {
    const { runtime } = (self as unknown as { chrome: { runtime: { sendMessage: (m: unknown) => Promise<unknown> } } }).chrome;
    runtime.sendMessage = async () => ({ spans: [], models: { ko: 'failed' } });
  });
  await typeInto(page, '#editor', '이번 주 회의록을 세 줄로 줄여 주세요.');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page)).toContain('이름·주소 등은 확인하지 못했습니다');
  expect(await sent(page)).toEqual([]);
  await clickInPreview(page, '그대로 보내기');
  await expect.poll(() => sent(page)).toHaveLength(1);
});

test('shows what the rules found when the model takes long to load', async ({ context }) => {
  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  // Answers only once the wait it is given is over, with what the rules found by then
  await context.serviceWorkers()[0]!.evaluate(() => {
    type Asked = { text?: string; wait?: number };
    const { runtime } = (self as unknown as { chrome: { runtime: { sendMessage: (m: Asked) => Promise<unknown> } } }).chrome;
    runtime.sendMessage = async ({ text = '', wait = 0 }) => {
      await new Promise((r) => setTimeout(r, wait));
      const start = text.indexOf('010-1234-5678');
      const spans = start < 0 ? [] : [{ start, end: start + 13, type: 'PHONE', text: '010-1234-5678', source: 'rule', score: 1 }];
      return { spans, models: { ko: 'loading' } };
    };
  });
  await typeInto(page, '#editor', '010-1234-5678로 전화해 주세요');
  await page.keyboard.press('Enter');
  await expect.poll(() => previewText(page), { timeout: 20_000 }).toContain('보내기 전에 확인');
  expect(await previewText(page)).toContain('010-1234-5678');
  expect(await sent(page)).toEqual([]);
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

for (const site of SITES) {
  test(`a sent message edited on ${site.name} is checked before it goes out again`, async ({ context }) => {
    const page = await context.newPage();
    await page.goto(site.home);
    const openEdit = () => page.evaluate(() => (window as unknown as { openEdit: () => void }).openEdit());
    await openEdit();
    await typeInto(page, '#edit', MESSAGE);
    await page.locator('#save').click();
    await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
    expect(await sent(page)).toEqual([]);
    await clickInPreview(page, '가려서 보내기');
    await expect.poll(() => sent(page)).toHaveLength(1);
    expect((await sent(page))[0]).toContain('[전화1]');
    expect((await sent(page))[0]).not.toContain('010-1234-5678');

    // By keyboard, without touching what waits in the chat box
    await typeInto(page, '#editor', '회의록');
    await openEdit();
    await typeInto(page, '#edit', MESSAGE);
    if (site.edit.enterBreaks) {
      await page.keyboard.press('Enter');
      await page.waitForTimeout(500);
      expect(await previewText(page)).toBe('');
      await expect(page.locator('#edit')).toContainText('010-1234-5678');
    }
    await page.keyboard.press(site.edit.enterBreaks ? 'Control+Enter' : 'Enter');
    await expect.poll(() => previewText(page)).toContain('보내기 전에 확인');
    await page.keyboard.press('Enter');
    await expect.poll(() => sent(page)).toHaveLength(2);
    expect((await sent(page))[1]).not.toContain('010-1234-5678');
    await expect(page.locator('#editor')).toHaveText('회의록');
  });
}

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
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: '보내기 전에 직접 친 글 확인하기' }).uncheck();

  const page = await context.newPage();
  await page.goto(SITES[0]!.home);
  await typeInto(page, '#editor', MESSAGE);
  await page.keyboard.press('Enter');
  await expect.poll(() => sent(page)).toEqual([MESSAGE]);
  expect(await previewText(page)).toBe('');
});
