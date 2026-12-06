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
  it('keeps user > rule > model when spans overlap', () => {
    const merged = mergeSpans([span(0, 5, 'NAME', 'model', 0.99), span(2, 8, 'PHONE', 'rule'), span(10, 12, 'X', 'user')]);
    expect(merged.map((s) => s.source)).toEqual(['rule', 'user']);
  });

  it('keeps the higher score within one source and returns spans in text order', () => {
    const merged = mergeSpans([span(5, 9, 'A', 'model', 0.6), span(6, 9, 'B', 'model', 0.9), span(0, 2, 'C', 'model')]);
    expect(merged.map((s) => s.type)).toEqual(['C', 'B']);
  });

  it('drops empty spans', () => {
    expect(mergeSpans([span(3, 3, 'A', 'rule')])).toEqual([]);
  });
});
