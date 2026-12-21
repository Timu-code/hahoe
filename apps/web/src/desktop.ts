/**
 * The page's side of the Windows program (apps/desktop). The program sends the text on the clipboard when a
 * shortcut is pressed; the page masks or restores it with the mapping and the settings it already has, and
 * sends it back to be pasted or copied. Nothing here runs in a browser. The window is src/program-screen.ts.
 */
import type { MaskedSpan } from '@hahoe/core';

interface Tauri {
  core: { invoke<T>(command: string, args?: object): Promise<T> };
  event: { listen<T>(event: string, hear: (e: { payload: T }) => void): Promise<unknown> };
  window: { getCurrentWindow(): AppWindow };
  app: { getVersion(): Promise<string> };
}

/** The window of the program, which has no title bar of its own */
interface AppWindow {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  isMaximized(): Promise<boolean>;
  close(): Promise<void>;
  setAlwaysOnTop(on: boolean): Promise<void>;
}

interface Job {
  id: number;
  text: string;
  /** Another program held the clipboard, so it could not be read */
  busy: boolean;
}

/** A text masked for the shortcut */
export interface Masked {
  source: string;
  text: string;
  /** Where the values were in source, and what stands for each */
  spans: MaskedSpan[];
  /** The model was off or had failed, so most names and addresses were missed */
  rulesOnly: boolean;
  /** The text went out. The next one is masked only after this or undo, so that a mapping taken back holds no other text's. */
  keep(): void;
  /** Takes its values out of the mapping again, when the text went nowhere */
  undo(): void;
  /** Leaves a value as it is, here and in later texts, until the user starts over. Returns how to take that back. */
  leave(value: MaskedSpan): () => void;
  /** Whether the user has not started over since */
  current(): boolean;
}

/** The model is wanted but could not be loaded, so names and addresses would go out as they are */
export class NoModel extends Error {}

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
  /** The tray or a notice asked for what was done last */
  showLast(): void;
  /** The tray asked to end the program. The page answers with quit. */
  quit(): void;
  /** The window was closed, and the program goes on in the tray */
  hidden(): void;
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
  moved: '창이나 입력란이 바뀌었습니다. 붙여넣을 곳을 누르고 다시 해 보세요.',
  newer: '그사이 다른 글이 복사되어 그대로 두었습니다. 답변을 다시 복사하고 눌러 주세요.',
  keys: '키가 눌린 채로 있습니다. 단축키에서 손을 떼고 다시 해 보세요.',
  clipboard: '다른 프로그램이 클립보드를 쓰고 있습니다. 잠시 뒤 다시 해 보세요.',
};

/** The colour and the sign of a notice: what goes to the AI, what stays here, and what went wrong */
type Kind = 'mask' | 'restore' | 'info' | 'busy' | 'warn' | 'fail';

/** Says something in the corner of the screen. Never a value. */
export const notify = (kind: Kind, title: string, detail = '') =>
  void tauri().core.invoke('notice', { note: { kind, title, detail, dark: document.documentElement.dataset.theme === 'dark' } });

export const appWindow = () => tauri().window.getCurrentWindow();
export const version = () => tauri().app.getVersion();

/** Opens the menu that updates and removes the program, in a terminal of its own */
export const openInstaller = () => tauri().core.invoke<void>('open_installer');

/** Whether the program starts with Windows. Given a value, sets it first. */
export const startsWithWindows = (on?: boolean) => tauri().core.invoke<boolean>('starts_with_windows', { on });

/** Ends the program, or shows its window to ask the user first */
export const quit = (sure: boolean) => void tauri().core.invoke('quit', { sure });

/** What was masked, by kind: "이름 2, 전화 1". A value masked in part has no kind to read, and shows itself in part. */
function kinds(spans: readonly MaskedSpan[]): string {
  const count = new Map<string, number>();
  for (const { tag } of spans) {
    const kind = /^\[(\D+)\d+\]$/.exec(tag)?.[1] ?? '일부만 가림';
    count.set(kind, (count.get(kind) ?? 0) + 1);
  }
  return [...count].map(([kind, n]) => `${kind} ${n}`).join(', ');
}

