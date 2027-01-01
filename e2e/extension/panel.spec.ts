import { readFile, writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { lockMapping, MaskSession } from '@hahoe/core';
import { textFromFile } from '@hahoe/files';
import { ko } from '@hahoe/ko';
import { SITES } from '../../apps/extension/src/lib/sites';
import { makeDocx, wordParagraph } from '../../packages/files/test/make-documents';
import { box, cacheEnglishModel, expect, isWelcome, launchWithoutExtension, openPanel, openSettings, openMapping, openPart, test, welcomePage } from './fixtures';

/** The part of the extension API these tests call inside the panel page */
declare const chrome: {
  runtime: {
    getManifest(): {
      permissions?: string[];
      host_permissions?: string[];
      content_scripts?: { matches: string[] }[];
      icons?: Record<string, string>;
      options_ui?: { page: string; open_in_tab?: boolean };
    };
  };
  sidePanel: { getPanelBehavior(): Promise<{ openPanelOnActionClick?: boolean }> };
  storage: Record<'local' | 'session', { get(key: string | null): Promise<Record<string, unknown>>; set(items: Record<string, unknown>): Promise<void>; clear(): Promise<void> }>;
};

test('opens the side panel from the toolbar button and reaches only the three AI sites', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  const manifest = await page.evaluate(() => chrome.runtime.getManifest());
  expect(manifest.permissions).toEqual(['sidePanel', 'offscreen', 'storage', 'scripting']);
  const sites = SITES.flatMap((s) => s.matches);
  expect(manifest.host_permissions).toEqual(sites);
  // The paste script and the clipboard watcher in the page's world
  expect(manifest.content_scripts?.map((c) => c.matches)).toEqual([sites, sites]);
  // The icons and the notices the panel links to ship with the extension (from src/public)
  expect(Object.keys(manifest.icons ?? {})).toEqual(['16', '32', '48', '128']);
  const notices = await page.evaluate(async () => (await fetch('/third-party-notices.txt')).text());
  for (const name of ['hahoe-ko-pii-ner', 'koelectra-ko-pii-ner', 'Transformers.js', 'ONNX Runtime', 'Svelte', 'Pretendard', 'Octicons']) expect(notices).toContain(name);
  // Set by the background script as it starts, which may still be under way
  await expect
    .poll(() => page.evaluate(async () => (await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick))
    .toBe(true);
});

test('masks the example with the model and restores an AI answer', async ({ context, page, extensionId }) => {
  const external: string[] = [];
  context.on('request', (r) => {
    if (!r.url().startsWith('chrome-extension://')) external.push(r.url());
  });
  await openPanel(page, extensionId);
  await page.getByRole('button', { name: '예시' }).click();
  // Names are found by the model only, so this also shows the model runs from the extension's own files
  await expect(box(page, 'h-masked')).toHaveText(/\[이름2\]/);
  const masked = await box(page, 'h-masked').textContent();
  for (const value of ['이서연', '홍길동', '010-1234-5678', 'gildong.hong@example.com', '123456-78-901234', '독막로 999']) {
    expect(masked).not.toContain(value);
  }

  await page.getByRole('button', { name: '복사', exact: true }).first().click();
  await openMapping(page);
  await expect(page.locator('.shelf')).toContainText('홍길동');

  await box(page, 'h-answer').fill('[이름2]는 [전화1]로 안내 문자를 받으시게 됩니다. [이름1]가 담당합니다. [이름9]도 참고');
  await expect(box(page, 'h-restored')).toHaveText(
    '홍길동은 010-1234-5678로 안내 문자를 받으시게 됩니다. 이서연이 담당합니다. [이름9]도 참고',
  );

  // Its title says that something was left
  await expect(page.locator('section[aria-labelledby="h-restored"] .count')).toHaveText('일부 남음, 3곳 되돌림');

  // Clearing the mapping asks first, since answers that use it could no longer be restored
  await openMapping(page);
  // The question takes focus, and focus goes back to the button when it is turned down
  await page.getByRole('button', { name: '새로 시작' }).click();
  await expect(page.getByRole('button', { name: '취소' })).toBeFocused();
  await page.getByRole('button', { name: '취소' }).click();
  await expect(page.getByRole('button', { name: '새로 시작' })).toBeFocused();
  await expect(page.locator('.shelf')).toContainText('홍길동');
  await page.getByRole('button', { name: '새로 시작' }).click();
  await page.getByRole('alert').getByRole('button', { name: '지우기' }).click();
  await expect(page.locator('.shelf')).toHaveCount(0);
  // The text and the answer go with it, and the panel is as it was at first
  await expect(box(page, 'h-source')).toBeVisible();
  await expect(box(page, 'h-source')).toHaveValue('');
  await expect(box(page, 'h-answer')).toHaveValue('');
  await openMapping(page);
  await expect(page.getByRole('button', { name: '새로 시작' })).toBeDisabled();
  expect(external).toEqual([]);
});

test('says so when the background script does not answer, instead of looking done', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  await box(page, 'h-source').fill('번호 010-1234-5678');
  await expect(box(page, 'h-masked')).toHaveText(/\[전화1\]/);
  const copy = page.getByRole('button', { name: '복사', exact: true }).first();
  /** Requests of these types fail from now on, as they do when Chrome could not start the background script */
  const fail = (...types: string[]) =>
    page.evaluate((types) => {
      const w = window as unknown as { chrome: { runtime: { sendMessage(m: { type: string }): Promise<unknown> } }; send?: (m: { type: string }) => Promise<unknown> };
      const send = (w.send ??= w.chrome.runtime.sendMessage.bind(w.chrome.runtime));
      w.chrome.runtime.sendMessage = (m) => (types.includes(m.type) ? Promise.reject(new Error('Receiving end does not exist')) : send(m));
    }, types);

  await fail('commit');
  await copy.click();
  await expect(page.locator('#part-masked .note')).toContainText('대응표에 저장하지 못했습니다');
  await fail();
  await copy.click();
  await expect(page.locator('#part-masked .note')).not.toContainText('저장하지 못했습니다');

  await fail('reset');
  await openMapping(page);
  await page.getByRole('button', { name: '새로 시작' }).click();
  await page.getByRole('alert').getByRole('button', { name: '지우기' }).click();
  // The value is still there, and the question stays open to try again
  await expect(page.locator('.confirm')).toContainText('원래 값이 아직 남아 있습니다');
  await expect(page.locator('.shelf')).toContainText('010-1234-5678');
  await fail();
  await page.getByRole('alert').getByRole('button', { name: '지우기' }).click();
  await expect(page.locator('.shelf')).toHaveCount(0);
  await expect(box(page, 'h-source')).toBeFocused();
});

