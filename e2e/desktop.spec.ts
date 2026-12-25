import { expect, test, type Page } from '@playwright/test';
import { lockMapping, MaskSession } from '@hahoe/core';
import { ko } from '@hahoe/ko';

/**
 * The page's side of the desktop program (apps/web/src/desktop.ts) and its window (program-screen.ts), with a
 * stand-in for the program: the tests hand it the text of a clipboard and read what it asks the program to do.
 * No real clipboard, and no shortcut of the system.
 */

type Call = [command: string, args?: { id?: number; text?: string; note?: { kind: string; title: string; detail: string }; mask?: string; restore?: string; on?: boolean; sure?: boolean }];
interface Fake {
  calls: Call[];
  hear: Record<string, (e: { payload: unknown }) => Promise<void> | void>;
  refuse: Record<string, string>;
  /** Shortcuts another program has */
  taken: string[];
  maximized: boolean;
  startsWithWindows: boolean;
}

const AGENTS = {
  Windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  macOS: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)',
  Linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)',
};

// The words are those of Windows, unless a test asks for another system
test.use({ viewport: { width: 404, height: 661 }, userAgent: AGENTS.Windows });

test.beforeEach(async ({ page }, { project }) => {
  // The program is a window on a computer, drawn by Chromium on Windows and by WebKit on macOS and Linux
  test.skip(!['chrome', 'webkit'].includes(project.name));
  await page.addInitScript(() => {
    const fake: Fake = { calls: [], hear: {}, refuse: {}, taken: [], maximized: false, startsWithWindows: false };
    const invoke = async (command: string, args?: object) => {
      fake.calls.push([command, args]);
      if (fake.refuse[command]) throw fake.refuse[command];
      if (command === 'starts_with_windows') return (fake.startsWithWindows = (args as { on?: boolean }).on ?? fake.startsWithWindows);
      const { mask, restore, on } = (args ?? {}) as { mask: string; restore: string; on: boolean };
      return command === 'set_shortcuts' ? [mask, restore].filter((key) => on && fake.taken.includes(key)) : undefined;
    };
    const listen = async (name: string, hear: Fake['hear'][string]) => void (fake.hear[name] = hear);
    const did = (what: string) => async () => void fake.calls.push([what]);
    const appWindow = {
      minimize: did('minimize'),
      close: did('close'),
      setAlwaysOnTop: async (on: boolean) => void fake.calls.push(['on top', { on }]),
      isMaximized: async () => fake.maximized,
      toggleMaximize: async () => {
        fake.maximized = !fake.maximized;
        dispatchEvent(new Event('resize'));
      },
    };
    Object.assign(window, { fake, __TAURI_INTERNALS__: {}, __TAURI__: { core: { invoke }, event: { listen }, window: { getCurrentWindow: () => appWindow }, app: { getVersion: async () => '0.7.0' } } });
  });
  await page.goto('/');
  // The program turns the shortcuts on when the page says it listens
  await expect.poll(() => page.evaluate(() => (window as unknown as { fake: Fake }).fake.calls.map(([c]) => c))).toContain('set_shortcuts');
});

/** Presses a shortcut with this text on the clipboard. Returns what the page asked for, without the note that it is working. */
async function press(page: Page, name: 'mask' | 'restore', text: string, refuse: Record<string, string> = {}, busy = false): Promise<Call[]> {
  const calls = await page.evaluate(
    async ([name, text, refuse, busy]) => {
      const { fake } = window as unknown as { fake: Fake };
      Object.assign(fake, { calls: [], refuse });
      await fake.hear[name]!({ payload: { id: 7, text, busy } });
      return fake.calls;
    },
    [name, text, refuse, busy] as const,
  );
  // It says at once that it heard the shortcut
  expect(calls.shift()).toEqual(['heard', { id: 7 }]);
  return calls.filter(([, args]) => args?.note?.kind !== 'busy');
}

const notice = (kind: string, title: string, detail: unknown): [string, unknown] => ['notice', { note: expect.objectContaining({ kind, title, detail }) }];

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
  await page.click('#show-masked');
  // The button is off for a moment while the text is searched again with the model
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');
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
  await page.click('#show-masked');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');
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
  await page.click('#open-settings');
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

  // Escape gives up without closing the settings
  await page.click('#open-settings');
  await page.click('#key-mask');
  await page.keyboard.press('Escape');
  await expect(page.locator('#key-mask')).toHaveText('CtrlShiftM');
  await expect(page.locator('#settings-sheet')).toBeVisible();
});

