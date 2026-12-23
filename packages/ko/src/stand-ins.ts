/**
 * Stand-ins (#61): made-up values written in place of [이름1], so that a letter or a document the AI
 * writes reads naturally. Names, phone numbers and e-mail addresses have them; the rest stay placeholders.
 *
 * A stand-in ends in the same kind of sound as the value where it can, so the particles after it stay right.
 * Names are found again when the AI shortens them: the given name alone (도윤 씨) and the surname before a
 * title (김 고객님).
 */
import type { StandIn, StandInFound } from '@hahoe/core';
import { finalSound, type FinalSound } from './particles';

/**
 * Each entry gets the next one, so people in one text can be told apart by surname. Left out are those
 * that are also a word before a title: 이 고객 (this), 한 고객 (one), 전 대표 (former), 조 대표 (of a team), 정회원 (full
 * member), 심사원 (examiner).
 */
const SURNAMES = ['김', '박', '최', '강', '윤', '장', '임', '오', '권', '황', '송', '홍', '서', '류', '곽', '엄'];

/** Given names that are not words, and stay that way with a particle on (out are 지우: 지우고, 예나: 예나 지금이나, 해인: a seal) */
const GIVEN: Readonly<Record<FinalSound, readonly string[]>> = {
  none: ['서우', '민서', '지호', '윤서', '은우', '태오', '현서', '시우', '세아', '준서', '연우', '도아', '윤재', '리호', '수아', '서아'],
  rieul: ['하율', '은솔', '지율', '예슬', '도율', '은설', '소율', '서율', '다솔'],
  other: ['도윤', '채원', '서준', '시윤', '다현', '예준', '세빈', '재윤', '규민', '하윤', '태민', '지훈', '은찬', '준혁', '유찬'],
};

const TWO_LETTER_SURNAMES = ['남궁', '황보', '제갈', '사공', '선우', '독고', '서문'];

/** What follows a surname that stands for the person: 김 씨, 김 고객님, 김 부장 */
const TITLES = [
  '씨', '고객', '회원', '환자', '선생', '대표', '이사', '상무', '전무', '부장', '차장', '과장', '대리', '주임', '사원',
  '팀장', '실장', '본부장', '센터장', '지점장', '점장', '원장', '소장', '사장', '회장', '교수', '박사', '변호사', '의원', '매니저',
];

/** What can follow a name and leave it a name. Several may follow each other: 도윤+님+에게+는 */
const AFTER = [
  '씨', '님', '이랑', '랑', '에게서', '에게', '한테서', '한테', '께서', '께', '으로', '로', '이라고', '라고', '이라는', '라는', '이라', '라',
  '입니다', '이에요', '예요', '이고', '이며', '이나', '이다', '처럼', '보다', '부터', '까지', '마저', '조차', '밖에', '하고', '의', '이', '가', '은', '는', '을', '를', '과', '와', '도', '만', '아', '야', '에',
];

const HANGUL_NAME = /^[가-힣]{2,4}$/u;
const NOT_BEFORE = '(?<![\\p{L}\\p{N}])';
const NAME_ENDS = `(?=(?:${AFTER.join('|')}){0,4}(?![\\p{L}\\p{N}]))`;
const TITLE_FOLLOWS = `(?=\\s?(?:${TITLES.join('|')})(?:${AFTER.join('|')}){0,4}(?![\\p{L}\\p{N}]))`;

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Surname and given name. Two letters are taken for a given name, as people are called by it: 길동 */
function nameParts(name: string): { surname: string; given: string } {
  const whole = name.replace(/\s+/gu, '');
  if (whole.length < 3) return { surname: '', given: whole };
  const long = TWO_LETTER_SURNAMES.find((s) => whole.startsWith(s) && whole.length > s.length);
  const surname = long ?? whole[0]!;
  return { surname, given: whole.slice(surname.length) };
}

function memo(test: (s: string) => boolean): (s: string) => boolean {
  const known = new Map<string, boolean>();
  return (s) => known.get(s) ?? (known.set(s, test(s)), known.get(s)!);
}

/** The list from the n-th on, then from its start */
const from = <T>(list: readonly T[], n: number): T[] => list.map((_, i) => list[(n - 1 + i) % list.length]!);

function standInName(original: string, n: number, others: readonly StandIn[], text: string): string | null {
  if (!HANGUL_NAME.test(original.replace(/\s+/gu, ''))) return null;
  const { surname, given } = nameParts(original);
  const names = others.filter((e) => e.type === 'NAME').map((e) => ({ real: nameParts(e.original), shown: nameParts(e.shown) }));
  // 길동 next to 홍길동 is most likely the same person, so both get the same given name
  const same = names.find((e) => e.real.given === given);
  const givens = from(GIVEN[finalSound(original) ?? 'none'], n);
  const usedGivens = new Set(names.map((e) => e.shown.given));
  // Looked up in the text only when it comes to it, as the text can be long and most are taken
  const free = memo((g: string) => !text.includes(g));
  const first =
    same && !text.includes(same.shown.surname + same.shown.given) ? same.shown.given : givens.find((g) => !usedGivens.has(g) && free(g));
  if (!surname) return first ?? null;

  const realSurnames = new Set([surname, ...names.map((e) => e.real.surname)]);
  const usedSurnames = new Set(names.map((e) => e.shown.surname));
  const whole = new Set(names.map((e) => e.shown.surname + e.shown.given));
  const fits = memo((s: string) => !new RegExp(NOT_BEFORE + s + TITLE_FOLLOWS, 'u').test(text));
  const surnames = from(SURNAMES, n).filter((s) => !realSurnames.has(s));
  const ordered = [...surnames.filter((s) => !usedSurnames.has(s)), ...surnames.filter((s) => usedSurnames.has(s))];
  // When every given name is used, one comes again under another surname. It is then only found as a whole.
  for (const g of first ? [first, ...givens] : givens) {
    for (const s of ordered) if (!whole.has(s + g) && (g === first || free(g)) && fits(s)) return s + g;
  }
  return null;
}

