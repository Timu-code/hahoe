import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { lockMapping, MaskSession } from '@hahoe/core';
import { ko } from '@hahoe/ko';
import { notice, openProgram, press, type Fake } from './program';
import { openSettings, turnTo } from './settings';

// The page's side of the Windows program (apps/web/src/desktop.ts) and its window (program-screen.ts)

test.use({ viewport: { width: 404, height: 661 } });

test.beforeEach(async ({ page }, { project }) => {
  // The program runs on Chromium only, in a window on a computer
  test.skip(project.name !== 'chrome');
  await openProgram(page);
});

test('masks a paste and restores the answer with the same mapping', async ({ page }) => {
  // Right after opening: it waits for the model rather than miss the name
  expect(await press(page, 'mask', '담당자는 강하늘(010-2222-3333)입니다.')).toEqual([
    ['paste', { id: 7, text: '담당자는 [이름1]([전화1])입니다.' }],
    notice('mask', '2곳을 가려 붙여넣었습니다', '이름 1, 전화 1. Ctrl+V로는 원문이 붙습니다.'),
  ]);
  await expect(page.locator('#shelf')).toContainText('강하늘');
  expect(await press(page, 'restore', '[이름1]이 확인했습니다. [전화1]로 연락하세요. [이름9]')).toEqual([
    ['copy', { id: 7, text: '강하늘이 확인했습니다. 010-2222-3333으로 연락하세요. [이름9]' }],
    notice('warn', '2곳을 되돌려 복사했습니다', '1곳은 대응표에 없어 그대로 두었습니다.'),
  ]);
});

test('restores an answer whose placeholders became a link', async ({ page }) => {
  await press(page, 'mask', '담당자는 강하늘(010-2222-3333)입니다.');
  const html = 'Version:0.9\r\nStartHTML:0000000105\r\nSourceURL:https://chatgpt.com/\r\n<html><body>\r\n<!--StartFragment--><p>문의는 <a href="https://chatgpt.com/[%EC%A0%84%ED%99%941]"><span>이름1</span></a>에게</p><!--EndFragment-->\r\n</body>\r\n</html>';
  expect((await press(page, 'restore', '문의는 이름1에게', {}, false, html))[0]).toEqual(['copy', { id: 7, text: '문의는 강하늘(010-2222-3333)에게' }]);
});

test('says why nothing was pasted or copied', async ({ page }) => {
  expect(await press(page, 'mask', ' ')).toEqual([notice('fail', '클립보드에 가릴 글이 없습니다', '글을 먼저 복사하고 다시 눌러 주세요.')]);
  expect(await press(page, 'restore', '안녕하세요')).toEqual([notice('fail', '되돌릴 자리표시자가 없습니다', 'AI 답변을 먼저 복사하고 다시 눌러 주세요.')]);
  // Another program held the clipboard: there may well be a text
  expect(await press(page, 'mask', '', {}, true)).toEqual([notice('fail', '클립보드를 읽지 못했습니다', expect.stringContaining('다른 프로그램'))]);
  const moved = await press(page, 'mask', '010-2222-3333', { paste: 'moved' });
  expect(moved.map(([command]) => command)).toEqual(['paste', 'notice']);
  expect(moved[1]).toEqual(notice('fail', '붙여넣지 않았습니다', expect.stringContaining('입력란이 바뀌었습니다')));
  await expect(page.locator('#shelf li')).toHaveCount(0);
  await expect(page.locator('#recent-start')).toBeVisible();
  // A newer press speaks for itself
  expect(await press(page, 'mask', '010-2222-3333', { paste: 'replaced' })).toHaveLength(1);
  // Something else was copied while it waited: Ctrl+V would paste that, as it is
  expect((await press(page, 'mask', '010-2222-3333', { paste: 'taken' }))[1]).toEqual(notice('fail', '붙여넣지 않았습니다', '그사이 다른 글이 복사되었습니다. 보낼 글을 다시 복사하고 눌러 주세요.'));
  await expect(page.locator('#shelf li')).toHaveCount(0);
  // Nobody has read the clipboard yet: the masked text stays there, so its values stay in the mapping
  expect((await press(page, 'mask', '최민호 대리', { paste: 'unread' }))[1]).toEqual(notice('fail', '아직 붙여넣어지지 않았습니다', expect.stringContaining('Ctrl+V')));
  await expect(page.locator('#shelf li')).toHaveCount(1);
  await expect(page.locator('#recent-text')).toHaveText('[이름1] 대리');
});

test('two pastes at once: the one that fails leaves nothing in the mapping of the other', async ({ page }) => {
  const calls = await page.evaluate(async () => {
    const { fake } = window as unknown as { fake: Fake };
    fake.calls = [];
    fake.refuse = { paste: 'moved' };
    const first = fake.hear.mask!({ payload: { id: 1, text: '강하늘 님께 알려 주세요.' } });
    const second = fake.hear.mask!({ payload: { id: 2, text: '최민호 대리가 검토합니다.' } });
    await first;
    fake.refuse = {};
    await second;
    return fake.calls;
  });
  expect(calls.filter(([what]) => what === 'paste').at(-1)).toEqual(['paste', { id: 2, text: '[이름1] 대리가 검토합니다.' }]);
  await expect(page.locator('#shelf li')).toHaveCount(1);
  await expect(page.locator('#shelf')).toContainText('최민호');
});

