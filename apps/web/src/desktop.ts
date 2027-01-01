/**
 * The page's side of the Windows program (apps/desktop). The program sends the text on the clipboard when a
 * shortcut is pressed; the page masks or restores it with the mapping and the settings it already has, and
 * sends it back to be pasted or copied. Nothing here runs in a browser. The window is src/program-screen.ts.
 */
import type { MaskedSpan } from '@hahoe/core';
import { PROGRAM } from '@hahoe/texts';
import { PACK } from '@hahoe/ui/language';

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
  /** The HTML beside it, for an answer */
  html: string;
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
  /** The model for English could not be downloaded, so names and addresses in English may have been missed */
  withoutEnglish: boolean;
  /** The text went out. The next one is masked only after this or undo, so that a mapping taken back holds no other text's. */
  keep(): void;
  /** Takes its values out of the mapping again, when the text went nowhere */
  undo(): void;
  /** Leaves a value as it is, here and in later texts, until the user starts over. Returns how to take that back. */
  leave(value: MaskedSpan): () => void;
  /** Whether the user has not started over since */
  current(): boolean;
}

/** The model is wanted but could not be loaded, so names and addresses would go out as they are. The message is for the user. */
export class NoModel extends Error {}

export interface ShortcutHooks {
  /**
   * Masks a text and puts its values in the mapping. Null if it had to wait for a download until it was not `wanted` any
   * more. Throws when it could not be checked, and then nothing is pasted.
   */
  mask(text: string, wanted?: () => boolean): Promise<Masked | null>;
  restore(text: string, html: string): { text: string; found: number; left: number };
  /** Whether a model has to be downloaded first for this text */
  downloads(text: string): Promise<boolean>;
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
  moved: PROGRAM.moved,
  newer: PROGRAM.newer,
  taken: PROGRAM.taken,
  keys: PROGRAM.keysHeld,
  clipboard: PROGRAM.clipboardBusy,
};

/** The sign of a notice: what goes to the AI, what stays here, and what went wrong */
type Kind = 'mask' | 'restore' | 'info' | 'busy' | 'warn' | 'fail';

/** Says something in the corner of the screen. Never a value. */
export const notify = (kind: Kind, title: string, detail = '') =>
  void tauri().core.invoke('notice', { note: { kind, title, detail, dark: document.documentElement.dataset.theme === 'dark' } });

/** What the program says by itself follows the screens: the menu of its tray and of the installer */
export const speakEnglish = () => void tauri().core.invoke('speak_english');

/** Opens the page again, which clears the mapping. The program refuses it otherwise (reopen in main.rs). */
export const reopen = () => void tauri().core.invoke('reopen');

export const appWindow = () => tauri().window.getCurrentWindow();
export const version = () => tauri().app.getVersion();

/** Opens the menu that updates and removes the program, in a terminal of its own */
export const openInstaller = () => tauri().core.invoke<void>('open_installer');

/** Whether the program starts with Windows. Given a value, sets it first. */
export const startsWithWindows = (on?: boolean) => tauri().core.invoke<boolean>('starts_with_windows', { on });

/** Ends the program, or shows its window to ask the user first */
export const quit = (sure: boolean) => void tauri().core.invoke('quit', { sure });

/** What was masked, by kind: "이름 2, 전화 1". A made-up value does not say its kind. */
function kinds(spans: readonly MaskedSpan[]): string {
  const count = new Map<string, number>();
  for (const { tag, type } of spans) {
    const kind = /^\[(\D+)\d+\]$/.exec(tag)?.[1] ?? PACK.label(type);
    count.set(kind, (count.get(kind) ?? 0) + 1);
  }
  return [...count].map(([kind, n]) => PROGRAM.kind(kind, n)).join(', ');
}

