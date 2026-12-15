/**
 * The paste preview on an AI site: the masked text, shown before it goes into the chat box, which it
 * enters only on the user's yes. Uploaded files get the same preview of their masked text. Like the
 * notices it lives in a closed shadow root and is styled through element.style. It shows only the
 * masked text, which is what the site gets on a yes, never the original values.
 *
 * The same box asks before a message goes out with personal data the user typed (confirmSend). That
 * text is already in the chat box, so showing it, with what was found marked, tells the page nothing.
 *
 * Focus stays in the chat box, so the caret is still where the text will go: the buttons do not
 * take focus when clicked, and Enter and Escape are read from the whole window while it is open.
 */
import { FONT_FAMILY, logo, place } from './toast';

export interface PreviewOptions {
  /** The masked text, or before sending, the message */
  text: string;
  /** Where its placeholders are, or what was found in the message */
  marks: readonly (readonly [start: number, end: number])[];
  /** What was found, in a sentence */
  summary: string;
  /** What to check before saying yes, for a scan that could miss things */
  warn?: string;
  /** The chat box the text goes into, if there is one */
  anchor: Element | null;
  /** Whether the text is that of uploaded files, which go to the site on a yes */
  files?: boolean;
}

/** What the box says, for pasted text, uploaded files and a message about to be sent */
const WORDS = {
  text: { title: '가린 글 미리보기', hint: 'Enter 넣기, Esc 취소', keys: 'Enter를 누르면 넣고, Esc를 누르면 넣지 않습니다.' },
  files: { title: '가린 파일 미리보기', hint: 'Enter 올리기, Esc 취소', keys: 'Enter를 누르면 올리고, Esc를 누르면 올리지 않습니다.' },
  send: {
    title: '보내기 전에 확인',
    hint: 'Enter 가려서 보내기, Esc 고치기',
    keys: 'Enter를 누르면 가려서 보내고, Esc를 누르면 보내지 않습니다.',
  },
};

/** A button in the box: the first one is what Escape picks, the last one what Enter picks */
interface Choice<T> {
  label: string;
  value: T;
}

/** What the user picked when asked before sending */
export type SendChoice = 'mask' | 'send' | 'edit';

/** The side panel's colours for what the AI sees: indigo, with the masks' ochre */
const C = {
  ground: '#1d2754',
  raised: '#26316a',
  line: '#414c8a',
  ink: '#eef0f8',
  muted: '#aab2d6',
  ochre: '#d9a13b',
  ochreHover: '#e6b250',
  ochreInk: '#3e2a05',
  mark: '#f6e2b8',
  warn: '#ffb3a7',
};

let box: HTMLDivElement | null = null;
let title: HTMLElement;
let keys: HTMLSpanElement;
let hint: HTMLSpanElement;
let buttons: HTMLDivElement;
let summary: HTMLSpanElement;
let warning: HTMLSpanElement;
let body: HTMLDivElement;
/** Answers the open box with the index of a choice: 0 for Escape, the last for Enter */
let answer: ((index: number) => void) | null = null;
let choices = 0;

const style = (el: HTMLElement, s: Partial<CSSStyleDeclaration>) => Object.assign(el.style, s);

function button(text: string, yes: boolean, index: number): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  const rest = yes ? C.ochre : 'transparent';
  style(b, {
    margin: '0',
    padding: '6px 16px',
    border: yes ? '0' : `1px solid ${C.line}`,
    borderRadius: '7px',
    background: rest,
    color: yes ? C.ochreInk : C.ink,
    font: `600 13px/1.5 ${FONT_FAMILY}`,
    cursor: 'pointer',
  });
  b.addEventListener('mouseenter', () => (b.style.background = yes ? C.ochreHover : C.raised));
  b.addEventListener('mouseleave', () => (b.style.background = rest));
  // Reached with Tab, it shows where focus is; the page's CSS cannot reach in to do it
  b.addEventListener('focus', () => (b.style.outline = `2px solid ${C.ochre}`));
  b.addEventListener('blur', () => (b.style.outline = 'none'));
  // A click leaves focus, and with it the caret, in the chat box
  b.addEventListener('mousedown', (e) => e.preventDefault());
  b.addEventListener('click', (e) => {
    if (e.isTrusted) close(index);
  });
  return b;
}

