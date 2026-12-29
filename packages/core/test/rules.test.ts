import { describe, expect, it } from 'vitest';
import { createDictionaryDetector, createRuleDetector, detectAll } from '../src/index';

describe('createRuleDetector', () => {
  it('masks only the capture group', async () => {
    const d = createRuleDetector([{ id: 'n', type: 'NAME', pattern: '성명:\\s*([가-힣]{3})', group: 1 }]);
    const [s] = await d.detect('신청서 성명: 홍길동 님');
    expect(s).toMatchObject({ start: 8, end: 11, type: 'NAME' });
  });

  it('requires a context word before the match', async () => {
    const d = createRuleDetector([
      { id: 'a', type: 'ACCOUNT', pattern: '\\d{3}-\\d{3}', context: { before: ['계좌'], window: 5 } },
    ]);
    expect(await d.detect('계좌 123-456')).toHaveLength(1);
    expect(await d.detect('번호 123-456')).toHaveLength(0);
  });

  it('accepts a context word after the match instead', async () => {
    const d = createRuleDetector([
      { id: 'a', type: 'ACCOUNT', pattern: '\\d{3}-\\d{3}', context: { before: ['계좌'], after: ['은행'], window: 5 } },
    ]);
    expect(await d.detect('123-456 국민은행')).toHaveLength(1);
    expect(await d.detect('계좌 123-456')).toHaveLength(1);
    expect(await d.detect('은행 123-456 계좌')).toHaveLength(0);
  });

  it('drops matches that fail validation, or keeps them at invalidScore', async () => {
    const even = (v: string) => Number(v) % 2 === 0;
    const drop = createRuleDetector([{ id: 'x', type: 'N', pattern: '\\d+', validate: 'even' }], { even });
    const keep = createRuleDetector([{ id: 'x', type: 'N', pattern: '\\d+', validate: 'even', invalidScore: 0.3 }], { even });
    expect(await drop.detect('3')).toHaveLength(0);
    expect((await keep.detect('3'))[0]?.score).toBe(0.3);
  });

  it('throws on an unknown validator name', () => {
    expect(() => createRuleDetector([{ id: 'x', type: 'N', pattern: '\\d', validate: 'nope' }])).toThrow(/nope/);
  });
});

describe('createDictionaryDetector', () => {
  it('finds every occurrence of the registered words', async () => {
    const d = createDictionaryDetector([{ text: '프로젝트X' }, { text: '  ' }]);
    const spans = await d.detect('프로젝트X 일정과 프로젝트X 예산');
    expect(spans.map((s) => [s.start, s.end, s.type])).toEqual([
      [0, 5, 'CUSTOM'],
      [10, 15, 'CUSTOM'],
    ]);
  });
});

describe('detectAll', () => {
  it('merges the results of several detectors', async () => {
    const text = '홍길동(010-1234-5678)에게 홍길동 건을 전달';
    const dict = createDictionaryDetector([{ text: '홍길동', type: 'NAME' }]);
    const rules = createRuleDetector([{ id: 'p', type: 'PHONE', pattern: '010-\\d{4}-\\d{4}' }]);
    const found = await detectAll(text, [dict, rules]);
    expect(found.map((s) => s.type)).toEqual(['NAME', 'PHONE', 'NAME']);
  });
});

it('finds a word that is written in another form of Unicode, and one with underscores in a file name', async () => {
  const text = '별빛프로젝트와 CASE ALPHA, CASE_ALPHA';
  const found = await createDictionaryDetector([{ text: '별빛프로젝트'.normalize('NFD') }, { text: 'CASE_ALPHA' }]).detect(text);
  expect(found.map((s) => text.slice(s.start, s.end)).sort()).toEqual(['CASE ALPHA', 'CASE_ALPHA', '별빛프로젝트']);
});

it('marks what a rule for a kind that is off by default finds', async () => {
  const found = await createRuleDetector([{ id: 'major', type: 'MAJOR', pattern: '[가-힣]+과', score: 0.75, aside: true }]).detect('경영학과');
  expect(found).toEqual([{ start: 0, end: 4, type: 'MAJOR', source: 'rule', score: 0.75, aside: true }]);
});