export async function hearShortcuts(hooks: ShortcutHooks): Promise<void> {
  const { core, event } = tauri();
  /** The notice of a download is up. It takes long, so it is said even without the notices, and so is what comes after it. */
  let downloading = false;
  const say = (kind: Kind, title: string, detail = '') => {
    if (['info', 'warn', 'fail'].includes(kind) || downloading || hooks.talks()) notify(kind, title, detail);
    if (kind !== 'busy') downloading = false;
  };
  /** Hands the result back: done, not, or left on the clipboard since no program has read it */
  const give = async (command: 'paste' | 'copy', id: number, text: string, masked = true, missed = '') => {
    try {
      await core.invoke(command, { id, text });
      return 'done';
    } catch (why) {
      if (why === 'unread') {
        say('fail', PROGRAM.notYetPasted, `${masked ? PROGRAM.maskedWaits : PROGRAM.originalWaits} ${missed}`.trim());
        return 'left';
      }
      // A newer press of the shortcut has its own notice
      if (why !== 'replaced') say('fail', command === 'paste' ? PROGRAM.notPasted : PROGRAM.notCopied, WHY[String(why)] ?? PROGRAM.clipboardFailed);
      return 'not';
    }
  };

  // Until the first paste says it, a plain Ctrl+V looks as if it pasted the masked text again
  let plain = PROGRAM.plainPaste;

  /** Tells the program that the page is alive. Without this it says itself that nothing will come (ask_page in main.rs). */
  const heard = (id: number) => void core.invoke('heard', { id });

  /**
   * The newest press, by its number: the text of an older one may come later, when its clipboard was slow. The program takes
   * nothing from an older one any more (paste in main.rs), so that does not hold up the newest.
   */
  let newest = 0;

  await event.listen<Job>('mask', async ({ payload: { id, text, busy } }) => {
    heard(id);
    newest = Math.max(newest, id);
    if (busy) return say('fail', PROGRAM.clipboardUnread, WHY.clipboard);
    if (!text.trim()) return say('fail', PROGRAM.nothingToMask, PROGRAM.copyFirst);
    let working = true;
    const slow = setTimeout(async () => {
      const download = await hooks.downloads(text);
      if (!working) return;
      downloading ||= download;
      if (download) notify('busy', PROGRAM.downloading, PROGRAM.downloadingOnce);
      else say('busy', PROGRAM.finding);
    }, 700);
    let result;
    try {
      result = await hooks.mask(text, () => id === newest);
    } catch (err) {
      console.error(err);
      return say('fail', PROGRAM.notPasted, err instanceof NoModel ? err.message : PROGRAM.notChecked);
    } finally {
      working = false;
      clearTimeout(slow);
    }
    if (!result) return;
    const missed = result.rulesOnly ? PROGRAM.mayHaveMissed : result.withoutEnglish ? PROGRAM.withoutEnglish : '';
    const given = await give('paste', id, result.text, result.spans.length > 0, missed);
    if (given === 'not') return result.undo();
    result.keep();
    if (result.current()) hooks.pasted(result);
    if (given === 'left') return;
    const found = result.spans.length;
    const done = found > 0 ? PROGRAM.pasted(found) : PROGRAM.pastedAsIs;
    if (missed) say('warn', done, missed);
    else if (found > 0) {
      say('mask', done, kinds(result.spans) + plain);
      if (hooks.talks()) plain = '';
    }
    // Said even without the notices: the text went out as it was
    else say('info', done, PROGRAM.checkOnce);
  });

  await event.listen<Job>('restore', async ({ payload: { id, text, html, busy } }) => {
    heard(id);
    newest = Math.max(newest, id);
    if (busy) return say('fail', PROGRAM.clipboardUnread, WHY.clipboard);
    const { text: restored, found, left } = hooks.restore(text, html);
    if (found === 0) {
      return left > 0
        ? say('fail', PROGRAM.notRestored, PROGRAM.unmapped)
        : say('fail', PROGRAM.nothingToRestore, PROGRAM.copyAnswerFirst);
    }
    if ((await give('copy', id, restored)) === 'not') return;
    if (left > 0) say('warn', PROGRAM.restored(found), PROGRAM.leftAsIs(left));
    else say('restore', PROGRAM.restored(found), PROGRAM.pasteAnywhere);
  });

  await event.listen('reset', () => hooks.startOver());
  await event.listen('recent', () => hooks.showLast());
  await event.listen('hidden', () => hooks.hidden());
  await event.listen('quit', () => hooks.quit());
  await event.listen<boolean>('switch', ({ payload }) => hooks.turn(payload));
}
