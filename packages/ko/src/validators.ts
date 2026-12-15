import type { Validator } from '@hahoe/core';

const digitsOf = (s: string) => s.replace(/\D/g, '');

/**
 * Check digit of a resident registration number (주민등록번호).
 * Numbers issued since October 2020 have random trailing digits and do not follow it,
 * so the hyphenated form is kept at a lower score when the check fails (invalidScore in rules.json).
 */
export const rrnChecksum: Validator = (value) => {
  const d = digitsOf(value);
  if (d.length !== 13) return false;
  const w = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  const sum = w.reduce((acc, wi, i) => acc + wi * Number(d[i]), 0);
  return (11 - (sum % 11)) % 10 === Number(d[12]);
};

/** Check digit of a business registration number (사업자등록번호) */
export const brnChecksum: Validator = (value) => {
  const d = digitsOf(value);
  if (d.length !== 10) return false;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = w.reduce((acc, wi, i) => acc + wi * Number(d[i]), 0);
  sum += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(d[9]);
};

/** Luhn check for card numbers */
export const luhn: Validator = (value) => {
  const d = digitsOf(value);
  if (d.length < 13 || d.length > 19) return false;
  let sum = 0;
  for (let i = 0; i < d.length; i++) {
    let n = Number(d[d.length - 1 - i]);
    if (i % 2 === 1) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
  }
  return sum % 10 === 0;
};

export const ipv4: Validator = (value) => value.split('.').every((p) => p.length > 0 && Number(p) <= 255);

/** Account number formats differ by bank, so only the digit count is checked (10 to 14). */
export const accountDigits: Validator = (value) => {
  const n = digitsOf(value).length;
  return n >= 10 && n <= 14;
};

/**
 * A birthdate is not later than today, so a date such as a party next week is left alone.
 * Two-digit years (99년, 05.03.02) are taken to be in the past.
 */
export const notFuture: Validator = (value) => {
  const m = /(\d{2,4})\D+(\d{1,2})\D+(\d{1,2})/.exec(value) ?? /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (!m || m[1]!.length !== 4) return true;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime() <= Date.now();
};

/** Marks of a stand-in in an example ('sk-xxxx', 'your-api-key', '<password>', 'AKIA…EXAMPLE'), not a real key */
const PLACEHOLDER = /x{4,}|\*{3,}|\.{3}|…|[<>{}]|your|example|sample|dummy|fake|placeholder|redacted/i;
const PLACEHOLDER_WORD = /^(?:password|passwd|pass|pwd|pw|secret|token|key)$/i;

/** A password or key that is not a stand-in written in an example */
export const notPlaceholder: Validator = (value) => !PLACEHOLDER.test(value) && !PLACEHOLDER_WORD.test(value);

/** A generated key: not a stand-in, and made of at least 10 different characters ('sk-aaaa…' is not) */
export const randomToken: Validator = (value) => notPlaceholder(value) && new Set(value).size >= 10;

export const validators: Readonly<Record<string, Validator>> = {
  rrn: rrnChecksum,
  brn: brnChecksum,
  luhn,
  ipv4,
  accountDigits,
  notFuture,
  notPlaceholder,
  randomToken,
};
