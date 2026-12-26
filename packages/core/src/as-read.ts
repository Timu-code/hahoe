import type { Span } from './types';

/** Not seen at all: zero-width spaces, soft hyphens, marks of direction, variation selectors. The model drops � too. */
const UNSEEN = '[\\p{Cf}\\p{VS}\\ufffd]';

/** Two words with only such a character between them (담당자\u200b홍길동). Read without it, they are one. */
export const PARTED = new RegExp(`[\\p{L}\\p{N}]${UNSEEN}+[\\p{L}\\p{N}]`, 'u');

/**
 * Characters that a reader does not see, or takes for a plainer one. A name with a zero-width space in it, or in the
 * loose letters a Mac writes in file names, looks like any other. But no rule matches it, and the model drops what it
 * does not know and then loses its place in the text.
 */
const LOOK_ALIKES = new RegExp(
  [
    UNSEEN,
    // Full-width letters, digits and marks: ０１０－１２３４
    '[\\uff01-\\uff5e]',
    // Hyphens, the en dash and the minus sign
    '[\\u2010-\\u2013\\u2212]',
    // Blanks: the Hangul filler, page breaks and other control characters, icons of a font, halves of a cut emoji
    '[\\u3164\\p{Co}\\p{Cs}]|(?![\\t\\n\\r])\\p{Cc}',
    // Letters written in pieces: ㅎ+ㅗ+ㅇ, e+´
    '[\\u1100-\\u1112][\\u1161-\\u1175][\\u11a8-\\u11c2]?|\\p{L}(?:(?!\\p{VS})\\p{Mn})+',
  ].join('|'),
  'gu',
);

function plain(found: string): string {
  if (/^[\uff01-\uff5e]$/.test(found)) return String.fromCharCode(found.charCodeAt(0) - 0xfee0);
  if (/^[\u2010-\u2013\u2212]$/.test(found)) return '-';
  if (/^[\p{Cf}\p{VS}\ufffd]$/u.test(found)) return '';
  if (/^[\u3164\p{Co}\p{Cs}\p{Cc}]$/u.test(found)) return ' ';
  return found.normalize('NFC');
}

/** A symbol or an emoji outside ASCII. The model takes 📞홍길동 for one word, and does not know that word. */
const SYMBOL = '(?:(?![\\0-\\x7f])[\\p{So}\\p{Sm}\\p{No}]|[\\u20e3\\u{1f3fb}-\\u{1f3ff}])';
const BESIDE_SYMBOL = new RegExp(`(?<=${SYMBOL})(?=[\\p{L}\\p{N}])|(?<=[\\p{L}\\p{N}])(?=${SYMBOL})`, 'gu');

/** A text changed for the detectors, and the way back to the text it was made from */
interface Rewritten {
  text: string;
  back<S extends Span>(span: S): S;
}

function rewrite(text: string, what: RegExp, put: (found: string) => string): Rewritten {
  let out = '';
  /** Where each character of the new text starts and ends in the old one */
  const from: number[] = [];
  const to: number[] = [];
  let pos = 0;
  const keep = (end: number) => {
    out += text.slice(pos, end);
    for (; pos < end; pos++) {
      from.push(pos);
      to.push(pos + 1);
    }
  };
  for (const m of text.matchAll(what)) {
    const s = put(m[0]);
    if (s === m[0]) continue;
    keep(m.index);
    pos += m[0].length;
    out += s;
    // The first character stands for all that was there, so spans next to each other stay apart
    for (let i = 0; i < s.length; i++) {
      from.push(i ? pos : m.index);
      to.push(pos);
    }
  }
  keep(text.length);
  return { text: out, back: (s) => ({ ...s, start: from[s.start]!, end: to[s.end - 1]! }) };
}

/** The text as a reader takes it. null when it already is, as nearly every text. */
export function asRead(text: string): Rewritten | null {
  if (text.search(LOOK_ALIKES) < 0 && text.search(BESIDE_SYMBOL) < 0) return null;
  const letters = rewrite(text, LOOK_ALIKES, plain);
  const words = rewrite(letters.text, BESIDE_SYMBOL, () => ' ');
  return words.text === text ? null : { text: words.text, back: (s) => letters.back(words.back(s)) };
}
