/**
 * Stand-ins (#61): made-up values written in place of [이름1], so that a letter or a document the AI
 * writes reads naturally. Names, phone numbers and e-mail addresses have them; the rest stay placeholders.
 *
 * A stand-in ends in the same kind of sound as the value where it can, so the particles after it stay right.
 * Names are found again when the AI shortens them: the given name alone (도헌 씨) and the surname before a
 * title (탁 고객님).
 */
import { escapeRe, type StandIn, type StandInFound, type StandInGiver } from '@hahoe/core';
import { finalSound, PARTICLES, type FinalSound } from './particles';

/**
 * Each entry gets the next one, so people in one text can be told apart by surname. They are names few people have:
 * with a made-up 김, a real 김 부장 in a later text would be taken for it, and one in five Koreans is a 김. Left out are
 * those that are also a word before a title: 표 대리 구매 (buying tickets for someone), 우리 편 대표 (of our side), 봉사원
 * (volunteer), 연회장 (banquet hall), 하지 마 대리님 (don't), 통화 함 고객 부재 (called).
 */
const SURNAMES = ['탁', '옥', '맹', '추', '염', '태', '엄', '곽', '류', '남궁', '황보', '제갈', '빙', '팽', '독고'];

/**
 * Given names that are not words, and stay that way with a particle on. Out are 지우 (지우고), 예나 (예나 지금이나),
 * 해인 (a seal), 현서 (현서면, a township) and 서하 (서하로, a street), and, as with the family names, those that
 * many people have: 도윤, 서준, 지훈, 민서.
 */
const GIVEN: Readonly<Record<FinalSound, readonly string[]>> = {
  none: ['태오', '규하', '리호', '찬희', '세아', '은재', '태하', '재희', '도아', '민채', '윤재', '태희', '은호', '서휘', '연우', '규호'],
  rieul: ['태율', '이솔', '도율', '나율', '은설', '시율', '다솔', '채율', '미솔', '서율', '은솔', '지율', '하율'],
  other: ['도헌', '은겸', '채린', '태겸', '세빈', '지헌', '해린', '규빈', '은찬', '태린', '도빈', '재윤', '유찬', '시윤', '다현', '규민'],
};

const TWO_LETTER_SURNAMES = ['남궁', '황보', '제갈', '사공', '선우', '독고', '서문'];

/** What follows a surname that stands for the person: 탁 씨, 탁 고객님, 탁 부장 */
const TITLES = [
  '씨', '고객', '회원', '환자', '선생', '대표', '이사', '상무', '전무', '부장', '차장', '과장', '대리', '주임', '사원',
  '팀장', '실장', '본부장', '센터장', '지점장', '점장', '원장', '소장', '사장', '회장', '교수', '박사', '변호사', '의원', '매니저',
];

/** What can follow a name and leave it a name. Several may follow each other: 도헌+님+에게+는, 도헌+이었+다 */
const AFTER = [
  ...['씨', '님', '쌤', '네', '에게서', '에게', '한테서', '한테', '께서', '께', '이라고', '라고', '이라는', '라는', '입니다'],
  ...['처럼', '보다', '부터', '까지', '마저', '조차', '밖에', '하고', '의', '도', '만', '아', '에'],
  ...PARTICLES,
];

const HANGUL_NAME = /^[가-힣]{2,4}$/u;
const NOT_BEFORE = '(?<![\\p{L}\\p{N}])';
/** Looks ahead: a name before it is whole, with or without particles after it */
export const NAME_ENDS = `(?=(?:${AFTER.join('|')}){0,4}(?![\\p{L}\\p{N}]))`;
const TITLE_FOLLOWS = `(?=\\s?(?:${TITLES.join('|')})(?:${AFTER.join('|')}){0,4}(?![\\p{L}\\p{N}]))`;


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

/**
 * Names for one text. What is taken is kept from one name to the next, as a list can hold thousands of people.
 * `text` is searched only when it comes to it, once for each name of the lists above.
 */