test('asks before starting over with only a text in the panel, and puts focus back in the box for the text', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  await box(page, 'h-source').fill('연락처는 010-1234-5678입니다.');
  await openMapping(page);
  await page.getByRole('button', { name: '새로 시작' }).click();
  await page.getByRole('button', { name: '취소' }).click();
  await expect(box(page, 'h-source')).toHaveValue('연락처는 010-1234-5678입니다.');
  await openMapping(page);
  await page.getByRole('button', { name: '새로 시작' }).click();
  await page.getByRole('alert').getByRole('button', { name: '지우기' }).click();
  await expect(box(page, 'h-source')).toHaveValue('');
  await expect(box(page, 'h-source')).toBeFocused();
});

test('brings back what starting over cleared, until something new comes in', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  const startOver = async () => {
    await openMapping(page);
    await page.getByRole('button', { name: '새로 시작' }).click();
    await page.getByRole('alert').getByRole('button', { name: '지우기' }).click();
    await expect(page.locator('.shelf')).toHaveCount(0);
  };
  await box(page, 'h-source').fill('번호 010-1234-5678');
  await expect(box(page, 'h-masked')).toHaveText(/\[전화1\]/);
  await page.getByRole('button', { name: '복사', exact: true }).first().click();
  await expect(page.locator('.shelf')).toContainText('010-1234-5678');
  await startOver();
  await page.getByRole('button', { name: '지운 것 되살리기' }).click();
  await expect(box(page, 'h-masked')).toHaveText('번호 [전화1]');
  await expect(page.locator('.shelf')).toContainText('010-1234-5678');
  await startOver();
  await box(page, 'h-source').fill('다른 글');
  await expect(page.getByRole('button', { name: '지운 것 되살리기' })).toHaveCount(0);
});

test('says where a file goes while it is held over the answer', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  const step = page.locator('section[aria-labelledby="h-answer"]');
  await step.evaluate((el) => {
    const data = new DataTransfer();
    data.items.add(new File(['a'], 'a.txt'));
    el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }));
  });
  await expect(step).toHaveAttribute('data-drop', '여기에 놓으세요');
  await step.dispatchEvent('dragleave');
  await expect(step).not.toHaveAttribute('data-drop');
});

test('goes on to what comes of a paste, with its copy button in view however long the text', async ({ page, extensionId }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await openPanel(page, extensionId);
  /** What Ctrl+V does, without the clipboard that other tests share */
  const paste = async (heading: string, text: string) => {
    await box(page, heading).focus();
    await box(page, heading).evaluate((el, data) => {
      el.dispatchEvent(new InputEvent('beforeinput', { inputType: 'insertFromPaste', data, bubbles: true }));
      (el as HTMLTextAreaElement).value = data;
      el.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', data, bubbles: true }));
    }, text);
  };
  await paste('h-source', `${'환불을 요청하셨습니다.\n'.repeat(80)}연락처는 010-1234-5678입니다.`);
  await expect(box(page, 'h-masked')).toContainText('연락처는 [전화1]입니다.');
  const copy = page.locator('section[aria-labelledby="h-masked"]').getByRole('button', { name: '복사', exact: true });
  await expect(copy).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight)).toBe(true);
  await copy.click();

  await paste('h-answer', '[전화1]로 연락하세요');
  await expect(box(page, 'h-restored')).toBeVisible();
  await expect(box(page, 'h-restored')).toHaveText('010-1234-5678로 연락하세요');

  // An AI site took [전화번호]([전화1]) for a link, so only the HTML of the copy has the placeholder
  await box(page, 'h-answer').evaluate((el) => {
    const data = new DataTransfer();
    data.setData('text/plain', '전화번호로 연락하세요');
    data.setData('text/html', '<a href="[전화1]">전화번호</a>로 연락하세요');
    (el as HTMLTextAreaElement).select();
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(box(page, 'h-restored')).toHaveText('전화번호(010-1234-5678)로 연락하세요');
});

