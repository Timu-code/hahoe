import { mask, MaskSession, restore, type Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { adjustFollowing, finalSound, ko } from '../src/index';

describe('finalSound', () => {
  it.each([
    ['홍길동', 'other'],
    ['김민수', 'none'],
    ['서울', 'rieul'],
    ['010-1234-5678', 'rieul'], // 8 is read 팔
    ['02-123-4562', 'none'], // 2 is read 이
    ['kim@example.com', 'other'], // .com is read 컴
    ['홍길동(대리)', 'none'], // brackets skipped, ends in 리
    ['---', null],
  ])('%s → %s', (word, want) => {
    expect(finalSound(word)).toBe(want);
  });
});

describe('adjustFollowing', () => {
  it.each([
    ['홍길동', '가 왔다', '이'],
    ['김민수', '이 왔다', '가'],
    ['홍길동', '는', '은'],
    ['김민수', '을 불러', '를'],
    ['홍길동', '와 함께', '과'],
    ['김민수', '이에요', '예요'],
    ['홍길동', '예요', '이에요'],
    ['홍길동', '라고 했다', '이라'],
    ['김민수', '이랑', '랑'],
    ['홍길동', '로 보내', '으로'],
    ['서울', '으로 가', '로'], // a final ㄹ takes 로
    ['홍길동', '였다', '이었'],
  ])('%s + %s → %s', (word, following, want) => {
    const r = adjustFollowing(word, following);
    expect(r?.text).toBe(want);
  });

  it.each([
    ['already correct', '홍길동', '이 왔다'],
    ['not a particle (이번)', '김민수', '이번 주'],
    ['not a particle (이다)', '김민수', '이다'],
    ['separated by a space', '홍길동', ' 가 왔다'],
    ['nothing follows', '홍길동', ''],
  ])('leaves it alone: %s', (_, word, following) => {
    expect(adjustFollowing(word, following)).toBeNull();
  });
});

describe('Korean mask → restore', () => {
  it('fixes the particles after placeholders to fit the original values', () => {
    const text = '김민수 님과 홍길동 님이 회의함';
    const spans: Span[] = [
      { start: 0, end: 3, type: 'NAME', source: 'model', score: 0.9 },
      { start: 7, end: 10, type: 'NAME', source: 'model', score: 0.9 },
    ];
    const session = new MaskSession(ko);
    expect(mask(text, spans, session).masked).toBe('[이름1] 님과 [이름2] 님이 회의함');
    // The AI picks particles from the placeholder's own final sound ([이름1] ends in 일, a final ㄹ)
    const answer = '[이름1]은 일정을, [이름2]는 예산을 맡고 [이름1]이 [이름2]를 돕습니다.';
    expect(restore(answer, session).text).toBe('김민수는 일정을, 홍길동은 예산을 맡고 김민수가 홍길동을 돕습니다.');
  });
});
