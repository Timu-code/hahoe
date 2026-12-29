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

/** Past its end and back, as --spring in motion.css */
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
function overlay(el: HTMLElement) {
  el.classList.add('drawn');
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, { position: 'fixed', zIndex: '9', pointerEvents: 'none' });
  document.body.append(el);
}

/** More than this many at once are only seen as a blur */
const MOST_HOPPING = 40;
const COLOURS = ['--bracket', '--own', '--value-hover', '--tag-hover'];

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
      Object.assign(blank.style, { left: `${at.left}px`, top: `${at.top}px`, width: `${at.width}px`, height: `${at.height}px`, borderRadius: '10px', background: 'var(--value)' });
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

/** What fills with colour while it is pointed at (motion.css, and the rows of numbers in style.css) */
const FILLS = 'button, .store, .tally dl div';

/** Tells what fills with colour where the pointer came in and where it left, so the colour spreads from there */
export function fillFrom() {
  const tell = (e: PointerEvent) => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>(FILLS) : null;
    if (!el || (e.relatedTarget instanceof Node && el.contains(e.relatedTarget))) return;
    const at = el.getBoundingClientRect();
    el.style.setProperty('--x', `${e.clientX - at.left}px`);
    el.style.setProperty('--y', `${e.clientY - at.top}px`);
  };
  document.addEventListener('pointerover', tell);
  document.addEventListener('pointerout', tell);
}

/**
 * How long what was cleared can be brought back, as the line under the button runs out (.undo in motion.css).
 * The privacy policy names the time too (apps/web/privacy.html).
 */
export const BRING_BACK_MS = 10_000;

/** Changes the whole screen, such as to the dark one: the old screen fades into the new one (motion.css) */
export function fadeOver(change: () => void) {
  if (calm() || !document.startViewTransition) return change();
  // A second press while the first still fades skips to its end, which rejects ready
  document.startViewTransition(change).ready.catch(() => {});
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