// 360 px, the narrowest Chrome makes the panel, at 200% zoom
test('keeps every button inside the narrowest panel at 200% zoom', async ({ page, extensionId }) => {
  await page.setViewportSize({ width: 180, height: 380 });
  await openPanel(page, extensionId);
  const outside = () =>
    page.locator('button:visible, a:visible').evaluateAll((all) =>
      all
        .filter((el) => el.getBoundingClientRect().left < 0 || el.getBoundingClientRect().right > document.documentElement.clientWidth)
        .map((el) => el.getAttribute('aria-label') ?? el.textContent),
    );
  expect(await outside()).toEqual([]);
  await box(page, 'h-source').fill('담당자는 강하늘(010-2222-3333)입니다.');
  await expect(box(page, 'h-masked')).toContainText('[전화1]');
  expect(await outside()).toEqual([]);
  await openMapping(page);
  expect(await outside()).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(180);
});

test('says so when the browser would not copy, and does not go on', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  await box(page, 'h-source').fill('연락처는 010-1234-5678입니다.');
  await expect(box(page, 'h-masked')).toContainText('[전화1]');
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error('refused'));
    document.execCommand = () => false;
  });
  const section = page.locator('section[aria-labelledby="h-masked"]');
  await section.getByRole('button', { name: '복사', exact: true }).click();
  await expect(section.locator('.note')).toHaveText('복사하지 못했습니다. 글을 선택해 직접 복사해 주세요.');
  await expect(section.getByRole('button', { name: '복사', exact: true })).toHaveClass(/primary/);
});

test('masks a word the detection missed once it is selected', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  await box(page, 'h-source').fill('회비는 010-1234-5678로 문의, 회비 안내');
  await expect(box(page, 'h-masked')).toContainText('[전화1]');
  await box(page, 'h-masked').evaluate((view) => {
    const text = [...view.childNodes].find((n) => n.textContent?.startsWith('회비'))!;
    getSelection()!.setBaseAndExtent(text, 0, text, 2);
  });
  await page.getByRole('button', { name: '‘회비’ 항상 가리기' }).click();
  await expect(box(page, 'h-masked')).toHaveText('[비공개1]는 [전화1]로 문의, [비공개1] 안내');
  // Selected by hand, the text is the same as the copy button gives
  const selected = await box(page, 'h-masked').evaluate((view) => {
    getSelection()!.selectAllChildren(view);
    return getSelection()!.toString();
  });
  expect(selected).toBe('[비공개1]는 [전화1]로 문의, [비공개1] 안내');
  // Copied so, nothing else goes along: the marks hold the values, and a rich copy would take them out
  const taken = await box(page, 'h-masked').evaluate((view) => {
    const data = new DataTransfer();
    const event = new ClipboardEvent('copy', { clipboardData: data, bubbles: true, cancelable: true });
    view.dispatchEvent(event);
    return { byBrowser: !event.defaultPrevented, types: [...data.types], text: data.getData('text/plain') };
  });
  expect(taken).toEqual({ byBrowser: false, types: ['text/plain'], text: selected });
  // Dragged into a mail as well, where the browser has put its own copy already
  const dragged = await box(page, 'h-masked').evaluate((view) => {
    const data = new DataTransfer();
    data.setData('text/html', view.innerHTML);
    view.dispatchEvent(new DragEvent('dragstart', { dataTransfer: data, bubbles: true, cancelable: true }));
    return { types: [...data.types], text: data.getData('text/plain') };
  });
  expect(dragged).toEqual({ types: ['text/plain'], text: selected });
  await openSettings(page, '찾기');
  await expect(page.getByRole('textbox', { name: /항상 가릴 말/ })).toHaveValue('회비');
});

