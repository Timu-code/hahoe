/**
 * Made-up values for English texts, as packages/ko/src/stand-ins.ts has them for Korean ones: names in Latin letters, and
 * phone numbers of the US, Canada and the UK. Email addresses are made up there for both.
 *
 * A real first name always gets the same made-up one, and so does a last name. A name therefore comes back however an
 * AI writes it (Arden, Ms. Whitlock, Whitlock, Arden or A. Whitlock), and a family stays one.
 */
import { escapeRe, type LanguagePack, type StandIn, type StandInFound, type StandInGiver } from '@hahoe/core';
import * as korean from '@hahoe/ko/stand-ins';

/**
 * Names that few people have, the rarest first: a real Arden in a later text would be taken for the made-up one. The first
 * names are given to women and men alike, as the text goes on saying she or he.
 */
const FIRST = [
  ...['Arden', 'Ellery', 'Auden', 'Farren', 'Emlyn', 'Halston', 'Afton', 'Merrin', 'Corrin', 'Averill', 'Kelby', 'Torrin', 'Embry', 'Marlowe', 'Perrin', 'Thayer'],
  ...['Ridley', 'Lindley', 'Carlin', 'Bellamy', 'Kerrigan', 'Rennie', 'Lorin', 'Eberly', 'Jocelin', 'Delwyn', 'Hollin', 'Winslow', 'Adair', 'Tobin', 'Larkin', 'Hollis'],
];
const LAST = [
  ...['Whitlock', 'Penhallow', 'Thornbury', 'Marchbanks', 'Kettlewell', 'Ravenscroft', 'Easterbrook', 'Winterbourne', 'Tillinghast', 'Quartermaine', 'Wainscott'],
  ...['Rushworth', 'Northcott', 'Lockridge', 'Ashdown', 'Cresswell', 'Hartigan', 'Ormsby', 'Trelawney', 'Fenwick', 'Satterfield', 'Abernethy', 'Birtwistle'],
  ...['Dunwoody', 'Eddington', 'Farnsworth', 'Gildersleeve', 'Huxtable', 'Inchbald', 'Jellicoe', 'Kilbride', 'Loxley'],
];
/** One of these names in the case of the list, or '' */
const listed = (list: readonly string[], word: string) => list.find((w) => w.toLowerCase() === word.toLowerCase()) ?? '';

