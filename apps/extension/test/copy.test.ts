import { describe, expect, it } from 'vitest';
import { parseCopied, withLinksOf } from '../src/lib/copy';

describe('parseCopied', () => {
  it('reads what the clipboard watcher sends', () => {
    expect(parseCopied(JSON.stringify({ text: '[이름1]', html: '<b>[이름1]</b>' }))).toEqual({ text: '[이름1]', html: '<b>[이름1]</b>' });
    expect(parseCopied(JSON.stringify({ text: '[이름1]' }))).toEqual({ text: '[이름1]', html: undefined });
  });

  it.each([
    ['not a string', { text: '[이름1]' }],
    ['not JSON', '{text'],
    ['null', 'null'],
    ['no text', JSON.stringify({ html: '<b>x</b>' })],
    ['text that is not a string', JSON.stringify({ text: 1 })],
  ])('ignores what the page could send instead: %s', (_, detail) => {
    expect(parseCopied(detail)).toBeNull();
  });

  it('drops html that is not a string', () => {
    expect(parseCopied(JSON.stringify({ text: 'a', html: 1 }))).toEqual({ text: 'a', html: undefined });
  });
});

describe('withLinksOf', () => {
  const selected = { text: '이름1에게', html: '<span data-copy-unwrap="">이름1</span>에게' };

  it('takes the HTML of the selection when the page wrote the same text without its links', () => {
    expect(withLinksOf(selected, { text: '이름1에게\n', html: '이름1에게' })).toEqual({ text: '이름1에게\n', html: selected.html });
  });

  it('leaves another text, a copy with its links, and a copy without a selection', () => {
    for (const copied of [{ text: '다른 글', html: '다른 글' }, { text: '이름1에게', html: '<a href="[전화1]">이름1</a>에게' }]) {
      expect(withLinksOf(selected, copied)).toBe(copied);
      expect(withLinksOf(null, copied)).toBe(copied);
    }
  });
});
