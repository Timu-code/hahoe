import type { Span } from '@hahoe/core';
import { joinAddresses, joinParts } from './address';
import { ASIDE, findAside } from './aside';
import { fromContext } from './context';
import { type Field, readFields } from './fields';
import { readsAsName } from './keys';
import { isName, joinNames, shapeName, usesCapitals } from './names';
import { aboutThing } from './numbers';
import { DAY } from './rules';
import { ALSO_WORDS, NOT_NAMES } from './words';

const isPlain = (c: string | undefined) => c !== undefined && /[\p{L}\p{M}\p{N}]/u.test(c);

/** Kinds whose values are numbers or codes, which go on to the end of their run: HD- + 44192 */
const CODES = new Set(['CARD_NUMBER', 'ACCOUNT_NUMBER', 'NATIONAL_ID', 'PASSPORT', 'DRIVER_LICENSE', 'VEHICLE_NUMBER', 'GENERIC_ID', 'CVC', 'ZIPCODE', 'CARD_EXPIRY', 'PHONE']);

/**
 * Clean up what the English model finds, before it is merged with the rules. The model works on pieces of words, so a find
 * can stop inside of one, and some finds are none: the number of an invoice, a word in small letters that passes for a
 * name. Then the finds tell of others: who else speaks in a chat, whose account 'gcooper' is.
 */
export function refineEnglishSpans(text: string, spans: readonly Span[]): Span[] {
  const fields = readFields(text);
  const shaped = joinParts(text, joinNames(text, joinOverlaps(spans.flatMap((s) => shape(text, s)))));
  const values = (kind?: string) => shaped.filter((s) => !kind || s.type === kind);
  const things = new Set(values().filter((s) => CODES.has(s.type) || s.type === 'SECRET').filter((s) => isThing(text, s)).map((s) => text.slice(s.start, s.end)));
  const names = new Set(values('NAME').map((s) => text.slice(s.start, s.end)));
  const capitals = usesCapitals(text);
  const packages = new Set([...text.matchAll(PACKAGE)].map((m) => m[1]!.toLowerCase()));
  const kept = shaped.filter((s) => {
    if (s.type === 'NAME') return !packages.has(text.slice(s.start, s.end).toLowerCase()) && isName(text, s, capitals, names);
    const value = text.slice(s.start, s.end);
    if ((CODES.has(s.type) || s.type === 'SECRET') && things.has(value)) return false;
    return inPlace(fields, s) && looksRight(text, s, value);
  });
  const found = joinAddresses(text, kept);
  const all = joinOverlaps([...found, ...fromContext(text, found, fields)])
    .filter((s) => !ASIDE.has(s.type))
    .map((s) => (s.type === 'NAME' && ALSO_WORDS.has(text.slice(s.start, s.end).toLowerCase()) ? { ...s, once: true } : s));
  return [...all, ...findAside(text, shaped, all)].sort((a, b) => a.start - b.start);
}

/** A package and its version: Mako==1.3.5, lodash@4.17 */
const PACKAGE = /(?<![\w.-])([\w.-]+)(?:\[[\w,]+\])?(?:[=~!<>]=\d|@\^?\d+\.\d)/g;

/** Whether one of the places where a number stands says that it is about a thing: 'Invoice RG-004628', and 'use RG-004628' further on */
function isThing(text: string, s: Span): boolean {
  const value = text.slice(s.start, s.end);
  for (let i = text.indexOf(value), n = 0; i >= 0 && n < 50; i = text.indexOf(value, i + 1), n++) if (aboutThing(text, { start: i, type: s.type })) return true;
  return false;
}

