/**
 * The page's side of the Windows program (apps/desktop). The program sends the text on the clipboard when a
 * shortcut is pressed; the page masks or restores it with the mapping and the settings it already has, and
 * sends it back to be pasted or copied. Nothing here runs in a browser.
 */

interface Tauri {
  core: { invoke<T>(command: string, args?: object): Promise<T> };
  event: { listen<T>(event: string, hear: (e: { payload: T }) => void): Promise<unknown> };
}

interface Job {
  id: number;
  text: string;
}

export interface ShortcutHooks {
  /** Masks a text and puts its values in the mapping. Throws when it could not be checked, and then nothing is pasted. */
  mask(text: string): Promise<{ text: string; found: number; rulesOnly: boolean }>;
  restore(text: string): { text: string; found: number; left: number };
  /** Asks whether to start over, as the page's own button does */
  startOver(): void;
}

/** Whether this page runs in the window of the Windows program rather than in a browser */
export const desktop = '__TAURI_INTERNALS__' in window;

/** Why the program did not paste or copy (paste and copy in apps/desktop/src-tauri/src/main.rs) */
const WHY: Record<string, string> = {
  moved: '창이 바뀌어 붙여넣지 않았습니다. 붙여넣을 곳에서 다시 눌러 주세요.',
  keys: '붙여넣지 못했습니다. 단축키에서 손을 떼고 다시 눌러 주세요.',
  clipboard: '다른 프로그램이 클립보드를 쓰고 있습니다. 잠시 뒤 다시 눌러 주세요.',
};

export async function hearShortcuts(hooks: ShortcutHooks): Promise<void> {
  const { core, event } = (window as unknown as { __TAURI__: Tauri }).__TAURI__;
  const say = (text: string, warn = false) => void core.invoke('notice', { text, warn });
  const sayTaken = (taken: string[]) => {
    if (taken.length > 0) say(`다른 프로그램이 쓰는 단축키라 켜지 못했습니다: ${taken.join(', ')}`, true);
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
    const done = result.found > 0 ? `${result.found}곳을 가려 붙여넣었습니다.` : '가릴 것을 찾지 못해 그대로 붙여넣었습니다.';
    say(result.rulesOnly ? `${done} 규칙으로만 찾아서 이름과 주소는 놓쳤을 수 있습니다.` : done, result.rulesOnly);
  });

  await event.listen<Job>('restore', async ({ payload: { id, text } }) => {
    const { text: restored, found, left } = hooks.restore(text);
    if (found === 0) return say(left > 0 ? '대응표에 없는 자리표시자라 되돌리지 못했습니다.' : '클립보드에 되돌릴 자리표시자가 없습니다.', true);
    if (!(await give('copy', id, restored))) return;
    say(left > 0 ? `${found}곳을 되돌려 복사했습니다. ${left}곳은 대응표에 없어 그대로입니다.` : `${found}곳을 되돌려 복사했습니다.`, left > 0);
  });

  await event.listen('reset', () => hooks.startOver());
  await event.listen<string[]>('taken', ({ payload }) => sayTaken(payload));
  sayTaken(await core.invoke<string[]>('ready'));
}
