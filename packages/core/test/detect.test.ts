import { describe, expect, it } from 'vitest';
import { detectAll, mergeSpans, spreadSpans, type Detector, type Span } from '../src/index';

const span = (start: number, end: number, type: string, source: Span['source'], score = 0.9): Span => ({
  start,
  end,
  type,
  source,
  score,
});

const PRIORITY = { user: 3, rule: 2, model: 1 };

/** How mergeSpans compares spans below its size limit: each span against every kept one */
function mergeByPairs(spans: readonly Span[]): Span[] {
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
  for (const s of sorted) if (kept.every((k) => s.end <= k.start || s.start >= k.end)) kept.push(s);
  return kept.sort((a, b) => a.start - b.start);
}

/** How spreadSpans searches below its size limit: once per value with indexOf */
function spreadByIndexOf(text: string, spans: readonly Span[]): Span[] {
  const covered = new Uint8Array(text.length);
  const best = new Map<string, Span>();
  for (const s of spans) {
    covered.fill(1, s.start, s.end);
    const value = text.slice(s.start, s.end);
    const had = best.get(value);
    const stronger = had && (PRIORITY[s.source] - PRIORITY[had.source] || s.score - had.score) > 0;
    if ([...value].length > 1 && (!had || stronger)) best.set(value, s);
  }
  const copies: Span[] = [];
  for (const [value, from] of [...best].sort(([a], [b]) => b.length - a.length)) {
    for (let i = text.indexOf(value); i !== -1; i = text.indexOf(value, i + 1)) {
      const end = i + value.length;
      if (covered.subarray(i, end).includes(1)) continue;
      if (i > 0 && /[\p{L}\p{N}]/u.test(text[i - 1]!)) continue;
      const latin = /[\p{Script=Latin}\p{N}]/u;
      if (end < text.length && latin.test(text[end]!) && latin.test(value[value.length - 1]!)) continue;
      covered.fill(1, i, end);
      copies.push({ ...from, start: i, end });
    }
  }
  return [...spans, ...copies].sort((a, b) => a.start - b.start);
}

/** Small seeded generator, so a failing case can be run again */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A long text with many values: random words, with random spans that mostly overlap one another */
function longText(seed: number) {
  const next = random(seed);
  const pick = (n: number, from: string) => Array.from({ length: n }, () => from[Math.floor(next() * from.length)]).join('');
  const text = pick(40_000, '가나다ab12 ');
  const sources: Span['source'][] = ['user', 'rule', 'model'];
  const spans = Array.from({ length: 3000 }, () => {
    const start = Math.floor(next() * (text.length - 8));
    const end = start + 1 + Math.floor(next() * 6);
    return span(start, end, 'NAME', sources[Math.floor(next() * 3)]!, Math.round(next() * 10) / 10);
  });
  return { text, spans };
}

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
  it('keeps the same spans when there are too many to compare pairwise', () => {
    const { spans } = longText(2);
    expect(mergeSpans(spans)).toEqual(mergeByPairs(spans));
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
  it('finds the same copies in one pass when a long text has many values', () => {
    for (const seed of [3, 4]) {
      const { text, spans } = longText(seed);
      const merged = mergeSpans(spans);
      expect(spreadSpans(text, merged)).toEqual(spreadByIndexOf(text, merged));
    }
  });
});

describe('detectAll', () => {
  it('masks every place a found value appears', async () => {
    const text = '성명: 김민지. 김민지 님의 연락처';
    const label: Detector = { name: 'label', source: 'rule', detect: (t) => [at(t, '김민지', 'NAME', 'rule')] };
    expect(masked(text, await detectAll(text, [label]))).toEqual(['김민지', '김민지']);
  });
});