const EDGE: Record<string, readonly [RegExp, RegExp]> = {
  SECRET: [/\S/, /\S/],
  PHONE: [/[\p{L}\p{N}+(]/u, /[\p{L}\p{N})]/u],
  USER_ID: [/[\p{L}\p{N}@_]/u, /[\p{L}\p{N}_]/u],
};
const PLAIN = [/[\p{L}\p{M}\p{N}]/u, /[\p{L}\p{M}\p{N})]/u] as const;
const IN_LINK = /[^\s<>()[\]"'“”‘’\x60|,;]/;

/** The find with the edges that its kind asks for: none when it holds less than half of the word it stands in, two when it runs over two lines */
function shape(text: string, s: Span): Span[] {
  // An account has no space in it: 'T. Balogun' is who has one
  if (s.type === 'USER_ID' && /\s/.test(text.slice(s.start, s.end)) && readsAsName(text.slice(s.start, s.end))) s = { ...s, type: 'NAME' };
  if (s.type === 'BIRTHDATE') {
    const day = dayAround(text, s);
    return day ? [{ ...s, ...day }] : trimmed(text, s);
  }
  if (s.type === 'ADDRESS' || s.type === 'SECRET') return trimmed(text, s);
  const out: Span[] = [];
  let start = s.start;
  for (const line of text.slice(s.start, s.end).split('\n')) {
    const piece = { ...s, start, end: start + line.length };
    out.push(...(s.type === 'NAME' ? [shapeName(text, piece) ?? []].flat() : trimmed(text, piece)));
    start += line.length + 1;
  }
  return out;
}

/** The word that names a number, which the model takes with it: PAN RLKPR6714Q */
const LABEL = /^(?:pan|mrn|ssn|nhs|nric|fin|dl|id|no|nr|ref|reference|nino|ni|vin|reg|plate|licen[cs]e|passport|policy|badge|member|employee|staff|account|acct|card|iban|tel|phone|mobile|cell|zip|cvc|cvv|exp)\b\.?[ :#=]*(?=\S*\d)/i;

function trimmed(text: string, s: Span): Span[] {
  let { start, end } = s;
  if (CODES.has(s.type)) start += LABEL.exec(text.slice(start, end))?.[0].length ?? 0;
  // An address of mail is one word, unless it is spelled out: jo at example dot com
  if (s.type === 'EMAIL' && /\s/.test(text.slice(start, end)) && text.slice(start, end).includes('@')) {
    const word = /\S*@\S*/.exec(text.slice(start, end))!;
    start += word.index;
    end = start + word[0].length;
  }
  const [first, last] = EDGE[s.type] ?? PLAIN;
  while (start < end && !first.test(text[start]!)) start++;
  while (end > start && !last.test(text[end - 1]!)) end--;
  if (start === end) return [];
  const inside = end - start;
  if (CODES.has(s.type)) {
    while (joined(text, start - 1, /[-/_.]/)) start--;
    while (joined(text, end, /[-/_.]/)) end++;
  } else if (s.type === 'USER_ID') {
    while (text[start] !== '@' && (joined(text, start - 1, /[-_.]/) || /[@_]/.test(text[start - 1] ?? ''))) start--;
    while (joined(text, end, /[-_.]/)) end++;
  } else if (s.type === 'EMAIL' || s.type === 'URL') {
    while (start > 0 && IN_LINK.test(text[start - 1]!)) start--;
    while (end < text.length && IN_LINK.test(text[end]!)) end++;
    while (end > start && /[.,:;!?]/.test(text[end - 1]!)) end--;
  } else if (s.type !== 'SECRET') {
    while (start > 0 && isPlain(text[start - 1]) && isPlain(text[start])) start--;
    while (end < text.length && isPlain(text[end]) && isPlain(text[end - 1])) end++;
    if (inside * 2 < end - start && !/\s/.test(text.slice(start, end))) return [];
  }
  // A bracket belongs to the number when both of the pair stand in it: (312) 555-0148
  if (text[end - 1] === ')' && !text.slice(start, end).includes('(')) end--;
  if (text[start] === '(' && !text.slice(start, end).includes(')')) start++;
  return end > start ? [{ ...s, start, end }] : [];
}

/** Whether the character at i goes on with the run beside it: a letter, a digit, or a mark between two of them */
const joined = (text: string, i: number, mark: RegExp) => isPlain(text[i]) || (text[i] !== undefined && mark.test(text[i]!) && isPlain(text[i - 1]) && isPlain(text[i + 1]));

const DAYS = new RegExp(String.raw`(?<!\d)(?:${DAY}|(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]))(?!\d)`, 'gi');

/** The whole date of which the model found a part. It may go on in the next line. */
function dayAround(text: string, s: Span): { start: number; end: number } | null {
  const from = Math.max(0, s.start - 20);
  let best: { start: number; end: number } | null = null;
  let most = 0;
  for (const m of text.slice(from, s.end + 20).replace(/\s/g, ' ').matchAll(DAYS)) {
    const [start, end] = [from + m.index, from + m.index + m[0].length];
    const shared = Math.min(end, s.end) - Math.max(start, s.start);
    if (shared > most) [best, most] = [{ start, end }, shared];
  }
  return best;
}

/** Kinds that a column of things or days holds none of. A card in 'payment method' or an address 'on file' is one all the same. */
const NOT_IN_THINGS = new Set(['BIRTHDATE', 'GENERIC_ID', 'NATIONAL_ID', 'PASSPORT', 'DRIVER_LICENSE', 'VEHICLE_NUMBER', 'ZIPCODE', 'CVC', 'CARD_EXPIRY', 'SECRET', 'ATTRIBUTE']);

/** Whether the column or the key of a value leaves room for it. The date an order is due is nobody's birthday. */
function inPlace(fields: readonly Field[], s: Span): boolean {
  if (!NOT_IN_THINGS.has(s.type)) return true;
  const f = fields.find((x) => x.start <= s.start && s.end <= x.end);
  // Only where the value is all that stands there: 'title: the check-list for vehicle 1NXBU4EE9AZ123456'
  return f?.kind !== 'OTHER' || s.end - s.start < (f.end - f.start) * 0.8;
}

const BIRTH = /\b(?:birth\w*|born|d\.? ?o\.? ?b\b\.?|b-?day|bday|turn(?:s|ed|ing)?|aged?|years? old|née?)/i;
/** 'she lives in building number 18': the model has to be sure, as a room or a hall is no address */
const LIVES_AT = /(?<!\p{L})(?:building|house|flat|unit|apartment|apt)\.?(?: (?:number(?:ed)?|no\.?))? ?#?$/iu;
/** What an employer in the United Kingdom takes the tax by. Many people have the same. */
const TAX_CODE = /^[KSC]{0,2}\d{1,4}[LMNT]$/i;
const PRICE = /^\d{1,3}(?:[, ]?\d{3})*[.,]\d{2}$/;
const MONEY = /[$€£¥₱₹₦]\s?$/;
const ROOM = /^(?:the )?(?:[\p{L}'’]+(?: [\p{L}'’]+){0,2}, )?(?:\p{L}[\p{L}'’]* ){0,2}(?:stairs?|staircase|landing|corridor|entrance|bar|shelf|room|rm|level|floor|fl|lab|hall|annexe?|wing|block|bay|gate|desk|stand|aisle|seat|table|court|pitch|platform|theatre|studio|suite)\.? ?[\p{L}-]?\d*\p{L}?$/iu;
const POSTCODE = /^(?:\d{4}|\d{5}(?:-\d{4})?|\d{6}|\d{3} \d{2,3}|[A-Z]{1,2}\d[A-Z\d]?(?: ?\d[A-Z]{2})|[A-Z]\d[A-Z][ -]?\d[A-Z]\d|[A-Z]\d[\dW] ?[A-Z\d]{4}|\d{4} ?[A-Z]{2}|\d{2}-\d{3}|\d{4}-\d{3}|\d{5}-\d{3}|\d{3}-\d{4})$/i;
const A_DAY = new RegExp(`^(?:${DAY})$`, 'i');
/** A card is valid until the end of a month, so a whole day is something else */
const EXPIRY = /^(?:0?[1-9]|1[0-2]) ?[/.-] ?(?:20)?\d{2}$|^\p{L}{3,9}\.? ?(?:20|['’])?\d{2}$/u;
/** The time zone of a mail: 09:12:44 +0000 */
const ZONE = /^[+−-](?:0\d|1[0-4]):?[0-5]\d$/;
/** 'the one that ends in 0192' */
const ENDS_IN = /\b(?:ends?|ending|finish(?:es|ing)?) (?:in|with) ["'“‘]?$/i;

/** Whether a value has the form that its kind asks for */
function looksRight(text: string, s: Span, value: string): boolean {
  const before = text.slice(Math.max(0, s.start - 40), s.start);
  // A part of a time: 07 of 07:12
  if (value.length < 3 && (/^[:.]\d\d(?!\d)/.test(text.slice(s.end, s.end + 4)) || /\d[:.]$/.test(before))) return false;
  const digits = value.replace(/\D/g, '').length;
  if (CODES.has(s.type) || s.type === 'SECRET') {
    // A known hole in a program, the line of a file or the port of a server, and the front half of N250,000
    if (/^CVE-\d{4}-\d{4,}$/i.test(value) || (/^\d{1,5}$/.test(value) && /\.[a-z]{1,5}:$/i.test(before))) return false;
    if (/^[A-Z]{0,3}\d{1,3}$/.test(value) && /^(?:,\d{3})+(?![\d,])/.test(text.slice(s.end, s.end + 16))) return false;
  }
  if (s.type === 'NATIONAL_ID' && TAX_CODE.test(value)) return false;
  switch (s.type) {
    case 'EMAIL':
      return /@|\b(?:at|dot)\b/i.test(value) && value.length > 4;
    case 'URL':
      return /[./]/.test(value) && value.length > 6;
    case 'IP_ADDRESS':
      return /^\d{1,3}(?:\.\d{1,3}){2,3}|[\da-f]{0,4}:[\da-f:]{2,}/i.test(value);
    case 'BIRTHDATE': {
      if (!digits) return false;
      if (BIRTH.test(before) || BIRTH.test(text.slice(s.end, s.end + 15))) return true;
      // Without a word on a birth beside it, a day of the last years is an appointment or a delivery
      const year = /(?:19|20)\d{2}/.exec(value);
      return !!year && Number(year[0]) < 2016 && A_DAY.test(value.replace(/\s+/g, ' ')) && (s.score > 0.8 || BIRTH.test(text));
    }
    case 'ADDRESS':
      if (A_DAY.test(value)) return false;
      if (ROOM.test(value)) return false;
      if (s.score > 0.8 && /^\d{1,4}\p{L}?$/u.test(value) && LIVES_AT.test(before)) return true;
      if (!digits) return value.length > 9 && s.score > 0.7;
      // Four digits alone are the number of a house only before its street
      return /\p{L}{3}/u.test(value) || digits > 4 || (digits > 3 && (/\D/.test(value) || /^,? \p{Lu}/u.test(text.slice(s.end, s.end + 3))));
    case 'ZIPCODE':
      return POSTCODE.test(value) && !ENDS_IN.test(before);
    case 'CARD_EXPIRY':
      return EXPIRY.test(value);
    case 'CVC':
      return digits > 2 && digits < 5 && !ENDS_IN.test(before);
    case 'USER_ID':
      return value.length > 2 && !/\s/.test(value) && !NOT_NAMES.has(value.toLowerCase());
    case 'SECRET':
      return value.length > (/\D/.test(value) ? 3 : 2) && !MONEY.test(before) && !PRICE.test(value) && !/ [+*/] /.test(value);
    case 'GENERIC_ID':
      return digits > 1 && value.length > 3 && !MONEY.test(before) && !PRICE.test(value) && !A_DAY.test(value);
    case 'ATTRIBUTE':
      return true;
    case 'PHONE':
      return digits > 1 && !MONEY.test(before) && !PRICE.test(value) && !ZONE.test(value);
    default:
      return digits > 1 && !MONEY.test(before) && !PRICE.test(value) && !A_DAY.test(value);
  }
}

/** Two finds that overlap once they have their edges are one, of the kind that is surer */
function joinOverlaps(spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const s of [...spans].sort((a, b) => a.start - b.start || b.end - a.end)) {
    const last = out.at(-1);
    if (last && s.start < last.end) out[out.length - 1] = { ...(s.score > last.score && s.end - s.start >= last.end - last.start ? s : last), start: last.start, end: Math.max(last.end, s.end), score: Math.max(s.score, last.score) };
    else out.push(s);
  }
  return out;
}
