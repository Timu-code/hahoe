import { describe, expect, it } from 'vitest';
import { createDictionaryDetector, detectAll, leftBehind, lengthenSpans, mergeSpans, spreadSpans, type Detector, type Span } from '../src/index';

const span = (start: number, end: number, type: string, source: Span['source'], score = 0.9): Span => ({
  start,
  end,
  type,
  source,
  score,
});

const PRIORITY = { user: 3, rule: 2, model: 1 };

/** How mergeSpans works, one character at a time: the first span of the order to come keeps each character */
function mergeByCharacter(text: string, spans: readonly Span[]): Span[] {
  const sorted = spans
    .filter((s) => s.end > s.start)
    .sort(
      (a, b) =>
        PRIORITY[b.source] - PRIORITY[a.source] ||
        b.score - a.score ||
        b.end - b.start - (a.end - a.start) ||
        a.start - b.start,
    );
  const owner = new Map<number, Span>();
  const kept: Span[] = [];
  for (const s of sorted) {
    const places = Array.from({ length: s.end - s.start }, (_, i) => s.start + i);
    const over = places.flatMap((i) => owner.get(i) ?? []);
    if (over.some((k) => k.source !== 'user' && (k.source === s.source || k.type === s.type))) continue;
    const free = places.map((i) => (owner.has(i) ? '\0' : text[i]!)).join('');
    for (const m of free.matchAll(/[^\0]+/g)) {
      const cut = m[0].length < places.length;
      const piece = cut ? m[0].replace(/^[^\p{L}\p{N}]+/u, '') : m[0];
      const start = s.start + m.index + m[0].length - piece.length;
      const end = start + (cut ? piece.replace(/[^\p{L}\p{N}]+$/u, '') : piece).length;
      if (start === end) continue;
      kept.push({ ...s, start, end });
      for (let i = start; i < end; i++) owner.set(i, s);
    }
  }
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
    const merged = mergeSpans('가나다라마바사아 자차', [span(2, 5, 'NAME', 'model', 0.99), span(2, 8, 'PHONE', 'rule'), span(9, 11, 'X', 'user'), span(9, 11, 'Y', 'rule')]);
    expect(merged.map((s) => [s.source, s.type])).toEqual([['rule', 'PHONE'], ['user', 'X']]);
  });

  it('keeps the higher score within one source and returns spans in text order', () => {
    const merged = mergeSpans('가나다라마바사아자', [span(5, 9, 'A', 'model', 0.6), span(6, 9, 'B', 'model', 0.9), span(0, 2, 'C', 'model')]);
    expect(merged.map((s) => s.type)).toEqual(['C', 'B']);
  });

  it('drops empty spans', () => {
    expect(mergeSpans('가나다라', [span(3, 3, 'A', 'rule')])).toEqual([]);
  });

  it('keeps what is left of a value that a stronger find covers in part', () => {
    const pieces = (text: string, spans: Span[]) => mergeSpans(text, spans).map((s) => `${s.type} ${text.slice(s.start, s.end)}`);
    const address = '서울 마포구 월드컵북로 396';
    expect(pieces(address, [span(0, address.length, 'ADDRESS', 'model'), span(3, 5, 'CUSTOM', 'user')])).toEqual(['ADDRESS 서울', 'CUSTOM 마포', 'ADDRESS 구 월드컵북로 396']);
    const link = 'https://example.com/01012345678/minjun';
    expect(pieces(link, [span(0, link.length, 'URL', 'model'), span(20, 31, 'PHONE', 'rule')])).toEqual(['URL https://example.com', 'PHONE 01012345678', 'URL minjun']);
    // A letter that takes two code units is one as well
    expect(pieces('(𠮷)하회', [span(0, 6, 'NAME', 'model'), span(4, 6, 'CUSTOM', 'user')])).toEqual(['NAME 𠮷', 'CUSTOM 하회']);
  });

  it('leaves nothing of a weaker reading of the same value', () => {
    const text = 'ADMIN_EMAIL=a@b.kr';
    expect(mergeSpans(text, [span(0, 18, 'EMAIL', 'model'), span(12, 18, 'EMAIL', 'rule')]).map((s) => s.start)).toEqual([12]);
  });

  it('masks both of two registered words that overlap', () => {
    const merged = mergeSpans('김하늘빛', [span(0, 3, 'A', 'user', 1), span(2, 4, 'B', 'user', 1)]);
    expect(merged.map((s) => [s.start, s.end])).toEqual([[0, 3], [3, 4]]);
  });

  it('gives the same as going over the text one character at a time', () => {
    for (const seed of [2, 5]) {
      const { text, spans } = longText(seed);
      expect(mergeSpans(text, spans)).toEqual(mergeByCharacter(text, spans));
    }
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

  it('leaves a value that is an everyday word too where it was found', () => {
    const text = 'Will: ask Grace. She will say grace. Will she?';
    const once = (word: string) => ({ ...at(text, word, 'NAME', 'model'), once: true });
    expect(masked(text, spreadSpans(text, [once('Will'), once('Grace')]))).toEqual(['Will', 'Grace']);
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
    const spread = spreadSpans(text, mergeSpans(text, spans));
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
      const merged = mergeSpans(text, spans);
      expect(spreadSpans(text, merged)).toEqual(spreadByIndexOf(text, merged));
    }
  });
});