/** A name in the letters of English and its neighbours, of a word or more */
const NAME = /^(?=.*\p{L}{2})[\p{Script=Latin}\p{M}'’.,\s-]+$/u;
/** E. Carter, J.K. Rowling */
const INITIALS = /^(?:(?:\p{Lu}\.-?)+|\p{Lu})$/u;
/** Where a last name of several words begins: Ana de la Cruz */
const PARTICLE = /^(?:de|da|do|dos|das|del|della|di|du|la|le|los|las|van|von|der|den|ter|ten|bin|bint|binti|ibn|al|el|st\.?)$/iu;
const SUFFIX = /^(?:jr|sr|ii|iii|iv|phd|md|esq)\.?$/iu;
/** A last name stands after these: Ms. Carter, but not Dr. Emily Carter */
const TITLED = /(?<![\p{L}\p{N}])(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof|Professor|Judge|Officer|Detective|Sergeant)\.?\s+(\p{Lu}[\p{L}\p{M}-]+(?:['’]\p{L}{2,})?)(?![\p{L}\p{M}-]|\s+\p{Lu}[\p{L}\p{M}])/gu;

/** Family names that stand first: Wang Xiaoming, Nguyen Van An */
const FAMILY_FIRST = /^(?:nguyen|tran|pham|hoang|phan|zhang|wang|huang|zhao|zhou|zhu|chen|yang|liu|li|wu|xu|guo)$/iu;
/** Korean ones do as well, but Kim and Lee are also first names. What follows tells: Kim Cheolsu, but Kim Johnson */
const KOREAN_FAMILY = /^(?:kim|lee|park|choi|jung|jeong|kang|cho|yoon|jang|lim|shin|seo|kwon|hwang|ahn|song|yoo|hong|moon|bae|baek|heo|nam|noh)$/iu;
const KOREAN_GIVEN =
  /^(?!.*(?:son|ton|man|gan|lan|hen|wen|[^aejuwhy]e)$)(?:(?:ch|kk|[bdghjkmnprstwy])?(?:y?eo|y?ae|eu|ui|oo|ee|ou|w[aeio]|y?[aeiou])(?:ng|[klmnpt])?[-\s]?){1,2}$/iu;

interface Name {
  /** '' for a last name alone */
  first: string;
  /** '' for a first name alone */
  last: string;
  middle: boolean;
  /** Carter, Emily */
  lastFirst: boolean;
}

/** One word is a first name unless `isLast` says otherwise */
function nameParts(name: string, isLast: (word: string) => boolean): Name | null {
  if (!NAME.test(name)) return null;
  const [front = '', ...rest] = name.split(',').map((part) => part.trim());
  const back = rest.filter((part) => part && !SUFFIX.test(part)).join(' ');
  const words = (back || front).split(/\s+/u);
  while (words.length > 1 && SUFFIX.test(words.at(-1)!)) words.pop();
  const one = words[0]!;
  const others = words.slice(1).join(' ');
  if (back && front) return { first: one, last: front, middle: !!others, lastFirst: true };
  if (!others) return { first: isLast(one) ? '' : one, last: isLast(one) ? one : '', middle: false, lastFirst: false };
  const known = (word: string) => FAMILY_FIRST.test(word) || KOREAN_FAMILY.test(word);
  if (!known(words.at(-1)!) && (FAMILY_FIRST.test(one) || (KOREAN_FAMILY.test(one) && KOREAN_GIVEN.test(others)))) {
    return { first: others, last: one, middle: false, lastFirst: false };
  }
  const particle = words.findIndex((w, i) => i > 0 && i < words.length - 1 && PARTICLE.test(w));
  const at = particle > 0 ? particle : words.length - 1;
  return { first: one, last: words.slice(at).join(' '), middle: at > 1, lastFirst: false };
}
const madeUpParts = (shown: string) => nameParts(shown, (word) => !!listed(LAST, word));

const isUpper = (s: string) => s === s.toUpperCase() && s !== s.toLowerCase();
const isLower = (s: string) => s === s.toLowerCase() && s !== s.toUpperCase();
/** In capitals or small letters where the other one is */
const casedAs = (like: string, s: string) => (isUpper(like) ? s.toUpperCase() : isLower(like) ? s.toLowerCase() : s);

/** The list from the n-th on, then from its start */
const from = <T>(list: readonly T[], n: number): T[] => list.map((_, i) => list[(n - 1 + i) % list.length]!);

/** Names for one text. What is taken is kept from one name to the next, as a list can hold thousands of people. */
function namesFor(text: string, given: readonly StandIn[]): (original: string, n: number) => string | null {
  const inText = new Set(text.toLowerCase().match(/[\p{L}\p{M}]+/gu));
  const titled = new Set([...text.matchAll(TITLED)].map((m) => m[1]!.toLowerCase()));
  /** The made-up name of each real one, in small letters, and those given so far */
  const [firsts, lasts] = [new Map<string, string>(), new Map<string, string>()];
  const [usedFirsts, usedLasts, whole] = [new Set<string>(), new Set<string>(), new Set<string>()];
  /** Written on their own. Shared with someone else, one could not be told apart. */
  const alone = new Set<string>();
  /** Whom a made-up name with an initial means: A. Whitlock is E. Carter */
  const initials = new Map<string, string>();
  const shortOf = (first: string, last: string) => `${first[0]} ${last}`.toLowerCase();
  const isLast = (word: string) => {
    const key = word.toLowerCase();
    return !firsts.has(key) && (lasts.has(key) || titled.has(key));
  };

  function add(real: Name, first: string, last: string, shown: string) {
    if (first) usedFirsts.add(first);
    if (last) usedLasts.add(last);
    if (!first || !last) alone.add(first || last);
    if (first && !INITIALS.test(real.first) && !firsts.has(real.first.toLowerCase())) firsts.set(real.first.toLowerCase(), first);
    if (last && !lasts.has(real.last.toLowerCase())) lasts.set(real.last.toLowerCase(), last);
    if (first && last) initials.set(shortOf(first, last), shortOf(real.first, real.last));
    whole.add(shown);
  }
  for (const { type, original, shown } of given) {
    const fake = type === 'NAME' ? madeUpParts(shown) : null;
    const real = fake && nameParts(original, () => !fake.first);
    if (real) add(real, listed(FIRST, fake.first), listed(LAST, fake.last), shown);
  }

  return (original, n) => {
    const real = nameParts(original, isLast);
    if (!real) return null;
    const initial = INITIALS.test(real.first);
    /** What a part of the name can become: what it became before, else a name that is still free, else one shared with someone else */
    const choices = (list: readonly string[], part: string, known: ReadonlyMap<string, string>, used: ReadonlySet<string>): string[] => {
      if (!part) return [''];
      const same = known.get(part.toLowerCase());
      if (same) return [same];
      const free = from(list, n).filter((w) => !inText.has(w.toLowerCase()));
      const shared = real.first && real.last ? free.filter((w) => used.has(w) && !alone.has(w)) : [];
      return [...free.filter((w) => !used.has(w)), ...shared];
    };
    // E. Carter next to Emily Carter is most likely the same person
    const likely = initial ? [...firsts].filter(([first]) => first.startsWith(real.first[0]!.toLowerCase())).map(([, made]) => made) : [];
    const some = choices(LAST, real.last, lasts, usedLasts);
    const made = [...likely, ...choices(FIRST, real.first, firsts, usedFirsts)];
    const short = shortOf(real.first, real.last);
    // With an initial that no other person of that name has, as long as there is one
    for (const apart of [true, false]) {
      for (const first of made) {
        for (const last of some) {
          if (apart && first && last && (initials.get(shortOf(first, last)) ?? short) !== short) continue;
          const called = [initial ? `${first[0]}.` : first, real.middle ? 'J.' : ''].filter(Boolean).join(' ');
          const shown = casedAs(original, real.lastFirst ? `${last}, ${called}` : [called, last].filter(Boolean).join(' '));
          if (whole.has(shown)) continue;
          add(real, first, last, shown);
          return shown;
        }
      }
    }
    return null;
  };
}

/** Area codes to write with 555-0100 to 555-0199, which are set aside for made-up people in each of them */
const AREAS = ['202', '303', '404', '512', '617', '702', '808', '907'];
/**
 * What the made-up numbers look like. 07700 900000 to 900999 and 020 7946 0000 to 0999 are set aside for the same in the UK.
 * Made in a call marked as pure: an extension without English would keep patterns that are made on loading.
 */
const SET_ASIDE = /* @__PURE__ */ (() => {
  // An answer copied as Markdown can have a backslash before a mark: \(202\) 555\-0123
  const between = String.raw`\\?[-.\s]?`;
  const area = AREAS.join('|');
  return [
    new RegExp(String.raw`(?<![\d+])(?:\+?1${between})?(?:\\?\((${area})\\?\)|(${area}))${between}\s?555${between}01(\d\d)(?!\d)`, 'gu'),
    new RegExp(String.raw`(?<![\d+])(?:\+?44${between}(?:\\?\(0\\?\)\s?)?|0)(?:(7700)${between}900|(20)${between}7946${between}0)${between}(\d{3})(?!\d)`, 'gu'),
  ];
})();

/** The made-up numbers in a text, each with what tells it from the others */
const phonesIn = (text: string) =>
  SET_ASIDE.flatMap((re) => [...text.matchAll(re)].map((m) => ({ start: m.index, end: m.index + m[0].length, key: `${m[1] ?? m[2]}-${m[3]}` })));

function phonesFor(text: string, given: readonly StandIn[]): (original: string, n: number) => string | null {
  const taken = new Set([text, ...given.filter((e) => e.type === 'PHONE').map((e) => e.shown)].flatMap(phonesIn).map((p) => p.key));
  /** The n-th of so many numbers, or the next that is free. The steps go through all of them before one comes again. */
  function next(n: number, count: number, keyOf: (i: number) => string): number | null {
    for (let i = 0; i < count; i++) {
      const at = ((n + i) * 123) % count;
      if (taken.has(keyOf(at))) continue;
      taken.add(keyOf(at));
      return at;
    }
    return null;
  }

  return (original, n) => {
    const us = /^(\+?1[-.\s]?)?(?:\(([2-9]\d\d)\)|[2-9]\d\d)([-.\s]{0,2})[2-9]\d\d([-.\s]?)\d{4}$/u.exec(original);
    if (us) {
      const [, country = '', bracketed, a = '', b = ''] = us;
      const written = (i: number) => [AREAS[Math.floor(i / 100)]!, String(i % 100).padStart(2, '0')] as const;
      const i = next(n, AREAS.length * 100, (at) => written(at).join('-'));
      if (i === null) return null;
      const [area, last] = written(i);
      return `${country}${bracketed ? `(${area})` : area}${a}555${b}01${last}`;
    }
    const uk = /^(\+?44[-.\s]?(?:\(0\)\s?)?|\(?0)([\d\s()-]+)$/u.exec(original);
    const digits = uk?.[2]!.replace(/\D/g, '') ?? '';
    const area = /^7[1-9]\d{8}$/.test(digits) ? '7700' : /^(?:1[1-9]\d{7,8}|2[0389]\d{8}|3[0347]\d{8})$/.test(digits) ? '20' : null;
    if (!uk || !area) return null;
    const i = next(n, 1000, (at) => `${area}-${String(at).padStart(3, '0')}`);
    if (i === null) return null;
    const space = /[\s-]/.test(uk[2]!) ? ' ' : '';
    return `${uk[1] === '(0' ? '0' : uk[1]}${area}${space}${area === '20' ? `7946${space}0` : '900'}${String(i).padStart(3, '0')}`;
  };
}

/** Made-up values for one text (LanguagePack.standInsFor). null for a value that has none, such as a phone number of another country. */
export function standInsFor(text: string, given: readonly StandIn[]): StandInGiver {
  const kinds: Record<string, typeof namesFor> = { NAME: namesFor, PHONE: phonesFor };
  const made: Record<string, ReturnType<typeof namesFor>> = {};
  return (type, original, n) => {
    const kind = kinds[type];
    return kind ? (made[type] ??= kind(text, given))(original, n) : null;
  };
}

/** Each way to write a made-up name, in small letters, with what it stands for. null once two values share it, unless they differ only in capitals. */
class Forms extends Map<string, string | null> {
  add(form: string, value: string): void {
    const key = form.toLowerCase();
    const before = this.get(key);
    if (before === undefined) this.set(key, value);
    else if (before?.toLowerCase() !== value.toLowerCase()) this.set(key, null);
  }
}

/** Of two that overlap, the longer one: Arden Whitlock over Arden */
function longest(found: StandInFound[]): StandInFound[] {
  let end = 0;
  return found.sort((a, b) => a.start - b.start || b.end - a.end).filter((f) => f.start >= end && ((end = f.end), true));
}

/** Finds the made-up values in texts, whole or shortened (LanguagePack.standInFinder) */
export function standInFinder(entries: readonly StandIn[]): (text: string) => StandInFound[] {
  const [phones, whole, short, firsts, lasts] = [new Forms(), new Forms(), new Forms(), new Forms(), new Forms()];
  /** As they were written, where only capitals tell two values apart */
  const exact = new Map<string, string>();
  const initialOf = (first: string) => `${first[0]!.toUpperCase()}.`;
  for (const { type, original, shown } of entries) {
    if (type === 'PHONE') for (const { key } of phonesIn(shown)) phones.add(key, original);
    const fake = type === 'NAME' ? madeUpParts(shown) : null;
    const real = fake && nameParts(original, () => !fake.first);
    // A stored mapping can hold anything
    if (!real || !real.first !== !fake.first || !real.last !== !fake.last) continue;
    exact.set(shown, original);
    if (fake.first && fake.last) {
      whole.add(shown, original);
      short.add(`${initialOf(fake.first)} ${fake.last}`, `${initialOf(real.first)} ${real.last}`);
      short.add(`${fake.last}, ${initialOf(fake.first)}`, `${real.last}, ${initialOf(real.first)}`);
    }
    if (fake.first && !INITIALS.test(fake.first)) firsts.add(fake.first, real.last ? real.first : original);
    if (fake.last) lasts.add(fake.last, real.first ? real.last : original);
  }
  const any = (forms: Forms) => `(?:${[...forms.keys()].map(escapeRe).join('|') || '(?!)'})`;
  const space = String.raw`[ \t\u00a0]`;
  // Not in an address, a link or a file name
  const notBefore = String.raw`(?<![\p{Script=Latin}\p{M}\p{N}@/_]|\p{Script=Latin}\.)`;
  const notAfter = String.raw`(?![\p{Script=Latin}\p{M}\p{N}@_]|\.\p{Script=Latin})`;
  const first = `(?:${any(firsts)}|\\p{L}\\.)(?:${space}+\\p{L}\\.)?`;
  const wholeName = new RegExp(`${notBefore}(?:${first}${space}*${any(lasts)}|${any(lasts)},${space}*${first}(?!${space}*${any(lasts)}))${notAfter}`, 'giu');
  // The s of a whole family stays: the Whitlocks, the Carters
  const oneWord = new RegExp(`${notBefore}(?:${any(firsts)}${notAfter}|${any(lasts)}(?=s?${notAfter}))`, 'giu');

  return (text) => {
    const found: StandInFound[] = phonesIn(text).flatMap(({ start, end, key }) => (phones.has(key) ? [{ start, end, value: phones.get(key)! }] : []));
    const look = (re: RegExp, valueOf: (written: string) => string | null | undefined) => {
      for (const m of text.matchAll(re)) {
        const form = valueOf(m[0]);
        const value = form === null ? null : (exact.get(m[0]) ?? (form && casedAs(m[0], form)));
        if (value !== undefined) found.push({ start: m.index, end: m.index + m[0].length, value });
      }
    };
    look(wholeName, (written) => {
      const form = written.toLowerCase().replace(/\s+/gu, ' ').replace(/^\p{L}\.(?! )|,(?! )/u, '$& ');
      const [a, b] = [whole.get(form), short.get(form)];
      // A. Whitlock is a person of the text, and may be Auden Whitlock as well
      return a === undefined || b === undefined ? (a ?? b) : a?.toLowerCase() === b?.toLowerCase() ? a : null;
    });
    // In small letters it is more likely the word
    look(oneWord, (written) => (isLower(written) ? undefined : (firsts.has(written.toLowerCase()) ? firsts : lasts).get(written.toLowerCase())));
    return longest(found);
  };
}

/** The made-up values for Korean texts and those for English ones together. A number that can be of either country is taken for one of the language of the text. */
export const standInsInBoth: Required<Pick<LanguagePack, 'standInsFor' | 'standInFinder'>> = {
  standInsFor(text, given, own = text) {
    const givers = [korean.standInsFor(text, given), standInsFor(text, given)];
    if (!/\p{Script=Hangul}/u.test(own)) givers.reverse();
    return (type, original, n) => givers[0]!(type, original, n) ?? givers[1]!(type, original, n);
  },
  standInFinder(entries) {
    const finders = [korean.standInFinder(entries), standInFinder(entries)];
    return (text) => longest(finders.flatMap((find) => find(text)));
  },
};