test('typing in the page does not cut a paste short', async ({ page }) => {
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');
  await page.click('#tab-manual');
  const text = Array.from({ length: 120 }, (_, i) => `${i}번 문서는 최민호 대리가 검토합니다.`).join(' ');
  const pasting = press(page, 'mask', text);
  for (let i = 0; i < 4; i++) {
    await page.fill('#source', `김지훈 부장 ${i}`);
    await page.waitForTimeout(250);
  }
  const [paste] = await pasting;
  expect(paste![0]).toBe('paste');
  expect(paste![1]!.text).not.toContain('최민호');
});

/** What the page asked of the program since the last look */
const asked = (page: Page) =>
  page.evaluate(() => {
    const { fake } = window as unknown as { fake: Fake };
    return fake.calls.splice(0);
  });

test('shows the last paste over the mapping, and masks a word that was missed', async ({ page }) => {
  await expect(page.locator('#recent-start')).toContainText('CtrlAltV');
  await press(page, 'mask', '강하늘 님께 새벽프로젝트 일정을 알려 주세요.');
  await expect(page.locator('#recent-text')).toHaveText('[이름1] 님께 새벽프로젝트 일정을 알려 주세요.');
  await expect(page.locator('#recent-when')).toHaveText('방금, 1곳 가림');
  await expect(page.locator('#shelf')).toHaveText('강하늘 [이름1]');
  await asked(page);

  // Dragged over in the text, as a user would
  await page.evaluate(() => {
    const text = document.querySelector('#recent-text')!.lastChild!;
    const at = text.textContent!.indexOf('새벽프로젝트');
    getSelection()!.setBaseAndExtent(text, at, text, at + '새벽프로젝트'.length);
  });
  await page.click('#recent-add');
  await expect(page.locator('#recent-text')).toHaveText('[이름1] 님께 [비공개1] 일정을 알려 주세요.');
  await expect(page.locator('#recent-note')).toContainText('Ctrl+V로 붙여넣으세요');
  expect(await asked(page)).toEqual([['copy', { text: '[이름1] 님께 [비공개1] 일정을 알려 주세요.' }]]);
  // It goes on masking the word
  expect((await press(page, 'mask', '새벽프로젝트 보고'))[0]![1]!.text).toBe('[비공개1] 보고');
});

test('keeps the text of the other tab apart from the last paste', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.click('#tab-manual');
  await page.fill('#source', '윤서진 님 번호는 010-2222-3333입니다.');
  await expect(page.locator('#preview')).toHaveText('[이름2] 님 번호는 [전화1]입니다.');
  await page.click('#copy-masked');
  // Through the program, so it stays out of the clipboard history
  expect(await asked(page)).toContainEqual(['copy', { text: '[이름2] 님 번호는 [전화1]입니다.' }]);
  await page.click('#tab-recent');
  await expect(page.locator('#recent-text')).toHaveText('[이름1] 님께 알려 주세요.');
  await expect(page.locator('#shelf li')).toHaveCount(3);
});

test('a copy that fails is not made in another way', async ({ page }) => {
  await page.evaluate(() => {
    const w = window as unknown as { fake: Fake; copied: boolean };
    w.fake.refuse.copy = 'clipboard';
    document.addEventListener('copy', () => (w.copied = true));
  });
  await page.click('#tab-manual');
  await page.fill('#source', '윤서진 님 번호는 010-2222-3333입니다.');
  await page.click('#copy-masked');
  await expect(page.locator('#announce')).toContainText('복사');
  await expect(page.locator('#copy-masked')).not.toHaveText('복사됨');
  expect(await page.evaluate(() => 'copied' in window)).toBe(false);
});

test('starting over while a text is pasted leaves nothing of it', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.evaluate(() => {
    const { fake } = window as unknown as { fake: Fake };
    void fake.hear.mask!({ payload: { id: 8, text: Array.from({ length: 60 }, (_, i) => `${i}번 문서는 최민호 대리가 검토합니다.`).join(' ') } });
    // At once: the question springs up for a moment, and a click of the test waits for it while the paste goes on
    document.querySelector<HTMLElement>('#reset')!.click();
    document.querySelector<HTMLElement>('#reset-yes')!.click();
  });
  await expect.poll(async () => (await page.evaluate(() => (window as unknown as { fake: Fake }).fake.calls)).at(-1)![1]?.note?.title).toBe('붙여넣지 않았습니다');
  await expect(page.locator('#recent-start')).toBeVisible();
  await expect(page.locator('#shelf li')).toHaveCount(0);
});

