/**
 * The original value of a placeholder on an AI site, in a small bubble: while the pointer rests on a
 * placeholder, or for the placeholders in text the user selects, with the mouse or the keyboard.
 *
 * The page's text is never changed and the value never goes into the page. The bubble lives in a
 * closed shadow root. Its host has no size and the bubble lets the pointer through, so the page cannot
 * measure it either: its width would tell how long the value is.
 * Only real pointer moves, clicks and key presses show it, so the page cannot call it up by itself.
 */
import { calm, SPRING } from '@hahoe/ui/motion';
import { C } from './colours';
import { TEXT_INPUTS } from './paste';
import { onMappingChange, onSettingsChange } from './store';
import { FONT_FAMILY } from './toast';

/** How long the pointer rests on a placeholder before its value shows, so passing over one shows nothing */
const REST_MS = 400;
/** A selection with more placeholders than this is likely being copied, which restores it anyway */
const MAX_SELECTED = 3;
/** How many text nodes of a selection are looked through */
const MAX_NODES = 200;
const EDGE = 8;
const GAP = 6;

export interface PeekOptions {
  /** Whether values may show now: the setting, and Hahoe being on for this site */
  readonly on: boolean;
  /** Where a text holds placeholders or made-up values */
  find(text: string): { start: number; end: number }[];
  /** The original value of one placeholder, or null when the mapping does not have it */
  lookup(placeholder: string): Promise<string | null>;
}

/** Where a bubble is about: the placeholder under the pointer, or a selection */
type About = 'pointer' | 'selection';

let find: PeekOptions['find'] = () => [];
let bubble: HTMLDivElement | null = null;
let shownFor: About | null = null;

function ensureBubble(): HTMLDivElement {
  if (bubble?.isConnected) return bubble;
  const host = document.createElement('hahoe-peek');
  Object.assign(host.style, {
    position: 'fixed',
    top: '0',
    left: '0',
    width: '0',
    height: '0',
    overflow: 'visible',
    pointerEvents: 'none',
    zIndex: '2147483647',
  } satisfies Partial<CSSStyleDeclaration>);
  const root = host.attachShadow({ mode: 'closed' });
  bubble = document.createElement('div');
  bubble.setAttribute('role', 'status');
  Object.assign(bubble.style, {
    position: 'fixed',
    display: 'none',
    pointerEvents: 'none',
    boxSizing: 'border-box',
    width: 'max-content',
    maxWidth: `min(360px, calc(100vw - ${EDGE * 2}px))`,
    padding: '7px 13px',
    borderRadius: '12px',
    // As dark as a tooltip, which the text of a chat never is, with a light edge for a dark site
    background: C.ink,
    color: C.panel,
    boxShadow: '0 0 0 1px rgba(255, 255, 255, 0.16), 0 8px 20px -6px rgba(27, 37, 85, 0.4)',
    font: `600 14px/1.5 ${FONT_FAMILY}`,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  } satisfies Partial<CSSStyleDeclaration>);
  root.append(bubble);
  document.documentElement.append(host);
  return bubble;
}

/** One line of the bubble: a value, after its placeholder when the bubble lists several */
interface Line {
  placeholder?: string;
  value: string;
}

/** Show the lines above `near`, or below it when there is no room above */
function show(lines: Line[], near: DOMRect, about: About): void {
  const box = ensureBubble();
  box.replaceChildren(
    ...lines.map(({ placeholder, value }) => {
      const line = document.createElement('div');
      if (placeholder) {
        const tag = document.createElement('span');
        tag.textContent = `${placeholder} `;
        tag.style.opacity = '0.7';
        line.append(tag);
      }
      line.append(value);
      return line;
    }),
  );
  const shown = box.style.display !== 'none';
  box.style.display = 'block';
  const { width, height } = box.getBoundingClientRect();
  const top = near.top - height - GAP >= EDGE ? near.top - height - GAP : near.bottom + GAP;
  const left = Math.min(Math.max(near.left, EDGE), window.innerWidth - width - EDGE);
  Object.assign(box.style, { top: `${top}px`, left: `${Math.max(left, EDGE)}px` });
  // It comes out of the placeholder
  if (!shown && !calm()) box.animate([{ opacity: 0, transform: `translateY(${top < near.top ? 10 : -10}px) scale(0.8)` }, { opacity: 1, transform: 'none' }], { duration: 400, easing: SPRING });
  shownFor = about;
}

function hide(about?: About): void {
  if (!bubble || (about && shownFor !== about)) return;
  bubble.style.display = 'none';
  bubble.textContent = '';
  shownFor = null;
}

