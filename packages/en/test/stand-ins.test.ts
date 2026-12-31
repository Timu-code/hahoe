import { escapeRe, fromEarlier, mask, MaskSession, restore, type Span } from '@hahoe/core';
import { koInEnglish } from '@hahoe/ko';
import { describe, expect, it } from 'vitest';
import { standInsInBoth } from '../src/stand-ins';

/** Every place the values are in, as a detector would give them */
const spans = (text: string, values: Record<string, string>): Span[] =>
  Object.entries(values).flatMap(([value, type]) =>
    [...text.matchAll(new RegExp(`(?<!\\p{L})${escapeRe(value)}(?!\\p{Script=Latin})`, 'gu'))].map((m) => ({ start: m.index, end: m.index + value.length, type, source: 'model' as const, score: 0.9 })),
  );

/** The longest of those that overlap, as mergeSpans leaves them */
const longest = (found: Span[]) => found.filter((a) => !found.some((b) => b !== a && b.start <= a.start && b.end >= a.end && b.end - b.start > a.end - a.start));

function masked(text: string, values: Record<string, string>) {
  const s = new MaskSession({ ...koInEnglish, ...standInsInBoth });
  s.standIns = true;
  return { s, masked: mask(text, longest(spans(text, values)), s).masked, shown: (original: string) => s.entries.find((e) => e.original === original)!.shown! };
}

const names = (...list: string[]) => Object.fromEntries(list.map((name) => [name, 'NAME']));

