import type { Span } from '@hahoe/core';
import { iban, IBAN_LENGTHS } from './validators';

const START = /(?<![A-Za-z0-9])([A-Z]{2})\d{2}(?=[ -]?[A-Z0-9]{4})/g;

/**
 * International account numbers. Each country has its own length, which tells where the number ends when a word in capital
 * letters follows it. The length of a known country is enough, as people mistype a digit. One that goes on in the next
 * line has the right check digits.
 */
export function findIbans(text: string): Span[] {
  const out: Span[] = [];
  for (const m of text.matchAll(START)) {
    const length = IBAN_LENGTHS[m[1]!];
    let end = m.index;
    let count = 0;
    let last = end;
    while (end < text.length && count < (length ?? 34)) {
      const c = text[end]!;
      if (/[A-Z0-9]/.test(c)) {
        count++;
        last = end + 1;
      } else if (!/[ -]/.test(c) && !(length && c === '\n')) break;
      else if (!/[A-Z0-9]/.test(text[end + 1] ?? '')) break;
      end++;
    }
    const whole = !/[A-Za-z0-9]/.test(text[last] ?? '');
    const value = text.slice(m.index, last);
    if (whole && (length && !value.includes('\n') ? count === length : iban(value))) out.push({ start: m.index, end: last, type: 'ACCOUNT_NUMBER', source: 'rule', score: iban(value) ? 0.98 : 0.9 });
  }
  return out;
}
