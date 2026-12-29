import type { Span } from '@hahoe/core';
import { describe, expect, it } from 'vitest';
import { createEnRuleDetector, refineEnglishSpans, validators } from '../src/index';
import { standInsFor } from '../src/stand-ins';

/**
 * A log, a table or a broken file can hold one character thousands of times. A pattern that starts again at each of
 * them needs minutes for it, and nothing is masked meanwhile. Each of these takes a few hundredths of a second.
 */
const N = 20_000;
const row = (text: string, n = N) => text.repeat(n);

function seconds(work: () => unknown): number {
  const start = performance.now();
  work();
  return (performance.now() - start) / 1000;
}

describe('a long row of one character does not hold up', () => {
  const { detect } = createEnRuleDetector();

  it.each([
    ['spaces in a tag', `<name>${row(' ')}x`],
    ['tags', row('<name>', N / 6)],
    ['semicolons in a contact', `BEGIN:VCARD\nFN:a${row(';')}x\nEND:VCARD`],
    ['marks in a password', `password: a${row('!')}x`],
    ['spaces after a key', `Name: Emily${row(' ')}Carter`],
    ['spaces in an address', `12 Maple${row(' ')}Street`],
    ['empty lines', `${row('\n')}a`],
    ['digits', row('1')],
    ['capitals', row('A ', N / 2)],
  ])('the rules: %s', (_, text) => {
    expect(seconds(() => detect(text))).toBeLessThan(2);
  });

  it.each([
    ['marks behind a site of a known name', `Emily Carter wrote https://www.emily-carter.dev/${row('!')}x`],
    ['ranks', `Emily Carter wrote ${row('senior ', N / 7)}`],
    ['fields of work', `Emily Carter wrote ${row('sales and ', N / 10)}`],
    ['digits', `Emily Carter wrote ${row('1')}`],
    ['numbers with commas', `Emily Carter wrote ${row('1,', N / 2)}`],
    ['spaces behind a time', `Emily Carter wrote\n0${row(' ')}!`],
  ])('what the finds tell of the rest: %s', (_, text) => {
    const name: Span = { start: 0, end: 'Emily Carter'.length, type: 'NAME', source: 'model', score: 0.9 };
    expect(seconds(() => refineEnglishSpans(text, [name]))).toBeLessThan(2);
  });

  it('the check of a password, and made-up names', () => {
    expect(seconds(() => validators.saidPassword!(`a${row('!')}x`))).toBeLessThan(2);
    const original = `Emily${row(' ')}Carter`;
    expect(seconds(() => standInsFor(original, [])('NAME', original, 1))).toBeLessThan(2);
  });
});

it('reads a value in a tag without the space around it', () => {
  const text = '<name>\n    Nomsa Dlamini\n  </name>\n<phone>  </phone>';
  const found = (createEnRuleDetector().detect(text) as Span[]).map((s) => `${s.type} ${text.slice(s.start, s.end)}`);
  expect(found).toContain('NAME Nomsa Dlamini');
});