describe('made-up values for English texts', () => {
  const text = 'Emily Carter called from 212-555-0147 and left emily.carter@acme.com. Emily Carter is back on Monday.';
  const values = { 'Emily Carter': 'NAME', '212-555-0147': 'PHONE', 'emily.carter@acme.com': 'EMAIL' };

  it('writes names, numbers and addresses that nobody has, and restores them', () => {
    const { s, masked: sent } = masked(text, values);
    expect(sent).toMatch(/^(\p{Lu}\p{L}+ \p{Lu}\p{L}+) called from \d{3}-555-01\d\d and left mail1@example\.com\. \1 is back on Monday\.$/u);
    expect(sent).not.toMatch(/Emily|Carter|212|acme/i);
    expect(restore(sent, s)).toEqual({ text, restored: 4, unknown: [] });
  });

  it('tells a name of an earlier text from one of this text that begins with the same word', () => {
    const { s, shown } = masked('Jane Doe', names('Jane Doe'));
    mask('Jane Smith', spans('Jane Smith', names('Jane Smith')), s);
    const [doe, smith] = [shown('Jane Doe'), shown('Jane Smith')];
    expect(doe.split(' ')[0]).toBe(smith.split(' ')[0]);
    expect(fromEarlier(`${doe} is approved.`, s, new Set(['Jane Smith']))).toEqual(['Jane Doe']);
    expect(fromEarlier(`${smith} is approved.`, s, new Set(['Jane Smith']))).toEqual([]);
  });

  it('finds a name however an AI writes it', () => {
    const { s, shown } = masked(text, values);
    const [first, last] = shown('Emily Carter').split(' ') as [string, string];
    for (const [answer, original] of [
      [`Hi ${first},`, 'Hi Emily,'],
      [`Dear Ms. ${last}:`, 'Dear Ms. Carter:'],
      [`${last}, ${first}`, 'Carter, Emily'],
      [`${first[0]}. ${last}`, 'E. Carter'],
      [`${first} J. ${last}`, 'Emily J. Carter'],
      [`**${first.toUpperCase()} ${last.toUpperCase()}**`, '**EMILY CARTER**'],
      [`${last}’s order, and ${first}'s`, 'Carter’s order, and Emily\'s'],
      [`the ${last}s and the ${last}s’ house`, 'the Carters and the Carters’ house'],
      [`${first} ${last}님께, ${last} 고객님`, 'Emily Carter님께, Carter 고객님'],
    ] as const) {
      expect(restore(answer, s).text, answer).toBe(original);
    }
  });

  it('leaves words that only look like a made-up name', () => {
    const { s, shown } = masked(text, values);
    const [first, last] = shown('Emily Carter').split(' ') as [string, string];
    for (const answer of [`${last}ian`, `Mc${last}`, `${first.toLowerCase()} woods`, `${first.toLowerCase()}@site.org`, `www.${last}.com`, `${last}_2`]) {
      expect(restore(answer, s).text, answer).toBe(answer);
    }
  });

  it('gives the same made-up name to the same part of a name', () => {
    const source = 'Emily Carter and Noah Carter. Emily is here, Mr. Carter is not. E. Carter signed. Carter, Emily; CARTER, NOAH';
    const { s, masked: sent, shown } = masked(source, names('Emily Carter', 'Noah Carter', 'Emily', 'Carter', 'E. Carter', 'Carter, Emily', 'CARTER, NOAH'));
    const [emily, carter] = shown('Emily Carter').split(' ') as [string, string];
    const [noah] = shown('Noah Carter').split(' ') as [string];
    expect(noah).not.toBe(emily);
    expect(sent).toBe(
      `${emily} ${carter} and ${noah} ${carter}. ${emily} is here, Mr. ${carter} is not. ${emily[0]}. ${carter} signed. ${carter}, ${emily}; ${carter.toUpperCase()}, ${noah.toUpperCase()}`,
    );
    expect(restore(sent, s).text).toBe(source);
  });

  it('takes a name after a title for a last name', () => {
    const { s, masked: sent, shown } = masked('Dr. Okafor saw Lucy. Lucy Okafor is her aunt.', names('Okafor', 'Lucy', 'Lucy Okafor'));
    expect(shown('Lucy Okafor')).toBe(`${shown('Lucy')} ${shown('Okafor')}`);
    expect(restore(sent, s).text).toBe('Dr. Okafor saw Lucy. Lucy Okafor is her aunt.');
  });

  it('knows a family name that stands first', () => {
    for (const [name, title] of [
      ['Kim Cheolsu', 'Kim'],
      ['Lee Seo-yeon', 'Lee'],
      ['Hong Gil Dong', 'Hong'],
      ['Nguyen Van An', 'Nguyen'],
      ['Wang Xiaoming', 'Wang'],
      ['Jimin Park', 'Park'],
      ['Kim Johnson', 'Johnson'],
      ['Lee Wilson', 'Wilson'],
      ['Kim Tate', 'Tate'],
      ['Ana de la Cruz', 'de la Cruz'],
      ['Mary Ann O’Neil Jr.', 'O’Neil'],
      ['Carter, Emily R., MD', 'Carter'],
    ]) {
      const { s, masked: sent, shown } = masked(name!, names(name!));
      const last = shown(name!).includes(',') ? shown(name!).split(',')[0]! : shown(name!).split(' ').at(-1)!;
      expect(restore(`Dear Mx. ${last}`, s).text).toBe(`Dear Mx. ${title}`);
      expect(restore(sent, s).text).toBe(name);
    }
  });

  it('keeps the way a phone number is written', () => {
    for (const [value, form] of [
      ['(212) 555-0147', /^\(\d{3}\) 555-01\d\d$/],
      ['+1 212.555.0147', /^\+1 \d{3}\.555\.01\d\d$/],
      ['2125550147', /^\d{3}55501\d\d$/],
      ['07911 123456', /^07700 900\d{3}$/],
      ['+44 7911 123456', /^\+44 7700 900\d{3}$/],
      ['+44-7911-123456', /^\+44-7700 900\d{3}$/],
      ['(0161) 496 0000', /^020 7946 0\d{3}$/],
      ['+44 (0)20 7123 4567', /^\+44 \(0\)20 7946 0\d{3}$/],
      ['02071234567', /^02079460\d{3}$/],
      ['010-1234-5678', /^010-0000-\d{4}$/],
      ['+82 10-1234-5678', /^\+82 10-0000-\d{4}$/],
    ] as const) {
      const { s, masked: sent } = masked(`Call ${value} now`, { [value]: 'PHONE' });
      expect(sent.slice(5, -4), value).toMatch(form);
      expect(restore(sent, s).text).toBe(`Call ${value} now`);
    }
  });

  it('finds a phone number however it is written', () => {
    const { s, shown } = masked(text, values);
    const [area, , last] = shown('212-555-0147').split('-');
    for (const form of [`(${area}) 555-${last}`, `${area}555${last}`, `+1 ${area}-555-${last}`, `1.${area}.555.${last}`, String.raw`\(${area}\) 555\-${last}`]) {
      expect(restore(`Call ${form}.`, s).text, form).toBe('Call 212-555-0147.');
    }
    for (const other of [`${area}-555-${last}5`, `${area}-556-${last}`, `9${area}-555-${last}`]) expect(restore(other, s).restored, other).toBe(0);
  });

  it('takes a shortened name for no one else', () => {
    const { s, shown } = masked('Emily Carter, Noah Carter and Jane Lopez', names('Emily Carter', 'Noah Carter', 'Jane Lopez'));
    for (const name of ['Emily Carter', 'Noah Carter', 'Jane Lopez']) {
      const [first, last] = shown(name).split(' ') as [string, string];
      const [initial, real] = [`${name[0]}.`, name.split(' ')[1]];
      expect(restore(`${first[0]}. ${last} agreed (${last}, ${first[0]}.)`, s).text).toBe(`${initial} ${real} agreed (${real}, ${initial})`);
    }
    // A list of a last name and of a person with an initial
    const [carter, [lopezFirst, lopez]] = [shown('Emily Carter').split(' ')[1], shown('Jane Lopez').split(' ') as [string, string]];
    expect(restore(`${carter}, ${lopezFirst[0]}. ${lopez}`, s).text).toBe('Carter, J. Lopez');
  });

  it('gives a placeholder to a name with an initial that could be two people', () => {
    const s = MaskSession.fromMapping({ ...koInEnglish, ...standInsInBoth }, {
      format: 'hahoe-mapping',
      version: 1,
      entries: [
        { type: 'NAME', n: 1, original: 'E. Carter', shown: 'A. Whitlock' },
        { type: 'NAME', n: 2, original: 'Noah Carter', shown: 'Auden Whitlock' },
      ],
    });
    expect(restore('A. Whitlock and Auden Whitlock', s)).toMatchObject({ text: 'A. Whitlock and Noah Carter', unknown: ['A. Whitlock'] });
    expect(restore('Whitlock,A.', s)).toMatchObject({ text: 'Whitlock,A.', unknown: ['Whitlock,A.'] });
  });

  it('writes a phone number as in the text at hand, not as in one before it', () => {
    const { s } = masked('홍길동 과장', { 홍길동: 'NAME' });
    s.standIns = true;
    expect(s.tagFor('07911123456', 'PHONE')).toMatch(/^07700900\d{3}$/);
  });

  it('gives a placeholder where there is no made-up value to give', () => {
    const { s, masked: sent } = masked('Σωκράτης, X1, +61 491 570 006, 911', { Σωκράτης: 'NAME', X1: 'NAME', '+61 491 570 006': 'PHONE', '911': 'PHONE' });
    expect(sent).toBe('[NAME1], [NAME2], [PHONE1], [PHONE2]');
    expect(restore(sent, s).text).toBe('Σωκράτης, X1, +61 491 570 006, 911');
  });

  it('gives each language its own', () => {
    const source = '홍길동 과장이 Emily Carter에게 010-1234-5678로 전화했다.';
    const { s, masked: sent } = masked(source, { 홍길동: 'NAME', 'Emily Carter': 'NAME', '010-1234-5678': 'PHONE' });
    expect(sent).toMatch(/^[가-힣]{3} 과장이 \p{Lu}\p{L}+ \p{Lu}\p{L}+에게 010-0000-\d{4}로 전화했다\.$/u);
    expect(restore(sent, s).text).toBe(source);
  });

  it('never picks a name or a number that is in the text', () => {
    const plain = masked(text, values);
    const [first, last] = plain.shown('Emily Carter').split(' ') as [string, string];
    const source = `${text} Written by ${first} and Mr. ${last}, ${plain.shown('212-555-0147')}`;
    const { s, masked: sent, shown } = masked(source, values);
    expect(shown('Emily Carter')).not.toMatch(new RegExp(`${first}|${last}`));
    expect(shown('212-555-0147')).not.toBe(plain.shown('212-555-0147'));
    expect(restore(sent, s).text).toBe(source);
  });

  it('keeps many people apart, and says so when a shortened name could be two of them', () => {
    const word = (i: number) => String.fromCharCode(97 + (i % 26), 97 + (Math.floor(i / 26) % 26), 97 + Math.floor(i / 676));
    const people = Array.from({ length: 900 }, (_, i) => `Q${word(i)} Z${word(i)}`);
    const source = people.join('\n');
    const { s, masked: sent } = masked(source, names(...people));
    const written = sent.split('\n');
    expect(new Set(written).size).toBe(900);
    expect(written.filter((w) => w.startsWith('[')).length).toBe(0);
    expect(restore(sent, s).text).toBe(source);
    const last = written[0]!.split(' ')[1]!;
    expect(restore(`Dear Ms. ${last}`, s)).toEqual({ text: `Dear Ms. ${last}`, restored: 0, unknown: [last] });
  });
});
