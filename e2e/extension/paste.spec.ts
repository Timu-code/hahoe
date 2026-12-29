import { writeFile } from 'node:fs/promises';
import type { BrowserContext } from '@playwright/test';
import { SITES } from '../../apps/extension/src/lib/sites';
import {
  box,
  cacheOcrModels,
  clickInPreview,
  clickInToast,
  drop,
  expect,
  launchWithoutExtension,
  openPanel,
  openSettings,
  paste,
  previewText,
  received,
  sayIdleFromOffscreen,
  scriptReady,
  seen,
  serveSites,
  openMapping,
  test,
  toastText,
} from './fixtures';

const EXAMPLE = `안녕하세요, 고객지원팀 이서연입니다.
홍길동 고객님(010-1234-5678, gildong.hong@example.com)께서 3월 12일 주문 건의 환불을 요청하셨습니다.
환불 계좌: 국민은행 123456-78-901234 (예금주: 홍길동)`;
const ORIGINALS = ['이서연', '홍길동', '010-1234-5678', 'gildong.hong@example.com', '123456-78-901234'];

/** The part of the extension API these tests call in the panel page and the background script */
declare const chrome: {
  runtime: {
    getContexts(filter: { contextTypes: string[] }): Promise<{ documentUrl?: string }[]>;
    sendMessage(msg: unknown): Promise<unknown>;
  };
};


test.beforeEach(async ({ context }) => serveSites(context));

for (const site of SITES) {
  test(`masks text pasted into the ${site.name} chat box`, async ({ context, page, extensionId }) => {
    await page.goto(site.home);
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
    await openMapping(panel);
    await expect(panel.locator('.shelf')).toContainText('홍길동');
    await box(panel, 'h-answer').fill('[이름2] 고객님께 [전화1]로 연락드리겠습니다. - [이름1]');
    await expect(box(panel, 'h-restored')).toHaveText('홍길동 고객님께 010-1234-5678로 연락드리겠습니다. - 이서연');
  });
}

test('masks a paste into a plain text box', async ({ page }) => {
  await page.goto(SITES[0]!.home);
  await paste(page, '#plain', '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#plain')).toHaveValue('연락처는 [전화1]입니다.');
  // Text boxes get the text as typing, so the page sees no paste event at all
  expect(await seen(page)).toEqual([]);
});

/** Holds the masking of a paste until it is let go */
const holdPaste = (context: BrowserContext) =>
  context.serviceWorkers()[0]!.evaluate(() => {
    const w = self as unknown as { letGo: () => void; chrome: { runtime: { sendMessage: (m: unknown) => Promise<unknown> } } };
    const send = w.chrome.runtime.sendMessage.bind(w.chrome.runtime);
    const gone = new Promise<void>((r) => (w.letGo = r));
    w.chrome.runtime.sendMessage = async (m) => {
      await gone;
      return send(m);
    };
  });
const letGo = (context: BrowserContext) => context.serviceWorkers()[0]!.evaluate(() => (self as unknown as { letGo: () => void }).letGo());

for (const [kind, at, selector] of [
  ['a plain text box', 0, '#plain'],
  ['an editor that reads pastes itself', 1, '#editor'],
  ['an editor that leaves pastes to the browser', 2, '#editor'],
] as const) {
  test(`overwrites nothing that is selected while the paste is masked, in ${kind}`, async ({ context, page }) => {
    await page.goto(SITES[at]!.home);
    const box = page.locator(selector);
    const text = () => box.evaluate((el) => (el instanceof HTMLTextAreaElement ? el.value : (el as HTMLElement).innerText.trim()));
    // The first paste opens the model
    await paste(page, selector, '앞 010-1234-5678 뒤 ');
    await expect.poll(text).toContain('[전화1]');
    await holdPaste(context);
    await page.keyboard.press('End');
    await page.evaluate((t) => navigator.clipboard.writeText(t), '메일 hong@example.com');
    await page.keyboard.press('ControlOrMeta+V');
    await expect.poll(() => toastText(page)).toContain('가리는 중');
    await page.keyboard.press('ControlOrMeta+A');
    await letGo(context);
    await expect.poll(text).toMatch(/^앞 \[전화1\] 뒤\s?메일 \[이메일1\]$/);
  });
}

