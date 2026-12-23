/**
 * Pictures and PDFs: reads their text, and makes a copy with the masked values painted over. It needs a
 * page with canvases, and is loaded only when such a file is opened: PDF.js alone is bigger than the page.
 *
 * A masked PDF is written new, each page as a picture: a box drawn over the text of the original would
 * leave the text under it. A page's text is taken from the PDF, and only text it does not account for
 * (scans, stamps, filled in fields) is read from the picture of the page.
 */

import type { MaskedSpan } from '@hahoe/core';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { TextItem } from 'pdfjs-dist/types/src/display/api';
import { MAX_FILE_BYTES, pagesType, UnreadableFile, type DocumentFile } from './documents';
import { maskedName, maskedValues, scrubber, type MaskedFile } from './masked-file';
import type { Box, Glyph, Pixels, TextLine } from './ocr';
import { apart, boxesOf, joinRows, maskedRows, rowsOf, spread, type PageBox, type PageText, type Row } from './page-text';
import { byProgram, xmpLines } from './pdf-hidden';
import { writePdf, type PicturePage } from './pdf-writer';

export type { Box } from './ocr';
export type { PageBox } from './page-text';

export type PagesTools = {
  /** Reads the text of a picture (ocr.ts), away from the page's own thread */
  read(image: Pixels, known: Box[], progress: (done: number, total: number) => void): Promise<TextLine[]>;
  /** PDF.js's own worker */
  pdfWorker(): Promise<Worker>;
  /** Where the files PDF.js loads as it needs them are: cmaps/, standard_fonts/, wasm/ */
  pdfFiles: string;
  /** PDFs with more pages are refused */
  maxPages?: number;
  progress?: (at: { page: number; pages: number; done: number; total: number }) => void;
};

export type Pages = {
  kind: 'image' | 'pdf';
  text: string;
  /**
   * What a PDF holds without showing it on a page: comments, link addresses, its author, titles in its outline
   * that no page has. A masked copy has none of it.
   */
  hidden: string;
  /** Whether a PDF has other files inside, which are not read. A masked copy has none. */
  attached: boolean;
  count: number;
  /** A page with the values painted over, at the size it is saved at. `extra`: places painted by hand. */
  paint(page: number, spans: readonly MaskedSpan[], extra?: readonly PageBox[]): Promise<HTMLCanvasElement>;
  /** `name`: what the file is called, with what was found in the name masked already */
  save(name: string, spans: readonly MaskedSpan[], extra?: readonly PageBox[], progress?: (page: number) => void): Promise<MaskedFile>;
  close(): void;
};

/** Pixels of the biggest canvas Safari on iPhone takes */
const MAX_PIXELS = 16_000_000;
const MAX_PAGES = 200;
/** Pixels for each point of a PDF page: 144 to the inch, enough for small print */
const PDF_SCALE = 2;

function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!context) throw new Error('No canvas to draw on');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, context };
}

export async function openPages(file: DocumentFile, tools: PagesTools): Promise<Pages> {
  if (file.bytes.length > MAX_FILE_BYTES) throw new UnreadableFile('too-big');
  const type = pagesType(file.bytes);
  if (!type) throw new UnreadableFile('unknown');
  return type === 'pdf' ? openPdf(file, tools) : openPicture(file, type, tools);
}

/** What the painted file is called, with any masked value in its name masked too */
const nameFor = (name: string, text: string, spans: readonly MaskedSpan[], extension: string) =>
  maskedName(name, scrubber(maskedValues(text, spans))).replace(/(\.[^.]*)?$/, extension);

async function openPicture(file: DocumentFile, type: string, tools: PagesTools): Promise<Pages> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([file.bytes], { type }));
  } catch {
    throw new UnreadableFile('broken');
  }
  const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height)));
  const original = canvasOf(bitmap.width * scale, bitmap.height * scale);
  original.context.drawImage(bitmap, 0, 0, original.canvas.width, original.canvas.height);
  bitmap.close();
  const { width, height } = original.canvas;
  const lines = await tools.read(original.context.getImageData(0, 0, width, height), [], (done, total) =>
    tools.progress?.({ page: 0, pages: 1, done, total }),
  );
  const found = joinRows([rowsOf(lines)]);

  const paint: Pages['paint'] = async (_page, spans, extra = []) => {
    const copy = canvasOf(width, height);
    copy.context.drawImage(original.canvas, 0, 0);
    paintOver(copy.context, 0, found, spans, extra);
    return copy.canvas;
  };
  return {
    kind: 'image',
    text: found.text,
    hidden: '',
    attached: false,
    count: 1,
    paint,
    async save(name, spans, extra = []) {
      // A photo stays a JPEG. Either way it is drawn new, so where and when it was taken is gone.
      const jpeg = type === 'image/jpeg';
      const bytes = await encoded(await paint(0, spans, extra), jpeg ? 'image/jpeg' : 'image/png');
      return { name: nameFor(name, found.text, spans, jpeg ? '.jpg' : '.png'), type: jpeg ? 'image/jpeg' : 'image/png', bytes, images: 0, objects: 0 };
    },
    close: () => {
      original.canvas.width = 0;
    },
  };
}