test('starting over also stops a paste that waits for the one before it', async ({ page }) => {
  const pasted = await page.evaluate(async () => {
    const { fake } = window as unknown as { fake: Fake };
    fake.calls = [];
    const both = ['강하늘 님께 알려 주세요.', '최민호 대리가 검토합니다.'].map((text, id) => fake.hear.mask!({ payload: { id, text } }));
    (document.querySelector('#reset') as HTMLElement).click();
    (document.querySelector('#reset-yes') as HTMLElement).click();
    await Promise.all(both);
    return fake.calls.filter(([what]) => what === 'paste').length;
  });
  expect(pasted).toBe(0);
  await expect(page.locator('#shelf li')).toHaveCount(0);
});

test('starting over forgets the last paste, even one with nothing masked', async ({ page }) => {
  await press(page, 'mask', '오늘 날씨가 좋네요');
  await page.click('#reset');
  await expect(page.locator('#recent-start')).toBeVisible();
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.click('#reset');
  await page.click('#reset-yes');
  await expect(page.locator('#recent-start')).toBeVisible();
  await expect(page.locator('#recent-text')).toHaveText('');
  await expect(page.locator('#shelf li')).toHaveCount(0);
});

test('turns the shortcuts off here or in the tray', async ({ page }) => {
  await asked(page);
  await page.uncheck('#shortcuts-on');
  await expect(page.locator('#switch-state')).toHaveText('꺼짐');
  expect(await asked(page)).toEqual([['set_shortcuts', { mask: 'Ctrl+Alt+V', restore: 'Ctrl+Alt+C', on: false }]]);
  await page.evaluate(() => (window as unknown as { fake: Fake }).fake.hear.switch!({ payload: true }));
  await expect(page.locator('#shortcuts-on')).toBeChecked();
  expect(await asked(page)).toEqual([['set_shortcuts', { mask: 'Ctrl+Alt+V', restore: 'Ctrl+Alt+C', on: true }]]);
});

test('changes a shortcut, and keeps the old one when the new one cannot be used', async ({ page }) => {
  const last = async () => (await asked(page)).at(-1)![1];
  await page.evaluate(() => (window as unknown as { fake: Fake }).fake.taken.push('Ctrl+Shift+K'));
  await openSettings(page, '단축키');
  await page.click('#key-mask');
  // Off meanwhile, so the old one can be pressed without pasting
  expect(await last()).toMatchObject({ on: false });
  await page.keyboard.press('Control+KeyB');
  await expect(page.locator('#key-note')).toContainText('쓸 수 없는 단축키입니다');
  await page.keyboard.press('Control+Alt+KeyC');
  await expect(page.locator('#key-note')).toContainText('다른 단축키와 같습니다');
  await page.keyboard.press('Control+Shift+KeyK');
  await expect(page.locator('#key-note')).toContainText('다른 프로그램이 쓰는');
  expect(await last()).toEqual({ mask: 'Ctrl+Alt+V', restore: 'Ctrl+Alt+C', on: true });

  await page.click('#key-mask');
  await page.keyboard.press('Control+Shift+KeyM');
  await expect(page.locator('#key-note')).toHaveText('바꿨습니다: Ctrl+Shift+M');
  await expect(page.locator('#key-mask')).toHaveText('CtrlShiftM');
  expect(await last()).toEqual({ mask: 'Ctrl+Shift+M', restore: 'Ctrl+Alt+C', on: true });
  // Kept for the next time the program opens
  await page.reload();
  await expect(page.locator('#recent-start')).toContainText('CtrlShiftM');

  // On a German keyboard the letter Y is where Z is here, and Windows goes by the letter
  await openSettings(page, '단축키');
  await page.click('#key-mask');
  await page.locator('#key-mask').dispatchEvent('keydown', { key: 'y', code: 'KeyZ', ctrlKey: true, altKey: true, bubbles: true });
  await expect(page.locator('#key-mask')).toHaveText('CtrlAltY');
  await page.click('#key-mask');
  await page.locator('#key-mask').dispatchEvent('keydown', { key: 'ㅡ', code: 'KeyM', ctrlKey: true, shiftKey: true, bubbles: true });
  await expect(page.locator('#key-mask')).toHaveText('CtrlShiftM');

  // Escape gives up without closing the settings
  await page.click('#key-mask');
  await page.keyboard.press('Escape');
  await expect(page.locator('#key-mask')).toHaveText('CtrlShiftM');
  await expect(page.locator('#settings-sheet')).toBeVisible();
});

test('only says what went wrong once the notices are off', async ({ page }) => {
  await openSettings(page, '단축키');
  await page.uncheck('#notices');
  await page.keyboard.press('Escape');
  expect((await press(page, 'mask', '010-2222-3333')).map(([command]) => command)).toEqual(['paste']);
  expect((await press(page, 'mask', ' ')).map(([command]) => command)).toEqual(['notice']);
});

