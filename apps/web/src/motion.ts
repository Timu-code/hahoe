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

/** A tile hops as its value leaves for the answer */
export function hop(el: Element | null | undefined) {
  if (calm()) return;
  el?.animate([{ transform: 'none' }, { transform: 'translateY(-4px)' }, { transform: 'none' }], { duration: 300, easing: 'ease-in-out' });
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