export async function hearShortcuts(hooks: ShortcutHooks): Promise<void> {
  const { core, event } = tauri();
  const say = (kind: Kind, title: string, detail = '') => {
    if (kind === 'warn' || kind === 'fail' || hooks.talks()) notify(kind, title, detail);
  };
  /** Hands the result back: done, not, or left on the clipboard since no program has read it */
  const give = async (command: 'paste' | 'copy', id: number, text: string, masked = true) => {
    try {
      await core.invoke(command, { id, text });
      return 'done';
    } catch (why) {
      if (why === 'unread') {
        say('fail', '아직 붙여넣어지지 않았습니다', `${masked ? '가린 글은' : '가릴 것을 찾지 못한 원문이'} 클립보드에 있습니다. 입력란을 누르고 Ctrl+V로 붙여넣어 보세요.`);
        return 'left';
      }
      // A newer press of the shortcut has its own notice
      if (why !== 'replaced') say('fail', command === 'paste' ? '붙여넣지 않았습니다' : '복사하지 못했습니다', WHY[String(why)] ?? '클립보드를 쓰지 못했습니다.');
      return 'not';
    }
  };

  // Until the first paste says it, a plain Ctrl+V looks as if it pasted the masked text again
  let plain = '. Ctrl+V로는 원문이 붙습니다.';

  /** Tells the program that the page is alive. Without this it says itself that nothing will come (ask_page in main.rs). */
  const heard = (id: number) => void core.invoke('heard', { id });

  await event.listen<Job>('mask', async ({ payload: { id, text, busy } }) => {
    heard(id);
    if (busy) return say('fail', '클립보드를 읽지 못했습니다', WHY.clipboard);
    if (!text.trim()) return say('fail', '클립보드에 가릴 글이 없습니다', '글을 먼저 복사하고 다시 눌러 주세요.');
    const slow = setTimeout(() => say('busy', '개인정보를 찾는 중입니다'), 700);
    let result;
    try {
      result = await hooks.mask(text);
    } catch (err) {
      console.error(err);
      return say(
        'fail',
        '붙여넣지 않았습니다',
        err instanceof NoModel
          ? '탐지 모델을 열지 못해 이름과 주소를 찾을 수 없습니다. 다시 눌러도 같으면 Hahoe를 끝냈다가 켜 보세요.'
          : '개인정보를 확인하지 못했습니다. 다시 눌러 보세요.',
      );
    } finally {
      clearTimeout(slow);
    }
    const given = await give('paste', id, result.text, result.spans.length > 0);
    if (given === 'not') return result.undo();
    result.keep();
    if (result.current()) hooks.pasted(result);
    if (given === 'left') return;
    const found = result.spans.length;
    const done = found > 0 ? `${found}곳을 가려 붙여넣었습니다` : '가릴 것을 찾지 못해 그대로 붙여넣었습니다';
    if (result.rulesOnly) say('warn', done, '탐지 모델 없이 찾아서 이름과 주소는 놓쳤을 수 있습니다.');
    else if (found > 0) {
      say('mask', done, kinds(result.spans) + plain);
      if (hooks.talks()) plain = '';
    }
    // Said even without the notices: the text went out as it was
    else notify('info', done, '보내기 전에 한 번 확인해 주세요.');
  });

  await event.listen<Job>('restore', async ({ payload: { id, text, busy } }) => {
    heard(id);
    if (busy) return say('fail', '클립보드를 읽지 못했습니다', WHY.clipboard);
    const { text: restored, found, left } = hooks.restore(text);
    if (found === 0) {
      return left > 0
        ? say('fail', '되돌리지 못했습니다', '대응표에 없는 자리표시자입니다. 새로 시작하거나 프로그램을 끝내면 그 전 값은 되돌릴 수 없습니다.')
        : say('fail', '되돌릴 자리표시자가 없습니다', 'AI 답변을 먼저 복사하고 다시 눌러 주세요.');
    }
    if ((await give('copy', id, restored)) === 'not') return;
    if (left > 0) say('warn', `${found}곳을 되돌려 복사했습니다`, `${left}곳은 대응표에 없어 그대로 두었습니다.`);
    else say('restore', `${found}곳을 되돌려 복사했습니다`, '원하는 곳에 붙여넣으세요.');
  });

  await event.listen('reset', () => hooks.startOver());
  await event.listen('recent', () => hooks.showLast());
  await event.listen('hidden', () => hooks.hidden());
  await event.listen('quit', () => hooks.quit());
  await event.listen<boolean>('switch', ({ payload }) => hooks.turn(payload));
}