test('restores a file the AI made with the mapping, and says what it cannot restore', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  const input = page.locator('section[aria-labelledby="h-answer"] input[type="file"]');
  const note = page.locator('section[aria-labelledby="h-answer"] .note');
  const docx = (body: string) => ({ name: '답변.docx', mimeType: 'application/octet-stream', buffer: Buffer.from(makeDocx(body)) });

  // Nothing is masked yet, so there is nothing to restore with
  await input.setInputFiles(docx(wordParagraph('[전화1]')));
  await expect(note).toHaveText('대응표가 비어 있어 되돌리지 못했습니다.');

  await box(page, 'h-source').fill('연락처는 010-1234-5678입니다.');
  await expect(box(page, 'h-masked')).toHaveText('연락처는 [전화1]입니다.');
  await page.getByRole('button', { name: '복사', exact: true }).first().click();
  const download = page.waitForEvent('download');
  await input.setInputFiles(docx('<w:p><w:r><w:t>회신 번호: [전</w:t></w:r><w:r><w:t>화1], [전화7]</w:t></w:r></w:p>'));
  const file = await download;
  expect(file.suggestedFilename()).toBe('답변 (되돌림).docx');
  const bytes = new Uint8Array(await readFile(await file.path()));
  expect((await textFromFile({ name: file.suggestedFilename(), bytes })).text).toBe('회신 번호: 010-1234-5678, [전화7]');
  await expect(note).toHaveText('답변.docx의 자리표시자 1곳을 되돌려 저장했습니다. 대응표에 없는 자리표시자는 그대로 두었습니다: [전화7]');
  await expect(note).toHaveAttribute('data-warn', 'true');

  await input.setInputFiles({ name: '답변.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7') });
  await expect(note).toHaveText(/^PDF 파일은 되돌리지 못합니다\./);
  // Editing the answer clears the note
  await box(page, 'h-answer').fill('[전화1]');
  await expect(note).toHaveCount(0);
});

test('keeps the found values to one tab stop and moves between them with arrow keys', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  await page.getByRole('button', { name: '예시' }).click();
  await expect(box(page, 'h-masked')).toHaveText(/\[이름2\]/);
  const values = page.locator('.view mark');
  // The same value elsewhere is marked while the pointer is on it, also in the text it came from
  await values.filter({ hasText: '[이름2]' }).first().hover();
  await expect(page.locator('.view .twin').first()).toHaveText('[이름2]');
  await expect(page.locator('.own .twin').first()).toHaveText('홍길동');
  await values.first().focus();
  await page.keyboard.press('ArrowRight');
  await expect(values.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(values.first()).toBeFocused();
  await page.keyboard.press('End');
  await page.keyboard.press(' ');
  await expect(values.last()).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.view mark[tabindex="0"]')).toHaveCount(1);

  await page.keyboard.press('Tab');
  await expect(values.last()).not.toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(values.last()).toBeFocused();
});

test('explains the detection status in a tooltip that Escape closes', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  const tip = page.getByRole('tooltip');
  await page.getByRole('status').focus();
  await expect(tip).toContainText('탐지 모델로 찾습니다');
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
});

test('keeps the words always masked on this device only when asked', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  const words = page.getByRole('textbox', { name: /항상 가릴 말/ });
  const keep = page.getByRole('switch', { name: '항상 가릴 말을 이 기기에 저장' });
  const stored = () =>
    page.evaluate(async () => ({
      disk: (await chrome.storage.local.get('dictionary')).dictionary,
      memory: (await chrome.storage.session.get('dictionary')).dictionary,
    }));
  await openSettings(page, '찾기');
  await words.fill('하회프로젝트');
  await expect.poll(stored).toEqual({ disk: undefined, memory: '하회프로젝트' });

  await keep.check();
  await expect.poll(stored).toEqual({ disk: '하회프로젝트', memory: undefined });
  // Later edits go where the words are kept, and a new panel finds them there
  await words.fill('하회프로젝트, 탈춤');
  await expect.poll(stored).toEqual({ disk: '하회프로젝트, 탈춤', memory: undefined });
  await page.reload();
  await openSettings(page, '찾기');
  await expect(words).toHaveValue('하회프로젝트, 탈춤');
  await expect(keep).toBeChecked();

  // Turned off, nothing stays on disk
  await keep.uncheck();
  await expect.poll(stored).toEqual({ disk: undefined, memory: '하회프로젝트, 탈춤' });
});

test('goes on counting after the browser restarts, so an old answer never gets the value of someone else', async ({ page, extensionId }) => {
  const maskAs = async (text: string, masked: string) => {
    await openPanel(page, extensionId);
    await box(page, 'h-source').fill(text);
    await expect(box(page, 'h-masked')).toContainText(masked);
    await page.locator('section[aria-labelledby="h-masked"]').getByRole('button', { name: '복사', exact: true }).click();
    await expect.poll(() => page.evaluate(async () => (await chrome.storage.session.get('mapping')).mapping)).toBeTruthy();
  };
  await maskAs('연락처는 010-1234-5678입니다.', '[전화1]');
  // Chrome empties this area when it closes
  await page.evaluate(() => chrome.storage.session.clear());
  await maskAs('연락처는 010-9876-5432입니다.', '[전화2]');
  // Only numbers are kept on disk
  const disk = await page.evaluate(() => chrome.storage.local.get(null));
  expect(disk.numbers).toEqual({ PHONE: 2 });
  expect(JSON.stringify(disk)).not.toContain('9876');

  // Starting over clears the values, and the count goes on
  await openMapping(page);
  await page.getByRole('button', { name: '새로 시작' }).click();
  await page.getByRole('alert').getByRole('button', { name: '지우기' }).click();
  await expect(box(page, 'h-source')).toHaveValue('');
  await maskAs('연락처는 010-5555-1234입니다.', '[전화3]');
});

