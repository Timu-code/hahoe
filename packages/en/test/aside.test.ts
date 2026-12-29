import { detectAll, type Detector, type Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { refineEnglishSpans } from '../src/index';

/** A find of the model over the first place of `part` */
const span = (text: string, part: string, type: string): Span => {
  const start = text.indexOf(part);
  return { start, end: start + part.length, type, source: 'model', score: 0.9 };
};
const aside = (text: string, ...spans: Span[]) =>
  refineEnglishSpans(text, spans)
    .filter((s) => s.aside)
    .map((s) => `${s.type} ${text.slice(s.start, s.end)}`);

describe('kinds that a user turns on', () => {
  it('are those of the model beside its other finds', () => {
    const text = 'Emily Carter works at Northwind Logistics and flew to Chicago.';
    expect(aside(text, span(text, 'Emily Carter', 'NAME'), span(text, 'Northwind Logistics', 'ORGANIZATION'), span(text, 'Chicago', 'PLACE'))).toEqual([
      'ORGANIZATION Northwind Logistics',
      'PLACE Chicago',
    ]);
  });

  it.each([
    ['She started on March 3, 2026 and left on 4 Jun.', ['DATE March 3, 2026', 'DATE 4 Jun']],
    ['Due 2026-04-30 or 03/14/2026', ['DATE 2026-04-30', 'DATE 03/14/2026']],
    ['We meet at 3 pm, or at 14:30', ['TIME 3 pm', 'TIME 14:30']],
    ['1,200 people came, 45% more', ['QUANTITY 1,200', 'QUANTITY 45%']],
    ['The HR department and the legal team', ['DEPARTMENT HR department', 'DEPARTMENT legal team']],
    ['A senior software engineer, the head of marketing and our CFO', ['POSITION senior software engineer', 'POSITION head of marketing', 'POSITION CFO']],
    ['Open from 09:00-17:00, or 3-5 pm for 10-20 people', ['TIME 09:00-17:00', 'TIME 3-5 pm', 'QUANTITY 10-20']],
    ['May 14 10:30, 15 May 9 am and 2026-12-11T10:00:00', ['DATE May 14', 'TIME 10:30', 'DATE 15 May', 'TIME 9 am', 'DATE 2026-12-11', 'TIME 10:00:00']],
    ['She is Head of Sales Department.', ['POSITION Head', 'DEPARTMENT Sales Department']],
    ['9 am-5:30 pm, 9:00 am-5 pm or 9-5:30 pm', ['TIME 9 am-5:30 pm', 'TIME 9:00 am-5 pm', 'TIME 9-5:30 pm']],
    ['The Vice President of Sales Department', ['POSITION Vice President', 'DEPARTMENT Sales Department']],
    ['Head of Sales and Marketing Department', ['POSITION Head', 'DEPARTMENT Sales and Marketing Department']],
    ['Vice President of Sales', ['POSITION Vice President of Sales']],
    ['Logged at 2026-12-20T10:00:00Z', ['DATE 2026-12-20', 'TIME 10:00:00Z']],
    ['He majored in computer science', ['MAJOR computer science']],
  ])('are found by patterns: %s', (text, found) => {
    expect(aside(text)).toEqual(found);
  });

  it.each(['Version 3.2.1 and version 10.11.12', 'macOS 10.45.12', 'the director of it all is late', 'computer science is hard', 'at 192.168.10.12'])('are not found in: %s', (text) => {
    expect(aside(text).filter((s) => s !== 'POSITION director')).toEqual([]);
  });

  it('hold all of a day of which the model finds a part', () => {
    const text = "I will be there on Friday, 3 March '26.";
    expect(aside(text, span(text, 'Friday, 3 March', 'DATE'))).toEqual(["DATE Friday, 3 March '26"]);
  });

  it('hold a day and the time behind it apart', () => {
    for (const between of [' ', 'T']) {
      const text = `The appointment is on 2026-12-29${between}10:00.`;
      expect(aside(text, span(text, `2026-12-29${between}10:00`, 'DATE'))).toEqual(['DATE 2026-12-29', 'TIME 10:00']);
    }
  });

  it('never take the place of another find', async () => {
    const text = 'Born 04/17/1958. The file says 04/17/1958 again, and 05/02/2026.';
    const model: Detector = { name: 'model', source: 'model', detect: (t) => refineEnglishSpans(t, [span(t, '04/17/1958', 'BIRTHDATE')]) };
    const found = (await detectAll(text, [model])).map((s) => `${s.type} ${text.slice(s.start, s.end)}`);
    expect(found).toEqual(['BIRTHDATE 04/17/1958', 'BIRTHDATE 04/17/1958', 'DATE 05/02/2026']);
  });
});
