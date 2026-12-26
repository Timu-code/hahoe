import type { Replacement } from '@hahoe/core';

/** Final sound of a word. none: no final consonant (받침), rieul: final ㄹ, other: any other final consonant */
export type FinalSound = 'none' | 'rieul' | 'other';

// Digits go by the last syllable of how they are read: 영 일 이 삼 사 오 육 칠 팔 구
const DIGIT: Record<string, FinalSound> = {
  '0': 'other', '1': 'rieul', '2': 'none', '3': 'other', '4': 'none',
  '5': 'none', '6': 'other', '7': 'rieul', '8': 'rieul', '9': 'none',
};

/** A date in digits is read with 일 at its end: 1990.03.05 (오일) */
const DATE = /^(?:19|20)?\d\d([.\-/]) ?(?:0?[1-9]|1[0-2])\1 ?(?:0?[1-9]|[12]\d|3[01])\.?$/;

/** Guess from the last letters of a word in Latin letters, as it is written in Hangul: Jack (잭), Mark (마크), Jane (제인) */
function latinFinal(text: string): FinalSound {
  const word = /[a-z]+$/i.exec(text)![0];
  // Read letter by letter: LG (엘지), HR (에이치알), .kr (케이알)
  if (/^[A-Z]{2,3}$/.test(word) || !/[aeiouy]/i.test(word) || /\.[a-z]{2}$/.test(text)) {
    return /[lr]$/i.test(word) ? 'rieul' : /[mn]$/i.test(word) ? 'other' : 'none';
  }
  if (/le?$/i.test(word)) return 'rieul';
  return /(?:[mn][eh]?|ng|mb|ck|[aeiouy][bckpt]|([bckpt])\1|park)$/i.test(word) ? 'other' : 'none';
}

/** Final sound of a word, skipping trailing brackets and punctuation. null if unknown. */
export function finalSound(value: string): FinalSound | null {
  // Full-width digits as plain ones, and letters written in pieces as one
  const word = value.normalize('NFKC');
  if (DATE.test(word)) return 'rieul';
  for (let i = word.length - 1; i >= 0; i--) {
    const ch = word[i]!;
    const code = ch.charCodeAt(0);
    if (code >= 0xac00 && code <= 0xd7a3) {
      const jong = (code - 0xac00) % 28;
      return jong === 0 ? 'none' : jong === 8 ? 'rieul' : 'other';
    }
    if (ch >= '0' && ch <= '9') return DIGIT[ch]!;
    if (/[A-Za-z]/.test(ch)) return latinFinal(word.slice(0, i + 1));
  }
  return null;
}

interface Pair {
  /** Form after a final consonant */
  withFinal: string;
  /** Form after no final consonant */
  withoutFinal: string;
  /** Only a particle when a word boundary follows (so words like 이다 or 이번 are not mistaken for 이) */
  needsBoundary: boolean;
  /** A final ㄹ takes the form without a final consonant (서울로) */
  rieulTakesWithout?: boolean;
  /**
   * The copula 이 may stay after a vowel (김철수이고 and 김철수고 are both fine), so the long form is
   * left as it is there. After a final consonant it cannot drop (홍길동고 is wrong). 이나 may be the copula too
   * (신청인은 김철수이나 연락처가 없다), where 김철수나 would mean 'or'.
   */
  keepLongAfterVowel?: boolean;
  /** The short form has another meaning (야 also calls someone: 길동아), so only the long form is fixed */
  fixLongOnly?: boolean;
}

