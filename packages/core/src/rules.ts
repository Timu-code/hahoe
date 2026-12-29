import type { Detector, Span } from './types';

/** One rule, written in a language pack's JSON file. */
export interface RuleSpec {
  id: string;
  type: string;
  /** Regular expression source, compiled with the u flag. */
  pattern: string;
  flags?: string;
  /** Mask only this capture group (e.g. just the name in "성명: 홍길동"). */
  group?: number;
  /** Name of a validator function (a checksum, for example) */
  validate?: string;
  /** Default 0.9 */
  score?: number;
  /** Score for a match that fails validation. Without it, the match is dropped. */
  invalidScore?: number;
  /**
   * One of these words must appear within `window` characters of the match: a word from `before`
   * before it, or a word from `after` after it (생년월일 1990. 1. 1. / 1990. 1. 1.생).
   */
  context?: { before?: string[]; after?: string[]; window: number };
  /** Gives way to every other find, for a kind that is off by default (Span.aside) */
  aside?: boolean;
  /** Description for people reading the rules */
  note?: string;
}

export type Validator = (value: string) => boolean;

export function createRuleDetector(
  specs: readonly RuleSpec[],
  validators: Readonly<Record<string, Validator>> = {},
  name = 'rules',
): Detector {
  const compiled = specs.map((spec) => {
    if (spec.validate && !validators[spec.validate]) {
      throw new Error(`Rule ${spec.id}: unknown validator "${spec.validate}"`);
    }
    let flags = spec.flags ?? '';
    for (const f of spec.group ? 'gud' : 'gu') if (!flags.includes(f)) flags += f;
    return { spec, re: new RegExp(spec.pattern, flags) };
  });

  return {
    name,
    source: 'rule',
    detect(text) {
      const out: Span[] = [];
      for (const { spec, re } of compiled) {
        for (const m of text.matchAll(re)) {
          let start = m.index;
          let value = m[0];
          if (spec.group) {
            const range = m.indices?.[spec.group];
            const g = m[spec.group];
            if (!range || g === undefined) continue;
            start = range[0];
            value = g;
          }
          if (value.length === 0) continue;
          if (spec.context) {
            const { before = [], after = [], window } = spec.context;
            const end = start + value.length;
            const textBefore = text.slice(Math.max(0, start - window), start);
            const textAfter = text.slice(end, end + window);
            if (!before.some((w) => textBefore.includes(w)) && !after.some((w) => textAfter.includes(w))) continue;
          }
          let score = spec.score ?? 0.9;
          if (spec.validate && !validators[spec.validate]!(value)) {
            if (spec.invalidScore === undefined) continue;
            score = spec.invalidScore;
          }
          out.push({ start, end: start + value.length, type: spec.type, source: 'rule', score, ...(spec.aside && { aside: true }) });
        }
      }
      return out;
    },
  };
}

export interface DictionaryEntry {
  text: string;
  type?: string;
}

/**
 * How a word may stand in a text: Hangul from a Mac may be broken into its letters while the text is not, and
 * a file name is read with spaces for its underscores (nameText in @hahoe/files)
 */
function formsOf(word: string): string[] {
  const whole = word.normalize('NFC');
  return [...new Set([word, whole, whole.length > 4 ? whole.replace(/(?<=[^\s_])_(?=[^\s_])/g, ' ') : whole])];
}

/** Find every occurrence of the words the user registered. */
export function createDictionaryDetector(entries: readonly DictionaryEntry[], defaultType = 'CUSTOM'): Detector {
  const words = entries
    .map((e) => ({ text: e.text.trim(), type: e.type ?? defaultType }))
    .filter((e) => e.text.length > 0)
    .flatMap((e) => formsOf(e.text).map((text) => ({ ...e, text })));
  return {
    name: 'dictionary',
    source: 'user',
    detect(text) {
      const out: Span[] = [];
      for (const w of words) {
        let i = text.indexOf(w.text);
        while (i !== -1) {
          out.push({ start: i, end: i + w.text.length, type: w.type, source: 'user', score: 1 });
          i = text.indexOf(w.text, i + w.text.length);
        }
      }
      return out;
    },
  };
}