test('swaps the conversation for the settings behind the gear button and gives focus back', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  const gear = page.getByRole('button', { name: '설정', exact: true });
  await expect(gear).toHaveAttribute('aria-expanded', 'false');
  await openSettings(page);
  await expect(gear).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('main')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: '설정', exact: true })).toHaveCount(0);
  await expect(gear).toBeFocused();
  await expect(page.getByRole('main')).toBeVisible();

  // The line under the text says what is masked, and opens the settings at the types
  const choices = page.locator('.choices');
  const types = Number((await choices.innerText()).match(/(\d+)종류/)![1]);
  await page.getByRole('button', { name: '바꾸기' }).click();
  await expect(page.getByRole('heading', { name: '가릴 종류', exact: true })).toBeFocused();
  await page.getByRole('checkbox', { name: '이메일', exact: true }).uncheck();
  // Back from a part is the list of them, and the button at the top closes the settings
  await page.getByRole('button', { name: '돌아가기' }).click();
  await expect(page.getByRole('button', { name: /^가릴 종류/ })).toBeFocused();
  await expect(page.getByRole('button', { name: /^가릴 종류/ })).toContainText(`${types - 1}종류`);
  await page.getByRole('button', { name: '닫기' }).click();
  await expect(gear).toBeFocused();
  await expect(choices).toContainText(`${types - 1}종류를 가립니다`);
  await box(page, 'h-source').fill('메일 gildong.hong@example.com 전화 010-1234-5678');
  await expect(box(page, 'h-masked')).toHaveText('메일 gildong.hong@example.com 전화 [전화1]');
});

test('has the same settings on the options page, and a change there reaches an open panel', async ({ context, page, extensionId }) => {
  await openPanel(page, extensionId);
  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  expect(await options.evaluate(() => chrome.runtime.getManifest().options_ui)).toEqual({ page: 'options.html', open_in_tab: true });
  await openPart(options, '가릴 종류');
  const phone = options.getByRole('checkbox', { name: '전화', exact: true });
  await phone.uncheck();
  await openPart(options, '찾기');
  await options.getByRole('textbox', { name: '항상 가릴 말' }).fill('하회프로젝트');

  await page.bringToFront();
  await box(page, 'h-source').fill('하회프로젝트 담당 010-1234-5678');
  await expect(box(page, 'h-masked')).toHaveText('[비공개1] 담당 010-1234-5678');

  // Back to the defaults once confirmed, all but the words, which are the user's own
  await openPart(options, '단축키와 설정 파일');
  await options.getByRole('button', { name: '모든 설정을 기본값으로' }).click();
  await options.getByRole('button', { name: '취소' }).click();
  await openPart(options, '가릴 종류');
  await expect(phone).not.toBeChecked();
  await openPart(options, '단축키와 설정 파일');
  await options.getByRole('button', { name: '모든 설정을 기본값으로' }).click();
  await options.getByRole('button', { name: '되돌리기', exact: true }).click();
  await openPart(options, '가릴 종류');
  await expect(phone).toBeChecked();
  await openPart(options, '찾기');
  await expect(options.getByRole('textbox', { name: '항상 가릴 말' })).toHaveValue('하회프로젝트');
  await expect(box(page, 'h-masked')).toHaveText('[비공개1] 담당 [전화1]');
});

test('follows the dark mode of the browser until one is picked, on every page at once', async ({ context, page, extensionId }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openPanel(page, extensionId);
  const root = page.locator('html');
  const button = page.getByRole('button', { name: '어두운 화면' });
  await expect(root).toHaveAttribute('data-theme', 'light');
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(root).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });

  const options = await context.newPage();
  await options.emulateMedia({ colorScheme: 'light' });
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await page.bringToFront();
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(options.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(root).toHaveAttribute('data-theme', 'dark');

  // The settings say what was chosen. With all of them back to their defaults, the browser decides again.
  await openPart(options, '화면');
  await expect(options.getByRole('combobox', { name: '화면 색' })).toHaveValue('dark');
  await openPart(options, '단축키와 설정 파일');
  await options.getByRole('button', { name: '모든 설정을 기본값으로' }).click();
  await options.getByRole('button', { name: '되돌리기', exact: true }).click();
  await expect(options.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(root).toHaveAttribute('data-theme', 'light');
});