/** 010-0000-xxxx, which no one has, separated as the value is */
function standInPhone(original: string, n: number, text: string): string | null {
  const m = /^(\+?82[-.\s]?)?\(?(0\d{1,2}|1\d)\)?([-.\s]?)\d{3,4}([-.\s]?)\d{4}$/u.exec(original);
  if (!m) return null;
  const [, country = '', , a = '', b = ''] = m;
  const sound = finalSound(original);
  for (let i = 0; i < 9000; i++) {
    // Steps through all of 1000 to 9999 before one comes again
    const last = String(1000 + (((n - 1) * 2719 + i + 234) % 9000));
    if (finalSound(last) !== sound) continue;
    const shown = `${country}${country ? '10' : '010'}${a}0000${b}${last}`;
    if (!text.includes(last)) return shown;
  }
  return null;
}

/** An address at example.com, which is set aside for examples */
function standInEmail(original: string, n: number, text: string): string | null {
  if (!/^[^\s@]+@[^\s@]+$/u.test(original)) return null;
  const lower = text.toLowerCase();
  for (let i = n; i < n + 1000; i++) if (!lower.includes(`mail${i}@example.com`)) return `mail${i}@example.com`;
  return null;
}

/**
 * A made-up value for the n-th value of its type, unlike anything in `text`. null when
 * there is none to give, such as for a name not written in Hangul: then the value gets a placeholder.
 */
export function standIn(type: string, original: string, n: number, others: readonly StandIn[], text: string): string | null {
  const shown =
    type === 'NAME' ? standInName(original, n, others, text)
    : type === 'PHONE' ? standInPhone(original, n, text)
    : type === 'EMAIL' ? standInEmail(original, n, text)
    : null;
  return shown !== null && !others.some((e) => e.shown === shown) ? shown : null;
}

/**
 * Any stand-in for a phone, however it is separated, with or without the country. Its last four digits tell which.
 * An answer copied as Markdown can have a backslash before a mark: mail1\@example.com
 */
const PHONE = /(?<![\d+])(?:\+?82\\?[-.\s]?)?(?:\(0?10\)|(?:0|\(0\))?10)\\?[-.\s]?0000\\?[-.\s]?(\d{4})(?!\d)/gu;
const EMAIL = /(?<![\w.+-])mail\d+\\?@example\\?\.com(?![\w-]|\.\w)/giu;

/** Each way to write a stand-in, with what it stands for. null once two values share it. */
class Forms extends Map<string, string | null> {
  add(form: string, value: string): void {
    this.set(form, !this.has(form) || this.get(form) === value ? value : null);
  }
}

/**
 * Where a text holds stand-ins, whole or shortened. A form that two people share, such as a surname when
 * there are more people than surnames, comes back with no value, as it cannot be told whose it is.
 */
export function findStandIns(text: string, entries: readonly StandIn[]): StandInFound[] {
  const [phones, emails, whole, givens, surnames] = [new Forms(), new Forms(), new Forms(), new Forms(), new Forms()];
  const broken = new Map<string, { surname: string; given: string }>();
  for (const { type, original, shown } of entries) {
    if (type === 'PHONE') phones.add(shown.slice(-4), original);
    else if (type === 'EMAIL') emails.add(shown.toLowerCase(), original);
    // A stored mapping can hold anything
    else if (type === 'NAME' && HANGUL_NAME.test(shown)) {
      const real = nameParts(original);
      const fake = nameParts(shown);
      givens.add(fake.given, fake.surname ? real.given : original);
      if (!fake.surname) continue;
      whole.add(fake.surname + fake.given, original);
      broken.set(fake.surname + fake.given, real);
      surnames.add(fake.surname, real.surname);
    }
  }
  const found: StandInFound[] = [];
  const look = (re: RegExp, forms: Forms, key: (m: RegExpExecArray) => string) => {
    if (!forms.size) return;
    for (const m of text.matchAll(re)) {
      const form = key(m);
      if (forms.has(form)) found.push({ start: m.index, end: m.index + m[0].length, value: forms.get(form)! });
    }
  };
  const any = (forms: Forms) => `(?:${[...forms.keys()].map(escapeRe).join('|')})`;
  look(PHONE, phones, (m) => m[1]!);
  look(EMAIL, emails, (m) => m[0].replaceAll('\\', '').toLowerCase());
  // Right after a word (담당김도윤), but not after one letter, which may be a surname of its own
  look(new RegExp(`(?<!${NOT_BEFORE}[가-힣])${any(surnames)}(?:\\r\\n|\\s)?${any(givens)}`, 'gu'), whole, (m) => m[0].replace(/\s+/u, ''));
  // A name over two lines stays on two: the line break may be one of a table or a list
  for (const f of found) {
    const written = text.slice(f.start, f.end);
    const real = f.value !== null && /[\r\n\u2028\u2029]/u.test(written) ? broken.get(written.replace(/\s+/u, '')) : undefined;
    if (real?.surname) f.value = real.surname + written.match(/\s+/u)![0] + real.given;
  }
  look(new RegExp(NOT_BEFORE + any(givens) + NAME_ENDS, 'gu'), givens, (m) => m[0]);
  look(new RegExp(NOT_BEFORE + any(surnames) + TITLE_FOLLOWS, 'gu'), surnames, (m) => m[0]);
  // Of two that overlap, the longer one: 김도윤 over 도윤
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  let end = 0;
  return found.filter((f) => f.start >= end && ((end = f.end), true));
}

