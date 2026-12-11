import { describe, expect, it } from 'vitest';
import { detectAll, mergeSpans, spreadSpans, type Detector, type Span } from '../src/index';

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

/** Spans for each place the value is found, as a detector would give them */
const at = (text: string, value: string, type: string, source: Span['source'], from = 0): Span => {
  const start = text.indexOf(value, from);
  return span(start, start + value.length, type, source);
};
const masked = (text: string, spans: readonly Span[]) => spans.map((s) => text.slice(s.start, s.end));

describe('spreadSpans', () => {
  it('masks a found value everywhere else in the text too', () => {
    const text = '예금주: 홍길동\n홍길동님께 보낼 돈입니다. 홍길동이 받습니다.';
    const spread = spreadSpans(text, [at(text, '홍길동', 'NAME', 'rule')]);
    expect(masked(text, spread)).toEqual(['홍길동', '홍길동', '홍길동']);
    expect(spread.map((s) => [s.type, s.source])).toEqual([
      ['NAME', 'rule'],
      ['NAME', 'rule'],
      ['NAME', 'rule'],
    ]);
    expect(spread.map((s) => s.start)).toEqual([...spread.map((s) => s.start)].sort((a, b) => a - b));
  });

  it('leaves a value alone inside a longer word that starts before it', () => {
    const text = '이름: 이상\n이상하게 괴이상한 일';
    expect(masked(text, spreadSpans(text, [at(text, '이상', 'NAME', 'rule')]))).toEqual(['이상', '이상']);
  });

  it('needs an edge after Latin letters and digits', () => {
    const text = 'ID: kim1 kim12 kim1, 1234 12345';
    const spans = [at(text, 'kim1', 'USER_ID', 'rule'), at(text, '1234', 'X', 'rule')];
    expect(spreadSpans(text, spans).map((s) => s.start)).toEqual([4, 15, 21]);
  });

  it('never spreads a single character', () => {
    const text = '김 대리, 김 과장';
    expect(spreadSpans(text, [at(text, '김', 'NAME', 'model')])).toHaveLength(1);
  });

  it('keeps what the detectors found where it overlaps a copy', () => {
    const text = '홍길동 010-1234-5678 그리고 홍길동';
    const phone = at(text, '010-1234-5678', 'PHONE', 'rule');
    const spread = spreadSpans(text, [at(text, '홍길동', 'NAME', 'model'), phone, at(text, '그리고 홍', 'X', 'model')]);
    expect(masked(text, spread)).toEqual(['홍길동', '010-1234-5678', '그리고 홍']);
  });

  it('copies the strongest find of a value', () => {
    const text = '홍길동, 길동. 다시 홍길동과 길동, 홍길동';
    const spans = [span(0, 3, 'NAME', 'model', 0.6), span(5, 7, 'NAME', 'model', 0.9), span(12, 15, 'NAME', 'user', 1)];
    const spread = spreadSpans(text, mergeSpans(spans));
    expect(masked(text, spread)).toEqual(['홍길동', '길동', '홍길동', '길동', '홍길동']);
    expect(spread.map((s) => s.source)).toEqual(['model', 'model', 'user', 'model', 'user']);
  });

  it('copies longer values first, so a shorter one never leaves the rest of a longer one readable', () => {
    const text = '김민, 김민지. 다시 김민지';
    const spread = spreadSpans(text, [span(0, 2, 'NAME', 'model'), span(4, 7, 'NAME', 'model')]);
    expect(masked(text, spread)).toEqual(['김민', '김민지', '김민지']);
  });
});

describe('detectAll', () => {
  it('masks every place a found value appears', async () => {
    const text = '성명: 김민지. 김민지 님의 연락처';
    const label: Detector = { name: 'label', source: 'rule', detect: (t) => [at(t, '김민지', 'NAME', 'rule')] };
    expect(masked(text, await detectAll(text, [label]))).toEqual(['김민지', '김민지']);
  });
});