test('keeps the shortcuts off the next time, and says when only one can be had', async ({ page }) => {
  await page.uncheck('#shortcuts-on');
  await page.reload();
  await expect(page.locator('#switch-state')).toHaveText('꺼짐');
  await expect(page.locator('#shortcuts-on')).not.toBeChecked();
  await page.evaluate(() => (window as unknown as { fake: Fake }).fake.taken.push('Ctrl+Alt+C'));
  await page.check('#shortcuts-on');
  await expect(page.locator('#switch-state')).toHaveText('하나만 켜짐');
  await expect(page.locator('#shortcut-note')).toContainText('Ctrl+Alt+C');
});

test('the header is the title bar, also over an open sheet', async ({ page }) => {
  await asked(page);
  await page.click('#window-smallest');
  await page.click('#window-largest');
  await expect(page.getByRole('button', { name: '이전 크기로' })).toBeVisible();
  await page.click('#open-settings');
  // A sheet takes every press outside it, but not the ones on the window's own buttons
  await page.click('#window-close');
  expect((await asked(page)).map(([what]) => what)).toEqual(['minimize', 'close']);
  await expect(page.locator('#settings-sheet')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.click('#window-largest');
  await expect(page.getByRole('button', { name: '최대화' })).toBeVisible();
});

test('says once that a closed window goes on in the tray', async ({ page }) => {
  const close = () => page.evaluate(() => (window as unknown as { fake: Fake }).fake.hear.hidden!({ payload: null }));
  await asked(page);
  await close();
  expect(await asked(page)).toEqual([notice('info', '창만 닫았습니다', expect.stringContaining('단축키는 계속 듣습니다'))]);
  await close();
  expect(await asked(page)).toEqual([]);
});

test('starts with Windows once asked to, and opens the menu of the installer', async ({ page }) => {
  await page.click('#open-settings');
  await expect(page.locator('#settings-parts > nav')).toContainText('Hahoe 0.7.0');
  await asked(page);
  await turnTo(page, '창');
  await page.check('#start-with-windows');
  await turnTo(page, '업데이트');
  await page.click('#open-installer');
  expect(await asked(page)).toEqual([
    ['starts_with_windows', { on: true }],
    ['open_installer', undefined],
  ]);
});

test('the tray and a notice open what was done last, whichever tab was open', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.click('#tab-manual');
  await page.evaluate(() => (window as unknown as { fake: Fake }).fake.hear.recent!({ payload: null }));
  await expect(page.locator('#recent-text')).toHaveText('[이름1] 님께 알려 주세요.');
});

const calls = (page: Page) => page.evaluate(() => (window as unknown as { fake: Fake }).fake.calls);
const hear = (page: Page, name: string) => page.evaluate((name) => void (window as unknown as { fake: Fake }).fake.hear[name]!({ payload: null }), name);

test('leaves a value that should not have been masked, and masks it again', async ({ page }) => {
  await press(page, 'mask', '담당자는 강하늘(010-2222-3333)입니다. 강하늘 드림');
  const text = page.locator('#recent-text');
  const add = page.locator('#recent-add');
  await text.locator('mark').first().click();
  await expect(add).toHaveText('‘강하늘’ 가리지 않고 다시 복사');
  // Every copy of it is meant, and a second press takes the offer back
  await expect(text.locator('mark[aria-pressed="true"]')).toHaveCount(2);
  await text.locator('mark').first().click();
  await expect(add).toBeHidden();
  await text.locator('mark').first().press('Enter');
  await add.click();
  await expect(text).toHaveText('담당자는 강하늘([전화1])입니다. 강하늘 드림');
  expect((await calls(page)).at(-1)).toEqual(['copy', { text: '담당자는 강하늘([전화1])입니다. 강하늘 드림' }]);
  // The next paste leaves it too
  expect((await press(page, 'mask', '강하늘 010-2222-3333'))[0]).toEqual(['paste', { id: 7, text: '강하늘 [전화1]' }]);
  // Selected as a missed word, it is a name again, not a word of its own
  await text.evaluate((el) => getSelection()!.setBaseAndExtent(el.firstChild!, 0, el.firstChild!, 3));
  await add.click();
  await expect(text).toHaveText('[이름1] [전화1]');
  await expect(page.locator('#dictionary')).toHaveValue('');
});

test('a word taken back is masked even when its kind is off, and a copy that fails changes nothing', async ({ page }) => {
  const text = page.locator('#recent-text');
  const add = page.locator('#recent-add');
  await press(page, 'mask', '010-2222-3333 연락');
  await page.evaluate(() => ((window as unknown as { fake: Fake }).fake.refuse = { copy: 'clipboard' }));
  await text.locator('mark').click();
  await add.click();
  await expect(page.locator('#recent-note')).toContainText('다시 복사하지 못했습니다');
  expect((await press(page, 'mask', '010-2222-3333 연락'))[0]).toEqual(['paste', { id: 7, text: '[전화1] 연락' }]);
  await text.locator('mark').click();
  await add.click();
  await expect(text).toHaveText('010-2222-3333 연락');
  await openSettings(page, '가릴 종류');
  await page.getByLabel('전화', { exact: true }).uncheck();
  await page.keyboard.press('Escape');
  await text.evaluate((el) => getSelection()!.setBaseAndExtent(el.firstChild!, 0, el.firstChild!, 13));
  await add.click();
  await expect(text).toHaveText('[비공개1] 연락');
});

