import { asRead, PARTED } from './as-read';
import { occurrences } from './occurrences';
import { findPlaceholders } from './session';
import type { Detector, Source, Span } from './types';

const PRIORITY: Record<Source, number> = { user: 3, rule: 2, model: 1 };

/** Above this many values × characters, one pass over the text beats one search per value */
const ONE_PASS = 10_000_000;

/** From the first letter or digit to the last, so what is left of a value without the spaces and marks at its edges */
const HELD = /[\p{L}\p{N}](?:.*[\p{L}\p{N}])?/su;

/**
 * Keep one span wherever spans overlap.
 * Priority: user dictionary > rules > model, then the higher score, then the longer span.
 * A stronger find may cover only a part of a longer value, as a word always masked in an address. What is left of
 * that value stays masked, in pieces. But two finds of one source, or of one type, are two readings of the same
 * value: the weaker one goes whole. The words of the user are no reading, so they never take a value away.
 * `settled` spans, which do not overlap, stay as they are, and the others add only what those leave of them.
 */
export function mergeSpans(text: string, spans: readonly Span[], settled: readonly Span[] = []): Span[] {
  const sorted = spans
    .filter((s) => s.end > s.start)
    .sort(
      (a, b) =>
        PRIORITY[b.source] - PRIORITY[a.source] ||
        b.score - a.score ||
        b.end - b.start - (a.end - a.start) ||
        a.start - b.start,
    );
  const kept: Span[] = [...settled];
  /** For each character, the place in `kept` of the span that covers it, counted from 1 */
  const covered = new Uint32Array(text.length);
  kept.forEach((s, i) => covered.fill(i + 1, s.start, s.end));
  for (const s of sorted) {
    const under = covered.slice(s.start, s.end);
    const over = [...new Set(under)].filter((i) => i > settled.length).map((i) => kept[i - 1]!);
    if (over.some((k) => k.source !== 'user' && (k.source === s.source || k.type === s.type))) continue;
    for (let i = 0; i < under.length; ) {
      const from = under.indexOf(0, i);
      if (from < 0) break;
      i = from;
      while (i < under.length && under[i] === 0) i++;
      let [start, end] = [s.start + from, s.start + i];
      if (end - start < s.end - s.start) {
        const held = HELD.exec(text.slice(start, end));
        if (!held) continue;
        start += held.index;
        end = start + held[0].length;
      }
      kept.push({ ...s, start, end });
      covered.fill(kept.length, start, end);
    }
  }
  return kept.sort((a, b) => a.start - b.start);
}

const before = /[\p{L}\p{N}]/u;
// Hangul and other scripts run a word on into its particles (홍길동이), so only these need an edge after
const after = /[\p{Script=Latin}\p{N}]/u;
/** Whether a beats b as the find to copy: user > rule > model, then the higher score */
const stronger = (a: Span, b: Span) => (PRIORITY[a.source] - PRIORITY[b.source] || a.score - b.score) > 0;

/**
 * Mask a found value wherever else it appears in the text, with the type of its strongest find:
 * a name found once after a label or by the model would otherwise stay readable elsewhere.
 * Copies fill only text no span covers, longer values first, and skip values of one character, values that are
 * everyday words too (`once`), and places inside a longer word ('이상' in '괴이상', 'kim1' in 'kim12').
 * Only the values of `from` are copied.
 */
export function spreadSpans(text: string, spans: readonly Span[], from: readonly Span[] = spans): Span[] {
  const covered = new Uint8Array(text.length);
  const best = new Map<string, Span>();
  for (const s of spans) covered.fill(1, s.start, s.end);
  for (const s of from) {
    const value = text.slice(s.start, s.end);
    const had = best.get(value);
    if ([...value].length > 1 && !s.once && (!had || stronger(s, had))) best.set(value, s);
  }
  const copies: Span[] = [];
  const copy = (value: string, from: Span, i: number) => {
    const end = i + value.length;
    if (covered.subarray(i, end).includes(1)) return;
    if (i > 0 && before.test(text[i - 1]!)) return;
    if (end < text.length && after.test(text[end]!) && after.test(value[value.length - 1]!)) return;
    covered.fill(1, i, end);
    copies.push({ ...from, start: i, end });
  };
  const order = [...best].sort(([a], [b]) => b.length - a.length);
  // A long text with many values: searching it once per value would grow with the square of its length
  const found = order.length * text.length > ONE_PASS ? occurrences(text, order.map(([value]) => value)) : undefined;
  order.forEach(([value, from], vi) => {
    if (found) for (const i of found[vi]!) copy(value, from, i);
    else for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1)) copy(value, from, i);
  });
  return [...spans, ...copies].sort((a, b) => a.start - b.start);
}

/**
 * A find of the model that stops short of a value found elsewhere (이진 where 이진이 was found) is lengthened to it, so
 * that one person does not get two placeholders with the end of the name readable. What also stands somewhere without
 * the rest is a value of its own and stays as it is. Takes what spreadSpans returns: each place of a value, in order.
 */
