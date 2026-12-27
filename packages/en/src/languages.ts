/**
 * Which language a text is in, and so which rules and which model look at it. The letters of the text tell, not the
 * language of the screens: many a browser in Korea is in English, and an English mail is pasted into Korean screens too.
 */
import type { Detector, Span } from '@hahoe/core';

/** The languages that Hahoe finds personal data in */
export type Finds = 'ko' | 'en';

interface Part {
  start: number;
  end: number;
}

const HANGUL = /\p{Script=Hangul}/u;
const KOREAN_WORD = /\p{Script=Hangul}+/gu;
/** A word in Latin letters, and not a piece of an address, a link, a path or a code */
const WORD = /(?<![\p{L}\p{N}@._/\\:+=-])\p{Script=Latin}[\p{Script=Latin}\p{M}'’]+(?![\p{L}\p{N}@_/\\=]|[.:-]\p{L})/gu;
/** So many words in lines one after the other are English. A name or the title of a product inside a Korean text is not. */
const ENOUGH = 5;

const count = (text: string, word: RegExp) => text.match(word)?.length ?? 0;

/**
 * The lines of a text that are in English, or in another language with Latin letters, those one after the other as one part.
 * A line without words, such as a number, goes with the line before it. Without any Hangul all of the text is one part.
 */
function englishParts(text: string, screens: Finds): Part[] {
  if (!HANGUL.test(text)) return screens === 'en' || count(text, WORD) > 1 ? [{ start: 0, end: text.length }] : [];
  const parts: (Part & { words: number })[] = [];
  let open: (Part & { words: number }) | undefined;
  let start = 0;
  for (const line of text.split('\n')) {
    const end = start + line.length;
    const words = count(line, WORD);
    // An English sentence may hold a Korean name
    if (words >= 4 * count(line, KOREAN_WORD)) {
      if (!open) parts.push((open = { start, end, words: 0 }));
      open.end = end;
      open.words += words;
    } else open = undefined;
    start = end + 1;
  }
  return parts.filter((p) => p.words >= ENOUGH);
}

/**
 * The languages whose model a text needs. The language of the screens only decides for a text without words in either,
 * such as a list of numbers.
 */
export function languagesOf(text: string, screens: Finds): Finds[] {
  const found: Finds[] = [];
  if (HANGUL.test(text)) found.push('ko');
  if (englishParts(text, screens).length) found.push('en');
  return found.length ? found : [screens];
}

const moved = (spans: readonly Span[], by: number): Span[] => spans.map((s) => ({ ...s, start: s.start + by, end: s.end + by }));

/**
 * The rules of both languages, each on all of the text, as an address or a number of another country stands in Korean lines
 * too. Outside of the English parts a place that the rules for Korean know is theirs: twelve digits after the name of a
 * Korean bank are no Aadhaar number. The others only win with more around it: +33 1 23.45.67.89 holds no IP address.
 */
export function rulesInBoth(ko: Detector, en: Detector): Detector {
  return {
    name: 'rules',
    source: 'rule',
    async detect(text) {
      const [korean, english] = await Promise.all([ko.detect(text), en.detect(text)]);
      const known = new Uint8Array(text.length);
      /** Where a place that starts or ends here would cut a known one in two */
      const cuts = new Uint8Array(text.length + 1);
      for (const s of korean) {
        known.fill(1, s.start, s.end);
        cuts.fill(1, s.start + 1, s.end);
      }
      for (const p of englishParts(text, 'ko')) known.fill(0, p.start, p.end);
      const wider = new Uint8Array(text.length);
      const more = english.filter((s) => {
        const there = known.subarray(s.start, s.end);
        if (!there.includes(1)) return true;
        if (!there.includes(0) || cuts[s.start] || cuts[s.end]) return false;
        wider.fill(1, s.start, s.end);
        return true;
      });
      return [...korean.filter((s) => !wider[s.start]), ...more];
    },
  };
}

interface DetectOptions {
  signal?: AbortSignal;
}
type Model = { detect(text: string, opts?: DetectOptions): Promise<Span[]> };

/**
 * What the models find that are there, each in its language. Until the one for English is there, the one for Korean looks at
 * all of the text: some of the names are better than none.
 */
export async function detectInBoth(models: Partial<Record<Finds, Model>>, text: string, screens: Finds, opts?: DetectOptions): Promise<Span[]> {
  const parts = models.en ? englishParts(text, screens) : [];
  const found: Span[] = [];
  for (const p of parts) found.push(...moved(await models.en!.detect(text.slice(p.start, p.end), opts), p.start));
  if (!models.ko || (parts.length && !HANGUL.test(text))) return found;
  for (const s of await models.ko.detect(text, opts)) {
    // Latin letters in an English part are for the other one to read
    if (HANGUL.test(text.slice(s.start, s.end)) || !parts.some((p) => p.start <= s.start && s.end <= p.end)) found.push(s);
  }
  return found;
}
