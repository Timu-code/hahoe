/**
 * Text out of a document file, read in the browser: Word (DOCX), Hangul (HWPX) and plain text. The file
 * never leaves the device. DOCX and HWPX are zip files of XML, so the browser's DecompressionStream and a
 * small XML reader are enough. Pictures and PDFs are read by pages.ts. HWP and old Word files are recognised,
 * so the page can say what to do.
 */

import { visit, walkXml, type Attribute, type Tag } from './xml';
import { join, readZip, unpack, ZipTooBig, type Budget, type ZipEntry } from './zip';

export type DocumentKind = 'docx' | 'hwpx' | 'text';
export type Unreadable = 'hwp' | 'pdf' | 'doc' | 'broken' | 'too-big' | 'unknown';

/** Why a file gave no text, for the page to explain */
export class UnreadableFile extends Error {
  constructor(readonly reason: Unreadable) {
    super(`Cannot read the file: ${reason}`);
    this.name = 'UnreadableFile';
  }
}

/** A bigger file is refused before it is read */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** What the XML of one document may unpack to, so a small zip cannot fill the memory */
export const MAX_XML_BYTES = 64 * 1024 * 1024;

const TEXT_TYPES = new Set(['txt', 'md', 'csv', 'tsv']);

export type DocumentFile = { name: string; type?: string; bytes: Uint8Array<ArrayBuffer> };

export const extensionOf = (name: string) => (name.includes('.') ? name.toLowerCase().split('.').pop()! : '');

/** Line ends as a text box keeps them, so the text read here is the text the page masks */
const normalizeLines = (s: string) => s.replace(/\r\n?/g, '\n');

export async function textFromFile(
  file: DocumentFile,
  limits = { xmlBytes: MAX_XML_BYTES },
): Promise<{ kind: DocumentKind; text: string }> {
  const kind = sniff(file);
  if (kind === 'zip') {
    const { kind, text } = await readZipDocument(file.bytes, limits);
    return { kind, text };
  }
  if (kind === 'text') return { kind: 'text', text: normalizeLines(decodeText(file.bytes)) };
  throw new UnreadableFile(kind);
}

export const isZip = (bytes: Uint8Array) => startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]);
export const isTextFile = (file: { name: string; type?: string }) =>
  TEXT_TYPES.has(extensionOf(file.name)) || !!file.type?.startsWith('text/');

/** What a file is, from its first bytes and its name: a zip, text, or why it cannot be read */
export function sniff(file: DocumentFile, isText = isTextFile): 'zip' | 'text' | Unreadable {
  const { bytes } = file;
  const extension = extensionOf(file.name);
  if (bytes.length > MAX_FILE_BYTES) return 'too-big';
  if (isZip(bytes)) return 'zip';
  // HWP 5.0 and DOC are both compound files, told apart only by the name
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    return extension === 'hwp' ? 'hwp' : extension === 'doc' ? 'doc' : 'unknown';
  }
  if (startsWith(bytes, PDF)) return 'pdf';
  if (startsWith(bytes, [...'HWP Document File'].map((c) => c.charCodeAt(0)))) return 'hwp';
  return isText(file) ? 'text' : 'unknown';
}

const PDF = [...'%PDF'].map((c) => c.charCodeAt(0));
const PICTURES: { type: string; bytes: (number | null)[] }[] = [
  { type: 'image/png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff] },
  { type: 'image/webp', bytes: [0x52, 0x49, 0x46, 0x46, null, null, null, null, 0x57, 0x45, 0x42, 0x50] },
  { type: 'image/bmp', bytes: [0x42, 0x4d] },
];

/** 'pdf' or the type of picture, from the first bytes, or undefined for any other file */
export function pagesType(bytes: Uint8Array): string | undefined {
  if (startsWith(bytes, PDF)) return 'pdf';
  return PICTURES.find((p) => p.bytes.every((b, i) => b === null || bytes[i] === b))?.type;
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return bytes.length >= signature.length && signature.every((b, i) => bytes[i] === b);
}

/**
 * Whether bytes that are not UTF-8 were written by a Windows of Western Europe or America, whose letters take one byte:
 * the ’ of O’Brien or the é of José stands alone between plain letters, while a Korean syllable takes two.
 */
function isWestern(bytes: Uint8Array): boolean {
  let high = 0;
  let alone = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i]! < 0x80) continue;
    high++;
    if (!(bytes[i - 1]! >= 0x80) && !(bytes[i + 1]! >= 0x80)) alone++;
  }
  return alone * 2 > high;
}

