/**
 * A short notice on an AI site's page. It sits just above the chat box it is about, so it does not
 * cover the text that was just pasted; without one it sits at the bottom of the page.
 * It lives in a closed shadow root so the page's CSS cannot change it, and is styled through
 * element.style because a page's CSP may block <style>.
 * It never shows the pasted text, only counts and advice.
 */
import { SITE } from '@hahoe/texts';
import { calm, SPRING } from '@hahoe/ui/motion';
import { C, RAISED } from './colours';
import { MARK_INDIGO, MARK_LEFT, MARK_OCHRE, MARK_RIGHT } from './mark';
import { ask } from './messages';

/** News goes by itself and can be turned off; a warning, or an error that stopped something, stays longer and always shows */
export type ToastKind = 'info' | 'warn' | 'error';

/** The side panel's typeface when the browser has it (the extension's own copy does not reach the page) */
export const FONT_FAMILY = '"Pretendard Variable", Pretendard, -apple-system, "Malgun Gothic", sans-serif';

const SVG = 'http://www.w3.org/2000/svg';
const EDGE = 16;
/** How long the notice stays at least once the pointer leaves it, or once it is back */
const READ_MS = 3000;

let box: HTMLDivElement | null = null;
let message: HTMLSpanElement;
let panelButton: HTMLButtonElement;
let timer: ReturnType<typeof setTimeout> | undefined;
let hideAfter = 0;
/** The notice that shows, and when it goes (0: it stays) */
let current: { text: string; kind: ToastKind; until: number; anchor?: Element | null } | null = null;
/** A warning or error that waits for a box over it to close, or for the news of something going on to end, with the time it had left, enough to read it */
let aside: { text: string; kind: ToastKind; left: number; anchor?: Element | null } | null = null;

function svg(viewBox: string, size: number, shapes: Record<string, string>[]): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  for (const [k, v] of Object.entries({ viewBox, width: `${size}`, height: `${size}`, 'aria-hidden': 'true' })) el.setAttribute(k, v);
  for (const { tag, ...attrs } of shapes) {
    const shape = document.createElementNS(SVG, tag!);
    for (const [k, v] of Object.entries(attrs)) shape.setAttribute(k, v);
    el.append(shape);
  }
  el.style.flex = 'none';
  return el;
}

/** The mark, so that the notice says whose it is */
export const logo = () =>
  svg('9 9 46 46', 24, [
    { tag: 'path', d: MARK_LEFT, fill: MARK_INDIGO },
    { tag: 'path', d: MARK_RIGHT, fill: MARK_OCHRE },
  ]);

/** The notice on its way out */
let leaving: Animation | undefined;

