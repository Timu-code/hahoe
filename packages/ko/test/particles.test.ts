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
    ['1990.03.02', 'rieul'], // a date ends in 일
    ['1990. 3. 5.', 'rieul'],
    ['１９９０．０３．０５', 'rieul'],
    ['---', null],
  ])('%s → %s', (word, want) => {
    expect(finalSound(word)).toBe(want);
    expect(finalSound(word.normalize('NFD'))).toBe(want);
  });

  // As the National Institute of Korean Language or most people write them: 마크, 프랭크, 에릭
  it.each([
    ['other', 'Jack Eric Derek Matt Scott Philip Bob Jacob Young Kevin Adam Jane Anne Catherine Jerome Minh Facebook Naver.com example.net IBM NHN PM M'],
    ['other', 'Kim Park PARK Jung HONG Baek Kwak Seok Yoon Gildong Samsung'],
    ['rieul', 'Paul Michael Nicole Kyle Danielle Seol Google Apple example.co.kr HR URL DL L R'],
    ['none', 'Mark Frank Marc Grant Robert Albert Kemp Herb David Jeff Greg Kate Mike Blake Hope Grace George Steve Claire Rose Chloe Julie Renee Anna Leo Sarah'],
    ['none', 'Smith Josh Joseph Max James Peter Emily Matthew Lee Choi Seo Netflix Microsoft LG SK KT AWS CEO VIP KAIST NASA example.org example.io example.me a.co.uk A B'],
  ])('ends in %s: %s', (want, words) => {
    for (const word of words.split(' ')) expect(finalSound(word), word).toBe(want);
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
    // Copula endings the AI wrote without 이 after a placeholder read with a vowel ([이름2] → 이름이)
    ['홍길동', '고 연락처는', '이고'],
    ['홍길동', '며 ', '이며'],
    ['홍길동', '면 된다', '이면'],
    ['홍길동', '지만요', '이지만'],
    ['홍길동', '니까요', '이니까'],
    ['홍길동', '면서 ', '이면서'],
    ['홍길동', '든지 ', '이든지'],
    ['홍길동', '든 ', '이든'],
    ['홍길동', '죠?', '이죠'],
    ['홍길동', '다.', '이다'],
    ['홍길동', '란 사람', '이란'],
    ['김민수', '이란 사람', '란'],
    ['김민수', '이야.', '야'],
  ])('%s + %s → %s', (word, following, want) => {
    const r = adjustFollowing(word, following);
    expect(r?.text).toBe(want);
  });

  // Both forms at once, as the AI writes when it cannot tell how a placeholder ends
  it.each([
    ['gildong.hong@example.com', '(으)로 드릴', '으로', 4],
    ['서울', '(으)로 가', '로', 4],
    ['홍길동', '을(를) 불러', '을', 4],
    ['김민수', '를(을) 불러', '를', 4],
    ['김민수', '이(가) 왔다', '가', 4],
    ['홍길동', '(이)가 왔다', '이', 4],
    ['김민수', '(은)는', '는', 4],
    ['홍길동', '은(는)', '은', 4],
    ['김민수', '과(와) 함께', '와', 4],
    ['홍길동', '(이)라고 했다', '이라', 4],
    ['김민수', '(이)랑', '랑', 4],
    ['김민수', '(이)고 연락처는', '고', 4],
    ['홍길동', '라면 좋겠다', '이라', 1],
    ['홍길동', '로부터 받은', '으로', 1],
    ['홍길수™', '이 왔다', '가', 1],
    ['1990\u201103\u201105', '는 생일', '은', 1],
  ])('%s + %s → %s', (word, following, want, length) => {
    expect(adjustFollowing(word, following)).toEqual({ text: want, length });
  });

  it.each([
    ['already correct', '홍길동', '이 왔다'],
    ['not a particle (이번)', '김민수', '이번 주'],
    ['not a particle (이다)', '김민수', '이다'],
    ['separated by a space', '홍길동', ' 가 왔다'],
    ['nothing follows', '홍길동', ''],
    ['the copula may stay after a vowel', '김민수', '이고 연락처는'],
    ['the copula may stay after a vowel (이다)', '김민수', '이다.'],
    ['the copula may stay after a vowel (이나)', '김민수', '이나 연락처가 없다'],
    ['야 may call someone (길동아)', '홍길동', '야, 잘 지내?'],
    ['not a particle (다른)', '홍길동', '다른 사람'],
    ['not a particle (고객)', '홍길동', '고객'],
    ['not a particle (로그인)', '홍길동', '로그인 기록'],
    ['not a particle (라벨)', '홍길동', '라벨을 붙인다'],
    ['not a particle (랑데부)', '홍길동', '랑데부'],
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
    // Unsure of the final sound, the AI may write both forms
    expect(restore('[이름1](이)가 [이름2]을(를) 돕습니다.', session).text).toBe('김민수가 홍길동을 돕습니다.');
  });
});
