import type { Replacement } from '@hahoe/core';

/** 끝소리. none: 받침 없음, rieul: ㄹ받침, other: 그 밖의 받침 */
export type FinalSound = 'none' | 'rieul' | 'other';

// 숫자는 읽는 소리의 끝 글자로 정한다: 영 일 이 삼 사 오 육 칠 팔 구
const DIGIT: Record<string, FinalSound> = {
  '0': 'other', '1': 'rieul', '2': 'none', '3': 'other', '4': 'none',
  '5': 'none', '6': 'other', '7': 'rieul', '8': 'rieul', '9': 'none',
};

/** 로마자 끝 글자로 어림한다. 예: .com(컴) → 받침, Mike(마이크) → 없음 */
function latinFinal(lastLetter: string): FinalSound {
  const c = lastLetter.toLowerCase();
  if (c === 'l') return 'rieul';
  if ('mnkptbg'.includes(c)) return 'other';
  return 'none';
}

/** 낱말의 끝소리. 끝에 붙은 괄호·문장부호는 건너뛴다. 알 수 없으면 null. */
export function finalSound(word: string): FinalSound | null {
  for (let i = word.length - 1; i >= 0; i--) {
    const ch = word[i]!;
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const jong = (code - 0xac00) % 28;
      return jong === 0 ? 'none' : jong === 8 ? 'rieul' : 'other';
    }
    if (ch >= '0' && ch <= '9') return DIGIT[ch]!;
    if (/[A-Za-z]/.test(ch)) return latinFinal(ch);
  }
  return null;
}

interface Pair {
  /** 받침 있을 때 */
  withFinal: string;
  /** 받침 없을 때 */
  withoutFinal: string;
  /** 바로 뒤가 낱말 끝이어야 조사로 본다(이다·이번 같은 말과 헷갈리지 않게) */
  needsBoundary: boolean;
  /** ㄹ받침이면 받침 없는 꼴을 쓴다(서울로) */
  rieulTakesWithout?: boolean;
}

// 긴 것부터 본다. "이랑"을 "이"로 잘못 읽지 않게.
const PAIRS: readonly Pair[] = [
  { withFinal: '이에요', withoutFinal: '예요', needsBoundary: false },
  { withFinal: '이었', withoutFinal: '였', needsBoundary: false },
  { withFinal: '이랑', withoutFinal: '랑', needsBoundary: false },
  { withFinal: '이라', withoutFinal: '라', needsBoundary: false },
  { withFinal: '으로', withoutFinal: '로', needsBoundary: false, rieulTakesWithout: true },
  { withFinal: '이나', withoutFinal: '나', needsBoundary: true },
  { withFinal: '은', withoutFinal: '는', needsBoundary: true },
  { withFinal: '이', withoutFinal: '가', needsBoundary: true },
  { withFinal: '을', withoutFinal: '를', needsBoundary: true },
  { withFinal: '과', withoutFinal: '와', needsBoundary: true },
];

const isBoundary = (ch: string | undefined) => ch === undefined || !/[\p{L}\p{N}]/u.test(ch);

/**
 * 되돌린 값 바로 뒤의 조사를 받침에 맞춘다.
 * 예: "[이름1]가 왔다"를 홍길동으로 되돌리면 "홍길동이 왔다".
 */
export function adjustFollowing(restored: string, following: string): Replacement | null {
  const sound = finalSound(restored);
  if (!sound) return null;
  for (const p of PAIRS) {
    for (const form of [p.withFinal, p.withoutFinal]) {
      if (!following.startsWith(form)) continue;
      if (p.needsBoundary && !isBoundary(following[form.length])) continue;
      const want =
        sound === 'none' || (sound === 'rieul' && p.rieulTakesWithout) ? p.withoutFinal : p.withFinal;
      return form === want ? null : { length: form.length, text: want };
    }
  }
  return null;
}