function namesFor(text: string, given: readonly StandIn[]): (original: string, n: number) => string | null {
  /** The made-up name given to each real given name first */
  const byGiven = new Map<string, { surname: string; given: string }>();
  const realSurnames = new Set<string>();
  const usedSurnames = new Set<string>();
  const usedGivens = new Set<string>();
  /** Given names written on their own. Shared with someone else, one could not be told apart. */
  const alone = new Set<string>();
  const whole = new Set<string>();
  const add = (original: string, shown: string) => {
    const [real, fake] = [nameParts(original), nameParts(shown)];
    if (!byGiven.has(real.given)) byGiven.set(real.given, fake);
    realSurnames.add(real.surname);
    usedSurnames.add(fake.surname);
    usedGivens.add(fake.given);
    if (!fake.surname) alone.add(fake.given);
    whole.add(fake.surname + fake.given);
  };
  for (const e of given) if (e.type === 'NAME') add(e.original, e.shown);
  const free = memo((g: string) => !text.includes(g));
  const fits = memo((s: string) => !new RegExp(NOT_BEFORE + s + TITLE_FOLLOWS, 'u').test(text));

  /** Surnames and sounds with no name left. What is taken only grows, so none comes free again. */
  const none = new Set<string>();

  function pick(original: string, n: number): string | null {
    const { surname, given: realGiven } = nameParts(original);
    const sound = finalSound(original) ?? 'none';
    // 길동 next to 홍길동 is most likely the same person, so both get the same given name
    const same = byGiven.get(realGiven);
    if (!same && none.has(surname + sound)) return null;
    const givens = from(GIVEN[sound], n);
    const first = same && !text.includes(same.surname + same.given) ? same.given : givens.find((g) => !usedGivens.has(g) && free(g));
    if (!surname) return first ?? null;

    const surnames = from(SURNAMES, n).filter((s) => s !== surname && !realSurnames.has(s));
    const ordered = [...surnames.filter((s) => !usedSurnames.has(s)), ...surnames.filter((s) => usedSurnames.has(s))];
    // When every given name is used, one comes again under another surname. It is then only found as a whole.
    for (const g of [...(first ? [first] : []), ...givens.filter((g) => !alone.has(g) && free(g))]) {
      for (const s of ordered) if (!whole.has(s + g) && fits(s)) return s + g;
    }
    if (!same) none.add(surname + sound);
    return null;
  }

  return (original, n) => {
    if (!HANGUL_NAME.test(original.replace(/\s+/gu, ''))) return null;
    const shown = pick(original, n);
    // Two people called by their given name alone cannot share one
    if (shown === null || whole.has(shown)) return null;
    add(original, shown);
    return shown;
  };
}

/** 010-0000-xxxx, which no one has, separated as the value is */
function phonesFor(text: string, given: readonly StandIn[]): (original: string, n: number) => string | null {
  /** Last four digits that are not to be given: any four in a row in the text, and those given before */
  const taken = new Set(given.filter((e) => e.type === 'PHONE').map((e) => Number(e.shown.slice(-4))));
  for (const [digits] of text.matchAll(/\d{4,}/g)) for (let i = 0; i + 4 <= digits.length; i++) taken.add(Number(digits.slice(i, i + 4)));
  /** Sounds with no number left */
  const none = new Set<FinalSound | null>();
  return (original, n) => {
    const m = /^(\+?82[-.\s]?)?\(?(0\d{1,2}|1\d)\)?([-.\s]?)\d{3,4}([-.\s]?)\d{4}$/u.exec(original);
    const sound = finalSound(original);
    if (!m || none.has(sound)) return null;
    const [, country = '', , a = '', b = ''] = m;
    for (let i = 0; i < 9000; i++) {
      // Steps through all of 1000 to 9999 before one comes again
      const last = 1000 + (((n - 1) * 2719 + i + 234) % 9000);
      if (taken.has(last) || finalSound(String(last % 10)) !== sound) continue;
      taken.add(last);
      return `${country}${country ? '10' : '010'}${a}0000${b}${last}`;
    }
    none.add(sound);
    return null;
  };
}

