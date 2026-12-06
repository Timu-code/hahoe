import type { Detector, Source, Span } from './types';

const PRIORITY: Record<Source, number> = { user: 3, rule: 2, model: 1 };

/**
 * 겹치는 곳을 하나만 남긴다.
 * 우선순위: 사용자 사전 > 규칙 > 모델, 같으면 점수가 높은 것, 그다음 긴 것.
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

/** 모든 탐지기를 돌리고 겹치는 곳을 정리한다. */
export async function detectAll(text: string, detectors: readonly Detector[]): Promise<Span[]> {
  const results = await Promise.all(detectors.map((d) => d.detect(text)));
  return mergeSpans(results.flat());
}
