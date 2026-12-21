/**
 * The window of the Windows program. It shows what the last shortcut pasted, over the mapping, so a value that
 * was missed is seen before the text is sent. Masking by hand is on a second tab: the page's own panels.
 * Like the phone app (src/app-screen.ts), it moves the page's shared parts into its places once, at start.
 */
import { setUpSheet, useAppWording } from './app-screen';
import { copyText, hearShortcuts, notify, setShortcuts, type Masked, type ShortcutHooks, type Shortcuts } from './desktop';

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
  /** The other tab came to the front */
  turned(): void;
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** Kept on this device: the shortcuts the user chose, and whether to say what was done. Never a value. */
const KEYS_KEY = 'hahoe-shortcuts';
const QUIET_KEY = 'hahoe-quiet';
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
  const note = byId('shortcut-note');
  function drawKeys() {
    byId('switch-label').textContent = on.checked ? '단축키 켜짐' : '단축키 꺼짐';
    for (const el of document.querySelectorAll<HTMLElement>('[data-keys]')) el.replaceChildren(...keycaps(keys[el.dataset.keys as keyof Shortcuts]));
  }
  const takenNote = (taken: string[]) => `다른 프로그램이 쓰는 단축키라 켜지 못했습니다: ${taken.join(', ')}`;
  /** Hands the shortcuts to the program. Returns the ones that could not be had. */
  async function apply(): Promise<string[]> {
    drawKeys();
    const taken = await setShortcuts(keys, on.checked);
    note.hidden = taken.length === 0;
    note.textContent = taken.length ? `${takenNote(taken)}. 설정에서 바꿀 수 있습니다.` : '';
    return taken;
  }
  on.addEventListener('change', () => void apply());

  const keyNote = byId('key-note');
  const KEY_HINT = keyNote.textContent!;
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
      if (button.dataset.waiting !== undefined) keyNote.textContent = KEY_HINT;
      stop();
    });
    button.addEventListener('keydown', async (e) => {
      if (button.dataset.waiting === undefined || e.key === 'Tab') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        keyNote.textContent = KEY_HINT;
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

  // The last paste, in memory only
  let last: (Masked & { at: number }) | null = null;
  let picked = '';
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

  function pick(word: string) {
    picked = word;
    add.hidden = !word;
    add.textContent = word ? `‘${word}’ 가려서 다시 복사` : '';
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
      const m = Object.assign(document.createElement('mark'), { className: 'on', textContent: s.tag, title: last.source.slice(s.start, s.end) });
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
    pick(last && hooks.missed(word, last) ? word : '');
  });
  // Pressing the button must not clear the selection before the click
  add.addEventListener('pointerdown', (e) => e.preventDefault());
  add.addEventListener('click', async () => {
    if (!last) return;
    const word = picked;
    const paste = last;
    getSelection()?.removeAllRanges();
    pick('');
    hooks.always(word);
    try {
      const masked = await hooks.mask(paste.source);
      // Another text was pasted meanwhile, or the user started over
      if (last !== paste) return;
      await copyText(masked.text);
      if (last !== paste) return;
      last = { ...masked, at: paste.at };
      draw();
      sayRecent(`‘${word}’도 가려 다시 복사했습니다. 앞에 붙여넣은 글을 지우고 다시 붙여넣으세요.`);
    } catch (err) {
      console.error(err);
      sayRecent('다시 복사하지 못했습니다. 잠시 뒤 다시 해 보세요.', true);
    }
  });
  draw();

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
    turn(next) {
      on.checked = next;
      void apply();
    },
  })
    // The shortcuts work once the page listens
    .then(apply)
    .then((taken) => {
      if (taken.length > 0) notify(takenNote(taken), true);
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
