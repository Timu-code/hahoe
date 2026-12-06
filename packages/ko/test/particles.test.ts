import { mask, MaskSession, restore, type Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { adjustFollowing, finalSound, ko } from '../src/index';

describe('finalSound', () => {
  it.each([
    ['홍길동', 'other'],
    ['김민수', 'none'],
    ['서울', 'rieul'],
    ['010-1234-5678', 'rieul'], // 팔
    ['02-123-4562', 'none'], // 이
    ['kim@example.com', 'other'], // 컴
    ['홍길동(대리)', 'none'], // 리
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
    ['서울', '으로 가', '로'], // ㄹ받침은 로
    ['홍길동', '였다', '이었'],
  ])('%s + %s → %s', (word, following, want) => {
    const r = adjustFollowing(word, following);
    expect(r?.text).toBe(want);
  });

  it.each([
    ['이미 맞으면 그대로', '홍길동', '이 왔다'],
    ['조사가 아닌 말(이번)', '김민수', '이번 주'],
    ['조사가 아닌 말(이다)', '김민수', '이다'],
    ['띄어 쓴 말', '홍길동', ' 가 왔다'],
    ['뒤에 아무것도 없음', '홍길동', ''],
  ])('고치지 않는다: %s', (_, word, following) => {
    expect(adjustFollowing(word, following)).toBeNull();
  });
});

describe('한국어 가리기 → 되돌리기', () => {
  it('자리표시자 뒤 조사를 원래 값에 맞춘다', () => {
    const text = '김민수 님과 홍길동 님이 회의함';
    const spans: Span[] = [
      { start: 0, end: 3, type: 'NAME', source: 'model', score: 0.9 },
      { start: 7, end: 10, type: 'NAME', source: 'model', score: 0.9 },
    ];
    const session = new MaskSession(ko);
    expect(mask(text, spans, session).masked).toBe('[이름1] 님과 [이름2] 님이 회의함');
    // AI는 자리표시자의 받침을 보고 조사를 고른다([이름1] → 일 → ㄹ받침)
    const answer = '[이름1]은 일정을, [이름2]는 예산을 맡고 [이름1]이 [이름2]를 돕습니다.';
    expect(restore(answer, session).text).toBe('김민수는 일정을, 홍길동은 예산을 맡고 김민수가 홍길동을 돕습니다.');
  });
});
