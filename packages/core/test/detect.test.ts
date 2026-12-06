import { describe, expect, it } from 'vitest';
import { mergeSpans, type Span } from '../src/index';

const span = (start: number, end: number, type: string, source: Span['source'], score = 0.9): Span => ({
  start,
  end,
  type,
  source,
  score,
});

describe('mergeSpans', () => {
  it('겹치면 사용자 > 규칙 > 모델 순서로 남긴다', () => {
    const merged = mergeSpans([span(0, 5, 'NAME', 'model', 0.99), span(2, 8, 'PHONE', 'rule'), span(10, 12, 'X', 'user')]);
    expect(merged.map((s) => s.source)).toEqual(['rule', 'user']);
  });

  it('같은 출처면 점수가 높은 쪽을 남기고 결과는 위치 순서', () => {
    const merged = mergeSpans([span(5, 9, 'A', 'model', 0.6), span(6, 9, 'B', 'model', 0.9), span(0, 2, 'C', 'model')]);
    expect(merged.map((s) => s.type)).toEqual(['C', 'B']);
  });

  it('길이 0인 것은 버린다', () => {
    expect(mergeSpans([span(3, 3, 'A', 'rule')])).toEqual([]);
  });
});
