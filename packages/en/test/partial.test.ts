import { mask, MaskSession, restore, type Span } from '@hahoe/core';
import { koInEnglish } from '@hahoe/ko';
import { expect, it } from 'vitest';
import { cutForPartial } from '../src/index';

const PARTIAL = new Set(['ADDRESS', 'BIRTHDATE']);

function masked(type: string, value: string) {
  const text = `(${value})`;
  const spans: Span[] = [{ start: 1, end: 1 + value.length, type, source: 'model', score: 0.9 }];
  const session = new MaskSession(koInEnglish);
  const cut = cutForPartial(text, spans, PARTIAL);
  // Masked in part once, a text can be cut again
  expect(cutForPartial(text, cut, PARTIAL)).toEqual(cut);
  const result = mask(text, cut, session, { partial: PARTIAL }).masked;
  expect(restore(result, session).text).toBe(text);
  return result.slice(1, -1);
}

it.each([
  ['214 Maple Street, Springfield, IL 62704', '[ADDRESS1], Springfield, IL [ZIPCODE1]'],
  ['350 Fifth Avenue, Suite 300, New York, NY 10118-0110, USA', '[ADDRESS1], New York, NY [ZIPCODE1], USA'],
  ['214 Maple Street, Suite Five, CA 94577', '[ADDRESS1]'],
  ['12 Mill Road, Flat Rock, MI 48134', '[ADDRESS1], Flat Rock, MI [ZIPCODE1]'],
  ['8 Overlook Lane\nOverland Park, KS', '[ADDRESS1]\nOverland Park, KS'],
  ['77 King Street West, Toronto, ON M5K 1A1', '[ADDRESS1], Toronto, ON [ZIPCODE1]'],
  ['12 Rose Lane, Headington, Oxford OX3 7AB', '[ADDRESS1], Oxford [ZIPCODE1]'],
  ['Flat 2, 14 Carlton Road, Nottingham, NG3 2AB', '[ADDRESS1], Nottingham, [ZIPCODE1]'],
  ['9 Harbour Street\nSydney NSW 2000\nAustralia', '[ADDRESS1]\nSydney NSW [ZIPCODE1]\nAustralia'],
  ['1600 Pennsylvania Avenue NW, Washington DC', '[ADDRESS1], Washington DC'],
  ['Apt 4, Springfield, IL 62704', '[ADDRESS1], Springfield, IL [ZIPCODE1]'],
  ['214 Maple St Springfield, IL 62704 USA', '[ADDRESS1] Springfield, IL [ZIPCODE1] USA'],
  ['214 Maple Street NW Springfield IL 62704', '[ADDRESS1] Springfield IL [ZIPCODE1]'],
  ['500 Castro Street, Mountain View, CA 94041', '[ADDRESS1], Mountain View, CA [ZIPCODE1]'],
  ['18 Harvey Road, College Station, TX 77840', '[ADDRESS1], College Station, TX [ZIPCODE1]'],
])('keeps the town and the state of %j', (value, result) => expect(masked('ADDRESS', value)).toBe(result));

it.each([
  '214 Maple Street',
  'Flat 3, Duke Street',
  '12 Rose Lane, Oxford',
  // A street or a building, and no town
  'Flat 3, Duke Street LS1 4AB',
  '1 Mill Lane, Forest Court SE23 3HF',
  '12 Rose Lane, Bramley House SE1 2AB',
  'Flat 4, Kestrels, SE1 2AB',
  'Flat 3, Duke Street, NY 10001',
  '12 Rose Lane, Bramley House, NY 10001',
  '350 Fifth Avenue, Empire State Building, NY 10118',
  '12 Rose Lane, Forest Court, NY 10001',
  'Flat 3, Duke Street West M5K 1A1',
  '12 Park Lane Court Springfield, IL 62704',
  // More of the address stands after the postal code
  '214 Maple Street, Springfield, IL 62704, Suite Three',
])('masks all of %j, where no town is clear', (value) => expect(masked('ADDRESS', value)).toBe('[ADDRESS1]'));

it.each([
  ['March 14, 1990', '[BIRTHDATE1], 1990'],
  ['14th of March 1990', '[BIRTHDATE1] 1990'],
  ['03/14/1990', '[BIRTHDATE1]/1990'],
  ['1990-03-14', '1990-[BIRTHDATE1]'],
  ['14 Mar 90', '[BIRTHDATE1]'],
  ['March 14', '[BIRTHDATE1]'],
  ['1990', '[BIRTHDATE1]'],
])('keeps the year of the birth date %j', (value, result) => expect(masked('BIRTHDATE', value)).toBe(result));

it('leaves what is masked whole, and Korean values, to the rest', () => {
  const spans: Span[] = [{ start: 0, end: 39, type: 'ADDRESS', source: 'model', score: 0.9 }];
  expect(cutForPartial('214 Maple Street, Springfield, IL 62704', spans, new Set(['BIRTHDATE']))).toEqual(spans);
  expect(masked('ADDRESS', '서울특별시 마포구 독막로 999 3층')).toBe('서울특별시 마포구 [ADDRESS1]');
  expect(masked('BIRTHDATE', '1990년 3월 14일')).toBe('1990년 [BIRTHDATE1]');
});
