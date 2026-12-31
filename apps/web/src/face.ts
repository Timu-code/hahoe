/** The mark over the headline: its brackets open for a value that was found, turn it into its placeholder and close */
import { calm, pop } from '@hahoe/ui/motion';

/** Longer values would push the brackets apart too far */
const MOST = 14;

let show: ((value: string | null, tag: string) => void) | null = null;

/** Has the mark take in a value of the text, or show only its placeholder. Nothing happens where the mark is not on the page. */
export const faceHolds = (value: string | null, tag: string) => show?.(value, tag);

export function setUpFace(example: readonly [value: string, tag: string]) {
  if (calm()) return;
  const face = document.getElementById('face')!;
  const inside = face.querySelector('b')!;
  let timers: ReturnType<typeof setTimeout>[] = [];
  const stop = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const put = (text: string) => {
    inside.textContent = text;
    face.style.setProperty('--room', `${inside.offsetWidth + 20}px`);
  };
  const shut = () => face.classList.remove('open');
  const hold = (value: string | null, tag: string, stays = false) => {
    if (value && value.length > MOST) return;
    stop();
    // The brackets are those of the mark
    const name = tag.replace(/^\[|\]$/g, '');
    put(value ?? name);
    face.classList.add('open');
    timers.push(
      setTimeout(() => {
        put(name);
        if (value) pop(inside);
        if (!stays) timers.push(setTimeout(shut, 1200));
      }, 850),
    );
  };
  show = hold;

  face.addEventListener('pointerenter', () => {
    if (!face.classList.contains('open')) hold(...example, true);
  });
  face.addEventListener('pointerleave', () => {
    stop();
    shut();
  });

  // It looks where the pointer is: the bracket on that side goes first
  if (!matchMedia('(pointer: fine)').matches) return;
  let due = 0;
  addEventListener(
    'pointermove',
    (e) => {
      due ||= requestAnimationFrame(() => {
        due = 0;
        const box = face.getBoundingClientRect();
        if (box.bottom < 0) return;
        const side = (at: number, reach: number) => Math.max(-1, Math.min(1, at / reach));
        const x = side(e.clientX - box.left - box.width / 2, 420);
        const y = side(e.clientY - box.top - box.height / 2, 320);
        face.querySelectorAll('svg').forEach((half, i) => {
          half.style.translate = `${x * (i === Number(x > 0) ? 7 : 4)}px ${y * 5}px`;
        });
      });
    },
    { passive: true },
  );
}
