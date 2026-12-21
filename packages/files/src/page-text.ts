/** The text of pages, with where each character of it is, so a value in the text can be painted over on the page */

import type { MaskedSpan } from '@hahoe/core';
import type { Box, Glyph, TextLine } from './ocr';

export type PageBox = Box & { page: number };
/** Characters read together, left to right */
export type Row = Glyph[];

export type PageText = {
  text: string;
  /** For each UTF-16 unit of `text`: which row it is in, and its place there. Separators have none. */
  at: ({ row: number; glyph: number } | undefined)[];
  rows: { page: number; glyphs: Row }[];
};

/** Puts the lines found in a picture in reading order: rows from the top, each from the left */
export function rowsOf(lines: readonly TextLine[]): Row[] {
  const rows: { y0: number; y1: number; lines: TextLine[] }[] = [];
  for (const line of [...lines].sort((a, b) => a.box.y0 + a.box.y1 - b.box.y0 - b.box.y1)) {
    const { y0, y1 } = line.box;
    const row = rows.at(-1);
    const middle = (y0 + y1) / 2;
    if (row && middle > row.y0 && middle < row.y1 && Math.abs(middle - (row.y0 + row.y1) / 2) < (y1 - y0) / 2) row.lines.push(line);
    else rows.push({ y0, y1, lines: [line] });
  }
  return rows.map((row) => repaired(row.lines.sort((a, b) => a.box.x0 - b.box.x0).flatMap(spaced)));
}

/** An email address, or a number in groups, as small print is misread: with spaces inside, commas for dots, long dashes */
const EMAIL = /[\w%+-]+(?:(?: ?[.@_-] ?|,)[\w%+]+)+/g;
const NUMBER = /\d+(?: ?[-‐‑–—−] ?\d+)+/g;

/** Puts an email address or a number back as it is written, or the rules would not know it */
function repaired(row: Row): Row {
  // One character for each glyph, so places in the text are places in the row
  const text = row.map((g) => (g.text.length === 1 ? g.text : '\0')).join('');
  const changed = new Map<number, string>();
  const fix = (found: string, index: number, from: RegExp, to: string) => {
    for (let i = 0; i < found.length; i++) {
      if (found[i] === ' ') changed.set(index + i, '');
      else if (from.test(found[i]!)) changed.set(index + i, to);
    }
  };
  for (const { 0: found, index } of text.matchAll(EMAIL)) {
    // Two addresses with a comma between are left as they are
    if (found.split('@').length === 2) fix(found, index, /,/, '.');
  }
  for (const { 0: found, index } of text.matchAll(NUMBER)) if (found.length >= 8) fix(found, index, /[‐‑–—−]/, '-');
  return changed.size ? row.flatMap((g, i) => (changed.get(i) === '' ? [] : [{ ...g, text: changed.get(i) ?? g.text }])) : row;
}

/**
 * Whether a piece of PDF text is set with its characters apart, as in "0 1 0 - 1 2 3 4": PDF.js takes each
 * gap for a space, and no value would be found in it. Three single syllables are a name set wide.
 */
export const apart = (text: string) => /^(?:\S )+\S$/u.test(text) && [...text].length >= (/^[가-힣 ]+$/.test(text) ? 5 : 9);

/**
 * Where each character of a piece of text ends, over its whole width. A space is often only a gap, without
 * a width of its own: it gets what the others leave. What is over after that is room put between all of them.
 */
export function spread(letters: readonly string[], width: number, widthOf: (letter: string) => number | undefined): { ends: number[]; exact: boolean } {
  const widths = letters.map((letter) => widthOf(letter) ?? (letter === ' ' ? undefined : /[\u1100-\uffdc]/.test(letter) ? 0.9 : 0.55));
  const taken = widths.reduce<number>((sum, w) => sum + (w ?? 0), 0);
  const spaces = widths.filter((w) => w === undefined).length;
  const space = spaces ? Math.min(0.6, Math.max(0.2, (width - taken) / spaces)) : 0;
  const more = (width - taken - space * spaces) / (letters.length || 1);
  const ends = [0];
  for (const w of widths) ends.push(ends.at(-1)! + (w ?? space) + more);
  return { ends, exact: letters.every((letter) => letter === ' ' || widthOf(letter) !== undefined) };
}

/** A line, with a space (a tab if far) before it unless it starts the row */
function spaced(line: TextLine, i: number, row: TextLine[]): Glyph[] {
  const before = row[i - 1];
  if (!before) return line.glyphs;
  const far = line.box.x0 - before.box.x1 > 2 * (line.box.y1 - line.box.y0);
  return [{ text: far ? '\t' : ' ', x0: before.box.x1, x1: line.box.x0, y0: line.box.y0, y1: line.box.y1 }, ...line.glyphs];
}

