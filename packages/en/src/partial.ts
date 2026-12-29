/**
 * Partial masking (#59) of English values. What stays visible is in the middle or at the end of them: the town and the state
 * of 214 Maple Street, Springfield, IL 62704, and the year of March 14, 1990. So a value is cut into the parts to mask.
 */
import type { Span } from '@hahoe/core';
import { LIKE_BUILDING, NO_TOWN, ONLY_FLAT, STREET_GOES_ON, TOWN_IN_ADDRESS, TOWN_OR_STREET } from './rules';

/** A year at the end, after a day or a month */
const YEAR = /(?<=[\p{L}\p{N}])\W{1,3}(?:18|19|20)\d\d$/u;

type Part = Pick<Span, 'type' | 'start' | 'end'>;

/** The parts of a value to mask, by their place in it */
function partsOf(type: string, value: string): Part[] {
  const year = type === 'BIRTHDATE' ? YEAR.exec(value) : null;
  if (year) return [{ type, start: 0, end: year.index }];
  const town = type === 'ADDRESS' ? TOWN_IN_ADDRESS.exec(value) : null;
  if (!town || !isTown(town, value.slice(0, town.index))) return [{ type, start: 0, end: value.length }];
  const at = town.indices![3];
  return [{ type, start: 0, end: town.index }, ...(at ? [{ type: 'ZIPCODE', start: at[0], end: at[1] }] : [])];
}

/** A flat whose number is a word: Suite Five, Apt AA. Not Flat Rock, a town. */
const FLAT_IN_WORDS = /^(?:apartment|apt|flat(?! (?:gap|lick|rock|top)$)|floor|fl|level|room|rm|ste|suite|unit)\.? /i;

/** Whether what was read as the town is one, and no building or street, which has to be masked */
function isTown([, name = '', state, code]: RegExpExecArray, before: string): boolean {
  const noTown = NO_TOWN.test(name) && !(state && LIKE_BUILDING.test(name));
  const onlyFlat = ONLY_FLAT.test(before);
  if (STREET_GOES_ON.test(name) || FLAT_IN_WORDS.test(name)) return false;
  return state ? !noTown || (TOWN_OR_STREET.test(name) && !onlyFlat) : !!code && !noTown && !onlyFlat;
}

/** The spans to mask when these types are masked in part only */
export const cutForPartial = (text: string, spans: readonly Span[], partial: ReadonlySet<string>): Span[] =>
  spans.flatMap((s) => (partial.has(s.type) ? partsOf(s.type, text.slice(s.start, s.end)).map((p) => ({ ...s, ...p, start: s.start + p.start, end: s.start + p.end })) : [s]));