test('masks values that hold characters a reader does not see', async ({ page }) => {
  await page.goto(SITES[0]!.home);
  // A zero-width space, the loose letters of a Mac file name and an emoji right before a name
  await paste(page, '#plain', `최\u200b수빈 고객님과 ${'홍길동'.normalize('NFD')} 고객님, 📞이서연 고객님의 번호는 010-12\u200b34-5678입니다.`);
  await expect(page.locator('#plain')).toHaveValue('[이름1] 고객님과 [이름2] 고객님, 📞[이름3] 고객님의 번호는 [전화1]입니다.');
});

test('masks a paste into a box inside a web component', async ({ page }) => {
  await page.goto(SITES[0]!.home);
  // At window level the paste looks like it happened on the component, not the box inside it
  await paste(page, '#component textarea', '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#component textarea')).toHaveValue('연락처는 [전화1]입니다.');
  expect(await seen(page)).toEqual([]);
});

test('masks text dropped into the chat box from another window', async ({ page }) => {
  for (const site of SITES) {
    await page.goto(site.home);
    await drop(page, '#editor', '연락처는 010-1234-5678입니다.');
    await expect(page.locator('#editor')).toContainText('연락처는 [전화1]입니다.');
    // The page's drop listeners never saw the text: the masked text came in as a paste
    expect((await seen(page)).join(' ')).not.toContain('010-1234-5678');
  }
  await drop(page, '#plain', '연락처는 010-1234-5678입니다.');
  await expect(page.locator('#plain')).toHaveValue('연락처는 [전화1]입니다.');
});

test('masks a paste that carries only rich text', async ({ page }) => {
  await page.goto(SITES[0]!.home);
  // Some programs put only HTML on the clipboard, without a plain text version
  const html = '<style>p { color: red }</style><p><b>홍길동</b> 고객님, 010-1234-5678로 연락 주세요.</p>';
  await page.evaluate(
    (h) => navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([h], { type: 'text/html' }) })]),
    html,
  );
  await page.click('#editor');
  await page.keyboard.press('ControlOrMeta+V');
  await expect(page.locator('#editor')).toContainText('[전화1]로 연락 주세요.');
  await expect(page.locator('#editor')).not.toContainText('color');
  const [pasted] = await seen(page);
  for (const value of ['홍길동', '010-1234-5678']) expect(pasted).not.toContain(value);
});

test('reads a pasted picture, and lets one without personal data through', async ({ page, context, extensionId }) => {
  await cacheOcrModels(context, extensionId);
  await page.goto(SITES[0]!.home);
  // An image pasted from the clipboard
  await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(2, 2);
    canvas.getContext('2d')!.fillRect(0, 0, 2, 2);
    const image = await canvas.convertToBlob({ type: 'image/png' });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
  });
  await page.click('#editor');
  await page.keyboard.press('ControlOrMeta+V');
  await expect.poll(() => toastText(page), { timeout: 30_000 }).toContain('파일에서 가릴 개인정보를 찾지 못했습니다.');

  // Text that comes with an image, as from a spreadsheet, is masked and put in alone
  await page.reload();
  await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(2, 2);
    canvas.getContext('2d')!.fillRect(0, 0, 2, 2);
    const image = await canvas.convertToBlob({ type: 'image/png' });
    const text = new Blob(['연락처 010-1234-5678'], { type: 'text/plain' });
    await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text, 'image/png': image })]);
  });
  await page.click('#editor');
  await page.keyboard.press('ControlOrMeta+V');
  await expect(page.locator('#editor')).toContainText('연락처 [전화1]');
  expect(await toastText(page)).toContain('가렸습니다');
});

test('gives a value the same placeholder on every site', async ({ page }) => {
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', '연락처 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('연락처 [전화1]');
  await page.goto(SITES[1]!.home);
  await paste(page, '#editor', '새 번호 010-9999-8888, 예전 번호 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('새 번호 [전화2], 예전 번호 [전화1]');
});

/** Whether the offscreen document, which holds the model, is open */
const modelOpen = (context: BrowserContext) => () =>
  context
    .serviceWorkers()[0]!
    .evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0);

test('stops a paste outside the chat box that the site would put in it', async ({ page }) => {
  await page.goto(SITES[1]!.home);
  await page.evaluate(() => ((window as unknown as { takeStrayPastes: boolean }).takeStrayPastes = true));
  await page.evaluate((t) => navigator.clipboard.writeText(t), '연락처 010-1234-5678');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('ControlOrMeta+V');
  await expect.poll(() => toastText(page)).toContain('입력란을 누른 뒤 다시 붙여넣어 주세요');
  expect(await seen(page)).toEqual([]);
  await expect(page.locator('#editor')).not.toContainText('010-1234-5678');
});

