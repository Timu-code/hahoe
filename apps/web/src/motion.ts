/**
 * A value travelling between the text, the mapping and the answer. Motion only shows where a value went:
 * the page is already in its end state, so anything read or copied meanwhile is right.
 */

/** Whether the system asks for less motion: then things show where they end */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where an element is on screen, or nothing when it is not shown, such as on a closed sheet */
export function placeOf(el: Element | null | undefined): DOMRect | null {
  const box = el?.getBoundingClientRect();
  return box && box.width > 0 ? box : null;
}

/** Points on the way, close enough together that the straight lines between them read as a curve */
const POINTS = 24;

/**
 * Moves an element in from where its value was, along an arc: it leaves sideways and falls into the mapping,
 * or rises first on its way back. A longer way takes longer, and a slight turn makes it read as one object.
 */
export function flyIn(el: Element | null | undefined, from: DOMRect | null, turn = 0, delay = 0) {
  const to = placeOf(el);
  if (!el || !to || !from || calm()) return;
  const x = from.left - to.left;
  const y = from.top - to.top;
  const falls = y < 0;
  const frames = Array.from({ length: POINTS + 1 }, (_, i) => {
    const t = (i / POINTS) ** 0.8;
    const eased = t * t * (3 - 2 * t);
    const ahead = 1 - (1 - eased) ** 1.5;
    const behind = eased ** 1.5;
    const left = x * (1 - (falls ? ahead : behind));
    const top = y * (1 - (falls ? behind : ahead));
    return { transform: `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px) rotate(${(turn * Math.sin(Math.PI * eased)).toFixed(2)}deg)` };
  });
  el.animate(frames, { duration: Math.min(760, 400 + Math.hypot(x, y) * 0.6), delay, fill: 'backwards' });
}

/** Moves under way, which the next one takes over */
const gliding = new WeakMap<Element, Animation>();

/** Where things are, to call before a change. Returns what moves them from there to where the change put them. */
export function glide(els: Iterable<Element>): () => void {
  if (calm()) return () => {};
  const before = [...els].map((el) => [el, placeOf(el)] as const);
  return () => {
    // From where each one is seen now, to where it is without the move it was still making
    for (const [el] of before) gliding.get(el)?.cancel();
    const moved = before.map(([el, from]) => [el, from, el.isConnected ? placeOf(el) : null] as const);
    for (const [el, from, to] of moved) {
      const x = from && to ? from.left - to.left : 0;
      const y = from && to ? from.top - to.top : 0;
      if (Math.hypot(x, y) < 1) continue;
      const frames = [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }];
      gliding.set(el, el.animate(frames, { duration: 280, easing: 'cubic-bezier(0.2, 0, 0, 1)' }));
    }
  };
}

/** Past its end and back, as --spring in packages/theme/motion.css */
export const SPRING = 'linear(0, 0.3 6%, 0.78 14%, 1.06 21%, 1.17 28%, 1.16 33%, 1.06 43%, 0.985 54%, 0.97 62%, 0.995 75%, 1.005 85%, 1)';

/** A tile hops as its value leaves for the answer */
export function hop(el: Element | null | undefined, delay = 0) {
  if (calm()) return;
  const frames = [{ transform: 'none' }, { transform: 'translateY(-8px) rotate(-3deg)' }, { transform: 'translateY(1px) rotate(1deg)' }, { transform: 'none' }];
  el?.animate(frames, { duration: 420, delay, easing: 'ease-in-out' });
}

/** Something new to read, such as a count that changed */
export function pop(el: Element) {
  if (!calm()) el.animate([{ transform: 'scale(1.25)' }, { transform: 'none' }], { duration: 450, easing: SPRING });
}

/** A layer over the page for what is only drawn: never read out, and never in the way of the pointer */
function overlay(el: HTMLElement | SVGElement) {
  el.classList.add('drawn');
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, { position: 'fixed', zIndex: '9', pointerEvents: 'none' });
  document.body.append(el);
}

/** More than this many at once are only seen as a blur */
const MOST_HOPPING = 40;
const COLOURS = ['--bracket', '--primary', '--butter', '--link'];

