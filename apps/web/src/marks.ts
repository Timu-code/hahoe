/** What the found values of a text share on the page and in the extension's side panel */
import type { Source, Span } from '@hahoe/core';
import { SHARED } from '@hahoe/texts';
import { tie } from './motion';

/** Choices are keyed by type and value, so the same value flips everywhere at once. */
export const keyOf = (text: string, s: Span) => `${s.type}\u0000${text.slice(s.start, s.end)}`;

/** The tooltip on a found value: what it is, how it was found, and what a click does to every copy of it */
export function spanTitle(value: string, kind: string, source: Source, score: number, on: boolean): string {
  const how =
    source === 'model'
      ? SHARED.byModel(Math.round(score * 100))
      : source === 'rule'
        ? SHARED.byRule
        : SHARED.byAlways;
  return SHARED.spanTitle(value, kind, how, on);
}

/** A placeholder as it is written, so selecting and copying it gives [이름1]; its brackets are coloured apart */
export function placeholderParts(tag: string): Node[] {
  const bracket = (text: string) => Object.assign(document.createElement('i'), { textContent: text });
  // A made-up value has no brackets
  if (!tag.startsWith('[')) return [document.createTextNode(tag)];
  return [bracket(tag.slice(0, 1)), document.createTextNode(tag.slice(1, -1)), bracket(tag.slice(-1))];
}

/**
 * Shows which value stands where: with the pointer or the keyboard on an element with data-twin (the original
 * value), the others with the same one are ringed, in the text, the mapping and the answer, and tied to it.
 */
export function linkTwins(): void {
  let at: Element | null = null;
  const link = (target: EventTarget | null) => {
    const from = target instanceof Element ? target.closest<HTMLElement>('[data-twin]') : null;
    if (from === at) return;
    at = from;
    for (const el of document.querySelectorAll('.twin')) el.classList.remove('twin');
    if (!from) return tie();
    const twins = [...document.querySelectorAll(`[data-twin="${CSS.escape(from.dataset.twin!)}"]`)].filter((el) => el !== from);
    for (const el of twins) el.classList.add('twin');
    // Between the mapping and the texts; two places in one text are only ringed
    tie(from, from.matches('.tile') ? twins : twins.filter((el) => el.matches('.tile')));
  };
  // A finger leaves nothing under it to point with
  document.addEventListener('pointerover', (e) => e.pointerType !== 'touch' && link(e.target));
  document.documentElement.addEventListener('pointerleave', () => link(null));
  document.addEventListener('focusin', (e) => link((e.target as Element).matches(':focus-visible') ? e.target : null));
  document.addEventListener('focusout', () => link(null));
}

/**
 * The found value an arrow, Home or End key moves to. The values are one stop in the tab order, so a
 * long text does not take dozens of Tab presses to get past.
 */
export function stepMark(root: Element, from: EventTarget | null, key: string): HTMLElement | undefined {
  const marks = [...root.querySelectorAll<HTMLElement>('mark')];
  const at = marks.indexOf(from as HTMLElement);
  if (at < 0) return undefined;
  const steps: Record<string, number> = {
    ArrowRight: at + 1,
    ArrowDown: at + 1,
    ArrowLeft: at - 1,
    ArrowUp: at - 1,
    Home: 0,
    End: marks.length - 1,
  };
  const to = steps[key];
  return to === undefined ? undefined : marks[Math.max(0, Math.min(to, marks.length - 1))];
}
