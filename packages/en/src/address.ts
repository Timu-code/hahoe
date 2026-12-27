import { createRuleDetector, type Span } from '@hahoe/core';
import { ADDRESS_FLAT, ADDRESS_TAIL, POSTCODES, SMALL_STREETS, SMALL_TAIL, STREETS } from './rules';

/** Where an address ends whose street ends at `end`: after the flat, the town, the state and the postal code that follow it */
export function addressEnd(text: string, end: number): number {
  const rest = text.slice(end, end + 160);
  const small = /\p{Ll}[^\p{L}]*$/u.test(text.slice(Math.max(0, end - 40), end)) && !/\p{Lu}/u.test(rest);
  const tail = (small ? SMALL_TAIL.exec(rest) : ADDRESS_TAIL.exec(rest)) ?? ADDRESS_FLAT.exec(rest);
  return tail ? end + tail[0].length : end;
}

/** A street that is written out ends its sentence with the full stop, while that of 'St.' belongs to it */
const STOPPED = /(?:street|avenue|road|boulevard|drive|lane|court|place|way|terrace|circle|parkway|highway|square|trail|close|crescent|gardens?|grove|mews|row|walk|rise|quay|hill|view|vale|wharf|park|green|loop|estate|heights|broadway)\.$/i;

const codes = createRuleDetector(POSTCODES);

/** Streets with a number and what belongs to them, and postal codes. Their edges are loose, so they count as finds of the model. */
export function findAddresses(text: string): Span[] {
  const out = (codes.detect(text) as Span[]).map((s) => ({ ...s, source: 'model' as const, score: 0.5 }));
  for (const re of [STREETS, SMALL_STREETS]) {
    for (const m of text.matchAll(re)) {
      const stopped = STOPPED.test(m[0]);
      const end = m.index + m[0].length - (stopped ? 1 : 0);
      const all = stopped ? end : addressEnd(text, end);
      out.push({ start: m.index, end: all, type: 'ADDRESS', source: 'model', score: all > end ? 0.75 : 0.55 });
    }
  }
  return out;
}

/** Between two parts of an address that the model found apart: 'Room 4477, Building 6, No. 98 Yanda Road' */
const APART = /^,? ?(?:(?:building|bldg|block|blk|tower|floor|level|unit|flat|room|no)\.? ?(?:(?:number|no\.?) ?)?)?$/i;
/** The number of a house that stands before its street: 'building number 12 on Corbel Street' */
const HOUSE = /^\d{1,4}\p{L}?$/u;
const HOUSED = /(?<!\p{L})(?:building|house|block|flat|unit|apartment|apt|level|floor|number|no)\.?(?: (?:number(?:ed)?|no\.?))? ?#?$/iu;
const ON = /^,? (?:on|at|in|of|along|off) (?:the )?$/i;

/** The parts of an address that stand beside each other become one before each is judged by itself, as a room alone is no address */
export function joinParts(text: string, spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    const last = out.at(-1);
    const gap = last?.type === 'ADDRESS' && s.start >= last.end ? text.slice(last.end, s.start) : null;
    const goesOn = gap !== null && ((s.type === 'ADDRESS' && APART.test(gap)) || ((s.type === 'ADDRESS' || s.type === 'PLACE') && ON.test(gap) && HOUSE.test(text.slice(last!.start, last!.end)) && HOUSED.test(text.slice(Math.max(0, last!.start - 24), last!.start))));
    if (goesOn) out[out.length - 1] = { ...last!, end: s.end, score: Math.max(last!.score, s.score) };
    else out.push(s);
  }
  return out;
}

const PARTS = new Set(['ADDRESS', 'ZIPCODE', 'PLACE']);
const NEXT = /^[ \t]*[,|]?[ \t]*(?:\r?\n[ \t>]*)?$/;

/** The parts of one address become one find, those of the model and those that the patterns find, with its town and postal code */
export function joinAddresses(text: string, spans: readonly Span[]): Span[] {
  const rest = spans.filter((s) => !PARTS.has(s.type));
  const parts = [...findAddresses(text), ...spans.filter((s) => PARTS.has(s.type))].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Span[] = [];
  /** Addresses that have their town already, so that what follows is the sentence that goes on */
  const whole = new Set<number>();
  for (const s of parts) {
    const last = out.at(-1);
    const gap = last && text.slice(last.end, s.start);
    // On the next line only the town and the code go on with it. Another street is another address.
    if (last && (s.start < last.end || (last.type === 'ADDRESS' && NEXT.test(gap!) && !(s.type === 'ADDRESS' && gap!.includes('\n'))))) {
      const type = last.type === 'ADDRESS' || s.type === 'ADDRESS' ? 'ADDRESS' : last.score > s.score ? last.type : s.type;
      out[out.length - 1] = { ...last, type, end: Math.max(last.end, s.end), score: Math.max(last.score, s.score) };
    } else out.push({ ...s });
    const now = out.at(-1)!;
    if (now.type !== 'ADDRESS' || whole.has(now.start)) continue;
    const end = addressEnd(text, now.end);
    if (end > now.end) whole.add(now.start);
    now.end = end;
  }
  return [...rest, ...out].sort((a, b) => a.start - b.start);
}