// Longer forms first, so 이랑 is not read as 이 and 이든지 not as 이든.
const PAIRS: readonly Pair[] = [
  { withFinal: '이에요', withoutFinal: '예요', needsBoundary: false },
  { withFinal: '이었', withoutFinal: '였', needsBoundary: false },
  { withFinal: '이랑', withoutFinal: '랑', needsBoundary: false },
  { withFinal: '이라', withoutFinal: '라', needsBoundary: false },
  { withFinal: '으로', withoutFinal: '로', needsBoundary: false, rieulTakesWithout: true },
  // Endings of the copula 이다, which the AI may write without 이 after a placeholder read with a vowel ([이름2] → 이름이)
  { withFinal: '이지만', withoutFinal: '지만', needsBoundary: false, keepLongAfterVowel: true },
  { withFinal: '이니까', withoutFinal: '니까', needsBoundary: false, keepLongAfterVowel: true },
  { withFinal: '이면서', withoutFinal: '면서', needsBoundary: false, keepLongAfterVowel: true },
  { withFinal: '이든지', withoutFinal: '든지', needsBoundary: false, keepLongAfterVowel: true },
  { withFinal: '이고', withoutFinal: '고', needsBoundary: true, keepLongAfterVowel: true },
  { withFinal: '이며', withoutFinal: '며', needsBoundary: true, keepLongAfterVowel: true },
  { withFinal: '이면', withoutFinal: '면', needsBoundary: true, keepLongAfterVowel: true },
  { withFinal: '이든', withoutFinal: '든', needsBoundary: true, keepLongAfterVowel: true },
  { withFinal: '이죠', withoutFinal: '죠', needsBoundary: true, keepLongAfterVowel: true },
  { withFinal: '이다', withoutFinal: '다', needsBoundary: true, keepLongAfterVowel: true },
  { withFinal: '이란', withoutFinal: '란', needsBoundary: true },
  { withFinal: '이야', withoutFinal: '야', needsBoundary: true, fixLongOnly: true },
  { withFinal: '이나', withoutFinal: '나', needsBoundary: true, keepLongAfterVowel: true },
  { withFinal: '은', withoutFinal: '는', needsBoundary: true },
  { withFinal: '이', withoutFinal: '가', needsBoundary: true },
  { withFinal: '을', withoutFinal: '를', needsBoundary: true },
  { withFinal: '과', withoutFinal: '와', needsBoundary: true },
];

/** Every form of these particles */
export const PARTICLES: readonly string[] = PAIRS.flatMap((p) => [p.withFinal, p.withoutFinal]);

/**
 * Words that start like a particle but are not one: [이름1]로그인. Left out are 라면 and 로마, which can be one
 * (홍길동이라면, 홍길동으로마저).
 */
const WORDS = /^(?:로(?:그|봇|비|고|컬|켓|펌|드|션)|라(?:벨|인|디오|이|운|커)|랑데부)/u;

const isBoundary = (ch: string | undefined) => ch === undefined || !/[\p{L}\p{N}]/u.test(ch);

/** Each pair with the forms that hold both choices */
const HEDGED = PAIRS.map((p) => {
  const { withFinal: a, withoutFinal: b } = p;
  const forms = [`${a}(${b})`, `${b}(${a})`, `(${a})${b}`, `(${b})${a}`];
  // (으)로, (이)라: the part only a final consonant needs, in brackets
  if (a.endsWith(b)) forms.push(`(${a.slice(0, -b.length)})${b}`);
  return [p, forms] as const;
});

/** Length of a form of `p` that holds both choices at the start of `following`, or 0 */
function hedgedLength(p: Pair, forms: readonly string[], following: string): number {
  for (const form of forms) {
    if (!following.startsWith(form)) continue;
    if (p.needsBoundary && !isBoundary(following[form.length])) continue;
    return form.length;
  }
  return 0;
}

/**
 * Make the particle right after a restored value agree with the value's final sound.
 * e.g. restoring "[이름1]가 왔다" with 홍길동 gives "홍길동이 왔다".
 */
export function adjustFollowing(restored: string, following: string): Replacement | null {
  const sound = finalSound(restored);
  if (!sound || WORDS.test(following)) return null;
  const want = (p: Pair) =>
    sound === 'none' || (sound === 'rieul' && p.rieulTakesWithout) ? p.withoutFinal : p.withFinal;
  // Both forms at once, as the AI writes when it cannot tell the final sound: 을(를), 이(가), (으)로, (이)라.
  // Checked first, since 을(를) also starts with 을.
  for (const [p, forms] of HEDGED) {
    const length = hedgedLength(p, forms, following);
    if (length > 0) return { length, text: want(p) };
  }
  for (const p of PAIRS) {
    for (const form of [p.withFinal, p.withoutFinal]) {
      if (!following.startsWith(form)) continue;
      if (p.needsBoundary && !isBoundary(following[form.length])) continue;
      if (form === want(p)) return null;
      if (p.keepLongAfterVowel && form === p.withFinal) return null;
      if (p.fixLongOnly && form === p.withoutFinal) return null;
      return { length: form.length, text: want(p) };
    }
  }
  return null;
}