test('leaves the whole of a value that is masked in part', async ({ page }) => {
  await openSettings(page, '바꾸는 방식');
  await page.getByLabel('주소는 시·군·구까지 남기기').check();
  await page.keyboard.press('Escape');
  await press(page, 'mask', '받는 곳: 서울특별시 마포구 월드컵로 12');
  await expect(page.locator('#recent-text')).toHaveText('받는 곳: 서울특별시 마포구 [주소1]');
  await page.locator('#recent-text mark').click();
  await page.locator('#recent-add').click();
  await expect(page.locator('#recent-text')).toHaveText('받는 곳: 서울특별시 마포구 월드컵로 12');
});

test('keeps writing made-up values after the program starts again, and restores them', async ({ page }) => {
  await openSettings(page, '바꾸는 방식');
  await page.getByRole('switch', { name: '가명으로 바꾸기' }).check();
  await page.reload();
  await expect.poll(async () => (await calls(page)).map(([c]) => c)).toContain('set_shortcuts');
  const [paste, said] = await press(page, 'mask', '연락처 010-2222-3333');
  // It says what was masked, which a made-up value does not show
  expect(said).toEqual(notice('mask', '1곳을 가려 붙여넣었습니다', expect.stringContaining('전화 1.')));
  const { text } = paste![1] as { text: string };
  expect(text).toMatch(/^연락처 010-0000-\d{4}$/);
  expect((await press(page, 'restore', text.replaceAll('-', ' ')))[0]).toEqual(['copy', expect.objectContaining({ text: '연락처 010-2222-3333' })]);
});

test('settings that make no sense leave the words masked', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('hahoe-options', '{"types":{"CUSTOM":false,"PHONE":"no"},"partial":7,"words":"새벽프로젝트"}'));
  await page.reload();
  await expect.poll(async () => (await calls(page)).map(([c]) => c)).toContain('set_shortcuts');
  expect((await press(page, 'mask', '새벽프로젝트 010-2222-3333'))[0]).toEqual(['paste', { id: 7, text: '[비공개1] [전화1]' }]);
});

