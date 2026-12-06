import type { Detector, Source, Span } from './types';

const PRIORITY: Record<Source, number> = { user: 3, rule: 2, model: 1 };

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
  for (const s of sorted) {
    if (kept.every((k) => s.end <= k.start || s.start >= k.end)) kept.push(s);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** Run every detector and resolve overlaps. */
export async function detectAll(text: string, detectors: readonly Detector[]): Promise<Span[]> {
  const results = await Promise.all(detectors.map((d) => d.detect(text)));
  return mergeSpans(results.flat());
}