/** The placeholder whose glyphs are under the point, if any */
function placeholderAt(x: number, y: number): { text: string; rect: DOMRect } | null {
  const caret = document.caretRangeFromPoint(x, y);
  const node = caret?.startContainer;
  if (!(node instanceof Text) || node.parentElement?.closest('hahoe-peek')) return null;
  const offset = caret!.startOffset;
  const p = find(node.data).find((f) => f.start <= offset && offset <= f.end);
  if (!p) return null;
  // The caret comes from the nearest text even when the point is past the end of a line
  const range = document.createRange();
  range.setStart(node, p.start);
  range.setEnd(node, p.end);
  for (const rect of range.getClientRects()) {
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return { text: node.data.slice(p.start, p.end), rect };
  }
  return null;
}

type Field = HTMLTextAreaElement | HTMLInputElement;

const isField = (el: Element | null): el is Field =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && TEXT_INPUTS.has(el.type));

/** What decides where the text in a text box wraps and sits, copied to the copy laid out below */
const LAYOUT = [
  'boxSizing', 'width', 'height', 'overflowY',
  'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
  'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
  'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
  'fontFamily', 'fontSize', 'fontStyle', 'fontVariant', 'fontWeight', 'fontStretch', 'fontFeatureSettings',
  'lineHeight', 'letterSpacing', 'wordSpacing', 'textTransform', 'textIndent', 'tabSize', 'direction',
  'whiteSpace', 'overflowWrap', 'wordBreak',
] as const;

/**
 * The placeholders in a text box and where they are on screen. A text box does not say where its
 * characters are, so its text is laid out once more in a hidden copy with the same box, font and
 * wrapping, put where the box is and moved by as much as the box is scrolled. The copy holds only
 * text the page already has, and is gone before anything else runs.
 */
function fieldSpots(field: Field): { text: string; rect: DOMRect }[] {
  const found = find(field.value).slice(0, MAX_NODES);
  if (found.length === 0) return [];
  const box = field.getBoundingClientRect();
  const css = getComputedStyle(field);
  const copy = document.createElement('div');
  for (const p of LAYOUT) copy.style[p] = css[p];
  Object.assign(copy.style, { position: 'fixed', left: `${box.left}px`, top: `${box.top}px`, margin: '0', visibility: 'hidden', pointerEvents: 'none' });
  // A line in an input box never wraps and sits in the middle of the box
  if (field instanceof HTMLInputElement) Object.assign(copy.style, { whiteSpace: 'pre', display: 'flex', alignItems: 'center', overflowY: 'hidden' });
  // The copy shows a scroll bar when the box does, so its lines wrap at the same width
  else if (field.scrollHeight > field.clientHeight) copy.style.overflowY = 'scroll';
  const text = document.createTextNode(field.value);
  copy.append(text);
  document.documentElement.append(copy);
  try {
    const range = document.createRange();
    return found.flatMap((p) => {
      range.setStart(text, p.start);
      range.setEnd(text, p.end);
      const at = field.value.slice(p.start, p.end);
      return [...range.getClientRects()].map((r) => ({ text: at, rect: new DOMRect(r.left - field.scrollLeft, r.top - field.scrollTop, r.width, r.height) }));
    });
  } finally {
    copy.remove();
  }
}

/** The last text box laid out, kept while it, its text and its place stay the same, as the pointer moves over it */
let laidOut: { field: Field; key: string; spots: { text: string; rect: DOMRect }[] } | null = null;

function spotsIn(field: Field): { text: string; rect: DOMRect }[] {
  const box = field.getBoundingClientRect();
  const key = [field.value, box.left, box.top, box.width, box.height, field.scrollLeft, field.scrollTop].join('\n');
  if (laidOut?.field !== field || laidOut.key !== key) laidOut = { field, key, spots: fieldSpots(field) };
  return laidOut.spots;
}

/** The placeholder under the point in a text box, as in a draft the AI wrote for the user to edit */
function placeholderInField(x: number, y: number): { text: string; rect: DOMRect } | null {
  let el = document.elementFromPoint(x, y);
  for (let inner = el?.shadowRoot?.elementFromPoint(x, y); inner && inner !== el; inner = el?.shadowRoot?.elementFromPoint(x, y)) el = inner;
  if (!isField(el) || !el.value) return null;
  return spotsIn(el).find(({ rect: r }) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) ?? null;
}