test('ends at once with an empty mapping, and asks while it holds values', async ({ page }) => {
  await hear(page, 'quit');
  expect((await calls(page)).at(-1)).toEqual(['quit', { sure: true }]);
  await press(page, 'mask', '010-2222-3333');
  await hear(page, 'quit');
  // The window comes up to ask
  expect((await calls(page)).at(-1)).toEqual(['quit', { sure: false }]);
  const sheet = page.locator('#quit-sheet');
  await expect(sheet).toContainText('대응표의 값 1개가 지워져');
  await expect(sheet.getByRole('button', { name: '취소' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  // Closing the window is a no as well
  await hear(page, 'quit');
  await hear(page, 'hidden');
  await expect(sheet).toBeHidden();
  await hear(page, 'quit');
  await sheet.getByRole('button', { name: '끝내기' }).click();
  expect((await calls(page)).at(-1)).toEqual(['quit', { sure: true }]);
});

test('says each time that nothing was masked, and once that a plain paste is the original', async ({ page }) => {
  expect((await press(page, 'mask', '010-2222-3333'))[1]).toEqual(notice('mask', '1곳을 가려 붙여넣었습니다', '전화 1. Ctrl+V로는 원문이 붙습니다.'));
  expect((await press(page, 'mask', '010-2222-3333'))[1]).toEqual(notice('mask', '1곳을 가려 붙여넣었습니다', '전화 1'));
  await openSettings(page, '단축키');
  await page.getByLabel('단축키를 쓸 때 알림 보기').uncheck();
  expect(await press(page, 'mask', '010-2222-3333')).toHaveLength(1);
  expect((await press(page, 'mask', '내일 만나요'))[1]).toEqual(notice('info', '가릴 것을 찾지 못해 그대로 붙여넣었습니다', '보내기 전에 한 번 확인해 주세요.'));
});

test('keeps what to mask for the next time, and the words only when asked', async ({ page }) => {
  await openSettings(page, '가릴 종류');
  await page.getByLabel('전화', { exact: true }).uncheck({ timeout: 5000 });
  await turnTo(page, '찾기');
  await page.locator('#dictionary').fill('새벽프로젝트');
  await turnTo(page, '창');
  await page.getByLabel('창을 항상 위에 두기').check();
  await page.reload();
  await expect.poll(async () => (await calls(page)).some(([c, args]) => c === 'on top' && args?.on)).toBe(true);
  expect((await press(page, 'mask', '새벽프로젝트 010-2222-3333'))[0]).toEqual(['paste', { id: 7, text: '새벽프로젝트 010-2222-3333' }]);
  await openSettings(page, '찾기');
  await page.locator('#dictionary').fill('새벽프로젝트');
  await page.getByLabel('항상 가릴 말을 이 PC에 저장').check();
  await page.reload();
  await expect.poll(async () => (await calls(page)).map(([c]) => c)).toContain('set_shortcuts');
  expect((await press(page, 'mask', '새벽프로젝트 010-2222-3333'))[0]).toEqual(['paste', { id: 7, text: '[비공개1] 010-2222-3333' }]);
  await openSettings(page, '찾기');
  await page.getByLabel('항상 가릴 말을 이 PC에 저장').uncheck();
  expect(await page.evaluate(() => localStorage.getItem('hahoe-options'))).not.toContain('새벽프로젝트');
});

test('fits the start screen in the smallest window', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 520 });
  await page.click('#practice');
  await expect(page.locator('#practice-note')).toContainText('Ctrl');
  expect(await page.locator('#recent-start').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
  for (const text of ['원문이 그대로 붙습니다', '가린 값이 여기에 모입니다']) await expect(page.locator('main').getByText(text)).toBeInViewport({ ratio: 1 });
  // Both shortcuts, and the way to take a mapping back
  for (const id of ['#program-keys', '#import-mapping']) await expect(page.locator(id)).toBeInViewport({ ratio: 1 });
});

test('the buttons of the window never cover the settings, whatever the switch says', async ({ page }) => {
  for (const taken of [[], ['Ctrl+Alt+C'], ['Ctrl+Alt+V', 'Ctrl+Alt+C']]) {
    await page.evaluate((taken) => void ((window as unknown as { fake: Fake }).fake.taken = taken), taken);
    await page.uncheck('#shortcuts-on');
    await page.check('#shortcuts-on');
    await expect(page.locator('#switch-state')).toHaveText(['켜짐', '하나만 켜짐', '안 켜짐'][taken.length]!);
    for (const width of [360, 415, 416, 420, 480, 481, 860, 861]) {
      await page.setViewportSize({ width, height: 520 });
      const [settings, bar, name, state] = await Promise.all(['#open-settings', '#window-smallest', '.top .wordmark', '#switch-label'].map(async (id) => (await page.locator(id).boundingBox())!));
      expect(settings!.x + settings!.width, `${width}, ${taken.length} taken`).toBeLessThanOrEqual(bar!.x);
      expect(name!.x + name!.width).toBeLessThanOrEqual(state!.x);
    }
  }
});

test('a word dragged over in the smallest window stays in sight beside the button that masks it', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 520 });
  await press(page, 'mask', '강하늘 님께 배송이 늦어진다고 알리는 메일을 정중하게 써 주세요. 이번 일은 창고 이전 때문이고 다음 주부터는 괜찮습니다. 담당 부서는 새벽프로젝트 입니다.');
  const word = () =>
    page.evaluate(() => {
      const box = document.querySelector('#recent-text')!;
      const text = box.lastChild!;
      const at = text.textContent!.indexOf('새벽프로젝트');
      const range = document.createRange();
      range.setStart(text, at);
      range.setEnd(text, at + '새벽프로젝트'.length);
      const [r, b] = [range.getBoundingClientRect(), box.getBoundingClientRect()];
      return { left: r.left, right: r.right, y: r.top + r.height / 2, shown: r.top >= b.top && r.bottom <= b.bottom };
    });
  await page.locator('#recent-text').evaluate((el) => (el.scrollTop = el.scrollHeight));
  const { left, right, y } = await word();
  await page.mouse.move(left + 1, y);
  await page.mouse.down();
  await page.mouse.move(left + 30, y, { steps: 4 });
  await expect(page.locator('#recent-add')).toBeHidden();
  await page.mouse.move(right, y, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('#recent-add')).toHaveText('‘새벽프로젝트’ 항상 가리고 다시 복사');
  expect((await word()).shown).toBe(true);
});

test('takes a mapping back in the smallest window, with its buttons and values apart', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 520 });
  const session = new MaskSession(ko);
  const values = { NAME: '강하늘', PHONE: '010-2222-3333', EMAIL: 'haneul@example.com' };
  for (const [type, value] of Object.entries(values)) session.tagFor(value, type);
  await page.locator('#import-mapping-file').setInputFiles({ name: '대응표.json', mimeType: 'application/json', buffer: Buffer.from(await lockMapping(session.toMapping(), 'correct horse')) });
  await expect(page.locator('#mapping-lock-yes')).toBeInViewport({ ratio: 1 });
  await page.fill('#mapping-password', 'correct horse');
  await page.click('#mapping-lock-yes');
  await expect(page.locator('#mapping-file-note')).toHaveText('대응표에 값 3개를 가져왔습니다.');
  await expect(page.getByText('강하늘')).toBeInViewport({ ratio: 1 });
  const boxes = await Promise.all(['#h-mapping', '#reset', '#export-mapping', '#import-mapping', '#mapping-file-note'].map(async (id) => (await page.locator(id).boundingBox())!));
  // One line each, and none over another
  for (const box of boxes) expect(box.height).toBeLessThan(40);
  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
  }
});

