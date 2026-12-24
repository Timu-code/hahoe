/**
 * The paste preview on an AI site: the masked text, shown before it goes into the chat box, which it
 * enters only on the user's yes. Uploaded files get the same preview of their masked text. Like the
 * notices it lives in a closed shadow root and is styled through element.style. It shows only the
 * masked text, which is what the site gets on a yes, never the original values.
 *
 * The same box asks before a message goes out with personal data the user typed (confirmSend). That
 * text is already in the chat box, so showing it, with what was found marked, tells the page nothing.
 * It also asks what to do when that check failed (confirmUnchecked).
 *
 * Focus stays in the chat box, so the caret is still where the text will go: the buttons do not
 * take focus when clicked, and Enter and Escape are read from the whole window while it is open.
 */
import { SHARED, SITE } from '@hahoe/texts';
import { calm, SPRING } from '../../../web/src/motion';
import { bringBack, FONT_FAMILY, logo, place, setAside } from './toast';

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
  /** Uploaded pictures as the site gets them, shown under the text */
  pictures?: readonly Blob[];
}

/** What the box says, for pasted text, uploaded files and a message about to be sent */
const words = () => ({
  text: { title: SITE.textTitle, hint: SITE.textHint, keys: SITE.textKeys },
  files: { title: SITE.filesTitle, hint: SITE.filesHint, keys: SITE.filesKeys },
  send: {
    title: SITE.sendTitle,
    hint: SITE.sendHint,
    keys: SITE.sendKeys,
  },
  unchecked: {
    title: SITE.uncheckedTitle,
    hint: SITE.uncheckedHint,
    keys: SITE.uncheckedKeys,
  },
});

/** A button in the box: the first one is what Escape picks, the last one what Enter picks */
interface Choice<T> {
  label: string;
  value: T;
}

/** What the user picked when asked before sending */
export type SendChoice = 'mask' | 'send' | 'edit';

/** The side panel's colours: sky for what goes to the AI, butter for the original values */
const C = {
  ground: '#e1e6fa',
  raised: '#ffffff',
  hover: '#cdd6f6',
  ink: '#2a3158',
  muted: '#586082',
  primary: '#4f5d9f',
  primaryHover: '#465391',
  onPrimary: '#ffffff',
  placeholder: '#4a5898',
  value: '#f6dfa7',
  valueInk: '#4a3508',
  focus: '#6679cf',
  warn: '#b4322a',
};

let box: HTMLDivElement | null = null;
let root: ShadowRoot;
let title: HTMLElement;
let keys: HTMLSpanElement;
let hint: HTMLSpanElement;
/** What the hint says while focus is outside the buttons */
let restingHint = '';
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
  const rest = yes ? C.primary : C.raised;
  style(b, {
    margin: '0',
    padding: '6px 16px',
    border: '0',
    borderRadius: '12px',
    background: rest,
    color: yes ? C.onPrimary : C.ink,
    font: `600 13px/1.5 ${FONT_FAMILY}`,
    cursor: 'pointer',
  });
  b.addEventListener('mouseenter', () => (b.style.background = yes ? C.primaryHover : C.hover));
  b.addEventListener('mouseleave', () => (b.style.background = rest));
  // Reached with Tab, it shows where focus is; the page's CSS cannot reach in to do it
  b.addEventListener('focus', () => {
    b.style.outline = `2px solid ${C.focus}`;
    // Enter now picks this button, so the hint must not promise another
    hint.textContent = `Enter ${text}, Esc ${buttons.firstElementChild!.textContent}`;
  });
  b.addEventListener('blur', () => {
    b.style.outline = 'none';
    hint.textContent = restingHint;
  });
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
  root = host.attachShadow({ mode: 'closed' });
  box = document.createElement('div');
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', SITE.textTitle);
  style(box, {
    position: 'fixed',
    zIndex: '2147483647',
    display: 'none',
    flexDirection: 'column',
    gap: '10px',
    boxSizing: 'border-box',
    width: 'min(520px, calc(100vw - 32px))',
    padding: '14px 16px',
    borderRadius: '22px',
    background: C.ground,
    color: C.ink,
    boxShadow: '0 8px 28px rgba(42, 49, 88, 0.32)',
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
    borderRadius: '14px',
    background: C.raised,
    lineHeight: '1.75',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  });

  const foot = document.createElement('div');
  style(foot, { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' });
  hint = document.createElement('span');
  hint.setAttribute('aria-hidden', 'true');
  // It breaks into lines first; where even that is too little room, the buttons go under it
  style(hint, { flex: '1 1 100px', color: C.muted, fontSize: '12px' });
  buttons = document.createElement('div');
  style(buttons, { display: 'flex', flexWrap: 'wrap', gap: '8px', whiteSpace: 'nowrap' });
  foot.append(hint, buttons);

  box.append(head, body, foot);
  root.append(box);
  document.documentElement.append(host);
  return box;
}

/** A picture on a canvas: the site's policy may refuse an image from the script, but not a drawing */
function drawn(picture: Blob): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  style(canvas, { display: 'block', maxWidth: '100%', margin: '8px auto 0', borderRadius: '6px' });
  createImageBitmap(picture).then(
    (bitmap) => {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
      bitmap.close();
    },
    () => canvas.remove(),
  );
  return canvas;
}

