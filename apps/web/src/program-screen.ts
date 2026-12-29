/**
 * The window of the Windows program. It shows what the last shortcut pasted, over the mapping, so a value that
 * was missed is seen before the text is sent. Masking by hand is on a second tab: the page's own panels.
 * Like the phone app (src/app-screen.ts), it moves the page's shared parts into its places once, at start.
 */
import type { MaskedSpan } from '@hahoe/core';
import { PROGRAM, SHARED } from '@hahoe/texts';
import { placeholderParts } from '@hahoe/ui/marks';
import { calm, hop, SPRING } from '@hahoe/ui/motion';
import { onlyTextLeaves } from '@hahoe/ui/only-text';
import { setUpSheet, useAppWording } from './app-screen';
import { appWindow, copyText, hearShortcuts, NoModel, notify, openInstaller, quit, setShortcuts, startsWithWindows, version, type Masked, type ShortcutHooks, type Shortcuts } from './desktop';

export interface ProgramScreen {
  /** The tab with the last paste is in front, where the mapping only shows what was sent */
  recent(): boolean;
  /** A pasted text is on screen */
  holds(): boolean;
  /** Forgets the last paste */
  clear(): void;
}

interface Hooks extends Pick<ShortcutHooks, 'mask' | 'restore' | 'downloads' | 'startOver'> {
  /** Whether a selected piece of a text can be added to what is always masked: nothing found it yet */
  missed(word: string, masked: Masked): boolean;
  /** Masks a word from now on */
  always(word: string): void;
  /** How many values the mapping holds */
  values(): number;
  /** The other tab came to the front */
  turned(): void;
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Kept on this device: the shortcuts the user chose, and whether to say what was done. Never a value. */
const KEYS_KEY = 'hahoe-shortcuts';
const QUIET_KEY = 'hahoe-quiet';
const OFF_KEY = 'hahoe-off';
const CLOSED_KEY = 'hahoe-closed';
const TOP_KEY = 'hahoe-on-top';
const DEFAULT_KEYS: Shortcuts = { mask: 'Ctrl+Alt+V', restore: 'Ctrl+Alt+C' };
/** Two of the three with a letter, a digit or a function key. One alone, such as Ctrl+C, belongs to every program. */
const VALID = /^(?:Ctrl\+Alt\+(?:Shift\+)?|Ctrl\+Shift\+|Alt\+Shift\+)(?:[A-Z]|\d|F\d{1,2})$/;

function savedKeys(): Shortcuts {
  try {
    const { mask, restore } = JSON.parse(localStorage.getItem(KEYS_KEY) ?? '{}') as Partial<Shortcuts>;
    if (VALID.test(mask ?? '') && VALID.test(restore ?? '') && mask !== restore) return { mask: mask!, restore: restore! };
  } catch {
    // Broken or blocked storage: the defaults
  }
  return { ...DEFAULT_KEYS };
}

function store(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked; the choice then lasts until the program ends
  }
}

