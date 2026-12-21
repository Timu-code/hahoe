import { describe, expect, it } from 'vitest';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { TextLine } from '../src/ocr';
import { apart, boxesOf, joinRows, maskedRows, rowsOf, spread } from '../src/page-text';
import { writePdf } from '../src/pdf-writer';

/** A line of text 20 high whose characters are 10 wide each */
const line = (text: string, x: number, y: number): TextLine => ({
  box: { x0: x, y0: y, x1: x + text.length * 10, y1: y + 20 },
  glyphs: [...text].map((t, i) => ({ text: t, x0: x + i * 10, x1: x + (i + 1) * 10, y0: y, y1: y + 20 })),
});
const span = (text: string, value: string, tag: string) => {
  const start = text.indexOf(value);
  return { start, end: start + value.length, tag, type: 'NAME' as const, source: 'rule' as const, score: 1 };
};

describe('rowsOf', () => {
  it('orders lines by row, then from the left, with a space or a tab between', () => {
    const { text } = joinRows([rowsOf([line('셋째', 200, 101), line('첫째', 10, 10), line('둘째', 10, 100), line('붙음', 35, 12)])]);
    expect(text).toBe('첫째 붙음\n둘째\t셋째');
  });

  it('repairs what small print does to an email address or a number, and nothing else', () => {
    const read = (text: string) => joinRows([rowsOf([line(text, 0, 0)])]).text;
    expect(read('메일 minsu .kim. test@gmail .com 입니다')).toBe('메일 minsu.kim.test@gmail.com 입니다');
    expect(read('전화 010- 2345 -6789 번')).toBe('전화 010-2345-6789 번');
    expect(read('minsu,kim@gmail,com, 010–2345—6789')).toBe('minsu.kim@gmail.com, 010-2345-6789');
    expect(read('a@b.com,c@d.com')).toBe('a@b.com,c@d.com');
    expect(read('3 - 4 명. Kim Lee, 1–2쪽')).toBe('3 - 4 명. Kim Lee, 1–2쪽');
  });
});

describe('apart', () => {
  it('knows text set with its characters apart from words', () => {
    for (const text of ['0 1 0 - 1 2 3 4', '김 민 수', '연 락 처 는']) expect(apart(text)).toBe(true);
    for (const text of ['1 2 3', '나 는', '010 1234 5678', 'a b c d', '연락처 는']) expect(apart(text)).toBe(false);
  });
});

describe('spread', () => {
  const widthOf = (letter: string) => (letter === ' ' ? undefined : letter === 'i' ? 0.25 : 1);

  it('gives spaces what the characters leave', () => {
    expect(spread([...'가 i 나'], 3.25, widthOf)).toEqual({ ends: [0, 1, 1.5, 1.75, 2.25, 3.25], exact: true });
  });

  it('puts the rest between all characters, and says when a width is a guess', () => {
    expect(spread([...'가나i'], 3, widthOf).ends).toEqual([0, 1.25, 2.5, 3]);
    expect(spread(['가', 'x'], 1.5, (l) => (l === 'x' ? undefined : 1)).exact).toBe(false);
  });
});

describe('boxesOf', () => {
  it('covers the value and the spaces beside it, once for each row', () => {
    const page = joinRows([rowsOf([line('저는 김민수 입니다', 0, 0), line('서울', 0, 40)])]);
    const [box, ...rest] = boxesOf(page, span(page.text, '김민수', '[이름1]'));
    expect(rest).toHaveLength(0);
    // The value is from 30 to 60, with a space on each side
    expect(box!.x0).toBeLessThan(25);
    expect(box!.x0).toBeGreaterThan(18);
    expect(box!.x1).toBeGreaterThan(65);
    expect(box!.x1).toBeLessThan(72);
    expect(boxesOf(page, { start: page.text.indexOf('입니다'), end: page.text.length })).toHaveLength(2);
  });
});

describe('maskedRows', () => {
  const page = joinRows([rowsOf([line('저는 김민수', 0, 0), line('서울시', 0, 40), line('마포구 끝', 0, 80)]), rowsOf([line('둘째 쪽', 0, 0)])]);

  it('keeps no part of a value, also over several rows', () => {
    const address = { ...span(page.text, '서울시\n마포구', '[주소1]') };
    const rows = maskedRows(page, [address, span(page.text, '김민수', '[이름1]')], []);
    expect(rows.map((r) => [r.page, r.text])).toEqual([
      [0, '저는 [이름1]'],
      [0, '[주소1]'],
      [0, ' 끝'],
      [1, '둘째 쪽'],
    ]);
  });

  it('leaves out the text painted over by hand, on that page only', () => {
    const rows = maskedRows(page, [], [{ page: 1, x0: 0, y0: 0, x1: 20, y1: 20 }]);
    expect(rows.at(-1)!.text).toBe(' 쪽');
    expect(rows[0]!.text).toBe('저는 김민수');
  });
});

describe('writePdf', () => {
  it('writes pages whose unseen text another reader gets back, at its place', async () => {
    // The smallest JPEG header is enough: the text is read without drawing the picture
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const bytes = writePdf([
      { jpeg, width: 1200, height: 1600, paper: { width: 600, height: 800 }, text: [{ box: { x0: 100, y0: 200, x1: 500, y1: 240 }, text: '저는 [이름1]입니다 (a)\\' }] },
      { jpeg, width: 100, height: 100, paper: { width: 50, height: 50 }, text: [] },
    ]);
    const pdf = await pdfjs.getDocument({ data: bytes, verbosity: 0 }).promise;
    expect(pdf.numPages).toBe(2);
    const page = await pdf.getPage(1);
    expect(page.view).toEqual([0, 0, 600, 800]);
    const { items } = await page.getTextContent();
    const pieces = items as { str: string; transform: number[]; width: number }[];
    expect(pieces.map((p) => p.str).join('')).toBe('저는 [이름1]입니다 (a)\\');
    expect(pieces[0]!.transform[4]).toBeCloseTo(50);
    expect(pieces.at(-1)!.transform[4]! + pieces.at(-1)!.width).toBeCloseTo(250, 0);
    await pdf.loadingTask.destroy();
  });
});
