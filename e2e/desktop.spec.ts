import { expect, test, type Page } from '@playwright/test';

/**
 * The page's side of the Windows program (apps/web/src/desktop.ts) and its window (program-screen.ts), with a
 * stand-in for the program: the tests hand it the text of a clipboard and read what it asks the program to do.
 * No real clipboard, and no shortcut of the system.
 */

type Call = [command: string, args?: { id?: number; text?: string; note?: { kind: string; title: string; detail: string }; mask?: string; restore?: string; on?: boolean }];
interface Fake {
  calls: Call[];
  hear: Record<string, (e: { payload: unknown }) => Promise<void> | void>;
  refuse: Record<string, string>;
  /** Shortcuts another program has */
  taken: string[];
  maximized: boolean;
  startsWithWindows: boolean;
}

test.use({ viewport: { width: 404, height: 661 } });

test.beforeEach(async ({ page }, { project }) => {
  // The program runs on Chromium only, in a window on a computer
  test.skip(project.name !== 'chrome');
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
  return calls.filter(([, args]) => args?.note?.kind !== 'busy');
}

const notice = (kind: string, title: string, detail: unknown): [string, unknown] => ['notice', { note: expect.objectContaining({ kind, title, detail }) }];

test('masks a paste and restores the answer with the same mapping', async ({ page }) => {
  // Right after opening: it waits for the model rather than miss the name
  expect(await press(page, 'mask', '담당자는 강하늘(010-2222-3333)입니다.')).toEqual([
    ['paste', { id: 7, text: '담당자는 [이름1]([전화1])입니다.' }],
    notice('mask', '2곳을 가려 붙여넣었습니다', '이름 1, 전화 1'),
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
  await expect(page.locator('#recent-note')).toContainText('다시 붙여넣으세요');
  expect(await asked(page)).toEqual([['copy', { text: '[이름1] 님께 [비공개1] 일정을 알려 주세요.' }]]);
  // It goes on masking the word
  expect((await press(page, 'mask', '새벽프로젝트 보고'))[0]![1]!.text).toBe('[비공개1] 보고');
});

test('keeps the text of the other tab apart from the last paste', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.click('#tab-manual');
  await page.fill('#source', '윤서진 님 번호는 010-2222-3333입니다.');
  await page.click('#show-masked');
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
  });
  await page.click('#reset');
  await page.click('#reset-yes');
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

test('starts with Windows once asked to, and hands out the command of the installer', async ({ page }) => {
  await page.click('#open-settings');
  await expect(page.locator('#program-version')).toHaveText('Hahoe 0.7.0');
  await asked(page);
  await page.check('#start-with-windows');
  await page.click('#copy-install');
  await expect(page.locator('#copy-install')).toHaveText('복사됨');
  expect(await asked(page)).toEqual([
    ['starts_with_windows', { on: true }],
    ['copy', { text: 'irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex' }],
  ]);
});

test('the tray and a notice open what was done last, whichever tab was open', async ({ page }) => {
  await press(page, 'mask', '강하늘 님께 알려 주세요.');
  await page.click('#tab-manual');
  await page.evaluate(() => (window as unknown as { fake: Fake }).fake.hear.recent!({ payload: null }));
  await expect(page.locator('#recent-text')).toHaveText('[이름1] 님께 알려 주세요.');
});