/** UTF-8 or UTF-16 with a byte order mark, else the older encoding of a Korean Windows (EUC-KR, CP949) or a Western one */
export function decodeText(bytes: Uint8Array<ArrayBuffer>): string {
  if (startsWith(bytes, [0xff, 0xfe])) return new TextDecoder('utf-16le').decode(bytes);
  if (startsWith(bytes, [0xfe, 0xff])) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder(isWestern(bytes) ? 'windows-1252' : 'euc-kr').decode(bytes);
  }
}

/** Where a piece of the text sits in the XML of a part */
export type Source = {
  part: string;
  start: number;
  end: number;
  /** An element that stands for a character, as a tab or a line break does, rather than text */
  element: boolean;
  /** The element the text is in (w:t, hp:t) */
  holder?: Tag;
};
/** A piece of the text, and where it came from. Paragraph and cell ends come from no one place. */
export type Piece = { text: string; from?: Source };

export type ZipDocument = {
  kind: 'docx' | 'hwpx';
  text: string;
  pieces: Piece[];
  /** Where each character of `text` is in the pieces joined, plus one entry for the end */
  map: Uint32Array;
  entries: Map<string, ZipEntry>;
  /** The XML of each part the text was read from */
  parts: Map<string, string>;
};

/** The text of a DOCX or HWPX, and where each piece of it came from */
export async function readZipDocument(bytes: Uint8Array<ArrayBuffer>, limits = { xmlBytes: MAX_XML_BYTES }): Promise<ZipDocument> {
  try {
    return await zipDocument(bytes, { left: limits.xmlBytes });
  } catch (err) {
    if (err instanceof UnreadableFile) throw err;
    throw new UnreadableFile(err instanceof ZipTooBig ? 'too-big' : 'broken');
  }
}

/** Parts in their number order, as header1.xml, header2.xml, header10.xml */
function numbered(names: Iterable<string>, pattern: RegExp): string[] {
  return [...names]
    .map((name) => ({ name, n: pattern.exec(name)?.[1] }))
    .filter((p) => p.n !== undefined)
    .sort((a, b) => Number(a.n) - Number(b.n))
    .map((p) => p.name);
}

/** A relationship target as a part name, from the folder of the part it belongs to */
export function resolveTarget(folder: string, target: string): string {
  let path = target;
  try {
    path = decodeURIComponent(target);
  } catch {
    // left as written
  }
  const out: string[] = [];
  for (const step of (path.startsWith('/') ? path.slice(1) : folder + path).split('/')) {
    if (step === '..') out.pop();
    else if (step !== '.' && step !== '') out.push(step);
  }
  return out.join('/');
}

/** The relationships file of a part: word/_rels/document.xml.rels for word/document.xml */
export const relsOf = (name: string) => name.replace(/([^/]*)$/, '_rels/$1.rels');

