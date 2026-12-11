import { describe, expect, it } from 'vitest';
import { MaskSession, mask } from '@hahoe/core';
import { ko } from '@hahoe/ko';
import { markRanges } from '../src/lib/marks';

describe('markRanges', () => {
  it('finds each placeholder in the masked text, around text that was already bracketed', () => {
    const text = '[참고1] 홍길동 님, 010-1234-5678로 연락 주세요';
    const name = text.indexOf('홍길동');
    const phone = text.indexOf('010');
    const { masked, spans } = mask(
      text,
      [
        { start: name, end: name + 3, type: 'NAME', source: 'model', score: 1 },
        { start: phone, end: phone + 13, type: 'PHONE', source: 'rule', score: 1 },
      ],
      new MaskSession(ko),
    );
    expect(markRanges(spans).map(([s, e]) => masked.slice(s, e))).toEqual(['[이름1]', '[전화1]']);
  });
});