test('marks the value of the placeholder under the pointer', async ({ page }) => {
  await press(page, 'mask', '강하늘(010-2222-3333)');
  await page.locator('#recent-text mark', { hasText: '[전화1]' }).hover();
  await expect(page.locator('.twin')).toHaveText([/^010-2222-3333/]);
});

test('hands out a made-up text for a first try', async ({ page }) => {
  await page.getByRole('button', { name: '연습용 글 복사' }).click();
  await expect(page.locator('#practice-note')).toContainText('Ctrl + Alt + V');
  const text = (await calls(page)).at(-1)![1]!.text!;
  expect((await press(page, 'mask', text))[0]![1]!.text).toMatch(/안녕하세요, \[이름1\]입니다\..*\[주소1\]입니다\..*\[전화1\]이나 \[이메일1\]으로/s);
});

test('goes on counting after a restart, so an old answer never gets the value of someone else', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.reload();
  expect((await press(page, 'restore', '[이름1]에게 보냈습니다.'))[0]).toEqual(notice('fail', '되돌리지 못했습니다', expect.stringContaining('프로그램을 끝내면')));
  expect((await press(page, 'mask', '최민호 대리'))[0]).toEqual(['paste', { id: 7, text: '[이름2] 대리' }]);
  // Only numbers are kept
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('최민호');
  // Starting over clears the values, and the count goes on
  await page.click('#tab-manual');
  await page.click('#reset');
  await page.click('#reset-yes');
  expect((await press(page, 'mask', '김지훈 부장'))[0]).toEqual(['paste', { id: 7, text: '[이름3] 부장' }]);
});

test('text copied by hand also stays out of the clipboard history', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.click('#tab-manual');
  await page.fill('#answer', '[이름1]이 확인했습니다.');
  await expect(page.locator('#restored')).toContainText('강하늘');
  await asked(page);
  await page.locator('#restored').click({ position: { x: 40, y: 8 } });
  await page.locator('#restored').selectText();
  await page.keyboard.press('Control+C');
  expect(await asked(page)).toEqual([['copy', { text: expect.stringContaining('강하늘') }]]);
  await page.fill('#source', '새벽 프로젝트');
  await page.locator('#source').selectText();
  await page.keyboard.press('Control+X');
  await expect(page.locator('#source')).toHaveValue('');
  expect(await asked(page)).toContainEqual(['copy', { text: '새벽 프로젝트' }]);

  // And a selection in the masked text
  await page.fill('#source', '연락처 010-1234-5678');
  await expect(page.locator('#preview')).toContainText('[전화1]');
  await asked(page);
  await page.locator('#preview').selectText();
  await page.keyboard.press('Control+C');
  expect(await asked(page)).toEqual([['copy', { text: expect.stringContaining('[전화1]') }]]);
});

test('text dragged out of the last paste takes no value along', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  const dragged = await page.locator('#recent-text').evaluate((view) => {
    getSelection()!.selectAllChildren(view);
    const data = new DataTransfer();
    data.setData('text/html', view.innerHTML);
    view.dispatchEvent(new DragEvent('dragstart', { dataTransfer: data, bubbles: true, cancelable: true }));
    return { types: [...data.types], text: data.getData('text/plain') };
  });
  expect(dragged).toEqual({ types: ['text/plain'], text: '[이름1] 님께 알려 주세요.' });
});

test('a cut that ends late deletes nothing in another box', async ({ page }) => {
  await page.click('#tab-manual');
  await page.fill('#source', '새벽 프로젝트');
  await page.fill('#answer', '새벽 프로젝트');
  await page.locator('#source').selectText();
  await page.evaluate(() => {
    document.execCommand('cut');
    // Before the program has answered
    document.querySelector<HTMLTextAreaElement>('#answer')!.select();
  });
  await expect.poll(async () => (await calls(page)).at(-1)).toEqual(['copy', { text: '새벽 프로젝트' }]);
  await page.waitForTimeout(200);
  for (const box of ['#source', '#answer']) await expect(page.locator(box)).toHaveValue('새벽 프로젝트');
});

test('a file still being read when the user starts over does not come back', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.click('#tab-manual');
  await page.evaluate(() => {
    const read = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = async function () {
      await new Promise((done) => Object.assign(window, { letGo: done }));
      return read.call(this);
    };
  });
  await page.setInputFiles('#file-input', { name: 'memo.txt', mimeType: 'text/plain', buffer: Buffer.from('최민호 대리') });
  await page.click('#reset');
  await page.click('#reset-yes');
  await page.evaluate(() => (window as unknown as { letGo(): void }).letGo());
  await page.waitForTimeout(300);
  await expect(page.locator('#source')).toHaveValue('');
});

