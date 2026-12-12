import { occurrences } from './occurrences';
import type { Detector, Source, Span } from './types';

const PRIORITY: Record<Source, number> = { user: 3, rule: 2, model: 1 };

/** Above this many spans, marking covered characters beats comparing each span with every kept one */
const MARK_COVERED = 256;
/** Above this many values × characters, one pass over the text beats one search per value */
const ONE_PASS = 10_000_000;

/**
 * Keep one span wherever spans overlap.
 * Priority: user dictionary > rules > model, then the higher score, then the longer span.
 */
export function mergeSpans(spans: readonly Span[]): Span[] {
  const sorted = spans
    .filter((s) => s.end > s.start)
    .sort(
      (a, b) =>
        PRIORITY[b.source] - PRIORITY[a.source] ||
        b.score - a.score ||
        b.end - b.start - (a.end - a.start) ||
        a.start - b.start,
    );
  const kept: Span[] = [];
  if (sorted.length <= MARK_COVERED) {
    for (const s of sorted) {
      if (kept.every((k) => s.end <= k.start || s.start >= k.end)) kept.push(s);
    }
  } else {
    // A long text with many finds: comparing every pair would grow with the square of the finds
    const covered = new Uint8Array(sorted.reduce((max, s) => Math.max(max, s.end), 0));
    for (const s of sorted) {
      if (covered.subarray(s.start, s.end).includes(1)) continue;
      covered.fill(1, s.start, s.end);
      kept.push(s);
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
 * Copies fill only text no span covers, longer values first, and skip values of one character and
 * places inside a longer word ('이상' in '괴이상', 'kim1' in 'kim12').
 */
export function spreadSpans(text: string, spans: readonly Span[]): Span[] {
  const covered = new Uint8Array(text.length);
  const best = new Map<string, Span>();
  for (const s of spans) {
    covered.fill(1, s.start, s.end);
    const value = text.slice(s.start, s.end);
    const had = best.get(value);
    if ([...value].length > 1 && (!had || stronger(s, had))) best.set(value, s);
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

/** Run every detector, resolve overlaps, then mask each found value everywhere it appears. */
export async function detectAll(text: string, detectors: readonly Detector[]): Promise<Span[]> {
  const results = await Promise.all(detectors.map((d) => d.detect(text)));
  return spreadSpans(text, mergeSpans(results.flat()));
}
