import { describe, expect, it } from 'vitest';
import { parseCopied } from '../src/lib/copy';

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
