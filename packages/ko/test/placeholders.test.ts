import { mask, MaskSession, restore, type Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { addressVisible, birthDateVisible, englishLabel, ko, LABELS, labels } from '../src/index';

const span = (text: string, value: string, type: string): Span => {
  const start = text.indexOf(value);
  return { start, end: start + value.length, type, source: 'model', score: 0.9 };
};

describe('placeholder names', () => {
  it('gives every type names that no other type uses, in either language and any case', () => {
    const owner = new Map<string, string>();
    for (const t of Object.keys(LABELS)) {
      for (const name of labels(t)) {
        const key = name.toLowerCase();
        expect(owner.get(key) ?? t, `${name} of ${t}`).toBe(t);
        owner.set(key, t);
        // findPlaceholders reads a label up to a space or digit
        expect(name).toMatch(/^[^\s\d[\]]+$/u);
      }
    }
  });

  it('writes English names as the type, and PRIVATE for the words always masked', () => {
    expect([englishLabel('NAME'), englishLabel('CARD_NUMBER'), englishLabel('CUSTOM'), englishLabel('NOT_A_TYPE')]).toEqual([
      'NAME',
      'CARD_NUMBER',
      'PRIVATE',
      'PRIVATE',
    ]);
    expect(labels('IP_ADDRESS')).toEqual(['IP', 'IP_ADDRESS']);
    expect(labels('CVC')).toEqual(['CVC']);
  });

  it('restores an English answer to a Korean mapping, with Korean particles fixed', () => {
    const text = '김민지 대리에게 010-2345-6789로 연락';
    const session = new MaskSession(ko);
    const { masked } = mask(text, [span(text, '김민지', 'NAME'), span(text, '010-2345-6789', 'PHONE')], session);
    expect(masked).toBe('[이름1] 대리에게 [전화1]로 연락');
    expect(restore('Call [NAME1] at [PHONE1].', session).text).toBe('Call 김민지 at 010-2345-6789.');
    expect(restore('[Name1]는 내일', session).text).toBe('김민지는 내일');
  });
});

describe('partial masking', () => {
  it('leaves the province and the city, county or district of an address', () => {
    const cases: [string, string][] = [
      ['서울 마포구 월드컵북로 396', '서울 마포구 '],
      ['서울특별시 강남구 테헤란로 152, 12층', '서울특별시 강남구 '],
      ['경기도 성남시 분당구 판교역로 235', '경기도 성남시 분당구 '],
      ['부산광역시 해운대구 센텀중앙로 79', '부산광역시 해운대구 '],
      ['세종특별자치시 한누리대로 2130', '세종특별자치시 '],
      ['강원특별자치도 강릉시 경강로 2100', '강원특별자치도 강릉시 '],
      ['전남 순천시 중앙로 1', '전남 순천시 '],
      ['마포구 월드컵북로 396', '마포구 '],
    ];
    for (const [address, visible] of cases) expect(address.slice(0, addressVisible(address)), address).toBe(visible);
  });

  it('masks an address whole when it does not start with an area', () => {
    for (const address of ['월드컵북로 396', '서울시마포구월드컵북로396', '(04001) 서울 마포구 월드컵북로 396', '']) {
      expect(addressVisible(address), address).toBe(0);
    }
  });

  it('leaves the year of a birth date when the month or day follows it', () => {
    const cases: [string, string][] = [
      ['1990년 3월 5일', '1990년 '],
      ['1990년3월5일', '1990년'],
      ['1990 년 3 월 5 일', '1990 년 '],
      ['90년 3월 5일', '90년 '],
      ['1990.03.05', '1990.'],
      ['1990. 3. 5.', '1990. '],
      ['2001-12-31', '2001-'],
      ['1990/03/05', '1990/'],
      ['19900305', ''],
      ['1990년생', ''],
      ['3월 5일', ''],
    ];
    for (const [date, visible] of cases) expect(date.slice(0, birthDateVisible(date)), date).toBe(visible);
  });

  it('masks the rest, which restores to the whole value', () => {
    const text = '주소: 서울 마포구 월드컵북로 396, 생일: 1990년 3월 5일';
    const session = new MaskSession(ko);
    const spans = [span(text, '서울 마포구 월드컵북로 396', 'ADDRESS'), span(text, '1990년 3월 5일', 'BIRTHDATE')];
    const r = mask(text, spans, session, { partial: new Set(['ADDRESS', 'BIRTHDATE']) });
    expect(r.masked).toBe('주소: 서울 마포구 [주소1], 생일: 1990년 [생년월일1]');
    expect(restore(r.masked, session).text).toBe(text);
  });
});