async function encoded(canvas: HTMLCanvasElement, type: string): Promise<Uint8Array<ArrayBuffer>> {
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.88));
  if (!blob || blob.type !== type) throw new Error('The picture could not be saved');
  return new Uint8Array(await blob.arrayBuffer());
}

/** How far an edge moves to find a gap, as a part of the height, and how much lighter or darker ink is than what is around it */
const REACH = 0.5;
const INK = 48;

/** The box with its ends moved out to the next gap between characters, so no stroke of the value shows beside it */
function toGaps(context: CanvasRenderingContext2D, box: PageBox): PageBox {
  const height = box.y1 - box.y0;
  const reach = Math.ceil(height * REACH);
  const top = Math.max(0, Math.floor(box.y0));
  const rows = Math.max(1, Math.min(context.canvas.height, Math.ceil(box.y1)) - top);
  /** How far from `from` the first column without ink is, going by `step` */
  const gap = (from: number, step: 1 | -1) => {
    const left = step > 0 ? from : from - reach;
    const { data } = context.getImageData(left, top, reach + 1, rows);
    for (let i = 0; i <= reach; i++) {
      const x = step > 0 ? i : reach - i;
      let [low, high] = [255, 0];
      for (let y = 0; y < rows; y++) {
        const at = (y * (reach + 1) + x) * 4;
        const light = (data[at]! + data[at + 1]! * 2 + data[at + 2]!) / 4;
        low = Math.min(low, light);
        high = Math.max(high, light);
      }
      if (high - low < INK) return i;
    }
    return reach;
  };
  const left = Math.floor(box.x0);
  const right = Math.ceil(box.x1);
  return { ...box, x0: left - gap(left, -1), x1: right + gap(right, 1) };
}

const COVER = '#e1e6fa';
const LABEL = '#2a3158';

/** Fills the place of each value and writes its placeholder there. Nothing of what was under it is left. */
function paintOver(context: CanvasRenderingContext2D, page: number, found: PageText, spans: readonly MaskedSpan[], extra: readonly PageBox[]) {
  const fill = (b: Box) => {
    const [x, y] = [Math.floor(b.x0), Math.floor(b.y0)];
    context.fillRect(x, y, Math.ceil(b.x1) - x, Math.ceil(b.y1) - y);
  };
  // Looked at before anything is painted
  const places = spans.map((span) => ({
    tag: span.tag,
    boxes: boxesOf(found, span)
      .filter((b) => b.page === page)
      .map((b) => toGaps(context, b)),
  }));
  context.fillStyle = COVER;
  for (const { boxes } of places) boxes.forEach(fill);
  for (const box of extra) if (box.page === page) fill(box);
  context.fillStyle = LABEL;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const { tag, boxes } of places) {
    // A value over two lines gets its placeholder once, in the longer one
    const box = boxes.reduce<PageBox | undefined>((a, b) => (a && a.x1 - a.x0 >= b.x1 - b.x0 ? a : b), undefined);
    if (!box) continue;
    const room = (box.x1 - box.x0) * 0.94;
    let size = (box.y1 - box.y0) * 0.68;
    context.font = `600 ${size}px 'Pretendard Variable', sans-serif`;
    size *= Math.min(1, Math.max(0.6, room / context.measureText(tag).width));
    context.font = `600 ${size}px 'Pretendard Variable', sans-serif`;
    context.fillText(tag, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, room);
  }
}