test('stops text dropped outside the chat box where the site takes drops', async ({ page }, testInfo) => {
  await page.goto(SITES[2]!.home);
  await page.evaluate(() => ((window as unknown as { takeStrayDrops: boolean }).takeStrayDrops = true));
  await drop(page, '#copy-text', '연락처 010-1234-5678');
  await expect.poll(() => toastText(page)).toContain('입력란 위에 놓아 주세요');
  expect(await seen(page)).toEqual([]);
  await expect(page.locator('#editor')).not.toContainText('010-1234-5678');

  // Files still go to the site, masked
  const file = testInfo.outputPath('customer.txt');
  await writeFile(file, '연락처 010-1234-5678');
  await drop(page, '#copy-text', '', [file]);
  const [got] = await received(page, 1);
  expect(got!.name).toBe('customer (가림).txt');
  expect(await seen(page)).toHaveLength(1);
});

test('leaves what is dragged from the page itself to it, and masks what comes from outside after a drag without an end', async ({ page }, testInfo) => {
  const file = testInfo.outputPath('customer.txt');
  await writeFile(file, '연락처 010-1234-5678');
  /** Drags a row of the page onto a button of it */
  const dragRow = async (meanwhile: 'nothing' | 'cancelled' | 'removed') => {
    await page.goto(SITES[2]!.home);
    await page.evaluate((what) => {
      (window as unknown as { takeStrayDrops: boolean }).takeStrayDrops = true;
      const row = Object.assign(document.createElement('div'), { id: 'row', draggable: true, textContent: 'a chat' });
      row.addEventListener('dragstart', (e) => {
        e.dataTransfer!.setData('text/plain', 'a chat');
        if (what === 'cancelled') e.preventDefault();
        if (what === 'removed') setTimeout(() => row.remove());
      });
      document.body.prepend(row);
    }, meanwhile);
    const [from, to] = [(await page.locator('#row').boundingBox())!, (await page.locator('#copy-text').boundingBox())!];
    await page.mouse.move(from.x + 5, from.y + 5);
    await page.mouse.down();
    await page.mouse.move(to.x + 5, to.y + 5, { steps: 5 });
    await page.mouse.up();
  };
  await dragRow('nothing');
  await expect.poll(() => seen(page)).toEqual(['a chat']);
  expect(await toastText(page)).toBe('');

  // Neither of these drags ends with a dragend the script could hear
  for (const meanwhile of ['cancelled', 'removed'] as const) {
    await dragRow(meanwhile);
    await drop(page, '#copy-text', '', [file]);
    const [got] = await received(page, 1);
    expect(got!.name).toBe('customer (가림).txt');
    await page.mouse.move(300, 300);
    await drop(page, '#copy-text', '연락처 010-1234-5678');
    await expect.poll(() => toastText(page)).toContain('입력란 위에 놓아 주세요');
    expect((await seen(page)).join()).not.toContain('010-1234-5678');
  }
});

test('masks a paste that the site moves into its chat box', async ({ page }) => {
  await page.goto(SITES[0]!.home);
  await page.evaluate(() => ((window as unknown as { focusOnPasteKey: boolean }).focusOnPasteKey = true));
  await page.evaluate((t) => navigator.clipboard.writeText(t), '연락처 010-1234-5678');
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await page.keyboard.press('ControlOrMeta+V');
  await expect(page.locator('#editor')).toHaveText('연락처 [전화1]');
  expect(await seen(page)).toEqual(['연락처 [전화1]']);
});