/** The placeholders a selection touches, in order, without repeats, and where they are */
function selectedPlaceholders(): { texts: string[]; rect: DOMRect } | null {
  const active = document.activeElement;
  // The selection inside a text box is not part of the page's text
  if (isField(active)) {
    const { selectionStart: from, selectionEnd: to, value } = active;
    if (from === null || to === null || from === to) return null;
    const touched = find(value).filter((p) => p.start < to && p.end > from);
    const texts = touched.map((p) => value.slice(p.start, p.end));
    // The bubble goes by the first placeholder selected, or by the box when that is scrolled out of sight
    const first = touched[0] && spotsIn(active).find((s) => s.text === texts[0]);
    const box = active.getBoundingClientRect();
    const near = first && first.rect.top >= box.top && first.rect.bottom <= box.bottom ? first.rect : box;
    return { texts: [...new Set(texts)], rect: near };
  }
  const selection = getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const root = range.commonAncestorContainer;
  const nodes: Text[] = [];
  if (root instanceof Text) nodes.push(root);
  else {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n && nodes.length < MAX_NODES; n = walker.nextNode()) {
      if (range.intersectsNode(n)) nodes.push(n as Text);
    }
  }
  const texts = new Set<string>();
  for (const node of nodes) {
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : node.data.length;
    for (const p of find(node.data)) if (p.start < to && p.end > from) texts.add(node.data.slice(p.start, p.end));
    if (texts.size > MAX_SELECTED) break;
  }
  return { texts: [...texts], rect: range.getBoundingClientRect() };
}

/** Show original values on this page as the pointer and the selection call for them. */
export function watchPlaceholders(options: PeekOptions): void {
  find = options.find;
  /** The placeholder under the pointer, as its text and place, so moving within it changes nothing */
  let under: string | null = null;
  let rest: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let selections = 0;
  /** The selection the bubble shows, and one closed with Esc, which stays closed until the selection changes */
  let shownSelection: string | null = null;
  let closed: string | null = null;

  const leave = () => {
    under = null;
    clearTimeout(rest);
    hide('pointer');
  };

  const point = (x: number, y: number) => {
    if (!options.on) return leave();
    const hit = placeholderAt(x, y) ?? placeholderInField(x, y);
    const id = hit && `${hit.text}@${Math.round(hit.rect.left)},${Math.round(hit.rect.top)}`;
    if (id === under) return;
    leave();
    if (!hit || !id) return;
    under = id;
    rest = setTimeout(async () => {
      const value = await options.lookup(hit.text).catch(() => null);
      if (under !== id || value === null || !options.on || shownFor === 'selection') return;
      show([{ value }], hit.rect, 'pointer');
    }, REST_MS);
  };

  window.addEventListener(
    'mousemove',
    (e) => {
      if (!e.isTrusted) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => point(e.clientX, e.clientY));
    },
    { capture: true, passive: true },
  );
  document.documentElement.addEventListener('mouseleave', leave);
  /** No value stays on the page once the user is elsewhere, or no longer wants to see any */
  const clear = () => {
    leave();
    selections++;
    hide();
  };
  window.addEventListener('blur', clear);
  onSettingsChange(clear);
  onMappingChange(clear);
  window.addEventListener('scroll', () => (leave(), hide()), { capture: true, passive: true });

  const peekSelection = async () => {
    const id = ++selections;
    const found = options.on ? selectedPlaceholders() : null;
    if (!found || found.texts.length === 0 || found.texts.length > MAX_SELECTED) return hide('selection');
    const key = `${found.texts.join('\n')}@${Math.round(found.rect.left)},${Math.round(found.rect.top)}`;
    if (key === closed) return;
    const values = await Promise.all(found.texts.map((t) => options.lookup(t).catch(() => null)));
    if (id !== selections || !options.on) return;
    const known = found.texts.flatMap((t, i) => (values[i] == null ? [] : [{ t, value: values[i]! }]));
    if (known.length === 0) return hide('selection');
    leave();
    show(
      known.length === 1 ? [{ value: known[0]!.value }] : known.map(({ t, value }) => ({ placeholder: t, value })),
      found.rect,
      'selection',
    );
    shownSelection = key;
  };
  for (const type of ['mouseup', 'keyup']) {
    window.addEventListener(type, (e) => e.isTrusted && setTimeout(() => void peekSelection()), true);
  }
  document.addEventListener('selectionchange', () => {
    closed = null;
    const active = document.activeElement;
    const inBox = active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement;
    if (shownFor === 'selection' && !inBox && getSelection()?.isCollapsed) {
      selections++;
      hide('selection');
    }
  });
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.isTrusted || e.key !== 'Escape' || !shownFor) return;
      if (shownFor === 'selection') closed = shownSelection;
      // A selection still looked up, as from a key pressed just before, must not show it again
      selections++;
      hide();
    },
    true,
  );
}
