/**
 * The page's side of the Windows program (apps/desktop). The program sends the text on the clipboard when a
 * shortcut is pressed; the page masks or restores it with the mapping and the settings it already has, and
 * sends it back to be pasted or copied. Nothing here runs in a browser. The window is src/program-screen.ts.
 */
import type { MaskedSpan } from '@hahoe/core';

interface Tauri {
  core: { invoke<T>(command: string, args?: object): Promise<T> };
  event: { listen<T>(event: string, hear: (e: { payload: T }) => void): Promise<unknown> };
}

interface Job {
  id: number;
  text: string;
}

/** A text masked for the shortcut */
export interface Masked {
  source: string;
  text: string;
  /** Where the values were in source, and what stands for each */
  spans: MaskedSpan[];
  /** The model was off or had failed, so most names and addresses were missed */
  rulesOnly: boolean;
}

export interface ShortcutHooks {
  /** Masks a text and puts its values in the mapping. Throws when it could not be checked, and then nothing is pasted. */
  mask(text: string): Promise<Masked>;
  restore(text: string): { text: string; found: number; left: number };
  /** A masked text went into another program */
  pasted(masked: Masked): void;
  /** Whether to say what was done. What went wrong is always said. */
  talks(): boolean;
  /** Asks whether to start over, as the page's own button does */
  startOver(): void;
  /** The tray's menu turned the shortcuts on or off */
  turn(on: boolean): void;
}

export interface Shortcuts {
  mask: string;
  restore: string;
}

/** Whether this page runs in the window of the Windows program rather than in a browser */
export const desktop = '__TAURI_INTERNALS__' in window;

const tauri = () => (window as unknown as { __TAURI__: Tauri }).__TAURI__;

/** Sets the shortcuts ("Ctrl+Alt+V") and whether they work. Returns the ones another program already has. */
export function setShortcuts(keys: Shortcuts, on: boolean): Promise<string[]> {
  // One after the other: the program answers side by side, and the last one asked for must win
  const set = asked.then(() => tauri().core.invoke<string[]>('set_shortcuts', { ...keys, on }));
  asked = set.catch(() => undefined);
  return set;
}
let asked: Promise<unknown> = Promise.resolve();

/** Copies through the program, so the text stays out of the clipboard history of Windows */
export const copyText = (text: string) => tauri().core.invoke<void>('copy', { text });

/** Why the program did not paste or copy (paste and copy in apps/desktop/src-tauri/src/main.rs) */
const WHY: Record<string, string> = {
  moved: '창이 바뀌어 붙여넣지 않았습니다. 붙여넣을 곳에서 다시 눌러 주세요.',
  keys: '붙여넣지 못했습니다. 단축키에서 손을 떼고 다시 눌러 주세요.',
  clipboard: '다른 프로그램이 클립보드를 쓰고 있습니다. 잠시 뒤 다시 눌러 주세요.',
};

/** Says something in the corner of the screen */
export const notify = (text: string, warn = false) => void tauri().core.invoke('notice', { text, warn });

export async function hearShortcuts(hooks: ShortcutHooks): Promise<void> {
  const { core, event } = tauri();
  const say = (text: string, warn = false) => {
    if (warn || hooks.talks()) notify(text, warn);
  };
  /** Hands the result back. True once it has been pasted or copied. */
  const give = async (command: 'paste' | 'copy', id: number, text: string) => {
    try {
      await core.invoke(command, { id, text });
      return true;
    } catch (why) {
      // A newer press of the shortcut has its own notice
      if (why !== 'replaced') say(WHY[String(why)] ?? '클립보드를 쓰지 못했습니다.', true);
      return false;
    }
  };

  await event.listen<Job>('mask', async ({ payload: { id, text } }) => {
    if (!text.trim()) return say('클립보드에 가릴 글이 없습니다.', true);
    const slow = setTimeout(() => say('개인정보를 찾는 중입니다.'), 700);
    let result;
    try {
      result = await hooks.mask(text);
    } catch (err) {
      console.error(err);
      return say('개인정보를 확인하지 못해 붙여넣지 않았습니다.', true);
    } finally {
      clearTimeout(slow);
    }
    if (!(await give('paste', id, result.text))) return;
    hooks.pasted(result);
    const found = result.spans.length;
    const done = found > 0 ? `${found}곳을 가려 붙여넣었습니다.` : '가릴 것을 찾지 못해 그대로 붙여넣었습니다.';
    say(result.rulesOnly ? `${done} 규칙으로만 찾아서 이름과 주소는 놓쳤을 수 있습니다.` : done, result.rulesOnly);
  });

  await event.listen<Job>('restore', async ({ payload: { id, text } }) => {
    const { text: restored, found, left } = hooks.restore(text);
    if (found === 0) return say(left > 0 ? '대응표에 없는 자리표시자라 되돌리지 못했습니다.' : '클립보드에 되돌릴 자리표시자가 없습니다.', true);
    if (!(await give('copy', id, restored))) return;
    say(left > 0 ? `${found}곳을 되돌려 복사했습니다. ${left}곳은 대응표에 없어 그대로입니다.` : `${found}곳을 되돌려 복사했습니다.`, left > 0);
  });

  await event.listen('reset', () => hooks.startOver());
  await event.listen<boolean>('switch', ({ payload }) => hooks.turn(payload));
}
