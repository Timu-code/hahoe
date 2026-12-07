import type { Span } from '@hahoe/core';

/**
 * Clean up the NER model's spans before they are merged with the rules.
 * The model works on subword tokens, so a span can stop in the middle of a word ("LinkedI"),
 * and it sometimes calls an interjection or a piece of a word a name. Each check below was chosen
 * by looking at the model's errors on the KDPII valid split and our own evaluation documents.
 */
export function refineModelSpans(text: string, spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const span of spans) {
    const s = retype(text, widen(text, trim(text, span)));
    if (s.end > s.start && keep(text, s)) out.push(s);
  }
  return joinOverlaps(out);
}

/**
 * Widening can make two spans overlap (https://y + unseo-dev.example.com). They become one span with
 * the type of the more confident one, so that merging with other detectors cannot drop either half.
 */
function joinOverlaps(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out.at(-1);
    if (last && s.start < last.end) {
      const best = s.score > last.score ? s : last;
      out[out.length - 1] = { ...best, start: last.start, end: Math.max(last.end, s.end) };
    } else out.push(s);
  }
  return out;
}

const isAlnum = (c: string | undefined) => c !== undefined && /[A-Za-z0-9]/.test(c);
const isHangul = (c: string | undefined) => c !== undefined && c >= '가' && c <= '힣';

function trim(text: string, s: Span): Span {
  let { start, end } = s;
  while (start < end && /\s/.test(text[start]!)) start++;
  while (end > start && /\s/.test(text[end - 1]!)) end--;
  return { ...s, start, end };
}

/** Types whose value is a number written in groups (2000 1619 3762 3226) */
const NUMBERS = new Set(['CARD_NUMBER', 'ACCOUNT_NUMBER', 'PHONE', 'RRN', 'ALIEN_ID', 'DRIVER_LICENSE', 'BRN', 'IPIN', 'GENERIC_ID']);
const isDigit = (c: string | undefined) => c !== undefined && c >= '0' && c <= '9';

/**
 * A span that stops inside a run of Latin letters or digits is widened to the whole run (Whitak → Whitaker).
 * A number is also widened over the other groups of digits joined to it by a space or a hyphen.
 */
function widen(text: string, s: Span): Span {
  let { start, end } = s;
  const grouped = NUMBERS.has(s.type);
  for (;;) {
    if (start < end && isAlnum(text[start])) while (isAlnum(text[start - 1])) start--;
    if (grouped && isDigit(text[start]) && /[ -]/.test(text[start - 1] ?? '') && isDigit(text[start - 2])) start -= 2;
    else break;
  }
  for (;;) {
    if (start < end && isAlnum(text[end - 1])) while (isAlnum(text[end])) end++;
    if (grouped && isDigit(text[end - 1]) && /[ -]/.test(text[end] ?? '') && isDigit(text[end + 1])) end += 2;
    else break;
  }
  return { ...s, start, end };
}

/** Titles that may follow a surname on its own (김 대리, 박팀장) */
const TITLE =
  /^\s?(?:씨|군|양|대리|과장|차장|부장|팀장|실장|사장|주임|계장|사원|상무|전무|이사|대표|회장|선생|교수|원장|소장|국장|반장|기자|작가|감독|코치|선배|후배|형사|순경|경장|경사|경위|경감|상사|중사|하사|원사|이병|일병|상병|병장|소위|중위|대위|소령|중령|대령|박사|변호사|판사|검사|의사|간호사|약사|기사|목사|신부|집사|권사|장로|여사)/;

/** Words the model has called names that are interjections, family words or the word for name itself */
const NOT_NAMES = new Set([
  '에휴', '어휴', '으휴', '후우', '크흠', '웅웅', '에헤이', '헤이', '하이', '오키', '오키요', '아멘', '짜식', '이자식',
  '임마', '우왓', '우왁', '참나', '크크크', '쏘리', '베이베', '아이고', '어머', '성함', '이름',
  '엄마', '엄만', '아빠', '아빤', '언니', '오빠', '누나', '동생', '이모', '삼촌', '고모',
]);

/** The model calls a major (경영학과) an attribute, like a blood type. Hahoe keeps majors apart as MAJOR. */
function retype(text: string, s: Span): Span {
  if (s.type === 'ATTRIBUTE' && /(?:과|학부|전공)$/.test(text.slice(s.start, s.end))) return { ...s, type: 'MAJOR' };
  return s;
}

function keep(text: string, s: Span): boolean {
  const value = text.slice(s.start, s.end);
  if (!/[\p{L}\p{N}]/u.test(value)) return false;
  switch (s.type) {
    case 'NAME':
      // A name does not start in the middle of a word (지갑 → 갑, 자존심 → 존심).
      if (isHangul(text[s.start - 1])) return false;
      if (NOT_NAMES.has(value)) return false;
      // One syllable is a surname only when a title follows (김 대리), not 주님 or 호호호.
      if (value.length === 1 && isHangul(value)) return TITLE.test(text.slice(s.end, s.end + 5));
      return true;
    case 'USER_ID':
      // Ids have a digit or an underscore; a run of hex digits is a hash or a session id.
      return /[\d_]/.test(value) && !/^[0-9a-f]{8,}$/i.test(value);
    case 'GENERIC_ID':
      return /\d/.test(value) && !/\s/.test(value);
    case 'ZIPCODE':
      // Five digits since 2015, 123-456 before
      return /^\d{5}$|^\d{3}-\d{3}$/.test(value);
    case 'CARD_NUMBER':
      // At least 13 digits, counting masked ones (5310-99**-****-1122)
      return (value.match(/[\d*]/g) ?? []).length >= 13;
    case 'URL':
      // A host has a dot. The model sometimes tags only the scheme and calls the rest an email.
      return value.includes('.') || /^https?:\/\//.test(value);
    case 'ATTRIBUTE':
    case 'MAJOR':
      // Blood type, religion, major: no digits (500mg → m)
      return !/\d/.test(value);
    default:
      return true;
  }
}
