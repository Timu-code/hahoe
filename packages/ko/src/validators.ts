import type { Validator } from '@hahoe/core';

const digitsOf = (s: string) => s.replace(/\D/g, '');

/**
 * 주민등록번호 끝자리 검증.
 * 2020년 10월부터 새로 받는 번호는 뒷자리가 임의라 이 검증을 따르지 않는다.
 * 그래서 하이픈이 있는 꼴은 검증에 실패해도 낮은 점수로 남긴다(rules.json의 invalidScore).
 */
export const rrnChecksum: Validator = (value) => {
  const d = digitsOf(value);
  if (d.length !== 13) return false;
  const w = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  const sum = w.reduce((acc, wi, i) => acc + wi * Number(d[i]), 0);
  return (11 - (sum % 11)) % 10 === Number(d[12]);
};

/** 사업자등록번호 끝자리 검증 */
export const brnChecksum: Validator = (value) => {
  const d = digitsOf(value);
  if (d.length !== 10) return false;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = w.reduce((acc, wi, i) => acc + wi * Number(d[i]), 0);
  sum += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(d[9]);
};

/** 카드번호 Luhn 검증 */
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

/** 계좌번호는 은행마다 꼴이 달라서 숫자 개수만 본다(10~14자리). */
export const accountDigits: Validator = (value) => {
  const n = digitsOf(value).length;
  return n >= 10 && n <= 14;
};

export const validators: Readonly<Record<string, Validator>> = {
  rrn: rrnChecksum,
  brn: brnChecksum,
  luhn,
  ipv4,
  accountDigits,
};