describe('leftBehind', () => {
  const left = (masked: string, text: string, ...parts: string[]) => leftBehind(masked, text, parts.map((p) => at(text, p, 'QUANTITY', 'model')));

  it('finds a value that a masked text still holds', () => {
    expect(left('[EMAIL1], 72 kg', 'a@example.org, 72 kg', 'a@example.org', '72')).toBe(true);
    expect(left('[이름1] 님 홍길동 님', '홍길동 님', '홍길동')).toBe(true);
    expect(left('[이름1] 님', '홍길동 님', '홍길동')).toBe(false);
  });

  it('does not take what was put in for a value for one', () => {
    const text = 'Please send 1 kg to test@example.org';
    const spans = [at(text, '1', 'QUANTITY', 'model'), at(text, 'test@example.org', 'EMAIL', 'rule')];
    const masked = 'Please send [QUANTITY1] kg to mail1@example.com';
    expect(leftBehind(masked, text, spans, ['[QUANTITY1]', 'mail1@example.com'])).toBe(false);
    expect(leftBehind(`${masked} 1`, text, spans, ['[QUANTITY1]', 'mail1@example.com'])).toBe(true);
  });

  it('does not hold up a long text with thousands of values', () => {
    const values = Array.from({ length: 4000 }, (_, i) => `${i % 2 ? '' : 'a'}${i + 10_000}`);
    const text = values.join(' ');
    const masked = values.map((_, i) => `[ZIPCODE${i + 1}]`).join(' ');
    let from = 0;
    const spans = values.map((v) => ({ ...at(text, v, 'ZIPCODE', 'rule'), start: from, end: (from += v.length + 1) - 1 }));
    const start = performance.now();
    expect(leftBehind(masked, text, spans)).toBe(false);
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('takes no digit of a placeholder or of a longer number for it, nor a place that was never found', () => {
    expect(left('I weigh [QUANTITY1] kg.', 'I weigh 1 kg.', '1')).toBe(false);
    expect(left('[QUANTITY1] kg in 1450', '45 kg in 1450', '45')).toBe(false);
    expect(left('[QUANTITY1] kg in room 1', '1 kg in room 1', '1')).toBe(false);
    expect(left('1 kg in room 1', '1 kg in room 1', '1')).toBe(true);
  });
});

describe('lengthenSpans', () => {
  const text = '성명: 이진이\n이진이가 문의했습니다. 이진이는 환불을 원합니다.';
  const [labelled, first, second] = [span(4, 7, 'NAME', 'rule'), span(8, 10, 'NAME', 'model'), span(21, 23, 'NAME', 'model')];

  it('lengthens a find that stops short of a value found elsewhere', () => {
    expect(masked(text, lengthenSpans(text, [labelled, first, second]))).toEqual(['이진이', '이진이', '이진이']);
  });

  it('leaves what a rule found and what is of another type', () => {
    expect(masked(text, lengthenSpans(text, [labelled, { ...first, source: 'rule' }]))).toEqual(['이진이', '이진']);
    expect(masked(text, lengthenSpans(text, [labelled, { ...first, type: 'X' }]))).toEqual(['이진이', '이진']);
  });

  it('leaves a value that also stands without the rest, and what another value follows', () => {
    const three = '최수빈이 왔다. 최수빈이 갔다. 최수빈 대리는 남았다.';
    const spans = [span(0, 4, 'NAME', 'model'), span(9, 12, 'NAME', 'model'), span(18, 21, 'NAME', 'model')];
    expect(masked(three, lengthenSpans(three, spans))).toEqual(['최수빈이', '최수빈', '최수빈']);
    expect(masked(text, lengthenSpans(text, [labelled, first, span(10, 11, 'X', 'rule')]))).toEqual(['이진이', '이진', '이']);
  });

  it('never ends past the text, where a value stands last and a longer one was found', () => {
    const last = '담당 남궁민수, 문의는 김하늘';
    const spans = [span(3, 7, 'NAME', 'model'), span(13, 16, 'NAME', 'model')];
    expect(lengthenSpans(last, spans)).toEqual(spans);
  });
});

describe('detectAll', () => {
  it('lets what is found aside change nothing of the other finds', async () => {
    const text = 'Email sales@example.org, ask about sales at noon, and at noon.';
    const at = (part: string) => [text.indexOf(part), text.indexOf(part) + part.length] as const;
    const rules: Detector = { name: 'r', source: 'rule', detect: () => [span(...at('sales@example.org'), 'EMAIL', 'rule')] };
    const aside = (type: string, part: string) => ({ ...span(...at(part), type, 'model'), aside: true });
    const model: Detector = { name: 'm', source: 'model', detect: () => [aside('ORGANIZATION', 'example.org'), aside('TIME', 'noon')] };
    const words = createDictionaryDetector([{ text: 'example.org' }]);
    const without = await detectAll(text, [rules, words]);
    const found = await detectAll(text, [rules, words, model]);
    expect(found.filter((s) => !s.aside)).toEqual(without);
    expect(found.filter((s) => s.aside).map((s) => text.slice(s.start, s.end))).toEqual(['noon', 'noon']);
  });

  it('masks a name at the very end of a text that also has a longer one', async () => {
    const text = '담당 남궁민수, 문의는 김하늘';
    const model: Detector = { name: 'model', source: 'model', detect: (t) => [at(t, '남궁민수', 'NAME', 'model'), at(t, '김하늘', 'NAME', 'model')] };
    const spans = await detectAll(text, [model]);
    expect(spans.map((s) => [s.start, s.end])).toEqual([[3, 7], [13, 16]]);
  });

  it('masks every place a found value appears', async () => {
    const text = '성명: 김민지. 김민지 님의 연락처';
    const label: Detector = { name: 'label', source: 'rule', detect: (t) => [at(t, '김민지', 'NAME', 'rule')] };
    expect(masked(text, await detectAll(text, [label]))).toEqual(['김민지', '김민지']);
  });

  it('gives one person one value when a name was cut short, but not two people', async () => {
    const model = (...finds: [number, number][]): Detector => ({ name: 'model', source: 'model', detect: () => finds.map(([a, b]) => span(a, b, 'NAME', 'model')) });
    const one = '이진이가 왔다. 이진이는 남았다.';
    expect(masked(one, await detectAll(one, [model([0, 3], [9, 11])]))).toEqual(['이진이', '이진이']);
    // 이진 was found once, and stands in another place where the model missed it
    const two = '이진이가 왔다. 이진이 갔다. 이진은 남았다.';
    expect(masked(two, await detectAll(two, [model([0, 3], [9, 11])]))).toEqual(['이진이', '이진', '이진']);
  });

  it('still masks all of a value everywhere when a word of the user is inside it', async () => {
    const text = '받는 분: 홍길동. 홍길동 님께 전해 주세요';
    const name: Detector = { name: 'name', source: 'model', detect: (t) => [at(t, '홍길동', 'NAME', 'model')] };
    const found = await detectAll(text, [createDictionaryDetector([{ text: '길동' }]), name]);
    expect(masked(text, found)).toEqual(['홍', '길동', '홍', '길동']);
  });
});
