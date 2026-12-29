/** The sheet that shows a picture or a PDF as it will be saved, where the user paints over what was missed, by dragging or with the keyboard */
import type { MaskedSpan } from '@hahoe/core';
import type { PageBox, Pages } from '@hahoe/files/pages';
import { PAGE } from '@hahoe/texts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** A drag shorter than this, in pixels of the screen, is a click */
const SHORTEST_DRAG = 5;
/** How far an arrow key moves the box, or a side of it, in the same pixels */
const STEP = 5;
const ARROWS: Record<string, [x: number, y: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const inside = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const newMark = () => Object.assign(document.createElement('div'), { className: 'page-mark' });

/** Shows the pages, adding to `painted` what the user paints. Answers whether to save. Shows nothing if they are not `wanted` any more. */
export function reviewPages(pages: Pages, spans: readonly MaskedSpan[], painted: PageBox[], wanted: () => boolean): Promise<boolean> {
  const sheet = byId<HTMLDialogElement>('pages-sheet');
  const view = byId('page-view');
  const undo = byId<HTMLButtonElement>('page-undo');
  const before = byId<HTMLButtonElement>('page-before');
  const after = byId<HTMLButtonElement>('page-after');
  const save = byId<HTMLButtonElement>('page-save');
  const over = new AbortController();
  const { signal } = over;
  let fail = (_: unknown) => {};
  let page = 0;
  let canvas: HTMLCanvasElement | undefined;
  let drawing = 0;
  /** The box put down with the keyboard, not painted yet */
  let held: { mark: HTMLElement; box: Box } | undefined;
  const drop = () => {
    held?.mark.remove();
    held = undefined;
  };

  const draw = async () => {
    const mine = ++drawing;
    drop();
    before.disabled = page === 0;
    after.disabled = page === pages.count - 1;
    // Nobody can have looked at a page that is not there yet
    if (Number(canvas?.dataset.page) !== page) save.disabled = true;
    let next: HTMLCanvasElement;
    try {
      next = await pages.paint(page, spans, painted);
    } catch (err) {
      if (mine === drawing && !signal.aborted) fail(err);
      return;
    }
    if (mine !== drawing || signal.aborted) return;
    byId('page-count').textContent = `${page + 1} / ${pages.count}`;
    save.disabled = false;
    next.setAttribute('role', 'img');
    next.setAttribute('aria-label', PAGE.maskedPage(page + 1));
    next.dataset.page = String(page);
    // A box put down on the page before goes with it
    drop();
    view.replaceChildren(next);
    canvas = next;
    undo.hidden = !painted.some((b) => b.page === page);
  };
  const turn = (by: number) => {
    page += by;
    view.scrollTop = 0;
    void draw();
  };

  return new Promise((resolve, reject) => {
    let saving = false;
    fail = (err) => {
      over.abort();
      if (sheet.open) sheet.close();
      view.replaceChildren();
      reject(err as Error);
    };
    const listen = <K extends keyof HTMLElementEventMap>(el: HTMLElement, type: K, on: (e: HTMLElementEventMap[K]) => void) => el.addEventListener(type, on, { signal });

    listen(before, 'click', () => turn(-1));
    listen(after, 'click', () => turn(1));
    listen(undo, 'click', () => {
      const last = painted.findLastIndex((b) => b.page === Number(canvas?.dataset.page));
      if (last < 0) return;
      painted.splice(last, 1);
      // The picture still shows what is no longer painted
      save.disabled = true;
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

    /** A box around what to paint, in pixels of the page as it shows */
    const place = (mark: HTMLElement, on: HTMLElement, { left, top, width, height }: Box) => {
      Object.assign(mark.style, { left: `${left + on.offsetLeft}px`, top: `${top + on.offsetTop}px`, width: `${width}px`, height: `${height}px` });
      view.append(mark);
    };
    const paint = (on: HTMLCanvasElement, { left, top, width, height }: Box) => {
      const scale = on.width / on.getBoundingClientRect().width;
      // Not `page`: the page before still shows while the next one is drawn, and what is painted then is on it
      painted.push({ page: Number(on.dataset.page), x0: left * scale, y0: top * scale, x1: (left + width) * scale, y1: (top + height) * scale });
      void draw();
    };

    listen(view, 'pointerdown', (e) => {
      if (!canvas || e.target !== canvas || e.button !== 0 || !e.isPrimary) return;
      drop();
      const on = canvas;
      const mark = newMark();
      const frame = on.getBoundingClientRect();
      const box = (to: PointerEvent): Box => {
        const [x, y] = [inside(to.clientX, frame.left, frame.right), inside(to.clientY, frame.top, frame.bottom)];
        return { left: Math.min(x, e.clientX) - frame.left, top: Math.min(y, e.clientY) - frame.top, width: Math.abs(x - e.clientX), height: Math.abs(y - e.clientY) };
      };
      const drag = new AbortController();
      const stop = () => {
        drag.abort();
        mark.remove();
      };
      on.setPointerCapture(e.pointerId);
      const during = { signal: AbortSignal.any([signal, drag.signal]) };
      on.addEventListener('pointermove', (to) => to.isPrimary && place(mark, on, box(to)), during);
      // A second finger is there to zoom in
      on.addEventListener('pointerdown', stop, during);
      // The browser took the drag for scrolling or zooming
      on.addEventListener('pointercancel', (to) => to.isPrimary && stop(), during);
      on.addEventListener(
        'pointerup',
        (to) => {
          if (!to.isPrimary) return;
          stop();
          const drawn = box(to);
          if (Math.max(drawn.width, drawn.height) >= SHORTEST_DRAG) paint(on, drawn);
        },
        during,
      );
    });

    // The same with the keyboard: Enter puts a box down and paints it, the arrow keys move it, and with Shift size it
    listen(view, 'keydown', (e) => {
      if (!canvas || e.target !== view || e.ctrlKey || e.metaKey || e.altKey) return;
      const { offsetWidth: w, offsetHeight: h } = canvas;
      if (!held) {
        if (e.key !== 'Enter' || e.repeat) return;
        const [width, height] = [Math.min(96, w), Math.min(24, h)];
        // In the middle of the part that shows
        const left = inside(view.scrollLeft + (view.clientWidth - width) / 2 - canvas.offsetLeft, 0, w - width);
        const top = inside(view.scrollTop + (view.clientHeight - height) / 2 - canvas.offsetTop, 0, h - height);
        held = { mark: newMark(), box: { left, top, width, height } };
      } else if (e.key === 'Enter') {
        if (!e.repeat) paint(canvas, held.box);
      } else if (e.key === 'Escape') {
        drop();
      } else {
        const [x, y] = ARROWS[e.key] ?? [0, 0];
        if (!x && !y) return;
        const { box } = held;
        if (e.shiftKey) {
          box.width = inside(box.width + x * STEP, STEP, w - box.left);
          box.height = inside(box.height + y * STEP, STEP, h - box.top);
        } else {
          box.left = inside(box.left + x * STEP, 0, w - box.width);
          box.top = inside(box.top + y * STEP, 0, h - box.height);
        }
      }
      e.preventDefault();
      if (!held) return;
      place(held.mark, canvas, held.box);
      held.mark.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    // Left behind, it would look painted
    listen(view, 'focusout', () => drop());

    byId('page-turn').hidden = pages.count === 1;
    void draw().then(() => {
      if (signal.aborted) return;
      if (!wanted()) {
        over.abort();
        view.replaceChildren();
        return resolve(false);
      }
      sheet.showModal();
      save.focus();
    });
  });
}