test('moves the settings through a file, with the words always masked only when asked', async ({ page, extensionId }, testInfo) => {
  await openPanel(page, extensionId);
  await openSettings(page, '켜 둘 사이트');
  const claude = page.getByLabel('Claude', { exact: true });
  const notices = page.getByLabel(/알림 보이기/);
  const words = page.locator('#dictionary');
  await claude.uncheck();
  await openPart(page, 'AI 사이트에서');
  await notices.uncheck();
  await openPart(page, '찾기');
  await words.fill('하회프로젝트');
  await openPart(page, '단축키와 설정 파일');

  const exported = async (page: Page) => {
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: '내보내기' }).click();
    expect((await download).suggestedFilename()).toMatch(/^hahoe-settings-\d{4}-\d{2}-\d{2}\.json$/);
    const path = testInfo.outputPath(`settings-${Date.now()}.json`);
    await (await download).saveAs(path);
    return { path, file: JSON.parse(await readFile(path, 'utf8')) as { settings: Record<string, unknown> } };
  };
  const plain = await exported(page);
  expect(plain.file.settings).toMatchObject({ doneNotices: false, autoMask: true, offSites: ['claude'] });
  expect(plain.file.settings).not.toHaveProperty('dictionary');
  await page.getByRole('checkbox', { name: '항상 가릴 말도 넣기' }).check();
  expect((await exported(page)).file.settings).toMatchObject({ dictionary: '하회프로젝트' });

  const importFile = async (path: string) => {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '가져오기' }).click();
    await (await chooser).setFiles(path);
  };
  await page.getByRole('button', { name: '모든 설정을 기본값으로' }).click();
  await page.getByRole('button', { name: '되돌리기', exact: true }).click();
  await expect(claude).toBeChecked();
  await openPart(page, '찾기');
  await words.fill('탈춤');
  await openPart(page, '단축키와 설정 파일');
  await importFile(plain.path);
  await expect(claude).not.toBeChecked();
  await expect(notices).not.toBeChecked();
  // The first of two: the words are also read out to screen readers, a moment later
  await expect(page.getByText(/에서 설정을 가져왔습니다\./).first()).toBeVisible();
  // A file without the words leaves them alone
  await expect(words).toHaveValue('탈춤');

  const other = testInfo.outputPath('notes.json');
  await writeFile(other, '{"hello": "world"}');
  await importFile(other);
  await expect(page.getByText('notes.json은 Hahoe 설정 파일이 아니라서 가져오지 않았습니다.').first()).toBeVisible();
  await expect(claude).not.toBeChecked();
});

test('switches show as tick boxes when the system sets the colors', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  await openSettings(page, 'AI 사이트에서');
  const look = () => page.getByRole('switch', { name: '보내기 전에 직접 친 글 확인하기' }).evaluate((el) => getComputedStyle(el).appearance);
  expect(await look()).toBe('none');
  await page.emulateMedia({ forcedColors: 'active' });
  expect(await look()).toBe('auto');
});

test('cannot send anything outside the extension', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  // connect-src 'self' in the extension's CSP stops the request before it leaves the browser.
  // no-cors, so that without the CSP the request would go out and succeed (CORS alone would not stop it).
  const result = await page.evaluate(async () => {
    const violation = new Promise<string>((resolve) => {
      document.addEventListener('securitypolicyviolation', (e) => resolve(e.effectiveDirective), { once: true });
    });
    const outcome = await fetch('https://example.com/', { mode: 'no-cors' }).then(
      () => 'sent',
      (err: Error) => err.name,
    );
    return { outcome, directive: outcome === 'sent' ? null : await violation };
  });
  expect(result).toEqual({ outcome: 'TypeError', directive: 'connect-src' });
});

test('says what it handles and where it stays on a page opened once on install, not on updates', async () => {
  const { context, install, close } = await launchWithoutExtension({ keepWelcome: true });
  try {
    await install();
    const welcome = await welcomePage(context);
    await expect(welcome.getByRole('heading', { level: 1 })).toHaveText('Hahoe를 설치했습니다');
    await expect(welcome.getByRole('heading', { name: '다루는 글과 두는 곳' })).toBeVisible();
    await expect(welcome.getByText('누구에게도 보내지 않습니다')).toBeVisible();
    await expect(welcome.getByRole('link', { name: '개인정보처리방침' })).toHaveAttribute(
      'href',
      'https://timu-code.github.io/hahoe/privacy.html',
    );
    // The shared tokens and the font reach the page
    expect(await welcome.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).toBe('rgb(252, 252, 253)');
    expect(await welcome.evaluate(() => document.fonts.check('16px "Pretendard Variable"', '가'))).toBe(true);
    await welcome.close();

    // An update (a reload of the unpacked extension) opens nothing
    await install();
    await new Promise((r) => setTimeout(r, 3000));
    expect(context.pages().filter(isWelcome)).toHaveLength(0);
  } finally {
    await close();
  }
});

test('asks the browser to keep no copy of the text in its boxes', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  await expect(page.locator('textarea')).toHaveCount(2);
  await expect(page.locator('textarea:not([autocomplete="off"])')).toHaveCount(0);
});