/** The parts that a relationships file names, with the last word of their type: header, footnotes, officeDocument */
function related(xml: string, folder: string): { type: string; part: string }[] {
  const out: { type: string; part: string }[] = [];
  visit(xml, {
    open(tag) {
      const of = (name: string) => tag.attributes.find((a) => a.local === name)?.value ?? '';
      if (tag.local === 'Relationship' && of('TargetMode') !== 'External') out.push({ type: of('Type').replace(/^.*\//, ''), part: resolveTarget(folder, of('Target')) });
    },
  });
  return out;
}

/**
 * The parts of a DOCX that hold its text, in the order a page shows them: header, body, notes, footer. Word names them
 * document.xml and header1.xml, but only the relationships say so, and other programs write document2.xml or header.xml.
 */
async function docxParts(entries: Map<string, ZipEntry>, xml: (name: string) => Promise<string>): Promise<string[] | null> {
  const named = new Map([...entries.keys()].map((name) => [name.toLowerCase(), name]));
  const relations = async (rels: string, folder: string) =>
    named.has(rels.toLowerCase()) ? related(await xml(named.get(rels.toLowerCase())!), folder).map((r) => ({ ...r, part: named.get(r.part.toLowerCase()) })) : [];
  const body = (await relations('_rels/.rels', '')).find((r) => r.type === 'officeDocument' && r.part && /\.xml$/i.test(r.part))?.part ?? named.get('word/document.xml');
  if (!body || !/^word\//i.test(body)) return null;
  const others = await relations(relsOf(body), body.replace(/[^/]*$/, ''));
  // A whole document of another format, put in for Word to read when it opens: nothing here could mask it
  if (others.some((r) => r.type === 'aFChunk')) throw new UnreadableFile('unknown');
  const of = (type: string, pattern: RegExp) => [...new Set([...numbered(entries.keys(), pattern), ...others.flatMap((r) => (r.type === type && r.part ? [r.part] : []))])];
  return [
    ...of('header', /^word\/header(\d+)\.xml$/),
    body,
    ...of('footnotes', /^word\/footnotes()\.xml$/),
    ...of('endnotes', /^word\/endnotes()\.xml$/),
    ...of('footer', /^word\/footer(\d+)\.xml$/),
  ];
}

async function zipDocument(bytes: Uint8Array<ArrayBuffer>, budget: Budget): Promise<ZipDocument> {
  const entries = readZip(bytes);
  const parts = new Map<string, string>();
  const xml = async (name: string) => decodeXml(await unpack(bytes, entries.get(name)!, budget));
  const doc = textBuilder();
  let kind: ZipDocument['kind'];
  const names = await docxParts(entries, xml);
  if (names) {
    kind = 'docx';
    for (const name of names) {
      const part = await xml(name);
      parts.set(name, part);
      docxText(name, part, doc);
      doc.endPart(2);
    }
  } else {
    const sections = numbered(entries.keys(), /^Contents\/section(\d+)\.xml$/i);
    if (!sections.length) throw new UnreadableFile('unknown');
    // An HWPX with a password keeps its sections encrypted, and its manifest says so
    if (entries.has('META-INF/manifest.xml') && (await xml('META-INF/manifest.xml')).includes('encryption-data')) {
      throw new UnreadableFile('broken');
    }
    kind = 'hwpx';
    // Master pages print their text on every page, as a Word header does
    for (const name of [...sections, ...numbered(entries.keys(), /^Contents\/masterpage(\d+)\.xml$/i)]) {
      const part = await xml(name);
      parts.set(name, part);
      hwpxText(name, part, doc);
      doc.endPart(1);
    }
  }
  // After the text, so what is masked in them shows. They have no place in the text: maskFile finds them by value
  const values = formValues(kind, parts.values(), doc.pieces.map((p) => p.text).join(''));
  if (values.length) {
    doc.endPart(2);
    // The model takes names on lines of their own for one name, unless each has a mark in front
    for (const line of ['양식 항목:', ...values.map((v) => FORM_MARK + v)]) {
      doc.push(line);
      doc.endParagraph();
    }
  }
  const { text, map } = tidy(doc.pieces.map((p) => p.text).join(''));
  return { kind, text, pieces: doc.pieces, map, entries, parts };
}

const UTF8_BOM = Uint8Array.of(0xef, 0xbb, 0xbf);
const hasBom = (bytes: Uint8Array) =>
  (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) ||
  (bytes[0] === 0xff && bytes[1] === 0xfe) ||
  (bytes[0] === 0xfe && bytes[1] === 0xff);

/**
 * Text written back in the encoding of `like`: UTF-16 if it was, else UTF-8. It keeps a byte order mark
 * `like` had, and gets one if `bom` asks.
 */
export function encodeLike(like: Uint8Array, text: string, bom = false): Uint8Array<ArrayBuffer> {
  const little = like[0] === 0xff && like[1] === 0xfe;
  if (little || (like[0] === 0xfe && like[1] === 0xff)) {
    const out = new Uint8Array(2 + text.length * 2);
    const view = new DataView(out.buffer);
    view.setUint16(0, 0xfeff, little);
    for (let i = 0; i < text.length; i++) view.setUint16(2 + i * 2, text.charCodeAt(i), little);
    return out;
  }
  const body = new TextEncoder().encode(text);
  return bom || hasBom(like) ? join([UTF8_BOM, body]) : body;
}

export function decodeXml(bytes: Uint8Array<ArrayBuffer>): string {
  const encoding = startsWith(bytes, [0xff, 0xfe]) ? 'utf-16le' : startsWith(bytes, [0xfe, 0xff]) ? 'utf-16be' : 'utf-8';
  const xml = new TextDecoder(encoding).decode(bytes);
  // An encrypted or damaged part is not XML
  if (!xml.trimStart().startsWith('<')) throw new UnreadableFile('broken');
  return xml;
}

/**
 * Drops spaces and tabs at the ends of lines (empty table cells leave them), runs of blank lines, and
 * blank lines at the start and end. Only drops, so each character left can be traced back.
 */
export function tidy(raw: string): { text: string; map: Uint32Array } {
  const keep = new Uint8Array(raw.length).fill(1);
  const lineEnd = (c: string) => c === '\n' || c === '\r' || c === ' ' || c === ' ';
  for (let i = raw.length - 1, atEnd = true; i >= 0; i--) {
    const c = raw[i]!;
    if (lineEnd(c)) atEnd = true;
    else if (atEnd && (c === ' ' || c === '\t')) keep[i] = 0;
    else atEnd = false;
  }
  for (let i = 0, newlines = 0; i < raw.length; i++) {
    if (!keep[i]) continue;
    if (raw[i] !== '\n') newlines = 0;
    else if (++newlines > 2) keep[i] = 0;
  }
  for (let i = 0; i < raw.length && (!keep[i] || raw[i] === '\n'); i++) keep[i] = 0;
  for (let i = raw.length - 1; i >= 0 && (!keep[i] || /\s/.test(raw[i]!)); i--) keep[i] = 0;

  const map: number[] = [];
  let text = '';
  for (let i = 0; i < raw.length; ) {
    if (!keep[i]) {
      i++;
      continue;
    }
    const start = i;
    while (i < raw.length && keep[i]) map.push(i++);
    text += raw.slice(start, i);
  }
  map.push(raw.length);
  return { text, map: Uint32Array.from(map) };
}

/** Builds the text: a paragraph ends a line, and a table cell ends with a tab instead */
function textBuilder() {
  const pieces: Piece[] = [];
  /** A separator to change into another, never text from the file */
  const last = (text: string) => {
    const piece = pieces[pieces.length - 1];
    return piece && piece.text === text && !piece.from?.holder ? piece : undefined;
  };
  return {
    pieces,
    push: (text: string, from?: Source) => pieces.push({ text: normalizeLines(text), from }),
    endParagraph: () => pieces.push({ text: '\n' }),
    endCell: () => {
      const piece = last('\n');
      if (piece) piece.text = '\t';
    },
    endRow: () => {
      const piece = last('\t');
      if (piece) piece.text = '\n';
    },
    /** Ends a part with this many line ends, so the next part starts on a line of its own */
    endPart: (lines: number) => {
      let have = 0;
      for (let i = pieces.length - 1; i >= 0 && have < lines && /^\n+$/.test(pieces[i]!.text); i--) {
        have += pieces[i]!.text.length;
      }
      for (; have < lines; have++) pieces.push({ text: '\n' });
    },
  };
}

type Builder = ReturnType<typeof textBuilder>;

/** How a format keeps its text */
type Format = {
  /** Elements whose content is not part of the text */
  skips(tag: Tag, parent: Tag | undefined): boolean;
  /** Elements of the format's text namespace, where paragraphs, cells and rows end */
  owns(tag: Tag): boolean;
  /** The element that holds text */
  holds(tag: Tag, parent: Tag | undefined): boolean;
  /** The character an element stands for, as a tab or a line break */
  character(tag: Tag, parent: Tag | undefined, holder: Tag | undefined): string | undefined;
};

/** Reads one part into the text, noting where each piece came from */
function readPart(part: string, xml: string, doc: Builder, format: Format) {
  let holder: Tag | undefined;
  let skip = 0;
  let element: { tag: Tag; from: Source } | undefined;
  walkXml(xml, {
    open(tag, parent) {
      if (skip) return void skip++;
      if (format.skips(tag, parent)) return void (skip = 1);
      if (!format.owns(tag)) return;
      if (format.holds(tag, parent)) return void (holder = tag);
      const character = format.character(tag, parent, holder);
      if (character === undefined) return;
      const from: Source = { part, start: tag.start, end: tag.end, element: true };
      doc.push(character, from);
      element = { tag, from };
    },
    close(tag, _inner, end) {
      if (skip) return void skip--;
      if (element?.tag === tag) {
        element.from.end = end;
        element = undefined;
      }
      if (!format.owns(tag)) return;
      if (tag === holder) holder = undefined;
      else if (tag.local === 'p') doc.endParagraph();
      else if (tag.local === 'tc') doc.endCell();
      else if (tag.local === 'tr') doc.endRow();
    },
    text(value, start, end) {
      if (holder && !skip) doc.push(value, { part, start, end, element: false, holder });
    },
  });
}

export const WORD = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
]);
export const COMPATIBILITY = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
const WORD_CHARACTERS = new Map([
  ['tab', '\t'],
  ['br', '\n'],
  ['cr', '\n'],
  ['noBreakHyphen', '-'],
]);
const inRun = (parent: Tag | undefined) => parent !== undefined && WORD.has(parent.uri) && parent.local === 'r';

/**
 * A Word part. Text sits in w:t inside runs; tabs and breaks inside a run are characters too. Deleted
 * and moved-away text and field codes are left out (deleted text is w:delText, field codes w:instrText),
 * and so is the fallback copy of a text box that newer Word also writes.
 */
const DOCX: Format = {
  skips: (tag) =>
    (tag.uri === COMPATIBILITY && tag.local === 'Fallback') ||
    (WORD.has(tag.uri) && (tag.local === 'del' || tag.local === 'moveFrom')),
  owns: (tag) => WORD.has(tag.uri),
  holds: (tag, parent) => tag.local === 't' && inRun(parent),
  character: (tag, parent) => (inRun(parent) ? WORD_CHARACTERS.get(tag.local) : undefined),
};
const docxText = (part: string, xml: string, doc: Builder) => readPart(part, xml, doc, DOCX);

const WORD_FORM = new Set(['alias', 'tag', 'dropDownList', 'comboBox', 'listItem', 'listEntry', 'default', 'helpText', 'statusText']);
const WORD_FORM_VALUES = new Set(['val', 'displayText', 'value', 'lastValue']);
const HANGUL_FORM = new Set(['fieldBegin', 'btn', 'radioBtn', 'checkBtn', 'comboBox', 'listBox', 'listItem', 'edit']);
const HANGUL_FORM_VALUES = new Set(['name', 'caption', 'displayText', 'value', 'selectedValue']);

/** Whether an attribute holds a title, a choice, a default value or a help text of a form */
export function isFormValue(kind: ZipDocument['kind'], a: Attribute, tag: Tag, parent: Tag | undefined): boolean {
  if (kind === 'hwpx') return HANGUL_FORM.has(tag.local) && HANGUL_FORM_VALUES.has(a.local);
  return WORD.has(tag.uri) && WORD_FORM_VALUES.has(a.local) && (WORD_FORM.has(tag.local) || (tag.local === 'name' && parent?.local === 'ffData'));
}

/** In front of each form value read */
export const FORM_MARK = '• ';

/** Short numbers, which would only fill the text */
const NO_FORM_TEXT = /^(?:\d{1,5}|.?)$/;
/** Names programs give: goog_rdk_12, ComboBox1. A choice written so is a user name, as hong1234. */
const PROGRAM_GIVEN = /^[a-z_]+\d{1,4}$/i;

/** What the forms of a document hold and `text` does not show, each once: the choices nobody picked, titles, help texts */
function formValues(kind: ZipDocument['kind'], parts: Iterable<string>, text: string): string[] {
  const found = new Set<string>();
  const add = (value: string) => {
    if (!NO_FORM_TEXT.test(value.trim())) found.add(value.trim());
  };
  for (const xml of parts) {
    if (!/[<:](?:sdtPr|ffData|fieldBegin|btn|radioBtn|checkBtn|comboBox|listBox|edit)[\s>]/.test(xml)) continue;
    visit(xml, {
      open(tag, around) {
        for (const a of tag.attributes) {
          if (!isFormValue(kind, a, tag, around.at(-1))) continue;
          const names = a.local === 'name' || tag.local === 'name' || tag.local === 'tag';
          if (!names || !PROGRAM_GIVEN.test(a.value)) add(a.value);
        }
      },
      text(value, _start, _end, around) {
        const holder = around.at(-1);
        // The hint of a field to fill in, and what is written in a box of a form
        const hint = holder?.local === 'stringParam' && holder.attributes.some((a) => a.local === 'name' && /^(?:Direction|HelpState)$/.test(a.value));
        if (kind === 'hwpx' && (hint || (holder?.local === 'text' && around.at(-2)?.local === 'edit'))) add(value);
      },
    });
  }
  if (!found.size) return [];
  const shown = new Set([/\n/, /\s+/, /[^\p{L}\p{N}]+/u].flatMap((between) => text.split(between)));
  return [...found].filter((value) => !shown.has(value));
}

const HWPX_CHARACTERS = new Map([
  ['tab', '\t'],
  ['lineBreak', '\n'],
  ['nbSpace', ' '],
  ['fwSpace', ' '],
  ['hyphen', '-'],
]);

/**
 * An HWPX section. Text sits in hp:t, which also holds tabs, line breaks and special spaces as elements.
 * Where hp:switch offers a case and a default, only the case is read.
 */
const HWPX: Format = {
  skips: (tag, parent) => tag.local === 'default' && parent?.local === 'switch',
  owns: (tag) => tag.uri.endsWith('/paragraph'),
  holds: (tag) => tag.local === 't',
  character: (tag, parent, holder) => (parent !== undefined && parent === holder ? HWPX_CHARACTERS.get(tag.local) : undefined),
};
const hwpxText = (part: string, xml: string, doc: Builder) => readPart(part, xml, doc, HWPX);