test('only says what went wrong once the notices are off', async ({ page }) => {
  await page.click('#open-settings');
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
  await expect(page.locator('#program-version')).toHaveText('Hahoe 0.7.0');
  await asked(page);
  await page.check('#start-with-windows');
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
  await page.locator('#open-settings').click();
  await page.getByLabel('전화', { exact: true }).uncheck();
  await page.keyboard.press('Escape');
  await text.evaluate((el) => getSelection()!.setBaseAndExtent(el.firstChild!, 0, el.firstChild!, 13));
  await add.click();
  await expect(text).toHaveText('[비공개1] 연락');
});

test('leaves the whole of a value that is masked in part', async ({ page }) => {
  await page.locator('#open-settings').click();
  await page.getByLabel('주소는 시·군·구까지 남기기').check();
  await page.keyboard.press('Escape');
  await press(page, 'mask', '받는 곳: 서울특별시 마포구 월드컵로 12');
  await expect(page.locator('#recent-text')).toHaveText('받는 곳: 서울특별시 마포구 [주소1]');
  await page.locator('#recent-text mark').click();
  await page.locator('#recent-add').click();
  await expect(page.locator('#recent-text')).toHaveText('받는 곳: 서울특별시 마포구 월드컵로 12');
});

test('keeps writing made-up values after the program starts again, and restores them', async ({ page }) => {
  await page.locator('#open-settings').click();
  await page.getByRole('group', { name: '가명으로 바꾸기' }).getByRole('checkbox').check();
  await page.reload();
  await expect.poll(async () => (await calls(page)).map(([c]) => c)).toContain('set_shortcuts');
  const [paste] = await press(page, 'mask', '연락처 010-2222-3333');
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
  await page.locator('#open-settings').click();
  await page.getByLabel('단축키를 쓸 때 알림 보기').uncheck();
  expect(await press(page, 'mask', '010-2222-3333')).toHaveLength(1);
  expect((await press(page, 'mask', '내일 만나요'))[1]).toEqual(notice('info', '가릴 것을 찾지 못해 그대로 붙여넣었습니다', '보내기 전에 한 번 확인해 주세요.'));
});

test('keeps what to mask for the next time, and the words only when asked', async ({ page }) => {
  await page.locator('#open-settings').click();
  await page.getByLabel('전화', { exact: true }).uncheck({ timeout: 5000 });
  await page.locator('#dictionary').fill('새벽프로젝트');
  await page.getByLabel('창을 항상 위에 두기').check();
  await page.reload();
  await expect.poll(async () => (await calls(page)).some(([c, args]) => c === 'on top' && args?.on)).toBe(true);
  expect((await press(page, 'mask', '새벽프로젝트 010-2222-3333'))[0]).toEqual(['paste', { id: 7, text: '새벽프로젝트 010-2222-3333' }]);
  await page.locator('#open-settings').click();
  await page.locator('#dictionary').fill('새벽프로젝트');
  await page.getByLabel('항상 가릴 말을 이 PC에 저장').check();
  await page.reload();
  await expect.poll(async () => (await calls(page)).map(([c]) => c)).toContain('set_shortcuts');
  expect((await press(page, 'mask', '새벽프로젝트 010-2222-3333'))[0]).toEqual(['paste', { id: 7, text: '[비공개1] 010-2222-3333' }]);
  await page.locator('#open-settings').click();
  await page.getByLabel('항상 가릴 말을 이 PC에 저장').uncheck();
  expect(await page.evaluate(() => localStorage.getItem('hahoe-options'))).not.toContain('새벽프로젝트');
});