function ensureBox(): HTMLDivElement {
  if (box?.isConnected) return box;
  const host = document.createElement('hahoe-preview');
  const root = host.attachShadow({ mode: 'closed' });
  box = document.createElement('div');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', '가린 글 미리보기');
  style(box, {
    position: 'fixed',
    zIndex: '2147483647',
    display: 'none',
    flexDirection: 'column',
    gap: '10px',
    boxSizing: 'border-box',
    width: 'min(520px, calc(100vw - 32px))',
    padding: '14px 16px',
    borderRadius: '14px',
    background: C.ground,
    color: C.ink,
    boxShadow: '0 8px 28px rgba(23, 28, 51, 0.32)',
    font: `400 14px/1.55 ${FONT_FAMILY}`,
    textAlign: 'left',
    wordBreak: 'keep-all',
    overflowWrap: 'break-word',
  });

  const head = document.createElement('div');
  style(head, { display: 'flex', alignItems: 'flex-start', gap: '10px' });
  // Read out when it opens, with the keys, since focus stays in the chat box
  const region = document.createElement('div');
  region.setAttribute('role', 'status');
  style(region, { display: 'grid', gap: '2px', minWidth: '0' });
  title = document.createElement('strong');
  style(title, { fontWeight: '600' });
  summary = document.createElement('span');
  style(summary, { color: C.muted, fontSize: '13px' });
  warning = document.createElement('span');
  style(warning, { color: C.warn, fontSize: '13px', fontWeight: '600' });
  keys = document.createElement('span');
  style(keys, { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' });
  region.append(title, summary, warning, keys);
  head.append(logo(), region);

  body = document.createElement('div');
  style(body, {
    maxHeight: 'min(240px, 40vh)',
    overflow: 'auto',
    padding: '8px 10px',
    border: `1px solid ${C.line}`,
    borderRadius: '8px',
    background: C.raised,
    lineHeight: '1.75',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  });

  const foot = document.createElement('div');
  style(foot, { display: 'flex', alignItems: 'center', gap: '8px' });
  hint = document.createElement('span');
  hint.setAttribute('aria-hidden', 'true');
  style(hint, { marginRight: 'auto', color: C.muted, fontSize: '12px' });
  buttons = document.createElement('div');
  style(buttons, { display: 'flex', gap: '8px' });
  foot.append(hint, buttons);

  box.append(head, body, foot);
  root.append(box);
  document.documentElement.append(host);
  return box;
}

function close(index: number) {
  if (box) box.style.display = 'none';
  const a = answer;
  answer = null;
  a?.(index);
}

/** Show the box with text and buttons, and answer which button the user picked */
function open<T>(o: PreviewOptions, kind: keyof typeof WORDS, options: Choice<T>[]): Promise<T> {
  // A box still open gives way to the newer one, as if Escape was pressed
  close(0);
  const el = ensureBox();
  const words = WORDS[kind];
  title.textContent = words.title;
  keys.textContent = words.keys;
  hint.textContent = words.hint;
  buttons.replaceChildren(...options.map((c, i) => button(c.label, i === options.length - 1, i)));
  choices = options.length;
  el.setAttribute('aria-label', words.title);
  body.replaceChildren();
  let pos = 0;
  for (const [start, end] of o.marks) {
    const mark = document.createElement('span');
    mark.textContent = o.text.slice(start, end);
    style(mark, { padding: '0 3px', borderRadius: '4px', background: C.mark, color: C.ochreInk, fontWeight: '500' });
    body.append(o.text.slice(pos, start), mark);
    pos = end;
  }
  body.append(o.text.slice(pos));
  // Filled once the box shows, so screen readers hear a change rather than a region that appeared full
  summary.textContent = '';
  warning.textContent = '';
  warning.style.display = o.warn ? '' : 'none';
  el.style.display = 'flex';
  el.style.transform = 'translateX(-50%)';
  place(el, o.anchor);
  body.scrollTop = 0;
  requestAnimationFrame(() => {
    summary.textContent = o.summary;
    warning.textContent = o.warn ?? '';
  });
  return new Promise((resolve) => (answer = (i) => resolve(options[i]!.value)));
}

/** Show the masked text, and say whether the user put it in (Enter or 넣기) or not (Escape or 취소). */
export function preview(o: PreviewOptions): Promise<boolean> {
  return open(o, o.files ? 'files' : 'text', [
    { label: '취소', value: false },
    { label: o.files ? '올리기' : '넣기', value: true },
  ]);
}

/**
 * Show a message about to be sent, with the personal data found in it marked, and ask whether to
 * mask it first (Enter), send it as it is, or go back and edit it (Escape).
 */
export function confirmSend(o: Omit<PreviewOptions, 'files'>): Promise<SendChoice> {
  return open<SendChoice>(o, 'send', [
    { label: '고치기', value: 'edit' },
    { label: '그대로 보내기', value: 'send' },
    { label: '가려서 보내기', value: 'mask' },
  ]);
}

/**
 * Enter picks the last button (넣기, 올리기, 가려서 보내기) and Escape the first while a box is open. Added to the window in the
 * capture phase as the script starts, so it runs before the site's own key handlers: the site must
 * not take that Enter as "send".
 */
export function previewKeys(e: KeyboardEvent): void {
  if (!answer || !e.isTrusted || e.isComposing) return;
  const yes = e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
  if (!yes && e.key !== 'Escape') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  close(yes ? choices - 1 : 0);
}
