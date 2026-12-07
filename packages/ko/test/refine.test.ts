import type { Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { refineModelSpans } from '../src/index';

/** A model span over the first occurrence of `part` in `text` */
const span = (text: string, part: string, type: string, score = 0.9): Span => {
  const start = text.indexOf(part);
  if (start < 0) throw new Error(`${part} is not in ${text}`);
  return { start, end: start + part.length, type, source: 'model', score };
};
const refined = (text: string, ...spans: Span[]) =>
  refineModelSpans(text, spans).map((s) => ({ type: s.type, value: text.slice(s.start, s.end) }));

describe('refineModelSpans', () => {
  it('widens a span that stops inside a Latin word', () => {
    const text = 'Best regards, Daniel Whitaker';
    expect(refined(text, span(text, 'Daniel Whitak', 'NAME'))).toEqual([{ type: 'NAME', value: 'Daniel Whitaker' }]);
  });

  it('widens a number over the groups joined to it', () => {
    const text = '신한카드 2000 1619 3762 3226 이거 맞지?';
    expect(refined(text, span(text, '1619 3762', 'CARD_NUMBER'))).toEqual([{ type: 'CARD_NUMBER', value: '2000 1619 3762 3226' }]);
  });

  it('calls a major a major, not an attribute', () => {
    const text = '한국대학교 경영학과 졸업, 혈액형 A형';
    expect(refined(text, span(text, '경영학과', 'ATTRIBUTE'), span(text, 'A형', 'ATTRIBUTE'))).toEqual([
      { type: 'MAJOR', value: '경영학과' },
      { type: 'ATTRIBUTE', value: 'A형' },
    ]);
  });

  it('trims spaces around a span', () => {
    const text = '중구경찰서 김정민 경장입니다';
    expect(refined(text, span(text, '김정민 ', 'NAME'))).toEqual([{ type: 'NAME', value: '김정민' }]);
  });

  it('joins spans that overlap after widening', () => {
    const text = '블로그 https://yunseo-dev.example.com';
    const out = refined(text, span(text, 'https://y', 'URL', 0.7), span(text, 'unseo-dev.example.com', 'EMAIL', 0.95));
    expect(out).toEqual([{ type: 'EMAIL', value: 'https://yunseo-dev.example.com' }]);
  });

  it.each([
    ['a name starting inside a word', '지갑을 두고 왔어', '갑', 'NAME'],
    ['a syllable that is not a surname with a title', '주님께 기도', '주', 'NAME'],
    ['an interjection', '에휴, 그만하자', '에휴', 'NAME'],
    ['a family word', '엄만 안 계셔', '엄만', 'NAME'],
    ['an id without a digit or underscore', 'import java.sql.Connection', 'java.sql', 'USER_ID'],
    ['a hex session id', 'session=af31c9e2', 'af31c9e2', 'USER_ID'],
    ['an id without a digit', 'Wi-Fi 비밀번호', 'Wi-Fi', 'GENERIC_ID'],
    ['four digits as a postal code', '비번은 8305야', '8305', 'ZIPCODE'],
    ['twelve digits as a card number', '송장번호 6123-4567-8901', '6123-4567-8901', 'CARD_NUMBER'],
    ['a link without a host', 'sqlite:///app.db', '///app', 'URL'],
    ['an attribute with digits', '메트포르민 500mg', 'm', 'ATTRIBUTE'],
    ['punctuation only', '주소 - 없음', '-', 'ADDRESS'],
  ])('drops %s', (_, text, part, type) => {
    expect(refined(text, span(text, part, type))).toEqual([]);
  });

  it.each([
    ['a surname with a title', '영업부 차 대리가 왔어', '차', 'NAME'],
    ['a surname with a title and no space', '박팀장이 옆에', '박', 'NAME'],
    ['an id with digits', '아이디 quiet_owl22', 'quiet_owl22', 'USER_ID'],
    ['a five-digit postal code', '우편번호 06236', '06236', 'ZIPCODE'],
    ['a partly masked card number', '카드 5310-99**-****-1122', '5310-99**-****-1122', 'CARD_NUMBER'],
  ])('keeps %s', (_, text, part, type) => {
    expect(refined(text, span(text, part, type))).toEqual([{ type, value: part }]);
  });
});
