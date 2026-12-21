/**
 * The window of the Windows program. It shows what the last shortcut pasted, over the mapping, so a value that
 * was missed is seen before the text is sent. Masking by hand is on a second tab: the page's own panels.
 * Like the phone app (src/app-screen.ts), it moves the page's shared parts into its places once, at start.
 */
import type { MaskedSpan } from '@hahoe/core';
import { setUpSheet, useAppWording } from './app-screen';
import { appWindow, copyText, hearShortcuts, notify, quit, setShortcuts, startsWithWindows, version, type Masked, type ShortcutHooks, type Shortcuts } from './desktop';

export interface ProgramScreen {
  /** The tab with the last paste is in front, where the mapping only shows what was sent */
  recent(): boolean;
  /** A pasted text is on screen */
  holds(): boolean;
  /** Forgets the last paste */
  clear(): void;
}

interface Hooks extends Pick<ShortcutHooks, 'mask' | 'restore' | 'startOver'> {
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
const INSTALL = 'irm https://raw.githubusercontent.com/Timu-code/hahoe/main/install.ps1 | iex';
/** Made up, for a first try */
const PRACTICE = '김하늘 고객님(010-1234-5678)께 보낼 배송 지연 안내 메일을 써 줘. 주소는 서울시 마포구 월드컵로 12이고, 회신은 haneul.kim@example.com으로 받을게.';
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
  const key = /^(?:Key([A-Z])|Digit(\d)|(F\d{1,2}))$/.exec(e.code);
  if (!key) return null;
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key[1] ?? key[2] ?? key[3]].filter(Boolean).join('+');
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
    largest.title = full ? '이전 크기로' : '최대화';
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

  // The settings open from the top, and hold the theme and the notes
  const openSettings = byId<HTMLButtonElement>('open-settings');
  openSettings.className = 'icon-button';
  openSettings.title = '설정';
  openSettings.setAttribute('aria-label', '설정');
  openSettings.replaceChildren(byId('settings-icon'));
  document.querySelector('.top-actions')!.append(openSettings);
  byId('theme-label').after(byId('theme'));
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

  // The two tabs
  const tabs = { recent: byId<HTMLButtonElement>('tab-recent'), manual: byId<HTMLButtonElement>('tab-manual') };
  type Tab = keyof typeof tabs;
  let tab: Tab = 'recent';
  function show(next: Tab) {
    tab = next;
    document.documentElement.dataset.desktop = tab;
    for (const t of ['recent', 'manual'] as const) tabs[t].setAttribute('aria-pressed', String(t === tab));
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
  const takenNote = (taken: string[]) => `다른 프로그램이 쓰는 단축키라 켜지 못했습니다: ${taken.join(', ')}`;
  let listening = false;
  let masks = false;
  /** Hands the shortcuts to the program. Returns the ones that could not be had. */
  async function apply(): Promise<string[]> {
    drawKeys();
    store(OFF_KEY, on.checked ? null : 'yes');
    const taken = await setShortcuts(keys, on.checked);
    listening = on.checked && taken.length < 2;
    masks = on.checked && !taken.includes(keys.mask);
    byId('switch-state').textContent = !on.checked ? '꺼짐' : ['켜짐', '하나만 켜짐', '안 켜짐'][taken.length]!;
    note.hidden = taken.length === 0;
    note.textContent = taken.length ? `${takenNote(taken)}. 설정에서 바꿀 수 있습니다.` : '';
    return taken;
  }
  on.addEventListener('change', () => void apply());

  const keyNote = byId('key-note');
  const CHANGE = keyNote.textContent!;
  /** What the first shortcut takes away while Hahoe runs: found out only in Excel otherwise */
  const keyHint = () => (keys.mask === DEFAULT_KEYS.mask ? `${CHANGE} 지금 단축키는 Excel과 Word의 ‘선택하여 붙여넣기’와 같아, 켜져 있는 동안 Hahoe가 먼저 받습니다.` : CHANGE);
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
      button.textContent = '새 단축키 누르기';
      keyNote.textContent = 'Ctrl, Alt, Shift 가운데 둘 이상과 글자를 함께 누르세요. Esc로 그만둡니다.';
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
      if (!VALID.test(next)) keyNote.textContent = `쓸 수 없는 단축키입니다: ${next}. Ctrl, Alt, Shift 가운데 둘 이상과 글자를 함께 누르세요.`;
      else if (next === keys[other]) keyNote.textContent = '다른 단축키와 같습니다. 다르게 눌러 주세요.';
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
          keyNote.textContent = `바꿨습니다: ${next}`;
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
      startHint.textContent = '바꾸지 못했습니다. 윈도우 설정의 시작 앱에서 바꿀 수 있습니다.';
    }
  });
  void version().then((v) => (byId('program-version').textContent = `Hahoe ${v}`));
  const install = byId<HTMLButtonElement>('copy-install');
  install.addEventListener('click', async () => {
    const copied = await copyText(INSTALL).then(() => true, () => false);
    install.textContent = copied ? '복사됨' : '복사 못 함';
    // What to do with it, once it is there to paste
    if (copied) byId('install-note').textContent = '시작 메뉴에서 PowerShell을 열고 붙여넣은 뒤 Enter를 누르세요.';
    setTimeout(() => (install.textContent = '업데이트 명령 복사'), 1500);
  });

  // Copied by hand, a restored answer or a value would be listed in the clipboard history of Windows
  for (const type of ['copy', 'cut'] as const) {
    document.addEventListener(type, (e) => {
      const box = document.activeElement;
      const typed = box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement;
      const text = typed ? box.value.slice(box.selectionStart ?? 0, box.selectionEnd ?? 0) : (getSelection()?.toString() ?? '');
      // The masked text has its own way (main.ts)
      if (e.defaultPrevented || !text) return;
      e.preventDefault();
      void copyText(text).then(
        // Only once it is on the clipboard, and so that Ctrl+Z brings it back
        () => type === 'cut' && typed && box.value.slice(box.selectionStart ?? 0, box.selectionEnd ?? 0) === text && document.execCommand('delete'),
        () => notify('fail', '복사하지 못했습니다', '다른 프로그램이 클립보드를 쓰고 있습니다. 잠시 뒤 다시 해 보세요.'),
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
  const RULES_ONLY = '탐지 모델 없이 규칙으로만 찾아서 이름·주소 등은 대부분 놓칩니다. 보내기 전에 꼭\u00a0확인하세요.';

  function drawWhen() {
    if (!last) return;
    const minutes = Math.floor((Date.now() - last.at) / 60_000);
    const when = minutes < 1 ? '방금' : minutes < 60 ? `${minutes}분 전` : `${Math.floor(minutes / 60)}시간 전`;
    byId('recent-when').textContent = `${when}, ${last.spans.length ? `${last.spans.length}곳 가림` : '가린 곳 없음'}`;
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
    add.textContent = word ? `‘${word}’ ${masked ? '가리지 않고' : '항상 가리고'} 다시 복사` : '';
    for (const m of recentText.querySelectorAll('mark')) m.setAttribute('aria-pressed', String(masked !== null && m.title === word));
    if (word) add.scrollIntoView({ block: 'nearest' });
  }

  function draw() {
    byId('recent-start').hidden = last !== null;
    byId('recent-last').hidden = last === null;
    byId('program-keys').hidden = last === null;
    recentText.replaceChildren();
    pick('');
    if (!last) return;
    let pos = 0;
    for (const s of last.spans) {
      const value = last.source.slice(s.start, s.end);
      const m = Object.assign(document.createElement('mark'), { className: 'on', textContent: s.tag, title: value, tabIndex: 0 });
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
    if (last.rulesOnly) sayRecent(RULES_ONLY, true);
    else sayRecent(RECENT_HINT);
    drawWhen();
  }

  document.addEventListener('selectionchange', () => {
    const s = getSelection();
    const inside = s?.rangeCount && recentText.contains(s.anchorNode) && recentText.contains(s.focusNode);
    const word = last && inside ? s.toString().trim() : '';
    // A press on a value moves the caret, which selects nothing
    if (word || !pressedValue) pick(last && hooks.missed(word, last) ? word : '');
  });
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
      if (last !== paste) {
        back?.();
        return masked.undo();
      }
      masked.keep();
      await copyText(masked.text);
      if (last !== paste) return;
      last = { ...masked, at: paste.at };
      draw();
      const again = '다시 복사했습니다. 앞에 붙여넣은 글을 지우고 Ctrl+V로 붙여넣으세요.';
      sayRecent(leave ? `‘${word}’만 가리지 않고 ${again} 이 값은 새로 시작할 때까지 가리지 않습니다.` : `‘${word}’도 가려 ${again}`);
    } catch (err) {
      console.error(err);
      back?.();
      sayRecent('다시 복사하지 못했습니다. 잠시 뒤 다시 해 보세요.', true);
    }
  });
  draw();

  // A small window has room for the two shortcuts and the first try, and the rest a press away
  const goodToKnow = byId<HTMLDetailsElement>('good-to-know');
  const roomy = matchMedia('(min-height: 660px), (min-width: 861px)');
  const fit = () => (goodToKnow.open = roomy.matches);
  roomy.addEventListener('change', fit);
  fit();

  const practice = byId<HTMLButtonElement>('practice');
  practice.addEventListener('click', async () => {
    const copied = await copyText(PRACTICE).then(() => true, () => false);
    byId('practice-note').textContent = !copied
      ? '복사하지 못했습니다. 다시 눌러 보세요.'
      : masks
        ? `복사했습니다. 메모장에서 ${keys.mask.replaceAll('+', '\u00a0+\u00a0')}를 눌러 보세요.`
        : `복사했습니다. 가려서 붙여넣기가 꺼져 있으니 ${on.checked ? '설정에서 단축키를 바꾸고' : '위에서 켜고'} 눌러 보세요.`;
  });

  void hearShortcuts({
    mask: hooks.mask,
    restore: hooks.restore,
    startOver: hooks.startOver,
    talks: () => talk.checked,
    pasted(masked) {
      last = { ...masked, at: Date.now() };
      draw();
      hooks.turned();
    },
    quit() {
      const values = hooks.values();
      if (values === 0) return quit(true);
      byId('quit-count').textContent = `${values}개`;
      quit(false);
      if (!quitSheet.open) quitSheet.showModal();
    },
    turn(next) {
      on.checked = next;
      void apply();
    },
    showLast() {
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
      notify('info', '창만 닫았습니다', `단축키는 ${listening ? '계속 듣습니다' : '꺼져 있습니다'}. 작업 표시줄 오른쪽 Hahoe 아이콘으로 다시 엽니다.`);
    },
  })
    // The shortcuts work once the page listens
    .then(apply)
    .then((taken) => {
      if (taken.length > 0) notify('fail', '단축키를 켜지 못했습니다', `다른 프로그램이 쓰고 있습니다: ${taken.join(', ')}. 설정에서 바꿀 수 있습니다.`);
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