/** Let the notice go when its time is over or the user closed it */
function leave(): void {
  aside = null;
  if (!box || calm()) return hide();
  leaving = box.animate([{ opacity: 1 }, { opacity: 0, transform: 'translate(-50%, 20px) scale(0.9)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' });
  leaving.onfinish = hide;
}

/** Take the notice away */
export function hide(): void {
  clearTimeout(timer);
  leaving?.cancel();
  current = null;
  if (box) box.style.display = 'none';
}

/** Take the notice off the page. The next one is made anew, in the language of then. */
export function discard(): void {
  hide();
  if (box) (box.getRootNode() as ShadowRoot).host.remove();
  box = null;
}

/** Make room for a box where the notice is. News goes; a warning or an error comes back with bringBack(). */
export function setAside(): void {
  keepWarning();
  hide();
}

function keepWarning(): void {
  if (!current || current.kind === 'info') return;
  const { text, kind, until, anchor } = current;
  aside = { text, kind, anchor, left: until && Math.max(READ_MS, until - Date.now()) };
}

export function bringBack(): void {
  const a = aside;
  aside = null;
  if (a) notify(a.text, a.kind, a.left, a.anchor);
}

/** Hide the notice if it still says text, so a notice that waits for news does not stay when none comes. A warning it was over is back. */
export function dismiss(text: string): void {
  if (box && box.style.display !== 'none' && message.textContent === text) {
    hide();
    bringBack();
  }
}

function ensureBox(): HTMLDivElement {
  if (box?.isConnected) return box;
  const host = document.createElement('hahoe-toast');
  const root = host.attachShadow({ mode: 'closed' });
  box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed',
    zIndex: '2147483647',
    display: 'none',
    alignItems: 'flex-start',
    gap: '12px',
    boxSizing: 'border-box',
    width: 'max-content',
    maxWidth: `min(480px, calc(100vw - ${EDGE * 2}px))`,
    padding: '14px 12px 14px 14px',
    borderRadius: '18px',
    background: C.panel,
    color: C.ink,
    boxShadow: RAISED,
    font: `500 14px/1.6 ${FONT_FAMILY}`,
    wordBreak: 'keep-all',
    overflowWrap: 'break-word',
  } satisfies Partial<CSSStyleDeclaration>);

  const mark = logo();
  // The live region holds the message alone, so the close button's name is not read out with it.
  // The logo is hidden from screen readers, so the name it shows is said in words they read whole.
  const region = document.createElement('span');
  region.setAttribute('role', 'status');
  region.setAttribute('aria-atomic', 'true');
  const name = document.createElement('span');
  name.textContent = 'Hahoe: ';
  Object.assign(name.style, {
    position: 'absolute',
    width: '1px',
    height: '1px',
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
  } satisfies Partial<CSSStyleDeclaration>);
  message = document.createElement('span');
  region.append(name, message);

  // For what could not be done here and can be in the side panel. Chrome opens it for a click only.
  panelButton = document.createElement('button');
  panelButton.type = 'button';
  panelButton.textContent = SITE.openPanel;
  Object.assign(panelButton.style, {
    display: 'none',
    margin: '8px 0 0',
    padding: '6px 14px',
    border: '0',
    borderRadius: '10px',
    background: C.panel,
    boxShadow: `inset 0 0 0 1px ${C.line}`,
    color: 'inherit',
    font: `600 13px/1.5 ${FONT_FAMILY}`,
    cursor: 'pointer',
  } satisfies Partial<CSSStyleDeclaration>);
  panelButton.addEventListener('mouseenter', () => (panelButton.style.background = C.wash));
  panelButton.addEventListener('mouseleave', () => (panelButton.style.background = C.panel));
  panelButton.addEventListener('click', (e) => {
    if (e.isTrusted) ask({ type: 'openPanel' }).then(leave, () => (panelButton.style.display = 'none'));
  });
  const words = document.createElement('div');
  Object.assign(words.style, { flex: '1', minWidth: '0', alignSelf: 'center' } satisfies Partial<CSSStyleDeclaration>);
  words.append(region, panelButton);

  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', SITE.close);
  close.title = SITE.close;
  Object.assign(close.style, {
    flex: 'none',
    display: 'grid',
    placeItems: 'center',
    width: '24px',
    height: '24px',
    transition: 'transform 0.3s, opacity 0.15s',
    margin: '0',
    padding: '0',
    border: '0',
    borderRadius: '50%',
    background: 'transparent',
    color: 'inherit',
    opacity: '0.7',
    cursor: 'pointer',
  } satisfies Partial<CSSStyleDeclaration>);
  close.append(
    svg('0 0 16 16', 14, [{ tag: 'path', d: 'M4 4l8 8M12 4l-8 8', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' }]),
  );
  close.addEventListener('click', leave);
  close.addEventListener('mouseenter', () => Object.assign(close.style, { opacity: '1', transform: calm() ? '' : 'rotate(90deg)' }));
  close.addEventListener('mouseleave', () => Object.assign(close.style, { opacity: '0.7', transform: '' }));

  // Held while the pointer is on it, so a long warning can be read to the end
  box.addEventListener('mouseenter', () => clearTimeout(timer));
  box.addEventListener('mouseleave', () => {
    if (hideAfter > 0) timer = setTimeout(leave, READ_MS);
  });

  box.append(mark, words, close);
  root.append(box);
  document.documentElement.append(host);
  return box;
}

/**
 * The chat box as drawn around the text: the nearest ancestor with a fill, border or shadow and round
 * corners. The text itself often sits well inside it (Gemini's is ten levels down), and a notice placed
 * above the text would cover the box's top edge. Failing that, a form that is the box with its buttons.
 */
function chatBox(anchor: Element): Element {
  let el: Element | null = anchor;
  for (let i = 0; el && i < 12; i++, el = el.parentElement) {
    if (el.getBoundingClientRect().height > innerHeight / 2) break;
    const s = getComputedStyle(el);
    const drawn = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none';
    if (drawn && parseFloat(s.borderTopLeftRadius) >= 8) return el;
  }
  const form = anchor.closest('form');
  return form && form.getBoundingClientRect().height < innerHeight / 2 ? form : anchor;
}

/** Above the chat box. Without one, or with no room above it, at the bottom of the page. */
export function place(el: HTMLDivElement, anchor?: Element | null) {
  const r = anchor ? chatBox(anchor).getBoundingClientRect() : undefined;
  const half = el.offsetWidth / 2;
  if (r && r.width > 0 && r.top > 96) {
    el.style.bottom = `${innerHeight - r.top + 12}px`;
    el.style.left = `${Math.min(Math.max(r.left + r.width / 2, half + EDGE), innerWidth - half - EDGE)}px`;
  } else {
    el.style.bottom = '24px';
    el.style.left = '50%';
  }
}

/** News in its first sentence, with what there is to know under it. A warning is all of one weight, to be read whole. */
function say(text: string, kind: ToastKind): void {
  const [, first = text, rest = ''] = (kind === 'info' && /^(.+?[.])( .+)$/s.exec(text)) || [];
  message.replaceChildren(first);
  message.style.fontWeight = rest ? '650' : '';
  if (!rest) return;
  const more = document.createElement('span');
  more.textContent = rest;
  Object.assign(more.style, { display: 'block', color: C.muted, fontWeight: '450' } satisfies Partial<CSSStyleDeclaration>);
  message.append(more);
}

/**
 * Show a notice. ms = 0 keeps it until the next one or until it is closed.
 * anchor: the text box the notice is about.
 */
export function notify(text: string, kind: ToastKind = 'info', ms = 5000, anchor?: Element | null): void {
  const el = ensureBox();
  // An older copy of this script, cut off by an update, may have just said that the same file went up
  const { host } = el.getRootNode() as ShadowRoot;
  for (const other of document.querySelectorAll('hahoe-toast')) if (other !== host) other.remove();
  say(text, kind);
  panelButton.style.display = [SITE.notPasted, SITE.copyWatched, SITE.copyFailed].some((t) => text.includes(t)) ? 'block' : 'none';
  const shown = el.style.display !== 'none';
  el.style.display = 'flex';
  el.style.transform = 'translateX(-50%)';
  place(el, anchor);
  hideAfter = ms;
  // Something going on is said over a warning only for as long as it lasts
  if (kind === 'info' && !ms) keepWarning();
  else aside = null;
  current = { text, kind, anchor, until: ms && Date.now() + ms };
  clearTimeout(timer);
  leaving?.cancel();
  if (ms > 0) timer = setTimeout(leave, ms);
  // Placed again once the pasted text is in, so a chat box that grew is measured at its new size
  requestAnimationFrame(() => place(el, anchor));
  // A new notice springs into place and its mark waves; one that replaces another just changes its words
  if (shown || calm()) return;
  el.firstElementChild!.animate([{ transform: 'rotate(-35deg) scale(0.6)' }, { transform: 'none' }], { duration: 700, delay: 80, easing: SPRING, fill: 'backwards' });
  el.animate(
    [
      { opacity: 0, transform: 'translate(-50%, 36px) scale(0.85)' },
      { opacity: 1, transform: 'translateX(-50%)' },
    ],
    { duration: 550, easing: SPRING },
  );
}