function close(index: number) {
  if (box) box.style.display = 'none';
  const a = answer;
  answer = null;
  if (a) bringBack();
  a?.(index);
}

/** Close the box as if Escape was pressed */
export const closePreview = () => close(0);

/** Show the box with text and buttons, and answer which button the user picked */
function open<T>(o: PreviewOptions, kind: keyof ReturnType<typeof words>, options: Choice<T>[]): Promise<T> {
  // A box still open gives way to the newer one, as if Escape was pressed
  close(0);
  // It sits where the notice is, and the notice's edge would show under it
  setAside();
  const el = ensureBox();
  const said = words()[kind];
  title.textContent = said.title;
  keys.textContent = said.keys;
  hint.textContent = restingHint = said.hint;
  buttons.replaceChildren(...options.map((c, i) => button(c.label, i === options.length - 1, i)));
  choices = options.length;
  el.setAttribute('aria-label', said.title);
  body.replaceChildren();
  let pos = 0;
  for (const [start, end] of o.marks) {
    const mark = document.createElement('span');
    mark.textContent = o.text.slice(start, end);
    style(
      mark,
      kind === 'send'
        ? { padding: '0 4px', borderRadius: '5px', background: C.value, color: C.valueInk, fontWeight: '600' }
        : { color: C.placeholder, fontWeight: '650' },
    );
    body.append(o.text.slice(pos, start), mark);
    pos = end;
  }
  body.append(o.text.slice(pos));
  body.style.maxHeight = o.pictures?.length ? 'min(440px, 56vh)' : 'min(240px, 40vh)';
  for (const picture of o.pictures ?? []) body.append(drawn(picture));
  // Filled once the box shows, so screen readers hear a change rather than a region that appeared full
  summary.textContent = '';
  warning.textContent = '';
  warning.style.display = o.warn ? '' : 'none';
  el.style.display = 'flex';
  el.style.transform = 'translateX(-50%)';
  place(el, o.anchor);
  if (!calm()) el.animate([{ opacity: 0, transform: 'translate(-50%, 36px) scale(0.9)' }, { opacity: 1, transform: 'translateX(-50%)' }], { duration: 500, easing: SPRING });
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
    { label: SHARED.cancel, value: false },
    { label: o.files ? SITE.upload : SITE.insert, value: true },
  ]);
}

/**
 * Show a message about to be sent, with the personal data found in it marked, and ask whether to
 * mask it first (Enter), send it as it is, or go back and edit it (Escape).
 */
export function confirmSend(o: Omit<PreviewOptions, 'files'>): Promise<SendChoice> {
  return open<SendChoice>(o, 'send', [
    { label: SITE.edit, value: 'edit' },
    { label: SITE.sendAsIs, value: 'send' },
    { label: SITE.maskAndSend, value: 'mask' },
  ]);
}

/** Say that a message could not be checked, and ask whether to try again (Enter), send it as it is, or edit it (Escape). */
export function confirmUnchecked(text: string, anchor: Element): Promise<'again' | 'send' | 'edit'> {
  return open<'again' | 'send' | 'edit'>(
    { text, marks: [], summary: SITE.notSentYet, anchor },
    'unchecked',
    [
      { label: SITE.edit, value: 'edit' },
      { label: SITE.sendAsIs, value: 'send' },
      { label: SITE.checkAgain, value: 'again' },
    ],
  );
}

/**
 * Enter picks the last button (넣기, 올리기, 가려서 보내기, 다시 확인) and Escape the first while a box is open. On a
 * button reached with Tab, Enter picks that one. Added to the window in the
 * capture phase as the script starts, so it runs before the site's own key handlers: the site must
 * not take that Enter as "send".
 */
export function previewKeys(e: KeyboardEvent): void {
  if (!answer || !e.isTrusted || e.isComposing) return;
  const yes = e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey;
  if (!yes && e.key !== 'Escape') return;
  // The Enter that ends a composition may come once isComposing is over. It picks nothing, and the site must not send on it.
  if (e.keyCode === 229) {
    e.stopImmediatePropagation();
    return;
  }
  e.preventDefault();
  e.stopImmediatePropagation();
  const focused = [...buttons.children].indexOf(root.activeElement!);
  close(!yes ? 0 : focused < 0 ? choices - 1 : focused);
}
