/**
 * The first start of the Windows program, in three steps over the whole window: what it does, with the language and
 * the look, the two shortcuts, and what a text turns into. Shown until it was gone through or left once.
 */
import { PROGRAM } from '@hahoe/texts';
import { placeholderParts } from '@hahoe/ui/marks';
import { calm, SPRING } from '@hahoe/ui/motion';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** 'open' until it is over, also when the page opens again in another language. Only that is stored. */
const KEY = 'hahoe-guide';

/** Nothing is stored on a first start. Who comes from a version without the guide has settings, and knows the shortcuts. */
function wanted(): boolean {
  try {
    if (localStorage.length === 0) localStorage.setItem(KEY, 'open');
    return localStorage.getItem(KEY) === 'open';
  } catch {
    return false; // Storage can be blocked; it would then come at every start
  }
}

/** A list of the settings, to choose from here as well */
function twin(id: string): HTMLElement | null {
  const list = document.getElementById(id) as HTMLSelectElement | null;
  if (!list) return null;
  const copy = Object.assign(document.createElement('select'), { id: `guide-${id}` });
  copy.append(...[...list.options].map((o) => o.cloneNode(true)));
  copy.value = list.value;
  copy.addEventListener('change', () => {
    list.value = copy.value;
    list.dispatchEvent(new Event('change'));
  });
  const row = Object.assign(document.createElement('div'), { className: 'line' });
  row.append(Object.assign(document.createElement('label'), { htmlFor: copy.id, textContent: list.labels[0]!.textContent }), copy);
  return row;
}

/** After the settings have their lists, and before anything of them is stored */
export function setUpGuide(): void {
  if (!wanted()) return;
  const guide = byId<HTMLDialogElement>('guide');
  const next = byId<HTMLButtonElement>('guide-next');
  const skip = byId('guide-skip');
  const steps = [...guide.querySelectorAll<HTMLElement>('[data-step]')];
  const dots = [...byId('guide-dots').children] as HTMLButtonElement[];

  byId('guide-choices').append(...['language', 'look'].map(twin).filter((row) => row !== null));
  const [before, after] = [byId('guide-before'), byId('guide-after')];
  for (const [text, tag] of PROGRAM.shown) {
    const mark = (...inside: (string | Node)[]) => {
      const el = Object.assign(document.createElement('mark'), { className: 'on' });
      el.append(...inside);
      return el;
    };
    before.append(tag ? mark(text) : text);
    after.append(tag ? mark(...placeholderParts(tag)) : text);
  }

  let at = 0;
  function show(to: number) {
    const from = at;
    at = to;
    steps.forEach((step, i) => (step.hidden = i !== at));
    dots.forEach((dot, i) => (i === at ? dot.setAttribute('aria-current', 'step') : dot.removeAttribute('aria-current')));
    guide.setAttribute('aria-labelledby', steps[at]!.querySelector('h2')!.id);
    const last = at === steps.length - 1;
    next.textContent = last ? PROGRAM.begin : PROGRAM.next;
    skip.hidden = last;
    if (from !== at && !calm()) steps[at]!.animate([{ transform: `translateX(${Math.sign(at - from) * 40}px)`, opacity: 0 }, { transform: 'none' }], { duration: 450, easing: SPRING });
  }
  next.addEventListener('click', () => (at < steps.length - 1 ? show(at + 1) : guide.close()));
  skip.addEventListener('click', () => guide.close());
  // The window itself has the focus at first, without a ring around a button
  guide.addEventListener('keydown', (e) => e.key === 'Enter' && e.target === guide && next.click());
  dots.forEach((dot, i) => dot.addEventListener('click', () => show(i)));
  // Also with Escape, and when a shortcut was used meanwhile (program-screen.ts)
  guide.addEventListener('close', () => {
    try {
      localStorage.setItem(KEY, 'done');
    } catch {
      // Storage can be blocked; it is then not shown at all
    }
  });
  show(0);
  guide.showModal();
  guide.focus();
}