test('leaves pastes that the page makes up itself to the page', async ({ page }) => {
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', '연락처 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('연락처 [전화1]');
  // The page already has the text of a paste it makes up. Masking it would show the page whether a
  // guessed value is in the mapping, since a value seen before comes back as its old placeholder.
  await page.locator('#editor').evaluate((el) => {
    const data = new DataTransfer();
    data.setData('text/plain', ' 010-1234-5678');
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#editor')).toHaveText('연락처 [전화1] 010-1234-5678');
  expect(await seen(page)).toEqual(['연락처 [전화1]', ' 010-1234-5678']);
});

test('loads the model only once the user heads for the chat box', async ({ context, page }) => {
  await page.goto(SITES[0]!.home);
  // Clicking outside a text box, as when reading a chat, is not enough
  await page.mouse.click(5, 5);
  await page.waitForTimeout(1000);
  expect(await modelOpen(context)()).toBe(false);
  await page.locator('#editor').click();
  await expect.poll(modelOpen(context)).toBe(true);
});

test('frees the model when idle and loads it again for the next paste', async ({ context, page, extensionId }) => {
  const open = modelOpen(context);
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', EXAMPLE);
  await expect(page.locator('#editor')).toContainText('[이름2]');
  expect(await open()).toBe(true);

  // Only the offscreen document itself can say it is idle
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'hahoe-offscreen-idle' }).catch(() => {}));
  await panel.waitForTimeout(500);
  expect(await open()).toBe(true);

  await sayIdleFromOffscreen(page);
  await expect.poll(open).toBe(false);

  // The next paste opens it again and waits for the model, so names are still masked
  await page.bringToFront();
  await page.locator('#editor').evaluate((e) => (e.textContent = ''));
  await paste(page, '#editor', EXAMPLE);
  await expect(page.locator('#editor')).toContainText('[이름2]');
  for (const value of ORIGINALS) expect((await seen(page))[1]).not.toContain(value);
  expect(await open()).toBe(true);
});

test('pastes the text unchanged when automatic masking is off', async ({ context, page, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: /자동으로 가리기/ }).uncheck();
  await page.goto(SITES[2]!.home);
  await paste(page, '#editor', '연락처 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('연락처 010-1234-5678');
  await expect(panel.locator('.shelf')).toHaveCount(0);
});

test('leaves pastes alone on a site that is turned off', async ({ context, page, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, '켜 둘 사이트');
  await panel.getByRole('switch', { name: SITES[1]!.name, exact: true }).uncheck();
  await page.goto(SITES[1]!.home);
  await paste(page, '#editor', '연락처 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('연락처 010-1234-5678');
  await expect(panel.locator('.shelf')).toHaveCount(0);
  // The other sites still mask
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', '연락처 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('연락처 [전화1]');
});

test('masks with the rules only while the model is off, and with the model again once it is on', async ({ context, page, extensionId }) => {
  /** The address of the offscreen document, which says whether it starts the model */
  const offscreen = () =>
    context
      .serviceWorkers()[0]!
      .evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] }))[0]?.documentUrl);
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, '찾기');
  const model = panel.getByRole('switch', { name: '이름과 주소를 탐지 모델로 찾기' });
  await model.uncheck();
  await expect(panel.getByRole('status')).toContainText('규칙만 사용');

  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', EXAMPLE);
  const editor = page.locator('#editor');
  await expect(editor).toContainText('[전화1]');
  // Names in running text are the model's to find
  await expect(editor).toContainText('이서연');
  await expect.poll(() => toastText(page)).toContain('탐지 모델을 꺼 두어');
  expect(await offscreen()).toMatch(/\/offscreen\.html\?model=off$/);

  await panel.bringToFront();
  await model.check();
  await expect(panel.getByRole('status')).toContainText('준비됨');
  expect(await offscreen()).toMatch(/\/offscreen\.html$/);
  await page.bringToFront();
  await editor.evaluate((e) => (e.textContent = ''));
  await paste(page, '#editor', EXAMPLE);
  await expect(editor).toContainText('[이름2]');
  for (const value of ORIGINALS) await expect(editor).not.toContainText(value);
});

test('keeps quiet after masking when done notices are off, but still warns', async ({ context, page, extensionId }, testInfo) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: /알림 보이기/ }).uncheck();
  await page.goto(SITES[0]!.home);
  await paste(page, '#editor', '연락처 010-1234-5678');
  await expect(page.locator('#editor')).toHaveText('연락처 [전화1]');
  await page.waitForTimeout(500);
  expect(await toastText(page)).toBe('');

  // One pixel in a format Hahoe does not read
  const file = testInfo.outputPath('dot.gif');
  await writeFile(file, Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'));
  await drop(page, '#editor', '', [file]);
  await expect.poll(() => toastText(page)).toContain('가리지 못하는 파일은 그대로 올렸습니다: dot.gif');
});

