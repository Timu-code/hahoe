import { describe, expect, it } from 'vitest';
import { alignTokens, chunkText, groupEntities } from '../src/index';

describe('alignTokens', () => {
  it('WordPiece 토큰을 원문 위치에 맞춘다', () => {
    const text = '김민준 씨한테 010-1234';
    const tokens = ['[CLS]', '김민', '##준', '씨', '##한테', '010', '-', '123', '##4', '[SEP]'];
    const offsets = alignTokens(text, tokens);
    expect(offsets.map((o) => (o ? text.slice(o[0], o[1]) : null))).toEqual([
      null, '김민', '준', '씨', '한테', '010', '-', '123', '4', null,
    ]);
  });

  it('[UNK]는 낱말 하나를 덮고 뒤 토큰은 계속 맞는다', () => {
    const text = '연락 😀😀 주세요';
    const offsets = alignTokens(text, ['연락', '[UNK]', '주', '##세요']);
    expect(offsets.map((o) => (o ? text.slice(o[0], o[1]) : null))).toEqual(['연락', '😀😀', '주', '세요']);
  });

  it('제어·서식 문자(정규화가 지우는 것)를 건너뛴다', () => {
    const text = '홍​길동';
    const offsets = alignTokens(text, ['홍', '##길동']);
    expect(offsets).toEqual([
      [0, 1],
      [2, 4],
    ]);
  });
});

describe('groupEntities', () => {
  const at = (start: number, end: number, label: string, score = 0.9) => ({
    offset: [start, end] as const,
    label,
    score,
  });

  it('B·I를 묶고, 붙어 있는 같은 종류의 B는 이어 붙인다', () => {
    const ents = groupEntities([
      { offset: null, label: 'O', score: 1 },
      at(0, 2, 'B-NAME', 0.8),
      at(2, 3, 'B-NAME', 1.0),
      at(3, 4, 'O'),
      at(5, 8, 'B-PHONE'),
      at(8, 9, 'I-PHONE'),
      at(10, 12, 'I-ADDRESS'),
    ]);
    expect(ents).toEqual([
      { start: 0, end: 3, type: 'NAME', score: 0.9 },
      { start: 5, end: 9, type: 'PHONE', score: 0.9 },
      { start: 10, end: 12, type: 'ADDRESS', score: 0.9 },
    ]);
  });

  it('띄어 있는 같은 종류의 B는 따로 둔다', () => {
    const ents = groupEntities([at(0, 3, 'B-NAME'), at(4, 7, 'B-NAME')]);
    expect(ents).toHaveLength(2);
  });
});

describe('chunkText', () => {
  it('조각을 이으면 원문이 되고, 각 조각은 maxChars 이하', () => {
    const text = Array.from({ length: 40 }, (_, i) => `${i}번째 문장은 여기까지입니다.`).join(' ') + '\n끝';
    const chunks = chunkText(text, 120);
    expect(chunks.map((c) => c.text).join('')).toBe(text);
    for (const c of chunks) {
      expect(c.text.length).toBeLessThanOrEqual(120);
      expect(text.slice(c.start, c.start + c.text.length)).toBe(c.text);
    }
  });

  it('낱말 중간을 자르지 않는다', () => {
    const chunks = chunkText('가나다 라마바 사아자 차카타 파하', 10);
    for (const c of chunks.slice(0, -1)) expect(c.text.endsWith(' ')).toBe(true);
  });
});
