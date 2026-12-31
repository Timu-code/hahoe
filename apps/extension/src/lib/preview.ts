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
import { calm, SPRING } from '@hahoe/ui/motion';
import { C, RAISED } from './colours';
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

/** yes: what Enter picks. plain: the way back, where there are two others. */
function button(text: string, yes: boolean, plain: boolean, index: number): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  const rest = yes ? C.ink : plain ? 'transparent' : C.panel;
  style(b, {
    margin: '0',
    padding: plain ? '8px 12px' : '8px 16px',
    border: '0',
    borderRadius: '11px',
    background: rest,
    boxShadow: yes || plain ? 'none' : `inset 0 0 0 1px ${C.line}`,
    color: yes ? C.panel : plain ? C.muted : C.ink,
    font: `600 14px/1.5 ${FONT_FAMILY}`,
    cursor: 'pointer',
  });
  b.addEventListener('mouseenter', () => (b.style.background = yes ? C.primaryHover : C.wash));
  b.addEventListener('mouseleave', () => (b.style.background = rest));
  // Reached with Tab, it shows where focus is; the page's CSS cannot reach in to do it
  b.addEventListener('focus', () => {
    b.style.outline = `2px solid ${C.focus}`;
    b.style.outlineOffset = '2px';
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
    gap: '14px',
    boxSizing: 'border-box',
    width: 'min(520px, calc(100vw - 32px))',
    padding: '18px 20px',
    borderRadius: '20px',
    background: C.page,
    color: C.ink,
    boxShadow: RAISED,
    font: `450 14.5px/1.6 ${FONT_FAMILY}`,
    textAlign: 'left',
    wordBreak: 'keep-all',
    overflowWrap: 'break-word',
  });

  const head = document.createElement('div');
  style(head, { display: 'flex', alignItems: 'flex-start', gap: '12px' });
  // Read out when it opens, with the keys, since focus stays in the chat box
  const region = document.createElement('div');
  region.setAttribute('role', 'status');
  style(region, { display: 'grid', gap: '2px', minWidth: '0' });
  title = document.createElement('strong');
  style(title, { fontSize: '16px', fontWeight: '680', lineHeight: '1.5' });
  summary = document.createElement('span');
  style(summary, { color: C.muted, fontSize: '14px' });
  warning = document.createElement('span');
  style(warning, { fontSize: '14px', fontWeight: '600' });
  keys = document.createElement('span');
  style(keys, { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' });
  region.append(title, summary, warning, keys);
  head.append(logo(), region);

  body = document.createElement('div');
  style(body, {
    maxHeight: 'min(240px, 40vh)',
    overflow: 'auto',
    padding: '10px 14px',
    borderRadius: '14px',
    background: C.panel,
    boxShadow: `inset 0 0 0 1px ${C.line}`,
    lineHeight: '1.75',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  });

  const foot = document.createElement('div');
  style(foot, { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' });
  hint = document.createElement('span');
  hint.setAttribute('aria-hidden', 'true');
  // It breaks into lines first; where even that is too little room, the buttons go under it
  style(hint, { flex: '1 1 100px', color: C.muted, fontSize: '13px' });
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
  buttons.replaceChildren(...options.map((c, i) => button(c.label, i === options.length - 1, i === 0 && options.length > 2, i)));
  choices = options.length;
  el.setAttribute('aria-label', said.title);
  body.replaceChildren();
  let pos = 0;
  for (const [start, end] of o.marks) {
    const mark = document.createElement('span');
    mark.textContent = o.text.slice(start, end);
    const typed = kind === 'send';
    style(mark, { padding: '1px 4px', borderRadius: '6px', background: typed ? C.value : C.tag, color: typed ? C.valueInk : C.tagInk, fontWeight: '650' });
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
    { label: SITE.sendUnmasked, value: 'send' },
    { label: SITE.maskAndSend, value: 'mask' },
  ]);
}

/** Say why a message could not be checked, and ask whether to try again (Enter), send it as it is, or edit it (Escape). */
export function confirmUnchecked(text: string, summary: string, anchor: Element): Promise<'again' | 'send' | 'edit'> {
  return open<'again' | 'send' | 'edit'>(
    { text, marks: [], summary, anchor },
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
  // A key still held down from before the box opened, as the Enter that was to send the text, is no answer to it
  if (e.repeat) return;
  const focused = [...buttons.children].indexOf(root.activeElement!);
  close(!yes ? 0 : focused < 0 ? choices - 1 : focused);
}