test('shows a masked paste first when previews are on, and puts it in only on a yes', async ({ context, page, extensionId }) => {
  const panel = await context.newPage();
  await openPanel(panel, extensionId);
  await openSettings(panel, 'AI 사이트에서');
  await panel.getByRole('switch', { name: /가린 글 보기/ }).check();
  await page.goto(SITES[0]!.home);
  const editor = page.locator('#editor');
  await paste(page, '#editor', EXAMPLE);
  await expect.poll(() => previewText(page)).toContain('[이름2]');
  for (const value of ORIGINALS) expect(await previewText(page)).not.toContain(value);
  // Nothing has reached the page yet
  await expect(editor).toHaveText('');
  expect(await seen(page)).toEqual([]);

  await page.evaluate(() => {
    window.keys = [];
    document.addEventListener('keydown', (e) => window.keys!.push(e.key));
  });
  await page.keyboard.press('Enter');
  await expect(editor).toContainText('[이름2]');
  for (const value of ORIGINALS) expect(await editor.innerText()).not.toContain(value);
  expect(await previewText(page)).toBe('');
  // The site never heard that Enter, so it could not take it as "send"
  expect(await page.evaluate(() => window.keys)).toEqual([]);

  // Escape leaves the chat box as it was
  await paste(page, '#editor', '연락처 010-9999-8888');
  await expect.poll(() => previewText(page)).toContain('[전화2]');
  await page.keyboard.press('Escape');
  await expect.poll(() => previewText(page)).toBe('');
  await expect(editor).not.toContainText('[전화2]');

  // The 넣기 button puts the text where the caret was, in a plain text box too
  await page.locator('#plain').fill('전화: ');
  await paste(page, '#plain', '010-1234-5678');
  await expect.poll(() => previewText(page)).toContain('[전화1]');
  await clickInPreview(page, '넣기');
  await expect(page.locator('#plain')).toHaveValue('전화: [전화1]');
  await expect(page.locator('#plain')).toBeFocused();
  expect(await toastText(page)).toBe('');
});

test('blocks pastes in tabs open before an install or update until they are reloaded', async () => {
  const { context, install, close } = await launchWithoutExtension();
  try {
    await serveSites(context);
    const page = await context.newPage();
    await page.goto(SITES[0]!.home);

    const clear = () =>
      page.evaluate(() => {
        document.getElementById('editor')!.textContent = '';
        window.seen.length = 0;
      });
    const pasteIsBlocked = async () => {
      await clear();
      await paste(page, '#editor', '연락처 010-1234-5678');
      await page.waitForTimeout(500);
      await expect(page.locator('#editor')).toHaveText('');
      // Stopped at the key press: the page never got a paste event to read
      expect(await seen(page)).toEqual([]);
    };
    const dropIsBlocked = async () => {
      await clear();
      await drop(page, '#editor', '연락처 010-1234-5678');
      await page.waitForTimeout(500);
      await expect(page.locator('#editor')).toHaveText('');
      // Refused while dragging, so there was no drop event to read
      expect(await seen(page)).toEqual([]);
    };
    const pasteIsMasked = async (tag: string) => {
      await clear();
      await paste(page, '#editor', '연락처 010-1234-5678');
      await expect(page.locator('#editor')).toHaveText(`연락처 ${tag}`);
      expect(await seen(page)).toEqual([`연락처 ${tag}`]);
    };

    // Installed with the tab already open: the background script adds the script late, after the
    // page's own paste listeners, so it blocks pastes until the tab is reloaded
    await scriptReady(context, await install());
    await pasteIsBlocked();
    await dropIsBlocked();
    await page.reload();
    await pasteIsMasked('[전화1]');

    // An update leaves the old script cut off from the extension. It is still first in line, so it
    // stops the paste, and the script added late stops keyboard pastes before that.
    await scriptReady(context, await install());
    await pasteIsBlocked();
    await dropIsBlocked();
    await page.reload();
    // The update cleared the mapping, but the numbers go on: an answer from before never gets a new value
    await pasteIsMasked('[전화2]');
  } finally {
    await close();
  }
});

test('what could not be masked on the page leads to the side panel', async ({ context, page }) => {
  await page.goto(SITES[0]!.home);
  const worker = context.serviceWorkers()[0]!;
  const panels = () => worker.evaluate(async () => (await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] })).length);
  // The background script cannot read the mapping, so no paste can be masked
  await worker.evaluate(() => {
    const { session } = (self as unknown as { chrome: { storage: { session: { get(): Promise<unknown> } } } }).chrome.storage;
    session.get = () => Promise.reject(new Error('broken'));
  });
  await paste(page, '#editor', EXAMPLE);
  await expect.poll(() => toastText(page)).toContain('가리지 못해서 넣지 않았습니다.');
  await expect(page.locator('#editor')).toHaveText('');
  expect(await panels()).toBe(0);
  await clickInToast(page, '사이드 패널 열기');
  await expect.poll(panels).toBe(1);
  await expect.poll(() => toastText(page)).toBe('');
});
