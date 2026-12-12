import { describe, expect, it } from 'vitest';
import { occurrences } from '../src/occurrences';

/** What occurrences must match: one indexOf search per value */
const byIndexOf = (text: string, values: readonly string[]) =>
  values.map((v) => {
    const at: number[] = [];
    for (let i = text.indexOf(v); i !== -1; i = text.indexOf(v, i + 1)) at.push(i);
    return at;
  });

/** Small seeded generator, so a failing case can be run again */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('occurrences', () => {
  it('finds overlapping places and values inside other values', () => {
    expect(occurrences('aaaa', ['aa', 'a'])).toEqual([
      [0, 1, 2],
      [0, 1, 2, 3],
    ]);
    expect(occurrences('홍길동 홍길', ['홍길동', '홍길', '길동'])).toEqual([[0], [0, 4], [1]]);
  });

  it('counts UTF-16 units, as indexOf does', () => {
    expect(occurrences('😀가 😀가', ['😀가', '가'])).toEqual([
      [0, 4],
      [2, 6],
    ]);
  });

  it('finds nothing for values that never occur', () => {
    expect(occurrences('abc', ['x', 'bd'])).toEqual([[], []]);
    expect(occurrences('', ['a'])).toEqual([[]]);
  });

  it('matches one indexOf search per value on random text', () => {
    const next = random(1);
    const pick = (n: number, from: string) => Array.from({ length: n }, () => from[Math.floor(next() * from.length)]).join('');
    for (let round = 0; round < 50; round++) {
      const text = pick(300, 'ab가나 ');
      const values = [...new Set(Array.from({ length: 20 }, () => pick(1 + Math.floor(next() * 4), 'ab가나 ')))];
      expect(occurrences(text, values)).toEqual(byIndexOf(text, values));
    }
  });
});
