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
  refineModelSpans(text, spans)
    .filter((s) => !s.aside)
    .map((s) => ({ type: s.type, value: text.slice(s.start, s.end) }));

describe('dates, which a user turns on', () => {
  const dates = (text: string, ...spans: Span[]) => refineModelSpans(text, spans).filter((s) => s.type === 'DATE').map((s) => text.slice(s.start, s.end));

  it('are whole where the model finds one syllable or passes over them', () => {
    const text = '회의는 2026년 3월 3일에 한다.';
    expect(dates(text, span(text, '월', 'DATE'))).toEqual(['2026년 3월 3일']);
    expect(dates('2026년 3월에 이사했고 납기는 2026. 4. 30.까지, 점검은 2026-05-02와 11월 5일이다.')).toEqual(['2026년 3월', '2026. 4. 30.', '2026-05-02', '11월 5일']);
  });

  it('keep what the model found beyond the written part, but not a particle', () => {
    const after = '오는2026년 3월 3일에 만나요.';
    expect(dates(after, span(after, '2026년 3월 3일', 'DATE'))).toEqual(['2026년 3월 3일']);
    const weekday = '회의는 2026년 3월 3일화요일에 열립니다.';
    expect(dates(weekday, span(weekday, '일화요일', 'DATE'))).toEqual(['2026년 3월 3일화요일']);
    const particle = '계약일은 2025년 12월 24일이다.';
    expect(dates(particle, span(particle, '2025년 12월 24일이', 'DATE'))).toEqual(['2025년 12월 24일']);
  });

  it('leave the time behind them to its own kind', () => {
    const text = '회의는 2026-12-29 10:00입니다. 사번 482913';
    const found = refineModelSpans(text, [span(text, '2026-12-29 10:00', 'DATE'), span(text, '사번', 'NAME')]);
    expect(found.map((s) => `${s.type} ${text.slice(s.start, s.end)}`)).toEqual(['DATE 2026-12-29', 'TIME 10:00']);
  });

  it('do not hold up a long list of them', () => {
    const row = '3월 3일 오후 ';
    const text = row.repeat(16_000);
    const times = Array.from({ length: 16_000 }, (_, i): Span => ({ start: i * row.length + 6, end: i * row.length + 8, type: 'TIME', source: 'model', score: 0.9 }));
    const start = performance.now();
    expect(refineModelSpans(text, times)).toHaveLength(32_000);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('leave a birthday to its kind, and numbers alone', () => {
    const text = '생일은 1995년 10월 19일';
    expect(refineModelSpans(text, [span(text, '1995년 10월 19일', 'BIRTHDATE')]).map((s) => s.type)).toEqual(['BIRTHDATE']);
    expect(dates('버전 2026.4.30.1, 번호 010-2026-04-30, 13월 40일')).toEqual([]);
  });
});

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

  it('leaves the emoji or the symbol beside a name or an address out of it', () => {
    const text = '📞홍길동 👍🏻, ①최수빈^^, 김○○ 씨, 서울 마포구 독막로 396 📍, qwer📞';
    const parts = [['📞홍길동 👍🏻', 'NAME'], ['①최수빈^^', 'NAME'], ['김○○', 'NAME'], ['서울 마포구 독막로 396 📍', 'ADDRESS'], ['qwer📞', 'SECRET']] as const;
    expect(refined(text, ...parts.map(([part, type]) => span(text, part, type))).map((s) => s.value)).toEqual(['홍길동', '최수빈', '김○○', '서울 마포구 독막로 396', 'qwer📞']);
    expect(refined(text, span(text, '📍', 'ADDRESS'))).toEqual([]);
  });

  it.each([
    ['이태양은 다음 주에 휴가입니다', '이태', '이태양'],
    ['한영군에게 물어보세요', '한영', '한영군'],
    ['김송이가 검토했습니다', '김송', '김송이'],
    ['참석자: 김송이, 박민준', '김송', '김송이'],
    ['서태양이 상을 받았다', '서태', '서태양'],
    ['정솔이 씨가 전화했어요', '정솔', '정솔이'],
    ['유하양님께 보내 주세요', '유하', '유하양'],
    ['3학년 정지양 학생이 상을 받았다', '정지', '정지양'],
    ['3학년 이태양양은 착합니다', '이태', '이태양'],
  ])('gives a name its last syllable back: %s', (text, part, name) => {
    expect(refined(text, span(text, part, 'NAME'))).toEqual([{ type: 'NAME', value: name }]);
  });

  it.each([
    ['a title after a full name', '김민지양은 3학년입니다', '김민지'],
    ['a title after a given name', '민지양이 왔습니다', '민지'],
    ['the particle after a given name', '지훈이가 전화했어', '지훈'],
    ['the particle after a name of two syllables', '김훈이 계약서를 검토했습니다', '김훈'],
    ['an ending that follows a consonant', '담당자는 최건이고 저는 박솔이에요', '최건'],
    ['a longer title', '이성군수님이 오셨다', '이성'],
    ['a longer title after 이', '박진이사님이 오셨다', '박진'],
    ['the particle before a word that begins like a title', '박진이 대리점에 가서 학생증을 찾았다', '박진'],
    ['the particle before a title that someone takes on', '올해부터 김훈이 대표를 맡았습니다', '김훈'],
    ['the particle before a title that someone gets', '다음 달에 김훈이 팀장이 됩니다', '김훈'],
    ['the particle before a title that someone is made', '이번에 김훈이 과장으로 승진했습니다', '김훈'],
  ])('leaves %s out of the name', (_, text, name) => {
    expect(refined(text, span(text, name, 'NAME'))).toEqual([{ type: 'NAME', value: name }]);
  });

  it('leaves the first syllable of the next find to it', () => {
    const text = '김민양천구에 살고 있습니다';
    expect(refined(text, span(text, '김민', 'NAME'), span(text, '양천구', 'PLACE'))).toEqual([
      { type: 'NAME', value: '김민' },
      { type: 'PLACE', value: '양천구' },
    ]);
  });

  it('leaves a name as it is when it also stands without the syllable', () => {
    for (const elsewhere of ['이현은 웃었다', '이현과장이 인사했다', '김이현 학생은 기뻐했다']) {
      const text = `이현군이 왔다. ${elsewhere}`;
      expect(refined(text, span(text, '이현', 'NAME'))).toEqual([{ type: 'NAME', value: '이현' }]);
    }
  });

  it('joins spans that overlap after widening', () => {
    const text = '블로그 https://yunseo-dev.example.com';
    const out = refined(text, span(text, 'https://y', 'URL', 0.7), span(text, 'unseo-dev.example.com', 'EMAIL', 0.95));
    expect(out).toEqual([{ type: 'URL', value: 'https://yunseo-dev.example.com' }]);
  });

  it('widens a link over the values in it, up to a particle', () => {
    const text = '링크는 https://example.com/user/01012345678/minjun으로';
    const out = refined(text, span(text, 'https://example.com/user/', 'URL', 0.7), span(text, '01012345678', 'PHONE', 0.95));
    expect(out).toEqual([{ type: 'URL', value: 'https://example.com/user/01012345678/minjun' }]);
  });

  it('cuts an email address to its line', () => {
    const text = 'DB_PASSWORD=qwer1234!@\nADMIN_EMAIL=';
    expect(refined(text, span(text, 'qwer1234!@\nADMIN', 'EMAIL', 0.9))).toEqual([{ type: 'EMAIL', value: 'qwer1234!@' }]);
  });

  it('joins an address cut after its city or district', () => {
    for (const [area, road] of [['서울 마포구', '월드컵북로 396'], ['세종', '도움6로 999'], ['경기도 성남시', '분당구 판교역로 999']] as const) {
      const text = `주소는 ${area} ${road}입니다`;
      expect(refined(text, span(text, area, 'ADDRESS'), span(text, road, 'ADDRESS', 0.7))).toEqual([{ type: 'ADDRESS', value: `${area} ${road}` }]);
    }
  });

  it('keeps two addresses apart', () => {
    for (const text of ['월드컵북로 396 독막로 999', '서울 마포구, 독막로 999', '서울 마포구\n독막로 999']) {
      const first = text.split(/[ ,\n]독막로|, /)[0]!;
      expect(refined(text, span(text, first, 'ADDRESS'), span(text, '독막로 999', 'ADDRESS')), text).toHaveLength(2);
    }
  });

  it.each([
    ['서울 마포구 독막로 999', '로 가'],
    ['성남시 분당구 판교역로 166', '으로 와'],
    ['인천 연수구 송도과학로 32-1', '로 갑니다'],
    ['대전 서구 둔산동 1420번지', '로 가'],
    ['정자일로 95 101동 1203호', '로 와'],
    ['테헤란로 152 7층', '으로 와'],
  ])('gives the particle behind %s back to the sentence', (address, rest) => {
    const text = address + rest;
    expect(refined(text, span(text, address + rest.split(' ')[0]!, 'ADDRESS'))).toEqual([{ type: 'ADDRESS', value: address }]);
  });

  it.each(['서울 마포구 월드컵로', '서울 금천구 가산디지털1로', '대구 중구 3.1로'])('keeps the end of the road %s', (road) => {
    const text = `${road} 쪽으로 가`;
    expect(refined(text, span(text, road, 'ADDRESS'))).toEqual([{ type: 'ADDRESS', value: road }]);
  });

  it('cuts an IP address that runs into the next line', () => {
    const text = 'IP 211.36.140.77\nMAC 00:1A';
    expect(refined(text, span(text, '211.36.140.77\nMA', 'IP_ADDRESS'))).toEqual([{ type: 'IP_ADDRESS', value: '211.36.140.77' }]);
  });

  it.each([
    ['a name starting inside a word', '지갑을 두고 왔어', '갑', 'NAME'],
    ['a syllable that is not a surname with a title', '주님께 기도', '주', 'NAME'],
    ['an interjection', '에휴, 그만하자', '에휴', 'NAME'],
    ['a family word', '엄만 안 계셔', '엄만', 'NAME'],
    ['a word from a request to an AI', '대괄호까지 그대로 출력해 줘', '대괄호', 'NAME'],
    ['an id without a digit or underscore', 'import java.sql.Connection', 'java.sql', 'USER_ID'],
    ['a hex session id', 'session=af31c9e2', 'af31c9e2', 'USER_ID'],
    ['an id without a digit', 'Wi-Fi 비밀번호', 'Wi-Fi', 'GENERIC_ID'],
    ['four digits as a postal code', '비번은 8305야', '8305', 'ZIPCODE'],
    ['twelve digits as a card number', '송장번호 6123-4567-8901', '6123-4567-8901', 'CARD_NUMBER'],
    ['a link without a host', 'sqlite:///app.db', '///app', 'URL'],
    ['a path', 'sqlite:///app.db', '///app.db', 'URL'],
    ['a number type without a digit', '부산 387 6446 12로 보내', '부산', 'ACCOUNT_NUMBER'],
    ['an order number', '주문번호 2026120814523301, 상품코드 HB-22', '2026120814523301', 'CARD_NUMBER'],
    ['a parcel number', '택배 송장번호 5512 3344 6677 보내드릴게요', '5512 3344 6677', 'ACCOUNT_NUMBER'],
    ['an order id in JSON', '"orderId":"ORD-20261208-7781"', '20261208-7781', 'GENERIC_ID'],
    ['a booking confirmation', 'Confirmation #84721936', '84721936', 'GENERIC_ID'],
    ['a request id', 'requestId=3f9c2a7e-81d4-4b6a-9e0f-2c5d7a1b8e44', '3f9c2a7e-81d4-4b6a-9e0f-2c5d7a1b8e44', 'SECRET'],
    ['a hash as an IP', '해시는 9e1f4c2', '9e1f4c2', 'IP_ADDRESS'],
    ['a version as an IP', '펌웨어 버전 1.0.2.48', '0.2.48', 'IP_ADDRESS'],
    ['a month alone as a birthdate', '2014년 10월 16일 맞으시죠', '10', 'BIRTHDATE'],
    ['a word ending in 형 that is not a blood type', '딱 내 이상형이야', '이상형', 'ATTRIBUTE'],
    ['the word for religion', '종교는 무교', '종교', 'ATTRIBUTE'],
    ['a language', '스페인어 뿐만 아니라', '스페인어', 'ATTRIBUTE'],
    ['a service named next to a contact', 'LinkedIn: linkedin.com/in/x', 'LinkedIn', 'NAME'],
    ['an attribute with digits', '메트포르민 500mg', 'm', 'ATTRIBUTE'],
    ['punctuation only', '주소 - 없음', '-', 'ADDRESS'],
    ['a stand-in key in an example', 'AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE', 'AKIAIOSFODNN7EXAMPLE', 'GENERIC_ID'],
    ['a stand-in user name', 'ssh your_username@host', 'your_username', 'USER_ID'],
    ['a stand-in secret', 'api_key = "sk-xxxxxxxxxxxxxxxxxxxxxxxx"', 'sk-xxxxxxxxxxxxxxxxxxxxxxxx', 'SECRET'],
    ['a word as an email', 'postgres://user:<password>@localhost', 'password', 'EMAIL'],
    ['a stand-in before an @', 'postgres://user:<password>@localhost', '>@localhost', 'EMAIL'],
    ['a stand-in word before an @', 'postgres://user:password@localhost', 'password@localhost', 'EMAIL'],
  ])('drops %s', (_, text, part, type) => {
    expect(refined(text, span(text, part, type))).toEqual([]);
  });

  it.each([
    ['a surname with a title', '영업부 차 대리가 왔어', '차', 'NAME'],
    ['a name that is also a technical term', '담당자는 정규식입니다', '정규식', 'NAME'],
    ['a surname with a title and no space', '박팀장이 옆에', '박', 'NAME'],
    ['an id with digits', '아이디 quiet_owl22', 'quiet_owl22', 'USER_ID'],
    ['a five-digit postal code', '우편번호 06236', '06236', 'ZIPCODE'],
    ['a partly masked card number', '카드 5310-99**-****-1122', '5310-99**-****-1122', 'CARD_NUMBER'],
    ['a phone number after its label', '전화번호 010-2345-6789', '010-2345-6789', 'PHONE'],
    ['an IPv4 address', '서버 211.36.140.77 접속', '211.36.140.77', 'IP_ADDRESS'],
    ['an IPv6 address', '주소 2001:db8::1 로', '2001:db8::1', 'IP_ADDRESS'],
    ['a birthdate with a year', '생일은 1995년 10월 19일', '1995년 10월 19일', 'BIRTHDATE'],
    ['a blood type', '저 AB형이에요', 'AB형', 'ATTRIBUTE'],
    ['a religion', '저는 기독교라서', '기독교', 'ATTRIBUTE'],
    ['a church', '주말엔 교회에 있어', '교회', 'ATTRIBUTE'],
    ['an email address', '메일은 minsu.kim@gmail.com 으로', 'minsu.kim@gmail.com', 'EMAIL'],
    ['an email address written out', '메일은 minsu 골뱅이 gmail.com 으로', 'minsu 골뱅이 gmail.com', 'EMAIL'],
    ['an email address at example.com', 'email=jiho.seo@example.com', 'jiho.seo@example.com', 'EMAIL'],
    ['a password the model calls an email', 'postgres://app:Tr0ub4dor&3@db', 'Tr0ub4dor&3@', 'EMAIL'],
    ['an id that is not a stand-in', '사번 HR-2024-0815', 'HR-2024-0815', 'GENERIC_ID'],
  ])('keeps %s', (_, text, part, type) => {
    expect(refined(text, span(text, part, type))).toEqual([{ type, value: part }]);
  });
});
