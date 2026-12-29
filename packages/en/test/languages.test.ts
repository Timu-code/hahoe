import type { Span } from '@hahoe/core';
import { createKoRuleDetector } from '@hahoe/ko';
import { describe, expect, it } from 'vitest';
import { createEnRuleDetector, detectInBoth, languagesOf, rulesInBoth } from '../src/index';

const MAIL = 'Hi Daniel, the invoice for October is attached.\nPlease call me at 415-555-0132 before Friday.\nThanks, Grace';
const KOREAN = '아래 메일에 정중하게 답장해 줘.';

/** A model that takes each of these words for a name, and keeps what it was given */
function modelFor(...words: string[]) {
  const seen: string[] = [];
  const detect = async (text: string): Promise<Span[]> => {
    seen.push(text);
    return words.flatMap((w) => [...text.matchAll(new RegExp(w, 'g'))].map((m) => ({ start: m.index, end: m.index + w.length, type: 'NAME', source: 'model' as const, score: 0.9 })));
  };
  return { seen, detect };
}
const read = (text: string, spans: readonly Span[]) => spans.map((s) => text.slice(s.start, s.end)).sort();

describe('the languages of a text', () => {
  it('are told by its letters and not by the screens', () => {
    for (const screens of ['ko', 'en'] as const) {
      expect(languagesOf('김민수 고객님께 보낼 메일을 써 줘', screens)).toEqual(['ko']);
      expect(languagesOf(MAIL, screens)).toEqual(['en']);
      expect(languagesOf(`${KOREAN}\n\n${MAIL}`, screens)).toEqual(['ko', 'en']);
    }
  });

  it('are those of the screens where no words tell', () => {
    for (const text of ['010-1234-5678', '1234 5678\n90-12', '', 'Kim']) {
      expect(languagesOf(text, 'ko')).toEqual(['ko']);
      expect(languagesOf(text, 'en')).toEqual(['en']);
    }
  });

  it('stay Korean with a few words, names and links in Latin letters', () => {
    for (const text of [
      'Slack 채널에 PR 링크 올려 주세요. React useState 관련이에요.',
      '담당자: John Smith (john.smith@example.com)\nhttps://example.com/orders/new/list/of/things',
      '오류가 나요.\nTypeError: x is undefined\n고쳐 줘',
      'iPhone 15 Pro Max 256GB 가격 알려 줘',
    ]) expect(languagesOf(text, 'en')).toEqual(['ko']);
  });

  it('are both where an English sentence holds a Korean name', () => {
    expect(languagesOf('Please send the signed contract to 김민수 by Friday.', 'ko')).toEqual(['ko', 'en']);
  });

  it('take little time for a long text', () => {
    const start = performance.now();
    languagesOf(`가\n${'a'.repeat(300_000)}\n${'a-b.c '.repeat(50_000)}\n${"a'".repeat(100_000)}`, 'ko');
    expect(performance.now() - start).toBeLessThan(2000);
  });
});

describe('the rules of both languages', () => {
  const rules = rulesInBoth(createKoRuleDetector(), createEnRuleDetector());
  const inText = async (text: string) => [...new Set((await rules.detect(text)).map((s) => `${s.type} ${text.slice(s.start, s.end)}`))].sort();

  it.each([
    [`${KOREAN}\n\n${MAIL}\n고마워`, ['PHONE 415-555-0132']],
    // Too few words to be English
    [`${KOREAN}\nHi Jane,\nSSN: 123-45-6789\nThanks`, ['NATIONAL_ID 123-45-6789']],
    ['배송지는 214 Maple Street, Springfield, IL 62704 입니다', ['ADDRESS 214 Maple Street, Springfield, IL 62704']],
    ['바이어 연락처는 (212) 555-0147이고 담당자 번호는 010-1234-5678', ['PHONE (212) 555-0147', 'PHONE 010-1234-5678']],
    ['이름 | Name | SSN\n김민수 | Jane Doe | 123-45-6789', ['NAME Jane Doe', 'NATIONAL_ID 123-45-6789']],
  ])('find what is of either country anywhere in %j', async (text, values) => {
    expect(await inText(text)).toEqual(expect.arrayContaining(values));
  });

  it('leave a number in Korean lines to the rules that know it there', async () => {
    // Its last digit is right for an Aadhaar number as well
    expect(await inText('토스뱅킹 2064-1083-1595로 보내 주세요')).toEqual(['ACCOUNT_NUMBER 2064-1083-1595']);
    expect(await inText('My Aadhaar number is 2064 1083 1595, please keep it safe')).toEqual(['NATIONAL_ID 2064 1083 1595']);
  });

  it('take the whole of a value that the ones for Korean know a part of', async () => {
    expect(await inText("담당자 메일은 liam.o'connor@example.ie")).toEqual(["EMAIL liam.o'connor@example.ie"]);
    expect(await inText('파리 지사 +33 1 23.45.67.89로 전화 주세요')).toEqual(['PHONE +33 1 23.45.67.89']);
  });

  it.each([
    '자료는 github.com/hanbit-dev/orders 참고하고 @Override 붙여 주세요',
    'postgres://user:password@localhost:5432/app 처럼 쓴다',
    '회의실은 Room 3, Galaxy S24랑 iPhone 15 Pro 비교, 3 Way 핸드셰이크',
    'WARN token expired 뜨면 react-router v6.4, node 20.11.1 확인',
    '하나카드 9410-0097-5363-614 맞나요',
  ])('find nothing in the English words of %j', async (text) => expect(await inText(text)).toEqual([]));
});

describe('the models of both languages', () => {
  const both = `김민수 고객님이 보낸 메일이야.\n\n${MAIL}\n\n김민수 고객님께 답장해 줘.`;

  it('each look at what is written in their language', async () => {
    const [ko, en] = [modelFor('김민수', 'Daniel', 'Oct'), modelFor('Daniel', 'Grace')];
    expect(read(both, await detectInBoth({ ko, en }, both, 'ko'))).toEqual(['Daniel', 'Grace', '김민수', '김민수']);
    expect(ko.seen).toEqual([both]);
    expect(en.seen.map((t) => t.trim())).toEqual([MAIL]);
  });

  it('leave a text in one language to its model', async () => {
    const [ko, en] = [modelFor(), modelFor()];
    await detectInBoth({ ko, en }, MAIL, 'ko');
    await detectInBoth({ ko, en }, KOREAN, 'en');
    expect([ko.seen, en.seen]).toEqual([[KOREAN], [MAIL]]);
  });

  it('make do with the one for Korean until the other is there', async () => {
    expect(read(both, await detectInBoth({ ko: modelFor('김민수', 'Daniel') }, both, 'ko'))).toEqual(['Daniel', '김민수', '김민수']);
    expect(read(MAIL, await detectInBoth({ ko: modelFor('Daniel') }, MAIL, 'ko'))).toEqual(['Daniel']);
    expect(await detectInBoth({ en: modelFor('Daniel') }, KOREAN, 'en')).toEqual([]);
  });

  it('stop with the scan', async () => {
    const stop = new AbortController();
    stop.abort();
    const model = { detect: async (_: string, opts?: { signal?: AbortSignal }): Promise<Span[]> => (opts?.signal?.throwIfAborted(), []) };
    await expect(detectInBoth({ ko: model, en: model }, both, 'ko', { signal: stop.signal })).rejects.toThrow();
  });
});