/** The keys pressed, as the program takes them, or null while only Ctrl, Alt or Shift is down */
function pressed(e: KeyboardEvent): string | null {
  // Windows goes by the letter, which stands on another key on a German or French keyboard. Where a key gives none, as in
  // Hangul or with Alt Gr, its place says which it is.
  const key = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : /^(?:Key([A-Z])|Digit(\d)|(F\d{1,2}))$/.exec(e.code)?.slice(1).find(Boolean);
  if (!key) return null;
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

/** The header is the title bar, with buttons for the window at its end */
function setUpTitleBar() {
  const bar = byId('window-bar');
  const largest = byId<HTMLButtonElement>('window-largest');
  byId('window-smallest').addEventListener('click', () => void appWindow().minimize());
  largest.addEventListener('click', () => void appWindow().toggleMaximize());
  byId('window-close').addEventListener('click', () => void appWindow().close());
  const sync = async () => {
    const full = await appWindow().isMaximized();
    document.documentElement.toggleAttribute('data-maximized', full);
    largest.title = full ? PROGRAM.smaller : PROGRAM.larger;
    largest.setAttribute('aria-label', largest.title);
  };
  addEventListener('resize', () => void sync());
  void sync();
  // Nothing outside an open sheet takes a press, so the bar goes into it
  for (const sheet of document.querySelectorAll('dialog')) {
    new MutationObserver(() => (sheet.open ? sheet : (document.querySelector('dialog[open]') ?? document.body)).append(bar)).observe(sheet, { attributeFilter: ['open'] });
  }
}

function keycaps(shortcut: string): HTMLElement[] {
  return shortcut.split('+').map((key) => Object.assign(document.createElement('kbd'), { textContent: key }));
}

export function setUpProgramScreen(hooks: Hooks): ProgramScreen {
  document.documentElement.dataset.desktop = '';
  useAppWording(true);

  // The wordmark names the window, as the first heading did on the page
  const wordmark = document.querySelector('.wordmark')!;
  wordmark.setAttribute('role', 'heading');
  wordmark.setAttribute('aria-level', '1');

  // The settings open from the top, and hold the notes
  const openSettings = byId<HTMLButtonElement>('open-settings');
  openSettings.className = 'icon-button';
  openSettings.title = SHARED.settings;
  openSettings.setAttribute('aria-label', SHARED.settings);
  openSettings.replaceChildren(byId('settings-icon'));
  document.querySelector('.top-actions')!.append(openSettings);
  const infoSheet = byId<HTMLDialogElement>('info-sheet');
  const intro = document.querySelector<HTMLElement>('.intro')!;
  intro.querySelector('h1')!.setAttribute('aria-level', '3');
  const footer = document.querySelector('footer')!;
  infoSheet.append(intro, footer);
  setUpSheet(infoSheet, byId('open-info'));
  // The program opens links in the browser, which has none of its files
  for (const link of footer.querySelectorAll('a')) {
    if (link.host === location.host) link.href = new URL(link.getAttribute('href')!, 'https://timu-code.github.io/hahoe/').href;
  }

  setUpTitleBar();

  // What the page has over its window goes to where it is used here
  byId('panel-mask').querySelector('.actions')!.append(byId('example'), byId('open-file'));
  // In one column, what was found stands between the text and the answer
  byId('panel-restore').before(document.querySelector('section.mapping')!);
  document.querySelector('.mapping-head')!.append(byId('reset'), byId('bring-back'));
  document.querySelector('.state')!.prepend(document.querySelector('.status-wrap')!);
  for (const id of ['copy-masked', 'copy-restored']) byId(id).textContent = byId(id).getAttribute('aria-label');

  // The two tabs
  const tabs = { recent: byId<HTMLButtonElement>('tab-recent'), manual: byId<HTMLButtonElement>('tab-manual') };
  type Tab = keyof typeof tabs;
  let tab: Tab = 'recent';
  function show(next: Tab) {
    const [from, to] = [tabs[tab], tabs[next]].map((t) => t.getBoundingClientRect()) as [DOMRect, DOMRect];
    tab = next;
    document.documentElement.dataset.desktop = tab;
    for (const t of ['recent', 'manual'] as const) tabs[t].setAttribute('aria-pressed', String(t === tab));
    if (from.x === to.x || calm()) return;
    const frames = [{ transform: `translateX(${from.x - to.x}px)`, width: `${from.width}px` }, { transform: 'none', width: `${to.width}px` }];
    tabs[tab].animate(frames, { duration: 450, easing: SPRING, pseudoElement: '::before' });
    // What the tab holds comes from its side
    document.querySelector('.tool')!.animate([{ transform: `translateX(${Math.sign(to.x - from.x) * 40}px)`, opacity: 0 }, { transform: 'none' }], { duration: 450, easing: SPRING });
  }
  for (const t of ['recent', 'manual'] as const) {
    tabs[t].addEventListener('click', () => {
      show(t);
      hooks.turned();
    });
  }
  show('recent');

  // The shortcuts: on or off here and in the tray, and changed in the settings
  let keys = savedKeys();
  const on = byId<HTMLInputElement>('shortcuts-on');
  try {
    on.checked = localStorage.getItem(OFF_KEY) !== 'yes';
  } catch {
    // Storage can be blocked; the shortcuts are then on
  }
  const note = byId('shortcut-note');
  function drawKeys() {
    for (const el of document.querySelectorAll<HTMLElement>('[data-keys]')) el.replaceChildren(...keycaps(keys[el.dataset.keys as keyof Shortcuts]));
  }
  const takenNote = (taken: string[]) => PROGRAM.keysTaken(taken.join(', '));
  let listening = false;
  let masks = false;
  /** Hands the shortcuts to the program. Returns the ones that could not be had. */
  async function apply(): Promise<string[]> {
    drawKeys();
    store(OFF_KEY, on.checked ? null : 'yes');
    const taken = await setShortcuts(keys, on.checked);
    listening = on.checked && taken.length < 2;
    masks = on.checked && !taken.includes(keys.mask);
    byId('switch-state').textContent = !on.checked ? PROGRAM.off : [PROGRAM.on, PROGRAM.oneOn, PROGRAM.noneOn][taken.length]!;
    note.hidden = taken.length === 0;
    note.textContent = taken.length ? `${takenNote(taken)}. ${PROGRAM.changeInSettings}` : '';
    return taken;
  }
  on.addEventListener('change', () => void apply());

  const keyNote = byId('key-note');
  const CHANGE = keyNote.textContent!;
  /** What the first shortcut takes away while Hahoe runs: found out only in Excel otherwise */
  const keyHint = () => (keys.mask === DEFAULT_KEYS.mask ? `${CHANGE} ${PROGRAM.sameAsExcel}` : CHANGE);
  keyNote.textContent = keyHint();
  for (const which of ['mask', 'restore'] as const) {
    const button = byId<HTMLButtonElement>(`key-${which}`);
    const stop = () => {
      if (button.dataset.waiting === undefined) return;
      delete button.dataset.waiting;
      void apply();
    };
    button.addEventListener('click', () => {
      button.dataset.waiting = '';
      button.textContent = PROGRAM.pressKeys;
      keyNote.textContent = PROGRAM.pressKeysHint;
      // Off meanwhile, so pressing one of them does not paste
      void setShortcuts(keys, false);
    });
    button.addEventListener('blur', () => {
      if (button.dataset.waiting !== undefined) keyNote.textContent = keyHint();
      stop();
    });
    button.addEventListener('keydown', async (e) => {
      if (button.dataset.waiting === undefined || e.key === 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        keyNote.textContent = keyHint();
        return stop();
      }
      const next = pressed(e);
      if (!next) return;
      const other = which === 'mask' ? 'restore' : 'mask';
      if (!VALID.test(next)) keyNote.textContent = PROGRAM.badKeys(next);
      else if (next === keys[other]) keyNote.textContent = PROGRAM.sameKeys;
      else {
        const before = keys;
        keys = { ...keys, [which]: next };
        delete button.dataset.waiting;
        // Tried even while the shortcuts are off, so one that cannot be had is never kept
        if ((await setShortcuts(keys, true)).includes(next)) {
          keys = before;
          keyNote.textContent = takenNote([next]);
        } else {
          store(KEYS_KEY, JSON.stringify(keys));
          keyNote.textContent = PROGRAM.keysChanged(next);
        }
        await apply();
      }
    });
  }

  const talk = byId<HTMLInputElement>('notices');
  try {
    talk.checked = localStorage.getItem(QUIET_KEY) !== 'yes';
  } catch {
    // Storage can be blocked; the notices then show
  }
  talk.addEventListener('change', () => store(QUIET_KEY, talk.checked ? null : 'yes'));

  const top = byId<HTMLInputElement>('on-top');
  try {
    top.checked = localStorage.getItem(TOP_KEY) === 'yes';
  } catch {
    // Storage can be blocked; the window then stays among the others
  }
  if (top.checked) void appWindow().setAlwaysOnTop(true);
  top.addEventListener('change', () => {
    store(TOP_KEY, top.checked ? 'yes' : null);
    void appWindow().setAlwaysOnTop(top.checked);
  });

  // Ending the program clears the mapping, so it asks while there is one
  const quitSheet = byId<HTMLDialogElement>('quit-sheet');
  /** The first start (guide.ts). Whoever uses a shortcut meanwhile sees what came of it. */
  const guide = byId<HTMLDialogElement>('guide');
  byId('quit-yes').addEventListener('click', () => quit(true));
  byId('quit-no').addEventListener('click', () => quitSheet.close());

  const start = byId<HTMLInputElement>('start-with-windows');
  const startHint = byId('start-hint');
  const START_HINT = startHint.textContent!;
  // The installer and the Task Manager change it too
  const readStart = () => void startsWithWindows().then((is) => (start.checked = is));
  readStart();
  addEventListener('focus', readStart);
  start.addEventListener('change', async () => {
    try {
      start.checked = await startsWithWindows(start.checked);
      startHint.textContent = START_HINT;
    } catch (err) {
      console.error(err);
      start.checked = !start.checked;
      startHint.textContent = PROGRAM.startFailed;
    }
  });
  void version().then((v) => (byId('program-version').textContent = `Hahoe ${v}`));
  byId('open-installer').addEventListener('click', async () => {
    try {
      await openInstaller();
    } catch (err) {
      console.error(err);
      byId('install-note').textContent = PROGRAM.terminalFailed;
    }
  });

  // Copied by hand, a restored answer or a value would be listed in the clipboard history of Windows
  for (const type of ['copy', 'cut'] as const) {
    document.addEventListener(type, (e) => {
      const box = document.activeElement;
      const typed = box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement;
      const [from, to] = typed ? [box.selectionStart ?? 0, box.selectionEnd ?? 0] : [0, 0];
      const text = typed ? box.value.slice(from, to) : (getSelection()?.toString() ?? '');
      // What is selected goes only if it still is: the user may be in another box by then
      const same = () => typed && document.activeElement === box && box.selectionStart === from && box.selectionEnd === to && box.value.slice(from, to) === text;
      // The masked text has its own way (main.ts)
      if (e.defaultPrevented || !text) return;
      e.preventDefault();
      void copyText(text).then(
        // Only once it is on the clipboard, and so that Ctrl+Z brings it back
        () => type === 'cut' && same() && document.execCommand('delete'),
        () => notify('fail', PROGRAM.notCopied, PROGRAM.clipboardBusy),
      );
    });
  }

  // The last paste, in memory only
  let last: (Masked & { at: number }) | null = null;
  let picked = '';
  /** The masked value pressed in it */
  let pressedValue: MaskedSpan | null = null;
  const recentText = byId('recent-text');
  const recentNote = byId('recent-note');
  const add = byId<HTMLButtonElement>('recent-add');
  const RECENT_HINT = recentNote.textContent!;
  /** What may still be in a text because a model did not read it */
  const missedIn = ({ rulesOnly, withoutEnglish }: Masked) => (rulesOnly ? SHARED.failedNote : withoutEnglish ? PROGRAM.withoutEnglish : '');

  function drawWhen() {
    if (!last) return;
    const minutes = Math.floor((Date.now() - last.at) / 60_000);
    const when = minutes < 1 ? PROGRAM.now : minutes < 60 ? PROGRAM.minutesAgo(minutes) : PROGRAM.hoursAgo(Math.floor(minutes / 60));
    byId('recent-when').textContent = `${when}, ${last.spans.length ? PROGRAM.maskedCount(last.spans.length) : PROGRAM.maskedNone}`;
  }
  setInterval(drawWhen, 20_000);

  function sayRecent(message: string, warn = false) {
    recentNote.textContent = message;
    recentNote.dataset.warn = String(warn);
  }

  /** Offers to mask a word that was missed, or to leave a value that should not have been masked */
  function pick(word: string, masked: MaskedSpan | null = null) {
    picked = word;
    pressedValue = masked;
    add.hidden = !word;
    add.textContent = word ? (masked ? PROGRAM.recopyWithout(word) : PROGRAM.recopyWith(word)) : '';
    for (const m of recentText.querySelectorAll('mark')) m.setAttribute('aria-pressed', String(masked !== null && m.title === word));
    if (!word) return;
    add.scrollIntoView({ block: 'nearest' });
    // The button took its room from the text, in a small window from the very line of the word
    const box = recentText.getBoundingClientRect();
    const at = (recentText.querySelector('mark[aria-pressed="true"]') ?? getSelection()?.getRangeAt(0))?.getBoundingClientRect();
    if (at && at.bottom > box.bottom) recentText.scrollTop += Math.min(at.bottom - box.bottom, at.top - box.top) + 8;
  }

  function draw() {
    byId('recent-start').hidden = last !== null;
    byId('recent-last').hidden = last === null;
    recentText.replaceChildren();
    pick('');
    if (!last) return;
    let pos = 0;
    for (const s of last.spans) {
      const value = last.source.slice(s.start, s.end);
      const m = Object.assign(document.createElement('mark'), { className: 'on', title: value, tabIndex: 0 });
      m.append(...placeholderParts(s.tag));
      m.dataset.twin = value;
      m.setAttribute('role', 'button');
      m.setAttribute('aria-label', `${value}, ${s.tag}`);
      m.addEventListener('click', () => {
        // The end of a drag over it is a selection, not a press
        if (getSelection()?.isCollapsed === false) return;
        if (pressedValue === s) pick('');
        else pick(value, s);
      });
      m.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        m.click();
      });
      recentText.append(last.source.slice(pos, s.start), m);
      pos = s.end;
    }
    recentText.append(last.source.slice(pos));
    recentText.scrollTop = 0;
    const missed = missedIn(last);
    sayRecent(missed || RECENT_HINT, missed !== '');
    drawWhen();
  }

  // The button waits for the end of a drag: showing it moves the text away from under the pointer
  let dragging = false;
  recentText.addEventListener('pointerdown', () => (dragging = true));
  for (const end of ['pointerup', 'pointercancel']) {
    addEventListener(end, () => {
      if (!dragging) return;
      dragging = false;
      picking();
    });
  }
  document.addEventListener('selectionchange', () => dragging || picking());
  function picking() {
    const s = getSelection();
    const inside = s?.rangeCount && recentText.contains(s.anchorNode) && recentText.contains(s.focusNode);
    const word = last && inside ? s.toString().trim() : '';
    // A press on a value moves the caret, which selects nothing
    if (word || !pressedValue) pick(last && hooks.missed(word, last) ? word : '');
  }
  // Pressing the button must not clear the selection before the click
  add.addEventListener('pointerdown', (e) => e.preventDefault());
  add.addEventListener('click', async () => {
    if (!last) return;
    const word = picked;
    const paste = last;
    const leave = pressedValue;
    getSelection()?.removeAllRanges();
    pick('');
    const back = leave && paste.leave(leave);
    if (!leave) hooks.always(word);
    try {
      const masked = await hooks.mask(paste.source);
      // Another text was pasted meanwhile, or the user started over
      if (!masked || last !== paste) {
        back?.();
        return masked?.undo();
      }
      masked.keep();
      await copyText(masked.text);
      if (last !== paste) return;
      last = { ...masked, at: paste.at };
      draw();
      const again = PROGRAM.recopied;
      const missed = missedIn(last);
      sayRecent(`${leave ? PROGRAM.recopiedWithout(word, again) : PROGRAM.recopiedWith(word, again)} ${missed}`.trim(), missed !== '');
    } catch (err) {
      console.error(err);
      back?.();
      sayRecent(err instanceof NoModel ? err.message : PROGRAM.recopyFailed, true);
    }
  });
  // Dragged into another program, it would take the values along
  onlyTextLeaves(
    () => recentText,
    (selected, way) => {
      if (way === 'copy') void copyText(selected).catch(() => notify('fail', PROGRAM.notCopied, PROGRAM.clipboardBusy));
      return way === 'copy' ? null : selected;
    },
  );
  draw();

  // On the first screen, and in the guide of the first start
  for (const id of ['practice', 'guide-practice']) {
    byId(id).addEventListener('click', async () => {
      const copied = await copyText(PROGRAM.practice).then(() => true, () => false);
      byId(`${id}-note`).textContent = !copied
        ? PROGRAM.tryAgain
        : masks
          ? PROGRAM.tryNow(keys.mask.replaceAll('+', '\u00a0+\u00a0'))
          : on.checked ? PROGRAM.tryChange : PROGRAM.tryTurnOn;
      // The keys to press now, one after the other
      if (copied && masks) [...byId('start-keys').children].forEach((key, i) => hop(key, i * 90));
    });
  }

  void hearShortcuts({
    mask: hooks.mask,
    restore: hooks.restore,
    downloads: hooks.downloads,
    startOver: hooks.startOver,
    talks: () => talk.checked,
    pasted(masked) {
      guide.close();
      last = { ...masked, at: Date.now() };
      draw();
      recentText.querySelectorAll('mark').forEach((m, i) => i < 40 && hop(m, i * 45));
      hooks.turned();
    },
    quit() {
      const values = hooks.values();
      if (values === 0) return quit(true);
      byId('quit-count').textContent = PROGRAM.values(values);
      quit(false);
      if (!quitSheet.open) quitSheet.showModal();
    },
    turn(next) {
      on.checked = next;
      void apply();
    },
    showLast() {
      guide.close();
      show('recent');
      hooks.turned();
    },
    // Closing the window says no to a question in it. Said once: the first time, a closed window looks like a program that ended
    hidden() {
      quitSheet.close();
      try {
        if (localStorage.getItem(CLOSED_KEY)) return;
      } catch {
        // Storage can be blocked; it is then said each time
      }
      store(CLOSED_KEY, 'yes');
      notify('info', PROGRAM.closed, listening ? PROGRAM.stillListening : PROGRAM.notListening);
    },
  })
    // The shortcuts work once the page listens
    .then(apply)
    .then((taken) => {
      if (taken.length > 0) notify('fail', PROGRAM.keysFailed, PROGRAM.keysUsed(taken.join(', ')));
    });

  return {
    recent: () => tab === 'recent',
    holds: () => last !== null,
    clear() {
      last = null;
      draw();
    },
  };
}