test('takes made-up values for what the mapping has already, and nothing once the user started over', async ({ page, extensionId }) => {
  // Opening a file takes until the test lets it
  await page.addInitScript(() => {
    const slow = window as unknown as { letGo?: () => void };
    const decrypt = SubtleCrypto.prototype.decrypt;
    SubtleCrypto.prototype.decrypt = async function (...args) {
      await new Promise<void>((go) => (slow.letGo = go));
      return decrypt.apply(this, args);
    };
  });
  const letGo = async () => {
    await page.waitForFunction(() => 'letGo' in window);
    await page.evaluate(() => (window as unknown as { letGo(): void }).letGo());
  };
  const session = new MaskSession(ko);
  session.standIns = true;
  session.tagFor('010-1234-5678', 'PHONE');
  const file = { name: 'mapping.json', mimeType: 'application/json', buffer: Buffer.from(await lockMapping(session.toMapping(), 'correct horse')) };
  await openPanel(page, extensionId);
  await box(page, 'h-source').fill('번호 010-1234-5678');
  await expect(box(page, 'h-masked')).toHaveText(/\[전화1\]/);
  await page.getByRole('button', { name: '복사', exact: true }).first().click();
  await openMapping(page);
  await page.getByLabel('가져올 대응표 파일').setInputFiles(file);
  await page.getByLabel('암호 (8자 이상)').fill('correct horse');
  await page.getByRole('button', { name: '열기' }).click();
  await letGo();
  await expect(page.locator('.lock-actions .note')).toHaveText('가져온 값이 모두 대응표에 있습니다.');
  await box(page, 'h-answer').fill(`${session.entries[0]!.shown}로 연락하세요`);
  await expect(box(page, 'h-restored')).toHaveText('010-1234-5678로 연락하세요');

  await openMapping(page);
  await page.evaluate(() => delete (window as unknown as { letGo?: () => void }).letGo);
  await page.getByLabel('가져올 대응표 파일').setInputFiles(file);
  await page.getByLabel('암호 (8자 이상)').fill('correct horse');
  await page.getByRole('button', { name: '열기' }).click();
  await page.waitForFunction(() => 'letGo' in window);
  await page.getByRole('button', { name: '새로 시작' }).click();
  await page.getByRole('alert').getByRole('button', { name: '지우기' }).click();
  await letGo();
  await page.waitForTimeout(500);
  await openMapping(page);
  await expect(page.locator('.lock')).toHaveCount(0);
  await expect(page.locator('.shelf')).toHaveCount(0);
});

test('saves the mapping to a file locked with a password, and takes it back after starting over', async ({ page, extensionId }, testInfo) => {
  await openPanel(page, extensionId);
  await box(page, 'h-source').fill('번호 010-1234-5678, 메일 minjun.kim@example.com');
  await expect(box(page, 'h-masked')).toHaveText(/\[이메일1\]/);
  await page.getByRole('button', { name: '복사', exact: true }).first().click();
  await openMapping(page);
  await page.getByRole('button', { name: '내보내기' }).click();
  await expect(page.getByLabel('암호 (8자 이상)')).toBeFocused();
  await page.getByLabel('암호 (8자 이상)').fill('correct horse');
  await page.getByLabel('암호 다시 입력').fill('correct horsf');
  await page.getByRole('button', { name: '내려받기' }).click();
  await expect(page.locator('.lock-error')).toHaveText('두 암호가 다릅니다.');
  await page.getByLabel('암호 다시 입력').fill('correct horse');
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: '내려받기' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^Hahoe 대응표 .+\.json$/);
  const path = testInfo.outputPath('mapping.json');
  await download.saveAs(path);
  expect(await readFile(path, 'utf8')).not.toMatch(/010|minjun/);

  await page.getByRole('button', { name: '새로 시작' }).click();
  await page.getByRole('alert').getByRole('button', { name: '지우기' }).click();
  await openMapping(page);
  await expect(page.locator('.shelf')).toHaveCount(0);
  await page.getByLabel('가져올 대응표 파일').setInputFiles(path);
  await page.getByLabel('암호 (8자 이상)').fill('wrong password');
  await page.getByRole('button', { name: '열기' }).click();
  await expect(page.locator('.lock-error')).toHaveText('암호가 맞지 않습니다.');
  await page.getByLabel('암호 (8자 이상)').fill('correct horse');
  await page.getByRole('button', { name: '열기' }).click();
  await expect(page.locator('.lock-actions .note')).toHaveText('대응표에 값 2개를 가져왔습니다.');
  await expect(page.locator('.shelf')).toContainText('minjun.kim@example.com');
  await box(page, 'h-answer').fill('[전화1]로 연락하세요');
  await expect(box(page, 'h-restored')).toHaveText('010-1234-5678로 연락하세요');

  // Where [전화1] holds another number now, it asks before it clears what is here
  // As in another browser, which has neither the values nor the count
  await page.evaluate(() => Promise.all([chrome.storage.session.clear(), chrome.storage.local.clear()]));
  await openPanel(page, extensionId);
  await box(page, 'h-source').fill('번호 010-9999-8888');
  await expect(box(page, 'h-masked')).toHaveText(/\[전화1\]/);
  await page.getByRole('button', { name: '복사', exact: true }).first().click();
  await openMapping(page);
  await page.getByLabel('가져올 대응표 파일').setInputFiles(path);
  await page.getByLabel('암호 (8자 이상)').fill('correct horse');
  await page.getByRole('button', { name: '열기' }).click();
  await expect(page.locator('.lock')).toContainText('서로 다른 곳이 1곳');
  await page.getByRole('button', { name: '지우고 가져오기' }).click();
  await expect(page.locator('.lock-actions .note')).toHaveText('대응표에 값 2개를 가져왔습니다.');
  await expect(page.locator('.shelf')).not.toContainText('010-9999-8888');
  await expect(page.locator('.shelf')).toContainText('010-1234-5678');
});

