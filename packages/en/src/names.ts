import type { Span } from '@hahoe/core';
import { ALSO_WORDS, FIRST_WORDS, NOT_NAMES } from './words';

const isLetter = (c: string | undefined) => c !== undefined && /[\p{L}\p{M}]/u.test(c);
const isCapital = (c: string | undefined) => c !== undefined && /\p{Lu}/u.test(c);
const isPlain = (c: string | undefined) => c !== undefined && /[\p{L}\p{M}\p{N}]/u.test(c);

/** The apostrophe of O'Brien, and the hyphen of Smith-Jones. That of 'Sarah-approved' ends the name. */
function inWord(text: string, i: number): boolean {
  if (isLetter(text[i])) return true;
  if (!isLetter(text[i - 1]) || !isLetter(text[i + 1])) return false;
  return /['’ʻ‘]/.test(text[i]!) || (text[i] === '-' && isCapital(text[i + 1]));
}

/** A greeting or a title in front, which the model takes with the name now and then */
const BEFORE = /^(?:(?:hi|hey|hiya|hello|yo|dear|thanks|thank you|cheers|regards|ta|pls|please|sorry|okay?|mr|mrs|ms|miss|mx|dr|prof|professor|rev|sir|madam|aunt|auntie|aunty|uncle|coach|captain|officer|judge|sister|brother|father)\.?[ ,]+)+(?=\p{L})/iu;
/** What a name with a hyphen says of a thing: the Sarah-approved plan. Soo-yeon stays whole. */
const AFTER = /(?<=\p{L})-(?:approved|led|based|style|like|related|owned|only|specific|friendly|proof|free|esque|era|sized|shaped|written|made|signed|run|type|ready|adjacent|level)$/u;

/** A name to the edges of its words, with the initials beside it, or null when the find is less than half of a word */
export function shapeName(text: string, s: Span): Span | null {
  let { start, end } = s;
  while (start < end && !isLetter(text[start])) start++;
  while (end > start && !isPlain(text[end - 1])) end--;
  start += BEFORE.exec(text.slice(start, end))?.[0].length ?? 0;
  if (start === end) return null;
  const inside = end - start;
  while (start > 0 && inWord(text, start - 1)) start--;
  while (end < text.length && inWord(text, end)) end++;
  if (/['’][sS]$/.test(text.slice(start, end))) end -= 2;
  end -= AFTER.exec(text.slice(start, end))?.[0].length ?? 0;
  if (inside * 2 < end - start && !/\s/.test(text.slice(start, end))) return null;
  if (isCapital(text[start])) {
    // M. Naidoo, J.K. Rowling, Sarah K.
    // and the short forms of Maria and Mohammed: Ma. Cristina, Md. Rahman
    const before = /(?<![\p{L}\p{N}.])(?:(?:\p{Lu}\. ?){1,3}|(?:Ma|Md|Mohd|Muhd)\. ?)$/u.exec(text.slice(Math.max(0, start - 12), start));
    if (before) start -= before[0].length;
    // 'In attendance Will Carmichael', of which the model found the last name
    const first = /(?<=[\p{Ll},:;] )(\p{Lu}\p{Ll}+) $/u.exec(text.slice(Math.max(0, start - 24), start));
    if (first && FIRST_WORDS.has(first[1]!.toLowerCase()) && !/\s/.test(text.slice(start, end))) start -= first[0].length;
    const after = /^ (?:\p{Lu}\.(?=[\s,;:)]|$)|(?![AI]\b)\p{Lu}(?=[\s,;:.)]|$))/u.exec(text.slice(end, end + 4));
    if (after && !/\s/.test(text.slice(start, end))) end += after[0].length;
  }
  return { ...s, start, end };
}

const PARTICLES = 'de|da|do|dos|das|del|della|di|du|la|le|los|las|van|von|der|den|ter|ten|bin|bint|binti|ibn|al|el|ap|ab|y|e';
const PARTICLE = `(?:${PARTICLES}|${PARTICLES.replace(/(?:^|\|)[a-z]/g, (m) => m.toUpperCase())}|[Ss]t\\.?)`;
const BETWEEN = new RegExp(String.raw`^ (?:(?:\p{Lu}\.? ?|${PARTICLE} ){1,3})?$`, 'u');
const INITIALS = /^(?:\p{Lu}\.? ?){1,3}$/u;

/** What comes after a first name that the model found alone: a word that is a last name too (Otis Field, Dana Price), or the last one of its line or cell */
const SURNAME = /^ (\p{Lu}[\p{L}'’-]+)(?![\p{L}\p{N}@])/u;

/** The parts of one name become one find: Cheska + de la + Peña, Al-Haddad, + N., and Nguyen, + Linh where they fill a line or a cell */
export function joinNames(text: string, spans: readonly Span[]): Span[] {
  const last = new Set(spans.filter((s) => s.type === 'NAME').flatMap((s) => /\S\s+(\S+)$/.exec(text.slice(s.start, s.end))?.[1] ?? []));
  const out: Span[] = [];
  for (const s of spans) {
    const before = out.at(-1);
    if (before?.type === 'NAME' && s.type === 'NAME' && !NOT_NAMES.has(plain(text.slice(before.start, before.end)))) {
      const gap = text.slice(before.end, s.start);
      const own = text.slice(s.start, s.end);
      const family = text.slice(before.start, before.end);
      const turned = gap === ', ' && !/,/.test(family) && (INITIALS.test(own) || last.has(family) || alone(text, before.start, s.end));
      if (turned || (BETWEEN.test(gap) && isCapital(text[before.start]) === isCapital(text[s.start]))) {
        // The full stop of an initial belongs to it
        const end = INITIALS.test(own) && text[s.end] === '.' ? s.end + 1 : s.end;
        out[out.length - 1] = { ...before, end, score: Math.max(before.score, s.score) };
        continue;
      }
    }
    out.push(s);
  }
  return out.map((s, i) => {
    if (s.type !== 'NAME' || !isCapital(text[s.start]) || /\s/.test(text.slice(s.start, s.end))) return s;
    const next = SURNAME.exec(text.slice(s.end, s.end + 30));
    if (!next || NOT_NAMES.has(next[1]!.toLowerCase())) return s;
    const end = s.end + next[0].length;
    if (!ALSO_WORDS.has(next[1]!.toLowerCase()) && !(next[1]!.length > 2 && /^(?:$|[\n\r\t|"]| {2})/.test(text.slice(end, end + 2)))) return s;
    return out[i + 1] && out[i + 1]!.start < end ? s : { ...s, end };
  });
}

/** Whether nothing else stands in the line or the cell. 'Sarah, James' in a sentence are two people. */
const alone = (text: string, start: number, end: number) =>
  /(?:^|[\n\t|"']| {2}|[:>] ?|[-*•] )$/.test(text.slice(Math.max(0, start - 3), start)) && /^(?:$|[\n\r\t|"';]| {2,}| [-–—(|\d])/.test(text.slice(end, end + 3));

/** Whether the text starts its sentences and messages with capital letters. There a name without one is rare. */
export function usesCapitals(text: string): boolean {
  let up = 0;
  let all = 0;
  for (const m of text.matchAll(/(?:^|\n|[.!?] )[ \t>*•-]*(?:\[?\d[\d:./, apmAPM-]{0,40}\]?[ \t]{1,8})?(?:[^:\n]{1,30}: )?(\p{L})/gu)) {
    all++;
    if (isCapital(m[1])) up++;
  }
  return up > all * 0.6;
}

/** Whether the line at `at` is a sentence without capital letters, as one message of a chat among others. Code is none. */
function inSmall(text: string, at: number): boolean {
  const end = text.indexOf('\n', at);
  const line = text.slice(text.lastIndexOf('\n', at - 1) + 1, end < 0 ? text.length : end).replace(/^\s*\[[^\]\n]{1,30}\]\s*/, '');
  return (line.match(/\p{L}+/gu) ?? []).length > 3 && !/[=<>{}\\$\x60|]|\w\(|;\s*$/.test(line) && !usesCapitals(line);
}

/** 'Section B', 'Table 4' */
const PART = /^(?:section|group|class|team|room|table|figure|fig|appendix|annex|part|level|type|grade|block|zone|phase|unit|exhibit|schedule|option|plan|item|step|stage|category|form|chapter|version|route|track|set|line|gate|bay|lot|site|area|tier|stream|division|question|column|row|box)\.? [A-Z\d]{1,2}$/i;

const TITLED = /(?<!\p{L})(?:Mr|Mrs|Ms|Miss|Mx|Dr|Prof)\.? $/u;
/** Two months that are first names as well. Beside a number or another month they are none. */
const JAN = /^J[au]n$/;
const DATED = /\d|\b(?:jan|feb|mar|apr|may|june?|july?|aug|sept?|oct|nov|dec)/i;
/** From here on a name in small letters counts, as the model sees how each word is written */
const SURE = 0.95;

const plain = (word: string) => word.toLowerCase().replace(/[^\p{L}']/gu, '');

/** Whether what the model calls a name can be one */
export function isName(text: string, s: Span, capitals: boolean, names: ReadonlySet<string>): boolean {
  const value = text.slice(s.start, s.end);
  if (!/\p{L}.*\p{L}/su.test(value)) return false;
  const words = value.split(/\s+/);
  // The machine that somebody speaks to, and not a person of that name
  if (/^(?:siri|alexa|cortana|bixby)$/i.test(value) && /\b(?:hey|ok|okay|ask|told|tell|my|turn)[ ,]{1,2}$/i.test(text.slice(Math.max(0, s.start - 8), s.start))) return false;
  // The emergency department, not Ed
  if (value === 'ED' && capitals && /\p{Ll}{3}/u.test(text)) return false;
  const before = text.slice(Math.max(0, s.start - 8), s.start);
  const somebody = TITLED.test(before) || (JAN.test(value) && s.score >= SURE && !DATED.test(before + '|' + text.slice(s.end, s.end + 6)));
  if ((!somebody && words.every((w) => NOT_NAMES.has(plain(w)))) || PART.test(value)) return false;
  // Ward 4, May 12
  if (ALSO_WORDS.has(value.toLowerCase()) && /^ \d{1,3}(?![\d:.]*[\d\p{L}])/u.test(text.slice(s.end, s.end + 8))) return false;
  // A word in small letters where names have capital ones, unless the same name stands there with one, or it says who wrote: Author: samir <…>
  if (!capitals || s.score >= SURE || /[\p{Lu}\p{Lo}]/u.test(value) || /^ ?</.test(text.slice(s.end, s.end + 2))) return true;
  return [...names].some((n) => n !== value && n.toLowerCase().split(/\s+/).includes(words[0]!)) || inSmall(text, s.start);
}
