import { describe, expect, it } from 'vitest';
import { createDictionaryDetector, createRuleDetector, detectAll } from '../src/index';

describe('createRuleDetector', () => {
  it('캡처 그룹 위치만 가린다', async () => {
    const d = createRuleDetector([{ id: 'n', type: 'NAME', pattern: '성명:\\s*([가-힣]{3})', group: 1 }]);
    const [s] = await d.detect('신청서 성명: 홍길동 님');
    expect(s).toMatchObject({ start: 8, end: 11, type: 'NAME' });
  });

  it('앞쪽 낱말 조건(context)', async () => {
    const d = createRuleDetector([
      { id: 'a', type: 'ACCOUNT', pattern: '\\d{3}-\\d{3}', context: { before: ['계좌'], window: 5 } },
    ]);
    expect(await d.detect('계좌 123-456')).toHaveLength(1);
    expect(await d.detect('번호 123-456')).toHaveLength(0);
  });

  it('검증에 실패하면 버리거나, invalidScore가 있으면 낮은 점수로 남긴다', async () => {
    const even = (v: string) => Number(v) % 2 === 0;
    const drop = createRuleDetector([{ id: 'x', type: 'N', pattern: '\\d+', validate: 'even' }], { even });
    const keep = createRuleDetector([{ id: 'x', type: 'N', pattern: '\\d+', validate: 'even', invalidScore: 0.3 }], { even });
    expect(await drop.detect('3')).toHaveLength(0);
    expect((await keep.detect('3'))[0]?.score).toBe(0.3);
  });

  it('없는 검증 함수 이름이면 바로 알린다', () => {
    expect(() => createRuleDetector([{ id: 'x', type: 'N', pattern: '\\d', validate: 'nope' }])).toThrow(/nope/);
  });
});

describe('createDictionaryDetector', () => {
  it('등록한 말을 모두 찾는다', async () => {
    const d = createDictionaryDetector([{ text: '프로젝트X' }, { text: '  ' }]);
    const spans = await d.detect('프로젝트X 일정과 프로젝트X 예산');
    expect(spans.map((s) => [s.start, s.end, s.type])).toEqual([
      [0, 5, 'CUSTOM'],
      [10, 15, 'CUSTOM'],
    ]);
  });
});

describe('detectAll', () => {
  it('여러 탐지기 결과를 합친다', async () => {
    const text = '홍길동(010-1234-5678)에게 홍길동 건을 전달';
    const dict = createDictionaryDetector([{ text: '홍길동', type: 'NAME' }]);
    const rules = createRuleDetector([{ id: 'p', type: 'PHONE', pattern: '010-\\d{4}-\\d{4}' }]);
    const found = await detectAll(text, [dict, rules]);
    expect(found.map((s) => s.type)).toEqual(['NAME', 'PHONE', 'NAME']);
  });
});
