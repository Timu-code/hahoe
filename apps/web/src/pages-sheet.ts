/** The sheet that shows a picture or a PDF as it will be saved, where the user paints over what was missed */
import type { MaskedSpan } from '@hahoe/core';
import type { PageBox, Pages } from '@hahoe/files/pages';
import { PAGE } from '@hahoe/texts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** A drag shorter than this, in pixels of the screen, is a click */
const SHORTEST_DRAG = 5;

/** Shows the pages, adding to `painted` what the user paints. Answers whether to save. */
export function reviewPages(pages: Pages, spans: readonly MaskedSpan[], painted: PageBox[]): Promise<boolean> {
  const sheet = byId<HTMLDialogElement>('pages-sheet');
  const view = byId('page-view');
  const undo = byId<HTMLButtonElement>('page-undo');
  const before = byId<HTMLButtonElement>('page-before');
  const after = byId<HTMLButtonElement>('page-after');
  const save = byId<HTMLButtonElement>('page-save');
  const over = new AbortController();
  const { signal } = over;
  let page = 0;
  let canvas: HTMLCanvasElement | undefined;
  let drawing = 0;

  const draw = async () => {
    const mine = ++drawing;
    before.disabled = page === 0;
    after.disabled = page === pages.count - 1;
    byId('page-count').textContent = `${page + 1} / ${pages.count}`;
    undo.hidden = !painted.some((b) => b.page === page);
    const next = await pages.paint(page, spans, painted);
    if (mine !== drawing || signal.aborted) return;
    next.setAttribute('role', 'img');
    next.setAttribute('aria-label', PAGE.maskedPage(page + 1));
    view.replaceChildren(next);
    canvas = next;
  };
  const turn = (by: number) => {
    page += by;
    view.scrollTop = 0;
    void draw();
  };

  return new Promise((resolve, reject) => {
    let saving = false;
    const listen = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, on: (e: HTMLElementEventMap[K]) => void) => el.addEventListener(type, on, { signal });

    listen(before, 'click', () => turn(-1));
    listen(after, 'click', () => turn(1));
    listen(undo, 'click', () => {
      painted.splice(painted.findLastIndex((b) => b.page === page), 1);
      void draw();
    });
    listen(save, 'click', () => {
      saving = true;
      sheet.close();
    });
    for (const close of sheet.querySelectorAll<HTMLElement>('.sheet-close')) listen(close, 'click', () => sheet.close());
    listen(sheet, 'close', () => {
      over.abort();
      view.replaceChildren();
      resolve(saving);
    });

    listen(view, 'pointerdown', (e) => {
      if (!canvas || e.target !== canvas || e.button !== 0) return;
      const on = canvas;
      const mark = Object.assign(document.createElement('div'), { className: 'page-mark' });
      const frame = on.getBoundingClientRect();
      const inside = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
      const box = (to: PointerEvent) => {
        const [x, y] = [inside(to.clientX, frame.left, frame.right), inside(to.clientY, frame.top, frame.bottom)];
        return { left: Math.min(x, e.clientX), top: Math.min(y, e.clientY), width: Math.abs(x - e.clientX), height: Math.abs(y - e.clientY) };
      };
      const drag = new AbortController();
      const stop = () => {
        drag.abort();
        mark.remove();
      };
      on.setPointerCapture(e.pointerId);
      const during = { signal: AbortSignal.any([signal, drag.signal]) };
      on.addEventListener(
        'pointermove',
        (to) => {
          const { left, top, width, height } = box(to);
          Object.assign(mark.style, { left: `${left - frame.left + on.offsetLeft}px`, top: `${top - frame.top + on.offsetTop}px`, width: `${width}px`, height: `${height}px` });
          view.append(mark);
        },
        during,
      );
      // The browser took the drag for scrolling
      on.addEventListener('pointercancel', stop, during);
      on.addEventListener(
        'pointerup',
        (to) => {
          stop();
          const { left, top, width, height } = box(to);
          if (Math.max(width, height) < SHORTEST_DRAG) return;
          const scale = on.width / frame.width;
          const [x0, y0] = [(left - frame.left) * scale, (top - frame.top) * scale];
          painted.push({ page, x0, y0, x1: x0 + width * scale, y1: y0 + height * scale });
          void draw();
        },
        during,
      );
    });

    byId('page-turn').hidden = pages.count === 1;
    draw().then(
      () => {
        if (signal.aborted) return;
        sheet.showModal();
        save.focus();
      },
      (err: unknown) => {
        over.abort();
        reject(err as Error);
      },
    );
  });
}