export function lengthenSpans(text: string, spans: readonly Span[]): Span[] {
  const places = new Map<string, number[]>();
  spans.forEach((s, i) => {
    const value = text.slice(s.start, s.end);
    places.set(value, places.get(value) ?? []);
    places.get(value)!.push(i);
  });
  const lengths = [...new Set([...places.keys()].map((value) => value.length))].sort((a, b) => b - a);
  const out = [...spans];
  for (const [short, at] of places) {
    const start = spans[at[0]!]!.start;
    for (const length of lengths) {
      if (length <= short.length) break;
      const value = text.slice(start, start + length);
      // So close to the end of the text that no value this long fits
      if (value.length < length) continue;
      const longer = spans[places.get(value)?.[0] ?? -1];
      const isCut = (s: Span, next?: Span) =>
        s.source === 'model' && s.type === longer?.type && text.startsWith(value, s.start) && (!next || s.start + length <= next.start);
      if (!at.every((i) => isCut(spans[i]!, spans[i + 1]))) continue;
      for (const i of at) out[i] = { ...spans[i]!, end: spans[i]!.start + length };
      break;
    }
  }
  return out;
}

/** Finds that are settled, with those marked `aside` where they leave room for them */
function addAside(text: string, settled: Span[], spans: readonly Span[]): Span[] {
  const taken = new Uint8Array(text.length);
  for (const s of settled) taken.fill(1, s.start, s.end);
  // A rule reads a form. Where another find holds a part of it, as 홍길동 of 홍길동과 졸업, it was read wrong.
  const aside = spans.filter((s) => s.aside && (s.source !== 'rule' || !taken.subarray(s.start, s.end).includes(1)));
  if (!aside.length) return settled;
  const all = mergeSpans(text, aside, settled);
  return spreadSpans(text, all, all.filter((s) => s.aside));
}

async function find(text: string, detectors: readonly Detector[]): Promise<Span[]> {
  const all = (await Promise.all(detectors.map((d) => d.detect(text)))).flat();
  const words = all.filter((s) => s.source === 'user');
  // The user's words are found everywhere already. They come last, so that a value they cut is still copied whole.
  const others = all.filter((s) => s.source !== 'user');
  const found = addAside(text, lengthenSpans(text, spreadSpans(text, mergeSpans(text, others.filter((s) => !s.aside)))), others);
  return words.length ? mergeSpans(text, [...words, ...found]) : found;
}

/**
 * Run every detector, resolve overlaps, then mask each found value everywhere it appears. The detectors get the text as
 * a reader takes it (as-read.ts), and the spans are those of the text as it is.
 */
export async function detectAll(text: string, detectors: readonly Detector[]): Promise<Span[]> {
  const read = asRead(text);
  if (!read) return find(text, detectors);
  const found = (await find(read.text, detectors)).map(read.back);
  // What is found in the text as it is stays masked too. A word of the user may hold any character, a password a symbol,
  // and a zero-width space may part two values. The model takes time, so it looks twice only where one parts two words:
  // it finds no name that starts inside a word.
  const asIs = await find(text, PARTED.test(text) ? detectors : detectors.filter((d) => d.source !== 'model'));
  /** For each character, the end of the value that a rule or a word finds there in the text as it is */
  const ends = new Uint32Array(text.length);
  for (const s of asIs) if (s.source !== 'model') ends.fill(s.end, s.start, s.end);
  const both = found.filter((s) => s.source === 'user' || s.end > ends[s.start]!);
  const settled = mergeSpans(text, asIs.filter((s) => !s.aside), both.filter((s) => !s.aside));
  return addAside(text, settled, [...both, ...asIs]);
}

/** Counts the places of a value in a text. A number counts alone: the 45 of 1450 is none. */
function placesIn(text: string): (value: string) => number {
  const numbers = new Map<string, number>();
  for (const [n] of text.matchAll(/\d+/g)) numbers.set(n, (numbers.get(n) ?? 0) + 1);
  return (value) => {
    if (/^\d+$/.test(value)) return numbers.get(value) ?? 0;
    let count = 0;
    for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + value.length)) count++;
    return count;
  };
}

/** A text without its placeholders, whose digits are no value */
function withoutPlaceholders(text: string): string {
  let out = '';
  let pos = 0;
  for (const p of findPlaceholders(text)) {
    out += `${text.slice(pos, p.start)} `;
    pos = p.end;
  }
  return out + text.slice(pos);
}

/**
 * Whether a masked text still holds a value found in `text`. What stands in the text more often than it was found was
 * left there on purpose (the 1 of 'room 1' beside '1 kg'). `written` is what was put in for the values: the 1 of the
 * made-up mail1@example.com is no value.
 */
export function leftBehind(masked: string, text: string, spans: readonly Span[], written: readonly string[] = []): boolean {
  const rest = [...new Set(written)].filter(Boolean).sort((a, b) => b.length - a.length).reduce((t, w) => t.replaceAll(w, ' '), masked);
  const [now, before] = [rest, text].map((t) => placesIn(withoutPlaceholders(t))) as [(v: string) => number, (v: string) => number];
  const found = new Map<string, number>();
  for (const s of spans) {
    const value = text.slice(s.start, s.end);
    found.set(value, (found.get(value) ?? 0) + 1);
  }
  return [...found].some(([value, n]) => {
    const left = value ? now(value) : 0;
    return left > 0 && left > before(value) - n;
  });
}
