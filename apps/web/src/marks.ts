/** What the found values of a text share on the page and in the extension's side panel */
import type { Source, Span } from '@hahoe/core';
import { SHARED } from '@hahoe/texts';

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