/** Joins the rows of all pages into one text: a line for each row, and an empty line between pages */
export function joinRows(pages: readonly Row[][]): PageText {
  const out: PageText = { text: '', at: [], rows: [] };
  const add = (text: string, from?: { row: number; glyph: number }) => {
    out.text += text;
    for (let i = 0; i < text.length; i++) out.at.push(from);
  };
  pages.forEach((rows, page) => {
    if (out.text && rows.length) add('\n\n');
    rows.forEach((glyphs, r) => {
      if (r) add('\n');
      const row = out.rows.push({ page, glyphs }) - 1;
      glyphs.forEach((g, glyph) => add(g.text.replace(/[\x00-\x08\x0a-\x1f\x7f]/g, ' '), { row, glyph }));
    });
  });
  return out;
}

/**
 * Room beside a painted value, as a part of its height, where the place of a character is a close guess.
 * Where it is exact there is none, as it would reach into the particle written right after the value.
 */
const PAD = 0.06;

/** Where a value is on the pages: one box for each row it runs over */
export function boxesOf({ text, at, rows }: PageText, span: { start: number; end: number }): PageBox[] {
  const boxes = new Map<number, PageBox & { exact: boolean }>();
  // The spaces beside a value are painted too, as its first or last stroke may reach into them
  const blank = (i: number) => at[i] !== undefined && /\s/.test(text[i]!);
  const start = blank(span.start - 1) ? span.start - 1 : span.start;
  const end = blank(span.end) ? span.end + 1 : span.end;
  for (let i = start; i < end; i++) {
    const place = at[i];
    if (!place) continue;
    const { page, glyphs } = rows[place.row]!;
    const { exact = false } = glyphs[place.glyph]!;
    let g: Box = glyphs[place.glyph]!;
    if (i < span.start || i >= span.end) {
      // A wide gap, as between two columns, is not painted whole
      const some = Math.min((g.x1 - g.x0) * 0.7, (g.y1 - g.y0) * 0.4);
      g = i < span.start ? { ...g, x0: g.x1 - some } : { ...g, x1: g.x0 + some };
    }
    const box = boxes.get(place.row);
    if (!box) boxes.set(place.row, { page, x0: g.x0, y0: g.y0, x1: g.x1, y1: g.y1, exact });
    else {
      box.exact &&= exact;
      box.x0 = Math.min(box.x0, g.x0);
      box.y0 = Math.min(box.y0, g.y0);
      box.x1 = Math.max(box.x1, g.x1);
      box.y1 = Math.max(box.y1, g.y1);
    }
  }
  return [...boxes.values()].map((b) => {
    const pad = b.exact ? 0 : PAD * (b.y1 - b.y0);
    return { page: b.page, x0: b.x0 - pad, y0: b.y0, x1: b.x1 + pad, y1: b.y1 };
  });
}

const holds = (box: Box, g: Box) => {
  const x = (g.x0 + g.x1) / 2;
  const y = (g.y0 + g.y1) / 2;
  return x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1;
};

/**
 * The rows with the placeholders in place of the values, to go with the painted page as text. A value over
 * several rows leaves its placeholder in the first. Text under `extra`, painted by hand, is left out.
 */
export function maskedRows({ text, at, rows }: PageText, spans: readonly MaskedSpan[], extra: readonly PageBox[]): { page: number; box: Box; text: string }[] {
  const out = rows.map(() => '');
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  let s = 0;
  let tagged: MaskedSpan | undefined;
  for (let i = 0; i < text.length; i++) {
    while (sorted[s] && i >= sorted[s]!.end) s++;
    const place = at[i];
    if (!place) continue;
    const span = sorted[s];
    if (span && i >= span.start) {
      if (tagged !== span) out[place.row]! += span.tag;
      tagged = span;
      continue;
    }
    const row = rows[place.row]!;
    const glyph = row.glyphs[place.glyph]!;
    if (!extra.some((box) => box.page === row.page && holds(box, glyph))) out[place.row]! += text[i]!;
  }
  return rows.flatMap(({ page, glyphs }, r) => {
    if (!out[r]!.trim()) return [];
    const box = {
      x0: Math.min(...glyphs.map((g) => g.x0)),
      y0: Math.min(...glyphs.map((g) => g.y0)),
      x1: Math.max(...glyphs.map((g) => g.x1)),
      y1: Math.max(...glyphs.map((g) => g.y1)),
    };
    return [{ page, box, text: out[r]! }];
  });
}
