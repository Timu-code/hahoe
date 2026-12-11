/**
 * A short notice on an AI site's page. It sits just above the chat box it is about, so it does not
 * cover the text that was just pasted; without one it sits at the bottom of the page.
 * It lives in a closed shadow root so the page's CSS cannot change it, and is styled through
 * element.style because a page's CSP may block <style>.
 * It never shows the pasted text, only counts and advice.
 */
export type ToastKind = 'info' | 'warn' | 'error';

/** The side panel's colors: indigo for news, the masks' ochre for warnings, rouge for what was stopped */
const COLORS: Record<ToastKind, { bg: string; ink: string }> = {
  info: { bg: '#1d2754', ink: '#eef0f8' },
  warn: { bg: '#d9a13b', ink: '#3e2a05' },
  error: { bg: '#b4322a', ink: '#ffffff' },
};

/** The side panel's typeface when the browser has it (the extension's own copy does not reach the page) */
export const FONT_FAMILY = '"Pretendard Variable", Pretendard, -apple-system, "Malgun Gothic", sans-serif';

const SVG = 'http://www.w3.org/2000/svg';
const EDGE = 16;
/** How long the notice stays after the pointer leaves it */
const AFTER_HOVER_MS = 3000;

let box: HTMLDivElement | null = null;
let message: HTMLSpanElement;
let timer: ReturnType<typeof setTimeout> | undefined;
let hideAfter = 0;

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

/** The panel's mask on its indigo tile, so the notice says whose it is on any of the three colors */
export const logo = () =>
  svg('0 0 64 64', 20, [
    { tag: 'rect', width: '64', height: '64', rx: '14', fill: '#1d2754' },
    { tag: 'path', d: 'M32 6C43 6 50 13 50 24c0 7-2 12-4 16-3 4-8 5-14 5s-11-1-14-5c-2-4-4-9-4-16C14 13 21 6 32 6z', fill: '#d9a13b' },
    { tag: 'path', d: 'M18 18.5q5-5 11-1M35 17.5q6-4 11 1', fill: 'none', stroke: '#1d2754', 'stroke-width': '3.4', 'stroke-linecap': 'round' },
    { tag: 'path', d: 'M20 26q4-4 8 0M36 26q4-4 8 0', fill: 'none', stroke: '#1d2754', 'stroke-width': '2.6', 'stroke-linecap': 'round' },
    { tag: 'path', d: 'M21.5 32.5h21q-2.5 8-10.5 8t-10.5-8z', fill: '#1d2754' },
    { tag: 'path', d: 'M19.5 47.5q12.5 4 25 0-2.5 9-12.5 9t-12.5-9z', fill: '#d9a13b' },
  ]);

function hide() {
  clearTimeout(timer);
  if (box) box.style.display = 'none';
}

/** Hide the notice if it still says text, so a notice that waits for news does not stay when none comes */
export function dismiss(text: string): void {
  if (box && box.style.display !== 'none' && message.textContent === text) hide();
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
    gap: '10px',
    boxSizing: 'border-box',
    width: 'max-content',
    maxWidth: `min(480px, calc(100vw - ${EDGE * 2}px))`,
    padding: '10px 8px 10px 12px',
    borderRadius: '12px',
    boxShadow: '0 6px 24px rgba(23, 28, 51, 0.28)',
    font: `500 14px/1.55 ${FONT_FAMILY}`,
    wordBreak: 'keep-all',
    overflowWrap: 'break-word',
  } satisfies Partial<CSSStyleDeclaration>);

  const mark = logo();
  mark.style.marginTop = '1px';
  // The live region holds the message alone, so the close button's name is not read out with it.
  // The logo is hidden from screen readers, so the name it shows is said in words they read whole.
  const region = document.createElement('span');
  region.setAttribute('role', 'status');
  region.setAttribute('aria-atomic', 'true');
  Object.assign(region.style, { flex: '1', minWidth: '0', alignSelf: 'center' } satisfies Partial<CSSStyleDeclaration>);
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

  const close = document.createElement('button');
  close.type = 'button';
  close.setAttribute('aria-label', '닫기');
  close.title = '닫기';
  Object.assign(close.style, {
    flex: 'none',
    display: 'grid',
    placeItems: 'center',
    width: '24px',
    height: '24px',
    margin: '0',
    padding: '0',
    border: '0',
    borderRadius: '6px',
    background: 'transparent',
    color: 'inherit',
    opacity: '0.7',
    cursor: 'pointer',
  } satisfies Partial<CSSStyleDeclaration>);
  close.append(
    svg('0 0 16 16', 14, [{ tag: 'path', d: 'M4 4l8 8M12 4l-8 8', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' }]),
  );
  close.addEventListener('click', hide);
  close.addEventListener('mouseenter', () => (close.style.opacity = '1'));
  close.addEventListener('mouseleave', () => (close.style.opacity = '0.7'));

  // Held while the pointer is on it, so a long warning can be read to the end
  box.addEventListener('mouseenter', () => clearTimeout(timer));
  box.addEventListener('mouseleave', () => {
    if (hideAfter > 0) timer = setTimeout(hide, AFTER_HOVER_MS);
  });

  box.append(mark, region, close);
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

/**
 * Show a notice. ms = 0 keeps it until the next one or until it is closed.
 * anchor: the text box the notice is about.
 */
export function notify(text: string, kind: ToastKind = 'info', ms = 5000, anchor?: Element | null): void {
  const el = ensureBox();
  message.textContent = text;
  el.style.background = COLORS[kind].bg;
  el.style.color = COLORS[kind].ink;
  const shown = el.style.display !== 'none';
  el.style.display = 'flex';
  el.style.transform = 'translateX(-50%)';
  place(el, anchor);
  hideAfter = ms;
  clearTimeout(timer);
  if (ms > 0) timer = setTimeout(hide, ms);
  // Placed again once the pasted text is in, so a chat box that grew is measured at its new size
  requestAnimationFrame(() => place(el, anchor));
  // A new notice rises a few pixels into place; one that replaces another just changes its words
  if (shown || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.animate(
    [
      { opacity: 0, transform: 'translate(-50%, 4px)' },
      { opacity: 1, transform: 'translateX(-50%)' },
    ],
    { duration: 150, easing: 'ease-out' },
  );
}
