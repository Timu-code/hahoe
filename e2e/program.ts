import { expect, type Page } from '@playwright/test';

/**
 * A stand-in for the Windows program, for the page in its window (apps/web/src/desktop.ts, program-screen.ts): the tests
 * hand it the text of a clipboard and read what it asks the program to do. No real clipboard, and no shortcut of the system.
 */

type Call = [command: string, args?: { id?: number; text?: string; note?: { kind: string; title: string; detail: string }; mask?: string; restore?: string; on?: boolean; sure?: boolean }];
export interface Fake {
  calls: Call[];
  /** The numbers of the presses whose text was pasted, all of them */
  pasted: (number | undefined)[];
  hear: Record<string, (e: { payload: unknown }) => Promise<void> | void>;
  refuse: Record<string, string>;
  /** Shortcuts another program has */
  taken: string[];
  maximized: boolean;
  startsWithWindows: boolean;
}

/** Opens the page as the window of the program does, once it listens to the shortcuts */
export async function openProgram(page: Page, { firstStart = false } = {}) {
  // Otherwise the guide of the first start lies over the window (apps/web/src/guide.ts)
  if (!firstStart) await page.addInitScript(() => localStorage.setItem('hahoe-guide', 'done'));
  await page.addInitScript(() => {
    const fake: Fake = { calls: [], pasted: [], hear: {}, refuse: {}, taken: [], maximized: false, startsWithWindows: false };
    const invoke = async (command: string, args?: object) => {
      fake.calls.push([command, args]);
      if (fake.refuse[command]) throw fake.refuse[command];
      if (command === 'paste') fake.pasted.push((args as { id?: number }).id);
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
}

/** Presses a shortcut with this text on the clipboard. Returns what the page asked for, without the note that it is working. */
export async function press(page: Page, name: 'mask' | 'restore', text: string, refuse: Record<string, string> = {}, busy = false, html = ''): Promise<Call[]> {
  const calls = await page.evaluate(
    async ([name, text, refuse, busy, html]) => {
      const { fake } = window as unknown as { fake: Fake };
      Object.assign(fake, { calls: [], refuse });
      await fake.hear[name]!({ payload: { id: 7, text, html, busy } });
      return fake.calls;
    },
    [name, text, refuse, busy, html] as const,
  );
  // It says at once that it heard the shortcut
  expect(calls.shift()).toEqual(['heard', { id: 7 }]);
  return calls.filter(([, args]) => args?.note?.kind !== 'busy');
}

export const notice = (kind: string, title: unknown, detail: unknown): [string, unknown] => ['notice', { note: expect.objectContaining({ kind, title, detail }) }];