async function openPdf(file: DocumentFile, tools: PagesTools): Promise<Pages> {
  const worker = await tools.pdfWorker();
  const port = pdfjs.PDFWorker.create({ port: worker });
  let pdf: PDFDocumentProxy | undefined;
  const close = () => {
    void pdf?.loadingTask.destroy();
    port.destroy();
    worker.terminate();
  };
  try {
    pdf = await pdfjs.getDocument({
      // PDF.js takes the bytes over
      data: file.bytes.slice(),
      worker: port,
      cMapUrl: `${tools.pdfFiles}cmaps/`,
      standardFontDataUrl: `${tools.pdfFiles}standard_fonts/`,
      wasmUrl: `${tools.pdfFiles}wasm/`,
      enableXfa: false,
    }).promise.catch(() => {
      // Broken, or it asks for a password
      throw new UnreadableFile('broken');
    });
    if (pdf.numPages > (tools.maxPages ?? MAX_PAGES)) throw new UnreadableFile('too-big');
    const pages: Row[][] = [];
    const { info, metadata } = (await pdf.getMetadata()) as { info: Record<string, unknown>; metadata: { getRaw(): string } | null };
    const hidden = [`제목: ${info.Title ?? ''}`, `작성자: ${info.Author ?? ''}`, `주제: ${info.Subject ?? ''}`, `키워드: ${info.Keywords ?? ''}`].filter((line) => !line.endsWith(': '));
    // Properties with a name of the user's own
    for (const [name, value] of (info.Custom as Map<string, unknown> | undefined) ?? []) if (typeof value === 'string' && !byProgram(name, value)) hidden.push(value);
    hidden.push(...xmpLines(metadata?.getRaw() ?? ''));
    /** Left out where a page shows it too, so it is not counted twice */
    const elsewhere = titlesIn(await pdf.getOutline());
    const attached = !!(await pdf.getAttachments());
    for (let i = 0; i < pdf.numPages; i++) {
      const page = await pdf.getPage(i + 1);
      pages.push(await readPage(page, (done, total) => tools.progress?.({ page: i, pages: pdf!.numPages, done, total }), tools));
      for (const note of (await page.getAnnotations()) as { titleObj?: { str?: string }; contentsObj?: { str?: string }; unsafeUrl?: string; fieldValue?: unknown }[]) {
        hidden.push(note.titleObj?.str ?? '', note.contentsObj?.str ?? '', addressOf(note.unsafeUrl));
        elsewhere.push(...[note.fieldValue].flat().filter((v) => typeof v === 'string'));
      }
      page.cleanup();
    }
    const found = joinRows(pages);
    const shown = found.text.replace(/\s/g, '');
    hidden.push(...elsewhere.filter((line) => !shown.includes(line.replace(/\s/g, ''))));
    const open = pdf;
    const paint: Pages['paint'] = async (index, spans, extra = []) => {
      const page = await open.getPage(index + 1);
      const { canvas, context } = await draw(page);
      page.cleanup();
      paintOver(context, index, found, spans, extra);
      return canvas;
    };
    return {
      kind: 'pdf',
      text: found.text,
      hidden: [...new Set(hidden.filter(Boolean))].join('\n'),
      attached,
      count: open.numPages,
      paint,
      async save(name, spans, extra = [], progress) {
        const rows = maskedRows(found, spans, extra);
        const out: PicturePage[] = [];
        for (let i = 0; i < open.numPages; i++) {
          progress?.(i);
          const paper = (await open.getPage(i + 1)).getViewport({ scale: 1 });
          const canvas = await paint(i, spans, extra);
          out.push({
            jpeg: await encoded(canvas, 'image/jpeg'),
            width: canvas.width,
            height: canvas.height,
            paper: { width: paper.width, height: paper.height },
            text: rows.filter((r) => r.page === i),
          });
          canvas.width = 0;
        }
        return { name: nameFor(name, found.text, spans, '.pdf'), type: 'application/pdf', bytes: writePdf(out), images: 0, objects: 0 };
      },
      close,
    };
  } catch (err) {
    close();
    throw err;
  }
}

/** A link as text to look for values in: without mailto: or tel:, and with its %ED%99%8D as letters */
function addressOf(url: string | null | undefined): string {
  const address = url?.replace(/^(mailto|tel):/i, '') ?? '';
  try {
    return decodeURIComponent(address);
  } catch {
    return address;
  }
}

type Outline = { title: string; url: string | null; items: Outline }[];

function titlesIn(outline: Outline | null): string[] {
  return (outline ?? []).flatMap((o) => [o.title, addressOf(o.url), ...titlesIn(o.items)]);
}

function viewportOf(page: PDFPageProxy) {
  const { width, height } = page.getViewport({ scale: 1 });
  return page.getViewport({ scale: Math.min(PDF_SCALE, Math.sqrt(MAX_PIXELS / (width * height))) });
}

async function draw(page: PDFPageProxy) {
  const viewport = viewportOf(page);
  const drawn = canvasOf(viewport.width, viewport.height);
  await page.render({ canvas: drawn.canvas, canvasContext: drawn.context, viewport }).promise;
  return drawn;
}

