import { expect, test, type Page } from '@playwright/test';

/**
 * The page's side of the Windows program (apps/web/src/desktop.ts), with a stand-in for the program: the
 * tests hand it the text of a clipboard and read what it asks the program to do. No real clipboard or key.
 */

type Call = [command: string, args?: { id?: number; text?: string; warn?: boolean }];
interface Fake {
  calls: Call[];
  hear: Record<string, (e: { payload: unknown }) => Promise<void> | void>;
  refuse: Record<string, string>;
}

test.beforeEach(async ({ page }, { project }) => {
  // The program runs on Chromium only, in a window on a computer
  test.skip(project.name !== 'chrome');
  await page.addInitScript(() => {
    const fake: Fake = { calls: [], hear: {}, refuse: {} };
    const invoke = async (command: string, args?: object) => {
      fake.calls.push([command, args]);
      if (fake.refuse[command]) throw fake.refuse[command];
      return command === 'ready' ? [] : undefined;
    };
    const listen = async (name: string, hear: Fake['hear'][string]) => void (fake.hear[name] = hear);
    Object.assign(window, { fake, __TAURI_INTERNALS__: {}, __TAURI__: { core: { invoke }, event: { listen } } });
  });
  await page.goto('/');
  // The program turns the shortcuts on when the page says it listens
  await expect.poll(() => page.evaluate(() => (window as unknown as { fake: Fake }).fake.calls.map(([c]) => c))).toContain('ready');
});

/** Presses a shortcut with this text on the clipboard. Returns what the page asked for, without the note that it is working. */
async function press(page: Page, name: 'mask' | 'restore', text: string, refuse: Record<string, string> = {}): Promise<Call[]> {
  const calls = await page.evaluate(
    async ([name, text, refuse]) => {
      const { fake } = window as unknown as { fake: Fake };
      Object.assign(fake, { calls: [], refuse });
      await fake.hear[name]!({ payload: { id: 7, text } });
      return fake.calls;
    },
    [name, text, refuse] as const,
  );
  return calls.filter(([, args]) => args?.text !== '개인정보를 찾는 중입니다.');
}

test('masks a paste and restores the answer with the same mapping', async ({ page }) => {
  // Right after opening: it waits for the model rather than miss the name
  expect(await press(page, 'mask', '담당자는 강하늘(010-2222-3333)입니다.')).toEqual([
    ['paste', { id: 7, text: '담당자는 [이름1]([전화1])입니다.' }],
    ['notice', { text: '2곳을 가려 붙여넣었습니다.', warn: false }],
  ]);
  await expect(page.locator('#shelf')).toContainText('강하늘');
  expect(await press(page, 'restore', '[이름1]이 확인했습니다. [전화1]로 연락하세요. [이름9]')).toEqual([
    ['copy', { id: 7, text: '강하늘이 확인했습니다. 010-2222-3333으로 연락하세요. [이름9]' }],
    ['notice', { text: '2곳을 되돌려 복사했습니다. 1곳은 대응표에 없어 그대로입니다.', warn: true }],
  ]);
});

test('says why nothing was pasted or copied', async ({ page }) => {
  expect(await press(page, 'mask', ' ')).toEqual([['notice', { text: '클립보드에 가릴 글이 없습니다.', warn: true }]]);
  expect(await press(page, 'restore', '안녕하세요')).toEqual([['notice', { text: '클립보드에 되돌릴 자리표시자가 없습니다.', warn: true }]]);
  const moved = await press(page, 'mask', '010-2222-3333', { paste: 'moved' });
  expect(moved.map(([command]) => command)).toEqual(['paste', 'notice']);
  expect(moved[1]![1]).toMatchObject({ warn: true, text: expect.stringContaining('창이 바뀌어') });
  // A newer press speaks for itself
  expect(await press(page, 'mask', '010-2222-3333', { paste: 'replaced' })).toHaveLength(1);
});

test('typing in the page does not cut a paste short', async ({ page }) => {
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'ready');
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