/** Addresses at example.com, which is set aside for examples */
function emailsFor(text: string, given: readonly StandIn[]): (original: string, n: number) => string | null {
  const taken = new Set(given.filter((e) => e.type === 'EMAIL').map((e) => e.shown.toLowerCase()));
  for (const [address] of text.toLowerCase().matchAll(/mail\d+@example\.com/g)) taken.add(address);
  return (original, n) => {
    if (!/^[^\s@]+@[^\s@]+$/u.test(original)) return null;
    while (taken.has(`mail${n}@example.com`)) n++;
    taken.add(`mail${n}@example.com`);
    return `mail${n}@example.com`;
  };
}

/**
 * Made-up values for one text, unlike anything in `text`, each other and those `given` before. null when
 * there is none to give, such as for a name not written in Hangul: then the value gets a placeholder.
 */
export function standInsFor(text: string, given: readonly StandIn[]): StandInGiver {
  const kinds: Record<string, typeof namesFor> = { NAME: namesFor, PHONE: phonesFor, EMAIL: emailsFor };
  const made: Record<string, ReturnType<typeof namesFor>> = {};
  return (type, original, n) => {
    const kind = kinds[type];
    return kind ? (made[type] ??= kind(text, given))(original, n) : null;
  };
}

/**
 * Any stand-in for a phone, however it is separated, with or without the country. Its last four digits tell which.
 * An answer copied as Markdown can have a backslash before a mark: mail1\@example.com
 */
const PHONE = /(?<![\d+])(?:\+?82\\?[-.\s]?)?(?:\(0?10\)|(?:0|\(0\))?10)\\?[-.\s]?0000\\?[-.\s]?(\d{4})(?!\d)/gu;
/** Not \w around it: in a file name it can stand between underscores */
const EMAIL = /(?<![a-z\d.+-])mail\d+\\?@example\\?\.com(?![a-z\d-]|\.\w)/giu;

/** Each way to write a stand-in, with what it stands for. null once two values share it. */
class Forms extends Map<string, string | null> {
  add(form: string, value: string): void {
    this.set(form, !this.has(form) || this.get(form) === value ? value : null);
  }
}

/**
 * Finds stand-ins in texts, whole or shortened. A form that two people share, such as a surname when
 * there are more people than surnames, comes back with no value, as it cannot be told whose it is.
 */
export function standInFinder(entries: readonly StandIn[]): (text: string) => StandInFound[] {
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
  const any = (forms: Forms) => `(?:${[...forms.keys()].map(escapeRe).join('|')})`;
  // Right after a word (담당탁도헌), but not after one letter, which may be a surname of its own
  const wholeName = new RegExp(`(?<!${NOT_BEFORE}[가-힣])${any(surnames)}(?:\\r\\n|\\s)?${any(givens)}`, 'gu');
  const givenName = new RegExp(NOT_BEFORE + any(givens) + NAME_ENDS, 'gu');
  const surname = new RegExp(NOT_BEFORE + any(surnames) + TITLE_FOLLOWS, 'gu');

  return (text) => {
    const found: StandInFound[] = [];
    const look = (re: RegExp, forms: Forms, key: (m: RegExpExecArray) => string) => {
      if (!forms.size) return;
      for (const m of text.matchAll(re)) {
        const form = key(m);
        if (forms.has(form)) found.push({ start: m.index, end: m.index + m[0].length, value: forms.get(form)! });
      }
    };
    look(PHONE, phones, (m) => m[1]!);
    look(EMAIL, emails, (m) => m[0].replaceAll('\\', '').toLowerCase());
    look(wholeName, whole, (m) => m[0].replace(/\s+/u, ''));
    // A name over two lines stays on two: the line break may be one of a table or a list
    for (const f of found) {
      const written = text.slice(f.start, f.end);
      const real = f.value !== null && /[\r\n\u2028\u2029]/u.test(written) ? broken.get(written.replace(/\s+/u, '')) : undefined;
      if (real?.surname) f.value = real.surname + written.match(/\s+/u)![0] + real.given;
    }
    look(givenName, givens, (m) => m[0]);
    look(surname, surnames, (m) => m[0]);
    // Of two that overlap, the longer one: 탁도헌 over 도헌
    found.sort((a, b) => a.start - b.start || b.end - a.end);
    let end = 0;
    return found.filter((f) => f.start >= end && ((end = f.end), true));
  };
}