test('a value left as it is stays masked when its copy was cut short', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.click('#recent-text mark');
  // Another text is pasted while the first is masked again
  await page.evaluate(async () => {
    const { fake } = window as unknown as { fake: Fake };
    const next = fake.hear.mask!({ payload: { id: 8, text: '최민호 대리' } });
    document.getElementById('recent-add')!.click();
    await next;
  });
  await page.waitForTimeout(500);
  expect((await press(page, 'mask', '강하늘 님'))[0]![1]!.text).not.toContain('강하늘');
});

test('pastes nothing while the model cannot be loaded, unless the user turned it off', async ({ page }) => {
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');
  await page.route('**/*.onnx', (route) => route.abort());
  await page.reload();
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'error');
  expect(await press(page, 'mask', '강하늘(010-2222-3333)')).toEqual([notice('fail', '붙여넣지 않았습니다', expect.stringContaining('탐지 모델'))]);
  // The next press tries again
  await page.unroute('**/*.onnx');
  expect((await press(page, 'mask', '강하늘(010-2222-3333)'))[0]).toEqual(['paste', { id: 7, text: '[이름1]([전화1])' }]);
  await openSettings(page, '찾기');
  await page.uncheck('#use-model');
  expect((await press(page, 'mask', '최민호(010-4444-5555)'))[1]).toEqual(notice('warn', '1곳을 가려 붙여넣었습니다', expect.stringContaining('탐지 모델 없이')));
});

test.describe('the first start', () => {
  const guide = (page: Page) => page.locator('#guide');
  test.beforeEach(async ({ page }) => {
    // Each opens a page of its own, on which nothing is stored yet
    await page.close();
  });
  const first = async (context: BrowserContext, stored: Record<string, string> = {}) => {
    const page = await context.newPage();
    // A step that is still coming in counts as wider
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript((stored) => {
      if (sessionStorage.getItem('began')) return;
      sessionStorage.setItem('began', 'yes');
      localStorage.clear();
      for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
    }, stored);
    await openProgram(page, { firstStart: true });
    return page;
  };

  test('goes through three steps once, at every size of the window', async ({ context }) => {
    const page = await first(context);
    for (const [width, height] of [[360, 520], [404, 661], [1100, 760]] as const) {
      await page.setViewportSize({ width, height });
      for (const step of [1, 2, 3]) {
        await page.getByRole('button', { name: `${step}단계` }).click();
        await expect(page.locator(`#guide [data-step="${step}"]`)).toBeVisible();
        expect(await page.locator('.guide-steps').evaluate((el) => el.scrollWidth - el.clientWidth), `${width}, step ${step}`).toBeLessThanOrEqual(0);
        await expect(page.locator('#guide-next')).toBeInViewport({ ratio: 1 });
      }
    }
    await page.getByRole('button', { name: '1단계' }).click();
    await page.click('#guide-next');
    await expect(guide(page).getByText('가려서 붙여넣기')).toBeVisible();
    await expect(guide(page)).toContainText('CtrlAltV');
    await page.click('#guide-next');
    await expect(page.locator('#guide-skip')).toBeHidden();
    await page.click('#guide-next');
    await expect(guide(page)).toBeHidden();
    await expect(page.locator('#recent-start')).toBeVisible();
    await page.reload();
    await expect(page.locator('#recent-start')).toBeVisible();
    await expect(guide(page)).toBeHidden();
  });

  test('shows what the practice text turns into, and steps aside for it', async ({ context }) => {
    const page = await first(context);
    await page.getByRole('button', { name: '3단계' }).click();
    const [before, after] = await Promise.all(['#guide-before', '#guide-after'].map((id) => page.locator(id).textContent()));
    await page.click('#guide-practice');
    await expect(page.locator('#guide-practice-note')).toContainText('Ctrl');
    const text = (await calls(page)).at(-1)![1]!.text!;
    expect(text).toContain(before!);
    expect((await press(page, 'mask', text))[0]![1]!.text).toContain(after!);
    await expect(guide(page)).toBeHidden();
    await expect(page.locator('#recent-last')).toBeVisible();
  });

  test('keeps the look chosen in it, and can be left at once', async ({ context }) => {
    const page = await first(context);
    await expect(page.locator('#guide-choices select')).toHaveCount(2);
    await page.selectOption('#guide-look', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.click('#guide-skip');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(guide(page)).toBeHidden();
  });

  test('comes again when the program ended in it, and never for who has used an earlier version', async ({ context }) => {
    const page = await first(context);
    await expect(guide(page)).toBeVisible();
    await page.reload();
    await expect(guide(page)).toBeVisible();
    await page.close();
    const earlier = await first(context, { 'hahoe-options': '{}' });
    await expect(earlier.locator('#recent-start')).toBeVisible();
    await expect(guide(earlier)).toBeHidden();
  });
});
