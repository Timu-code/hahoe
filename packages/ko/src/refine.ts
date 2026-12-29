import type { Span } from '@hahoe/core';
import { addressVisible } from './partial';
import { NAME_ENDS } from './stand-ins';
import { notPlaceholder } from './validators';

/**
 * Clean up the NER model's spans before they are merged with the rules.
 * The model works on subword tokens, so a span can stop in the middle of a word ("LinkedI"),
 * and it sometimes calls an interjection or a piece of a word a name. Each check below was chosen
 * by looking at the model's errors on the KDPII valid split and our own evaluation documents.
 */
export function refineModelSpans(text: string, spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const span of spans) {
    const s = retype(text, cutIp(text, widenLink(text, widen(text, cutEmail(text, cutParticle(text, trim(text, span)))))));
    if (s.end > s.start && keep(text, s)) out.push(s);
  }
  return writtenDates(text, joinAddresses(text, wholeNames(text, joinOverlaps(out))));
}

const DATE =
  /(?<![\p{L}\p{N}./-])(?:(?:(?:19|20)\d{2}|['’]?\d{2})년 ?(?:0?[1-9]|1[0-2])월(?: ?(?:[12]\d|3[01]|0?[1-9])일)?|(?:0?[1-9]|1[0-2])월 ?(?:[12]\d|3[01]|0?[1-9])일|(?:19|20)\d{2}(?:[-/](?:0?[1-9]|1[0-2])[-/](?:[12]\d|3[01]|0?[1-9])|\. ?(?:0?[1-9]|1[0-2])\. ?(?:[12]\d|3[01]|0?[1-9])\.?))(?![\d/-]|\.\d)/gu;

const CLOCK = /^([^:]*\d)(T|,? )(\d{1,2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?: ?[ap]\.?m\.?|Z| ?[+-]\d{2}:?\d{2})?)$/iu;

/** The time behind a day is a find of its own, as each of the two can be turned on alone: 2026-12-29 10:00 */
export function clockApart(text: string, s: Span): Span[] {
  const m = s.type === 'DATE' ? CLOCK.exec(text.slice(s.start, s.end)) : null;
  if (!m) return [s];
  return [{ ...s, end: s.start + m[1]!.length }, { ...s, start: s.end - m[3]!.length, type: 'TIME', aside: true }];
}

const PARTICLE = /^(?:[이가은는을를에의도로과와]|까지|부터|에[는도서]|이[다고며면]|쯤|경)$/;

/**
 * Dates are only masked when the user turns them on. The model passes over many that are written in full, or finds one
 * syllable of them (the 월 of 2026년 3월 3일). They give way to every other find.
 */
function writtenDates(text: string, spans: Span[]): Span[] {
  const taken = new Uint8Array(text.length);
  for (const s of spans) if (s.type !== 'DATE') taken.fill(1, s.start, s.end);
  const written = [...text.matchAll(DATE)]
    .map((m): Span => ({ start: m.index, end: m.index + m[0].length, type: 'DATE', source: 'model', score: 0.6, aside: true }))
    .filter((d) => !taken.subarray(d.start, d.end).includes(1));
  if (!written.length) return spans.flatMap((s) => clockApart(text, s));
  const dates: Span[] = [];
  /** Where the last one that is written in full ends */
  let whole = 0;
  for (const s of [...spans.filter((s) => s.type === 'DATE'), ...written].sort((a, b) => a.start - b.start)) {
    const last = dates.at(-1);
    if (last && s.start < last.end) dates[dates.length - 1] = { ...last, end: Math.max(last.end, s.end), aside: true };
    else dates.push({ ...s });
    if (s.aside) whole = s.end;
    // The model takes the particle with it: 24일이
    const now = dates.at(-1)!;
    if (whole > now.start && PARTICLE.test(text.slice(whole, now.end))) now.end = whole;
  }
  return [...spans.filter((s) => s.type !== 'DATE'), ...dates.flatMap((d) => clockApart(text, d))].sort((a, b) => a.start - b.start);
}

/**
 * The model may take the last syllable of a name for a title or a particle: 이태 + 양, 김송 + 이. A surname with one
 * syllable is hardly ever a whole name, so the 양, 군 or 이 behind it is given back to the name where WHOLE_NAME says so.
 * Not where the text also has the name without the syllable, alone or after a surname (민지양 with 김민지): it is whole
 * then, and the places the model missed are found by it. Nor where the syllable begins the next find (김민 + 양천구).
 */
function wholeNames(text: string, spans: Span[]): Span[] {
  return spans.map((s, i) => {
    const name = text.slice(s.start, s.end);
    if (s.type !== 'NAME' || name.length !== 2 || spans[i + 1]?.start === s.end || !WHOLE_NAME.test(text.slice(s.start, s.end + 16))) return s;
    const without = new RegExp(`(?<![\\p{L}\\p{N}])[가-힣]{0,2}${name}(?!${text[s.end]})`, 'u');
    return without.test(text) ? s : { ...s, end: s.end + 1 };
  });
}

/**
 * Widening can make two spans overlap (https://y + unseo-dev.example.com). They become one span with
 * the type of the more confident one, so that merging with other detectors cannot drop either half.
 * What is in a link is a part of it, however sure the model is of it.
 */
function joinOverlaps(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out.at(-1);
    if (last && s.start < last.end) {
      const best = s.score > last.score && !(last.type === 'URL' && s.end <= last.end) ? s : last;
      out[out.length - 1] = { ...best, start: last.start, end: Math.max(last.end, s.end) };
    } else out.push(s);
  }
  return out;
}

/**
 * The model sometimes ends an address after its city or district and finds the road as another one
 * (서울 마포구 + 월드컵북로 396). They become one, so the address gets one placeholder, and masking it
 * in part can leave the city and district.
 */
function joinAddresses(text: string, spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    const last = out.at(-1);
    if (last?.type === 'ADDRESS' && s.type === 'ADDRESS' && /^[ \t]+$/.test(text.slice(last.end, s.start)) && addressVisible(text.slice(last.start, last.end)) === last.end - last.start) {
      out[out.length - 1] = { ...last, end: s.end, score: Math.min(last.score, s.score) };
    } else out.push(s);
  }
  return out;
}

const isAlnum = (c: string | undefined) => c !== undefined && /[A-Za-z0-9]/.test(c);
const isHangul = (c: string | undefined) => c !== undefined && c >= '가' && c <= '힣';

const NO_SPACE = /\S(?:.*\S)?/su;
/**
 * A name or an address does not hold the emoji or the symbol beside it (홍길동📞, ①홍길동): with it, one person would
 * get two placeholders. But a shape may stand for a letter (김○○).
 */
const NO_SYMBOL = /[\p{L}\p{M}\p{Nd}\p{Nl}\p{P}○●◯□■△▲×](?:.*[\p{L}\p{M}\p{Nd}\p{Nl}\p{P}○●◯□■△▲×])?/su;

function trim(text: string, s: Span): Span {
  const held = (s.type === 'NAME' || s.type === 'ADDRESS' ? NO_SYMBOL : NO_SPACE).exec(text.slice(s.start, s.end));
  const start = s.start + (held?.index ?? 0);
  return { ...s, start, end: start + (held?.[0].length ?? 0) };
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

/** A link that stops at a value in it (https://example.com/user/ + 010…) is widened to its end, up to a particle (…/minjun으로) */
function widenLink(text: string, s: Span): Span {
  if (s.type !== 'URL') return s;
  const link = /^https?:\/\/[\w\-./~%?=&#+:@!$*,;]*[\w/=&#-]/.exec(text.slice(s.start, s.start + 2000));
  return link ? { ...s, end: Math.max(s.end, s.start + link[0].length) } : s;
}

/**
 * Before a verb of going, the model takes the 로 behind an address for the end of a road (독막로 999로 가). It is given
 * back behind a number that stands alone, and stays in a road (월드컵로, 가산디지털1로), also in one its number follows.
 */
function cutParticle(text: string, s: Span): Span {
  if (s.type !== 'ADDRESS' || /^[ \t]*\d/.test(text.slice(s.end, s.end + 8))) return s;
  const particle = /(?<=[\s-]\d+(?:번지|동|층|호)?)으?로$/.exec(text.slice(s.start, s.end));
  return particle ? { ...s, end: s.end - particle[0].length } : s;
}

/** An email address that runs on into another line (…@\nADMIN) is cut to the line with the @ */
function cutEmail(text: string, s: Span): Span {
  if (s.type !== 'EMAIL') return s;
  const line = /[^\r\n]*@[^\r\n]*/.exec(text.slice(s.start, s.end));
  return line ? trim(text, { ...s, start: s.start + line.index, end: s.start + line.index + line[0].length }) : s;
}

/** An IPv4 address that runs on into the next word (211.36.140.77\nMAC) is cut back to the address */
function cutIp(text: string, s: Span): Span {
  if (s.type !== 'IP_ADDRESS') return s;
  const ip = /^(?:\d{1,3}\.){3}\d{1,3}(?!\d)/.exec(text.slice(s.start, s.end));
  return ip ? { ...s, end: s.start + ip[0].length } : s;
}

/** Titles that may follow a surname on its own (김 대리, 박팀장) */
const TITLE =
  /^\s?(?:씨|군|양|대리|과장|차장|부장|팀장|실장|사장|주임|계장|사원|상무|전무|이사|대표|회장|선생|교수|원장|소장|국장|반장|기자|작가|감독|코치|선배|후배|형사|순경|경장|경사|경위|경감|상사|중사|하사|원사|이병|일병|상병|병장|소위|중위|대위|소령|중령|대령|박사|변호사|판사|검사|의사|간호사|약사|기사|목사|신부|집사|권사|장로|여사)/;

/** Surnames that hardly any given name begins with */
const SURNAMES = '김박최권황곽배심허손임엄류변염방공함추전구맹탁표팽';

/** After a title that someone gets. The 이 before it is a particle: 김훈이 대표를 맡았다, 김훈이 과장으로 승진했다. */
const GETS_IT = '[을를]\\s?맡|[이가]\\s?(?:되|된|될|됩|돼|됐|아니)|으?로\\s?(?:승진|임[명용]|선임|취임|재직|있)';

/** Two syllables that the model calls a name, with a third that is the end of it and no title or particle */
const WHOLE_NAME = new RegExp(
  `^(?:${[
    // Before a title: 정솔이 씨, 서하양 대리. 학생 is not among TITLE, as 이 학생 is no one's name.
    `[가-힣]{2}[양군이](?=님|(?:\\s?학생|${TITLE.source.slice(1)})(?!${GETS_IT})${NAME_ENDS})`,
    // 태양 and 찬양: a name that ends in 태 or 찬 is a man's, who is not called 양
    '[가-힣][태찬]양',
    // After a surname that few given names begin with: 이하양, 김성군, but not 민지양 or 김성 군수
    `[${SURNAMES}이강조장한오신안송홍고문양백남노차천][가-힣](?:양|군(?![수인청]))`,
    // 이 is also a particle: no other word comes after it, or a particle that only follows a vowel does (김송이는, but
    // 이랑 may be a particle as a whole)
    `[${SURNAMES}][가-힣]이(?=[가는를와의도만로]|에게|한테|께|[ \\t]*(?:$|[^ \\t\\p{L}\\p{N}]))`,
  ].join('|')})`,
  'u',
);

/**
 * Words the model has called names that are interjections, family words, the word for name itself, or words from
 * requests to an AI (대괄호까지 그대로). A word that may also be a name (정규식, 제이슨) stays out of this list.
 */
const NOT_NAMES = new Set([
  '에휴', '어휴', '으휴', '후우', '크흠', '웅웅', '에헤이', '헤이', '하이', '오키', '오키요', '아멘', '짜식', '이자식',
  '임마', '우왓', '우왁', '참나', '크크크', '쏘리', '베이베', '아이고', '어머', '성함', '이름',
  '엄마', '엄만', '아빠', '아빤', '언니', '오빠', '누나', '동생', '이모', '삼촌', '고모',
  '사번', '학번', '군번', '교번',
  '대괄호', '중괄호', '소괄호', '이모지', '두괄식', '서론', '파이썬',
]);

/** Services named next to a contact (LinkedIn: linkedin.com/in/…) are not people */
const SERVICES = new Set([
  'linkedin', 'github', 'gitlab', 'instagram', 'facebook', 'twitter', 'youtube', 'tiktok', 'kakaotalk', 'telegram',
  'whatsapp', 'discord', 'slack', 'notion',
]);

/**
 * A label just before a number that says what it numbers: an order, a parcel, a product, a build or a request,
 * none of them a person (주문번호 2026…, "orderId":"ORD-2026…", commit=9e1f4c2, Confirmation #8472…).
 */
const NOT_PERSONAL_NUMBER =
  /(?:주문|송장|운송장|상품|커밋|빌드|order|confirmation|tracking|invoice|commit|build|request|trace)[\s_-]*(?:번호|코드|id|no\.?|number)?["']?\s*[:=#]?\s*["']?(?:[a-z]{1,5}-)?$/i;

/** Types the model gives numbers that a label before them can show to be about something else */
const LABELLED_NUMBERS = new Set([...NUMBERS, 'PASSPORT', 'IP_ADDRESS', 'SECRET']);

/** Types the model gives keys and ids, which examples write as stand-ins (AKIAIOSFODNN7EXAMPLE, your_username) */
const STAND_IN_TYPES = new Set(['GENERIC_ID', 'USER_ID', 'SECRET']);

/** Blood types (A형, AB형, Rh- O형) and religions are what the model's ATTRIBUTE should hold */
const BLOOD_TYPE = /^(?:rh\s?[+-]?\s?)?(?:a|b|ab|o)\s?형$/i;

/** The model calls a major (경영학과) an attribute, like a blood type. Hahoe keeps majors apart as MAJOR. */
function retype(text: string, s: Span): Span {
  if (s.type === 'ATTRIBUTE' && /(?:과|학부|전공)$/.test(text.slice(s.start, s.end))) return { ...s, type: 'MAJOR' };
  return s;
}

function keep(text: string, s: Span): boolean {
  const value = text.slice(s.start, s.end);
  if (!/[\p{L}\p{N}]/u.test(value)) return false;
  // A number type needs a digit: the model sometimes tags the bank or region before the number (부산 387 …).
  if (NUMBERS.has(s.type) && !/\d/.test(value)) return false;
  if (LABELLED_NUMBERS.has(s.type)) {
    const line = text.slice(text.lastIndexOf('\n', s.start - 1) + 1, s.start);
    if (NOT_PERSONAL_NUMBER.test(line.slice(-30))) return false;
  }
  // The rules leave stand-ins in examples alone (lib/validators.ts), and so does the model
  if (STAND_IN_TYPES.has(s.type) && !notPlaceholder(value)) return false;
  switch (s.type) {
    case 'NAME':
      // A name does not start in the middle of a word (지갑 → 갑, 자존심 → 존심).
      if (isHangul(text[s.start - 1])) return false;
      if (NOT_NAMES.has(value) || SERVICES.has(value.toLowerCase())) return false;
      // One syllable is a surname only when a title follows (김 대리), not 주님 or 호호호.
      if (value.length === 1 && isHangul(value)) return TITLE.test(text.slice(s.end, s.end + 5));
      return true;
    case 'USER_ID':
      // Ids have a digit or an underscore; a run of hex digits is a hash or a session id.
      return /[\d_]/.test(value) && !/^[0-9a-f]{8,}$/i.test(value);
    case 'GENERIC_ID':
      return /\d/.test(value) && !/\s/.test(value);
    case 'EMAIL': {
      // The model also calls a password before the @ of a connection address an email (Tr0ub4dor&3@),
      // which is worth masking, but not a stand-in there (<password>@localhost, password@localhost).
      // Only the part before the @ is looked at, as examples and tests write addresses at example.com.
      // Without an @ the span may be the host of a link (see URL), but a word alone is no address.
      const at = value.indexOf('@');
      if (at === -1) return value.includes('.');
      return notPlaceholder(value.slice(0, at));
    }
    case 'ZIPCODE':
      // Five digits since 2015, 123-456 before
      return /^\d{5}$|^\d{3}-\d{3}$/.test(value);
    case 'CARD_NUMBER':
      // At least 13 digits, counting masked ones (5310-99**-****-1122)
      return (value.match(/[\d*]/g) ?? []).length >= 13;
    case 'URL':
      // A host has a dot, and a link does not start with a slash (sqlite:///app.db is a path).
      // The model sometimes tags only the scheme and calls the rest an email.
      if (value.startsWith('/')) return false;
      return value.includes('.') || /^https?:\/\//.test(value);
    case 'IP_ADDRESS':
      // Four numbers (IPv4) or groups with colons (IPv6), not a version (0.2.48) or a hash (9e1f4c2)
      return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) || (/:/.test(value) && /^[\da-f:.]+$/i.test(value));
    case 'BIRTHDATE':
      // A year, or a month or day written out: the model sometimes tags only the month (2014년 10월 → 10).
      return /\d{3}|[년월일./-]/.test(value);
    case 'ATTRIBUTE':
      // Blood type or religion. A word ending in 형 is a blood type only as A, B, AB or O (이상형 is not);
      // the words for them (종교, 혈액형) and languages (스페인어) are not values.
      if (/\d/.test(value)) return false;
      if (value.endsWith('형') && !BLOOD_TYPE.test(value)) return false;
      return value !== '종교' && value !== '혈액형' && !/[가-힣]어$/.test(value);
    case 'MAJOR':
      // No digits (500mg → m)
      return !/\d/.test(value);
    default:
      return true;
  }
}