async function readPage(page: PDFPageProxy, progress: (done: number, total: number) => void, tools: PagesTools): Promise<Row[]> {
  const { canvas, context } = await draw(page);
  const { items, styles } = await page.getTextContent();
  const widths = await widthsIn(page);
  const viewport = viewportOf(page);
  const rows: Row[] = [];
  let row: Row = [];
  const end = () => {
    if (row.some((g) => g.text.trim())) rows.push(row);
    row = [];
  };
  for (const item of items as TextItem[]) {
    if (item.str && readable(item.str)) {
      const style = styles[item.fontName];
      const glyphs = placed(item, viewport.transform as number[], style?.vertical ?? false, widths);
      const [before, after] = [row.at(-1), glyphs[0]];
      if (before && after && Math.abs((before.y0 + before.y1) / 2 - (after.y0 + after.y1) / 2) > (after.y1 - after.y0) / 2) end();
      row.push(...glyphs);
    }
    if (item.hasEOL) end();
  }
  end();
  const known = rows.flat().filter((g) => g.text.trim());
  const unread = await tools.read(context.getImageData(0, 0, canvas.width, canvas.height), known, progress);
  canvas.width = 0;
  return [...rows, ...rowsOf(unread)];
}

/** Whether the text of a PDF says what the page shows: some fonts come without their characters' meaning */
function readable(text: string): boolean {
  const odd = text.match(/[\p{Co}\p{Cn}�\x00-\x08\x0e-\x1f]/gu)?.length ?? 0;
  return odd * 4 < text.length;
}

/** How wide a character is in a font, for its size, or undefined if neither that font nor another on the page has it */
type WidthOf = (font: string, character: string) => number | undefined;

/**
 * The widths of the characters on a page. PDF.js gives them only with what it draws. It names one font for a
 * piece of text, which may be set in several: a font is often cut into parts, each with a few characters.
 */
async function widthsIn(page: PDFPageProxy): Promise<WidthOf> {
  const fonts = new Map<string, Map<string, number>>();
  const all = new Map<string, number>();
  const { fnArray, argsArray } = await page.getOperatorList();
  let font = new Map<string, number>();
  let unit = 0.001;
  fnArray.forEach((fn, i) => {
    const args = argsArray[i] as unknown[];
    if (fn === pdfjs.OPS.setFont) {
      const name = args[0] as string;
      font = fonts.get(name) ?? new Map<string, number>();
      fonts.set(name, font);
      // The page was drawn first, so its fonts are here
      const known = page.commonObjs.has(name) ? (page.commonObjs.get(name) as { fontMatrix?: number[] } | null) : null;
      unit = Math.abs(known?.fontMatrix?.[0] ?? 0.001);
    } else if (fn === pdfjs.OPS.showText) {
      // Numbers between the characters only move them
      for (const glyph of args[0] as (number | { unicode: string; width: number } | null)[]) {
        if (!glyph || typeof glyph !== 'object') continue;
        font.set(glyph.unicode, glyph.width * unit);
        all.set(glyph.unicode, glyph.width * unit);
      }
    }
  });
  return (name, character) => fonts.get(name)?.get(character) ?? all.get(character);
}

/** The characters of a piece of PDF text, spread over its width as wide as they are in its font */
function placed(item: TextItem, view: number[], vertical: boolean, widthOf: WidthOf): Glyph[] {
  const [a, b, c, d, e, f] = pdfjs.Util.transform(view, item.transform) as [number, number, number, number, number, number];
  const scale = Math.hypot(view[0]!, view[1]!);
  const size = Math.hypot(c, d) || Math.hypot(a, b);
  const along = Math.hypot(a, b) || 1;
  const [ux, uy] = [a / along, b / along];
  const [vx, vy] = size ? [c / size, d / size] : [0, -1];
  const box = (from: number, to: number, down: number, up: number): Box => {
    const xs = [from, to].flatMap((t) => [down, up].map((s) => e + ux * t * scale + vx * s * size));
    const ys = [from, to].flatMap((t) => [down, up].map((s) => f + uy * t * scale + vy * s * size));
    return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  };
  const letters = [...item.str];
  if (vertical) {
    // Set from top to bottom: each value takes the whole piece
    const whole = { x0: e - size / 2, x1: e + size / 2, y0: f, y1: f + item.height * scale };
    return letters.map((text) => ({ text, ...whole }));
  }
  const em = Math.hypot(item.transform[0], item.transform[1]) || 1;
  const { ends, exact } = spread(letters, item.width / em, (letter) => widthOf(item.fontName, letter));
  const glyphs = letters.map((text, i) => ({ text, exact, ...box(ends[i]! * em, ends[i + 1]! * em, -0.28, 0.95) }));
  return apart(item.str) ? glyphs.filter((g) => g.text !== ' ') : glyphs;
}