test('a value left readable in one text is masked again in the next', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  const source = box(page, 'h-source');
  const masked = box(page, 'h-masked');
  await source.fill('대표번호는 010-1234-5678입니다.');
  await masked.getByRole('button').click();
  await expect(masked).toHaveText('대표번호는 010-1234-5678입니다.');
  await page.getByRole('button', { name: '지우기' }).click();
  await source.fill('담당자 번호는 010-1234-5678입니다.');
  await expect(masked).toHaveText('담당자 번호는 [전화1]입니다.');
});

test('makes room for the next text once an answer was copied, and tells when a value of the one before comes back', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  const source = page.getByRole('textbox', { name: '보낼 글' });
  const answer = page.getByRole('textbox', { name: 'AI 답변' });
  const copy = page.getByRole('button', { name: '복사', exact: true });
  const next = page.getByRole('button', { name: '다음 글' });
  // Restored without the masked text ever copied: the mapping is kept all the same
  await source.fill('연락처는 010-1234-5678입니다.');
  await expect(box(page, 'h-masked')).toHaveText('연락처는 [전화1]입니다.');
  await answer.fill('[전화1]로 연락드리겠습니다.');
  await expect(next).toBeHidden();
  await copy.last().click();
  // Another text in its place is not done with
  await source.fill('연락처는 010-1111-2222입니다.');
  await expect(next).toBeHidden();
  await source.fill('연락처는 010-1234-5678입니다.');
  await expect(box(page, 'h-masked')).toHaveText('연락처는 [전화1]입니다.');
  await next.click();
  await expect(source).toBeFocused();
  for (const text of [source, answer]) await expect(text).toHaveValue('');

  await source.fill('연락처는 010-9876-5432입니다.');
  await expect(box(page, 'h-masked')).toHaveText('연락처는 [전화2]입니다.');
  await answer.fill('[전화1]로 연락드리겠습니다.');
  await expect(page.locator('#part-restored .note')).toHaveText('앞에서 보낸 글의 개인정보가 들어 있습니다. 이 답변에 맞는지 확인하세요: 010-1234-5678');
});

test('does not give the number of a placeholder typed in one text to a value of the next', async ({ page, extensionId }) => {
  await openPanel(page, extensionId);
  const source = page.getByRole('textbox', { name: '보낼 글' });
  // The mapping holds a value already, so that only its numbers change
  await source.fill('고객 전화 010-2222-3333');
  await expect(box(page, 'h-masked')).toHaveText('고객 전화 [전화1]');
  await page.getByRole('button', { name: '복사', exact: true }).first().click();
  await source.fill('고객 전화 [전화2]');
  await expect(box(page, 'h-masked')).toHaveText('고객 전화 [전화2]');
  await page.getByRole('textbox', { name: 'AI 답변' }).fill('[전화2]로 연락하세요.');
  await page.getByRole('button', { name: '복사', exact: true }).last().click();
  await page.getByRole('button', { name: '다음 글' }).click();
  await source.fill('고객 전화 010-1234-5678');
  await expect(box(page, 'h-masked')).toHaveText('고객 전화 [전화3]');
});

test('says once after an update that English is read too, and shows it', async ({ page, context, extensionId }) => {
  await cacheEnglishModel(context, extensionId);
  await openPanel(page, extensionId);
  const news = page.getByRole('region', { name: '이제 영어 글도 가립니다' });
  await expect(page.getByRole('button', { name: '예시 넣어 보기' })).toBeVisible();
  await expect(news).toBeHidden();

  const untold = () => context.serviceWorkers()[0]!.evaluate(() => chrome.storage.local.set({ news: true }));
  await untold();
  await page.reload();
  await expect(news).toContainText('18MB');
  // The panel of a second window goes along
  const second = await context.newPage();
  await openPanel(second, extensionId);
  const newsThere = second.getByRole('region', { name: '이제 영어 글도 가립니다' });
  await expect(newsThere).toBeVisible();
  await news.getByRole('button', { name: '닫기' }).click();
  await expect(news).toBeHidden();
  await expect(newsThere).toBeHidden();
  await second.close();
  await expect(box(page, 'h-source')).toBeFocused();
  await page.reload();
  await expect(page.getByRole('button', { name: '예시 넣어 보기' })).toBeVisible();
  await expect(news).toBeHidden();

  await untold();
  await page.reload();
  await news.getByRole('button', { name: '영어 예시 넣어 보기' }).click();
  await expect(page.locator('#part-masked .view')).toContainText('[이름1]');
  await expect(page.locator('#part-masked .view')).toContainText('[주소1]');
  await page.reload();
  await expect(news).toBeHidden();
});
