import { escapeRe, mask, MaskSession, type Span } from '@hahoe/core';
import { ko } from '@hahoe/ko';
import { describe, expect, it } from 'vitest';
import { build, madeParts, random, type Part } from '../../ko/test/made-texts';
import { textFromFile } from '../src/documents';
import { maskFile } from '../src/masked-file';
import { restoreFile } from '../src/restored-file';

const TYPES: Record<string, string> = { txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', tsv: 'text/tab-separated-values', html: 'text/html' };

/** As Windows programs save text: UTF-8 with or without a mark in front, or UTF-16 */
const ENCODERS: ((text: string) => Uint8Array<ArrayBuffer>)[] = [
  (text) => new TextEncoder().encode(text),
  (text) => new TextEncoder().encode(`\ufeff${text}`),
  (text) => new Uint8Array(Uint16Array.from({ length: text.length + 1 }, (_, i) => (i ? text.charCodeAt(i - 1) : 0xfeff)).buffer),
];
const decode = (bytes: Uint8Array) => new TextDecoder(bytes[0] === 0xff ? 'utf-16le' : 'utf-8').decode(bytes);

/** Masks the values in a text file as an upload does, and puts them back into the masked copy */
async function back(extension: string, bytes: Uint8Array<ArrayBuffer>, find: (text: string) => Span[], standIns = false) {
  const file = { name: `명단.${extension}`, type: TYPES[extension]!, bytes };
  const { text } = await textFromFile(file);
  const session = new MaskSession(ko);
  session.standIns = standIns;
  const r = mask(text, find(text), session);
  const restored = await restoreFile(await maskFile(file, text, r.spans), session);
  return { text: decode(restored.bytes), values: r.spans.length };
}

/**
 * A table as a spreadsheet saves it: a cell is in quotes where it has to be, with the quotes in it doubled. A row ends in
 * \r here, to tell it from a line break inside a cell.
 */
function table(next: () => number, delimiter: string): Part[] {
  const upTo = (n: number) => Math.floor(next() * n);
  const columns = 1 + upTo(4);
  const cell = (): Part[] => {
    const value = madeParts(next).find((p) => typeof p !== 'string') ?? '';
    const more = ['', ' 고객', ', 서울', '\n둘째 줄', ' "강조"', '\t', ' 1'][upTo(7)]!;
    const plain = (typeof value === 'string' ? value : value.value) + more;
    if (!plain.includes(delimiter) && !/["\n]/.test(plain)) return [value, more];
    const twice = (s: string) => s.replaceAll('"', '""');
    return ['"', typeof value === 'string' ? value : { ...value, value: twice(value.value) }, twice(more), '"'];
  };
  return Array.from({ length: 1 + upTo(5) }, () => [...Array.from({ length: columns }, (_, i) => [...(i ? [delimiter] : []), ...cell()]).flat(), '\r']).flat();
}

describe('round trip of a text file', () => {
  it.each(['txt', 'md', 'csv', 'tsv'])('gives every character back: .%s', async (extension) => {
    let values = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const next = random(seed);
      const standIns = next() < 0.4;
      const isTable = extension === 'csv' || extension === 'tsv';
      const parts = isTable ? table(next, extension === 'tsv' ? '\t' : ',') : [...madeParts(next), '\n'];
      const { text, spans } = build(parts.map((p) => (typeof p === 'string' ? p.replaceAll('\r\n', '\n') : { ...p, value: p.value.replaceAll('\r\n', '\n') })));
      // Windows ends every line in two characters, a spreadsheet only its rows
      const content = text.replaceAll(isTable ? '\r' : '\n', next() < 0.5 ? '\r\n' : '\n');
      const r = await back(extension, ENCODERS[Math.floor(next() * ENCODERS.length)]!(content), () => spans, standIns);
      expect(r.text, `seed ${seed}`).toBe(content);
      values += r.values;
    }
    // The files must hold something to mask, or this would say nothing
    expect(values).toBeGreaterThan(100);
  });

  // Each of these was found by a longer search
  it.each<[what: string, extension: string, content: string, value: string]>([
    ['a value that an HTML page already writes with &amp;', 'html', '<a href="https://example.com/?a=1&amp;b=2">링크</a>', 'https://example.com/?a=1&amp;b=2'],
    ['a value with quotes in it, which a CSV file writes twice', 'csv', '홍길동,"하회빌딩 ""별관"" 3층"\r\n', '하회빌딩 ""별관"" 3층'],
    ['a value in a CSV field that goes on after its closing quote', 'csv', '"홍길동" 고객,1\r\n', '홍길동'],
    ['a line break inside a cell, which a spreadsheet writes in its own way', 'csv', '홍길동,"첫 줄\n둘째 줄"\r\n', '홍길동'],
    ['a line break inside a value, in a file of Windows', 'txt', '주소: 하회로 1\r\n별관 3층\r\n', '하회로 1\n별관 3층'],
  ])('gives back %s', async (_, extension, content, value) => {
    const find = (text: string) => [...text.matchAll(new RegExp(escapeRe(value), 'gu'))].map((m): Span => ({ start: m.index, end: m.index + m[0].length, type: 'CUSTOM', source: 'user', score: 1 }));
    expect((await back(extension, new TextEncoder().encode(content), find)).text).toBe(content);
  });
});