/** Copied: brackets fly out of the button, and what was copied hops from its first value to its last */
export function cheer(button: Element | null | undefined, copied: Iterable<Element> = []) {
  if (calm()) return;
  [...copied].slice(0, MOST_HOPPING).forEach((el, i) => hop(el, i * 45));
  const from = placeOf(button);
  if (!from) return;
  for (let i = 0; i < 14; i++) {
    const bit = document.createElement('span');
    bit.textContent = '[]'[i % 2]!;
    overlay(bit);
    Object.assign(bit.style, {
      left: `${from.left + from.width * (0.15 + 0.7 * Math.random())}px`,
      top: `${from.top + from.height / 4}px`,
      color: `var(${COLOURS[i % COLOURS.length]})`,
      font: `750 ${14 + Math.random() * 10}px/1 'Pretendard Variable', sans-serif`,
    });
    const x = (Math.random() - 0.5) * 200;
    const up = 50 + Math.random() * 70;
    const turn = (Math.random() - 0.5) * 540;
    bit.animate(
      [
        { transform: 'scale(0.4)', easing: 'cubic-bezier(0.1, 0.7, 0.4, 1)' },
        { transform: `translate(${x * 0.6}px, ${-up}px) rotate(${turn * 0.6}deg)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
        { transform: `translate(${x}px, ${60 - up / 2}px) rotate(${turn}deg)`, opacity: 0 },
      ],
      { duration: 800 + Math.random() * 300 },
    ).onfinish = () => bit.remove();
  }
}

/** Notes where the tiles are, and returns what drops them off the page once they are gone: their colour alone, never a value */
export function drop(tiles: Iterable<Element>): () => void {
  if (calm()) return () => {};
  const places = [...tiles].slice(0, MOST_HOPPING).map(placeOf);
  return () => {
    for (const [i, at] of places.entries()) {
      if (!at) continue;
      const blank = document.createElement('span');
      overlay(blank);
      Object.assign(blank.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px`, borderRadius: '10px', background: 'var(--butter)' });
      const end = `translate(${(Math.random() - 0.5) * 160}px, ${innerHeight - at.top + 80}px) rotate(${(Math.random() - 0.5) * 140}deg)`;
      blank.animate([{ transform: 'none' }, { transform: 'translateY(-14px) rotate(3deg)', offset: 0.2 }, { transform: end }], {
        duration: 750,
        delay: Math.min(i * 40, 400),
        easing: 'cubic-bezier(0.5, 0, 0.8, 0.5)',
        fill: 'backwards',
      }).onfinish = () => blank.remove();
    }
  };
}

let threads: SVGSVGElement | undefined;

/** The way from one element to the other, or none while the other is scrolled out of its box or under something else */
function wayTo(from: Element, el: Element): string {
  const a = placeOf(from);
  const b = placeOf(el);
  if (!a || !b || !el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2))) return '';
  // A tile may be a whole row, with its value at one end
  const middle = (of: Element, at: DOMRect) => {
    const value = placeOf(of.querySelector('.tile-value')) ?? at;
    return value.left + value.width / 2;
  };
  const down = a.top < b.top;
  const [y1, y2] = down ? [a.bottom, b.top] : [a.top, b.bottom];
  const apart = Math.abs(y2 - y1);
  const bend = (down ? 1 : -1) * Math.max(24, apart / 2);
  const [x1, x2] = [middle(from, a), middle(el, b)];
  return `M${x1} ${y1}C${x1} ${y1 + bend} ${x2} ${y2 - bend} ${x2} ${y2}`;
}

/** Ties a value to where it stands: a thread from one element to each of the others that can be seen. Without them it goes. */
export function tie(from?: Element | null, others: readonly Element[] = []) {
  threads?.remove();
  threads = undefined;
  if (!from || others.length === 0 || calm()) return;
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const paths = others.slice(0, 12).map((el) => {
    const path = document.createElementNS(NS, 'path');
    for (const [name, value] of Object.entries({ pathLength: '1', fill: 'none', stroke: 'currentColor', 'stroke-width': '2.5', 'stroke-linecap': 'round', 'stroke-dasharray': '1' })) path.setAttribute(name, value);
    path.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
    svg.append(path);
    return [el, path] as const;
  });
  overlay(svg);
  Object.assign(svg.style, { inset: '0', width: '100%', height: '100%', color: 'var(--bracket)' });
  threads = svg;
  // Its ends may still be on their way, hop, or scroll: it holds on to them
  const follow = () => {
    if (threads !== svg) return;
    if (!from.isConnected) return tie();
    for (const [el, path] of paths) path.setAttribute('d', wayTo(from, el));
    requestAnimationFrame(follow);
  };
  follow();
}

/** Changes the whole screen, such as to the dark one, from the button outwards */
export function spread(button: Element, change: () => void) {
  const at = placeOf(button);
  if (!at || calm() || !document.startViewTransition) return change();
  const x = at.left + at.width / 2;
  const y = at.top + at.height / 2;
  const far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  // A second press while the first still spreads skips to its end, which rejects ready
  document.startViewTransition(change).ready.then(
    () =>
      document.documentElement.animate([{ clipPath: `circle(0 at ${x}px ${y}px)` }, { clipPath: `circle(${far}px at ${x}px ${y}px)` }], {
        duration: 550,
        easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
        pseudoElement: '::view-transition-new(root)',
      }),
    () => {},
  );
}

/** Between one value and the next */
const STEP = 180;
/** More than this many at once would keep the user waiting: the rest move together with the last */
const MOST = 8;

/**
 * Calls land() for one item after another, with the rest in the last call. Returns a way to stop, for when
 * something else takes over the screen.
 */
export function oneByOne<T>(items: readonly T[], wait: number, land: (items: readonly T[]) => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const next = (i: number) => {
    const last = i >= MOST - 1 || i >= items.length - 1;
    land(last ? items.slice(i) : [items[i]!]);
    if (!last) timer = setTimeout(next, STEP, i + 1);
  };
  timer = setTimeout(next, wait, 0);
  return () => clearTimeout(timer);
}