// The names of the keys are longer on a Mac, and its smallest window is wider (main.rs)
for (const [system, width] of [['Windows', 360], ['macOS', 400], ['Linux', 360]] as const) {
  test.describe(system, () => {
    test.use({ userAgent: AGENTS[system] });

    test('fits the start screen in the smallest window, with the rest a press away', async ({ page }) => {
      const notes = page.locator('#good-to-know');
      await page.setViewportSize({ width, height: 520 });
      await expect(notes).not.toHaveAttribute('open');
      await page.click('#practice');
      await expect(page.locator('#practice-note')).toContainText('복사했습니다');
      expect(await page.locator('#recent-start').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
      // Never folded away: what would send the plain text
      await expect(page.getByText('원문이 그대로 붙습니다')).toBeInViewport({ ratio: 1 });
      // WebKit cuts off less than a pixel
      await expect(notes.locator('summary')).toBeInViewport({ ratio: 0.95 });
      await notes.locator('summary').click();
      await expect(notes).toHaveAttribute('open');
      await page.setViewportSize({ width: 420, height: 700 });
      await expect(notes).toHaveAttribute('open');
      await page.setViewportSize({ width, height: 520 });
      await expect(notes).not.toHaveAttribute('open');
    });
  });
}

test('shows the keys that the user has given the shortcuts on GNOME', async ({ page }) => {
  // Each key is drawn as a cap of its own
  const caps = (which: string) => page.locator(`#recent-start [data-keys="${which}"]`);
  const given = (keys: object) => page.evaluate((keys) => (window as unknown as { fake: Fake }).fake.hear.keys!({ payload: keys }), keys);
  const state = page.locator('#switch-state');
  await expect(caps('mask')).toHaveText('CtrlAltV');
  await given({ mask: 'Super+B', restore: 'Ctrl+Alt+C' });
  await expect(caps('mask')).toHaveText('SuperB');
  await expect(caps('restore')).toHaveText('CtrlAltC');
  await expect(state).toHaveText('켜짐');
  await page.click('#practice');
  await expect(page.locator('#practice-note')).toContainText('Super\u00a0+\u00a0B');
  // One of them has none: what was asked for is shown with the reason
  await given({ restore: 'Ctrl+Alt+C' });
  await expect(state).toHaveText('하나만 켜짐');
  await expect(caps('mask')).toHaveText('CtrlAltV');
  await expect(page.locator('#shortcut-note')).toContainText('Ctrl+Alt+V');
  await given({});
  await expect(state).toHaveText('안 켜짐');
  // Changed while they are on, it takes the place of what was shown
  await given({ mask: 'Super+B', restore: 'Ctrl+Alt+C' });
  await expect(state).toHaveText('켜짐');
  await expect(page.locator('#shortcut-note')).toBeHidden();
});

test('the buttons of the window never cover the settings, whatever the switch says', async ({ page }) => {
  for (const taken of [[], ['Ctrl+Alt+C'], ['Ctrl+Alt+V', 'Ctrl+Alt+C']]) {
    await page.evaluate((taken) => void ((window as unknown as { fake: Fake }).fake.taken = taken), taken);
    await page.uncheck('#shortcuts-on');
    await page.check('#shortcuts-on');
    await expect(page.locator('#switch-state')).toHaveText(['켜짐', '하나만 켜짐', '안 켜짐'][taken.length]!);
    for (const width of [360, 415, 416, 420, 480, 481, 860, 861]) {
      await page.setViewportSize({ width, height: 520 });
      const [settings, bar, name, state] = await Promise.all(['#open-settings', '#window-smallest', '.wordmark', '#switch-label'].map(async (id) => (await page.locator(id).boundingBox())!));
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
  expect((await press(page, 'mask', text))[0]![1]!.text).toMatch(/^\[이름1\] 고객님\(\[전화1\]\).*\[주소1\].*\[이메일1\]/);
});

test('goes on counting after a restart, so an old answer never gets the value of someone else', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.reload();
  expect((await press(page, 'restore', '[이름1]에게 보냈습니다.'))[0]).toEqual(notice('fail', '되돌리지 못했습니다', expect.stringContaining('프로그램을 끝내면')));
  expect((await press(page, 'mask', '최민호 대리'))[0]).toEqual(['paste', { id: 7, text: '[이름2] 대리' }]);
  // Only numbers are kept
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('최민호');
  // Starting over is a new count
  await page.click('#tab-manual');
  await page.click('#reset');
  await page.click('#reset-yes');
  expect((await press(page, 'mask', '김지훈 부장'))[0]).toEqual(['paste', { id: 7, text: '[이름1] 부장' }]);
});

test('text copied by hand also stays out of the clipboard history', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.click('#tab-manual');
  await page.fill('#answer', '[이름1]이 확인했습니다.');
  await page.click('#show-restored');
  await expect(page.locator('#restored')).toContainText('강하늘');
  await asked(page);
  await page.locator('#restored').selectText();
  await page.keyboard.press('ControlOrMeta+C');
  expect(await asked(page)).toEqual([['copy', { text: expect.stringContaining('강하늘') }]]);
  await page.fill('#source', '새벽 프로젝트');
  await page.locator('#source').selectText();
  await page.keyboard.press('ControlOrMeta+X');
  await expect(page.locator('#source')).toHaveValue('');
  expect(await asked(page)).toContainEqual(['copy', { text: '새벽 프로젝트' }]);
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
  await page.click('#open-settings');
  await page.uncheck('#use-model');
  expect((await press(page, 'mask', '최민호(010-4444-5555)'))[1]).toEqual(notice('warn', '1곳을 가려 붙여넣었습니다', expect.stringContaining('탐지 모델 없이')));
});

test('nothing in the window scrolls sideways', async ({ page }) => {
  // Looked at in every frame for a while: what moves in must not make a scrollbar flash either
  const sideways = () =>
    page.evaluate(async () => {
      const found = new Set<string>();
      for (const end = performance.now() + 700; performance.now() < end; await new Promise(requestAnimationFrame))
        for (const el of document.querySelectorAll<HTMLElement>('body *'))
          if (el.scrollWidth > el.clientWidth && el.checkVisibility() && /auto|scroll/.test(getComputedStyle(el).overflowX)) found.add(el.id || el.className);
      return [...found];
    });
  expect(await sideways()).toEqual([]);
  await press(page, 'mask', '담당자는 강하늘(010-2222-3333)이고, 받는 곳은 서울특별시 마포구 독막로 999 하늘아파트 101동 1203호입니다.');
  await expect(page.locator('#shelf')).toContainText('강하늘');
  await page.hover('#shelf .tile');
  expect(await sideways()).toEqual([]);
  await page.click('#open-settings');
  expect(await sideways()).toEqual([]);
  await page.keyboard.press('Escape');
  await page.click('#tab-manual');
  expect(await sideways()).toEqual([]);
});

for (const [name, notThere] of [
  ['macOS', /Ctrl|Alt|PC|윈도우|작업 표시줄|PowerShell|메모장|Excel|트레이/],
  ['Linux', /윈도우|작업 표시줄|PowerShell|메모장|Excel|메뉴 막대|⌘/],
] as const) {
  test.describe(name, () => {
    test.use({ userAgent: AGENTS[name] });

    test('names things as they are called there', async ({ page }) => {
      const shown: string[] = [];
      /** What can be read now, on the screen and in the notices since the last look */
      const look = async () => {
        shown.push(await page.evaluate(() => document.body.innerText + [...document.querySelectorAll('[title]')].map((el) => `\n${(el as HTMLElement).title}`).join('')));
        for (const [, args] of await asked(page)) if (args?.note) shown.push(args.note.title, args.note.detail);
      };
      await page.locator('#good-to-know').evaluate((el: HTMLDetailsElement) => (el.open = true));
      await page.click('#practice');
      await expect(page.locator('#practice-note')).toContainText(name === 'macOS' ? 'Control + Option + V' : 'Ctrl + Alt + V');
      await look();
      for (const paste of ['unread', 'not allowed', 'moved']) {
        for (const text of ['010-2222-3333', '안녕하세요']) await press(page, 'mask', text, { paste });
        await look();
      }
      await press(page, 'mask', '010-2222-3333');
      await page.evaluate(() => (window as unknown as { fake: Fake }).fake.hear.hidden!({ payload: null }));
      await look();
      await page.click('#open-settings');
      await page.click('#key-mask');
      await look();
      await page.keyboard.press('Control+K');
      await look();
      await page.keyboard.press('Control+Alt+K');
      await expect(page.locator('#key-note')).toContainText('바꿨습니다');
      await look();
      await page.click('#open-info');
      await look();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await page.click('#tab-manual');
      await look();

      const all = shown.join('\n');
      expect(all.split('\n').filter((line) => notThere.test(line))).toEqual([]);
      for (const said of name === 'macOS' ? ['⌘V', '손쉬운 사용', '메뉴 막대', '이 Mac', '로그인할 때'] : ['Ctrl+V', '트레이', '로그인할 때']) expect(all.replaceAll('\u00a0', ' ')).toContain(said);
    });

    test('has the window buttons of the system', async ({ page }) => {
      const mac = name === 'macOS';
      const wordmark = () => page.locator('.wordmark').evaluate((el) => el.getBoundingClientRect().left);
      await expect(page.locator('#window-close')).toBeVisible({ visible: !mac });
      expect(await wordmark()).toBe(mac ? 88 : 16);
      // The window can still be moved by its top while a sheet is open
      await page.click('#open-settings');
      const bar = await page.locator('dialog[open] #window-bar').boundingBox();
      expect([bar!.width, bar!.height]).toEqual([404, 48]);
    });
  });
}
