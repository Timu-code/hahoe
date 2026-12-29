/**
 * A masked copy of a DOCX, HWPX or text file, made in the browser. The text the page read from the file
 * gets the placeholders of the masked text in place, so the layout stays. The places a file keeps text
 * out of sight are emptied or dropped: document properties, comments, tracked changes, page previews,
 * alt text, the names of pictures, and any copy of a masked value in field codes or links. Images and
 * embedded objects stay as they are, and are counted so the page can say so.
 */

import { escapeRe, type MaskedSpan } from '@hahoe/core';
import { FILES } from '@hahoe/texts';
import {
  COMPATIBILITY,
  decodeText,
  decodeXml,
  encodeLike,
  extensionOf,
  FORM_MARK,
  isFormValue,
  isTextFile,
  isZip,
  MAX_XML_BYTES,
  readZipDocument,
  relsOf,
  resolveTarget,
  UnreadableFile,
  WORD,
  type DocumentFile,
  type Piece,
  type ZipDocument,
} from './documents';
import { applyEdits, escapeXml, visit, type Attribute, type Edit, type Tag } from './xml';
import { rewriteZip, unpack, ZipTooBig, type ZipEntry } from './zip';

export type MaskedFile = {
  name: string;
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
  /** Pictures left in the file as they are */
  images: number;
  /** Embedded objects and diagrams left in the file as they are */
  objects: number;
};

/** The text is not the text of this file any more, so the file cannot be masked like it */
export class TextChanged extends Error {
  constructor() {
    super('The text is not the text of this file');
    this.name = 'TextChanged';
  }
}

export const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const HWPX_TYPE = 'application/hwp+zip';

/**
 * The file masked like `text`, which must be the text read from it. `spans` are the masked values with
 * their placeholders, as mask() returns them.
 */
export async function maskFile(file: DocumentFile, text: string, spans: readonly MaskedSpan[]): Promise<MaskedFile> {
  // A value that is not all in the text cannot be put in its place: no file is better than one that still holds it
  if (spans.some((s) => s.end > text.length)) throw new TextChanged();
  const values = maskedValues(text, spans);
  const name = maskedName(file.name, scrubber(values));
  if (!isZip(file.bytes)) {
    if (!isTextFile(file)) throw new UnreadableFile('unknown');
    return { name, ...maskText(file, text, spans), images: 0, objects: 0 };
  }
  const doc = await readZipDocument(file.bytes);
  if (doc.text !== text) throw new TextChanged();
  try {
    return { name, ...(await maskZip(file.bytes, doc, spans, values)) };
  } catch (err) {
    if (err instanceof UnreadableFile) throw err;
    throw new UnreadableFile(err instanceof ZipTooBig ? 'too-big' : 'broken');
  }
}

/** Each masked value with its placeholder, to find copies of it where the text was not read from */
export function maskedValues(text: string, spans: readonly MaskedSpan[]): Map<string, string> {
  const values = new Map<string, string>();
  for (const s of spans) {
    const value = text.slice(s.start, s.end);
    if (value.trim() && !values.has(value)) values.set(value, s.tag);
  }
  // Lines taken for one value, as two names of a list: a form may hold each in a place of its own
  for (const [value, tag] of [...values]) {
    if (!value.includes('\n')) continue;
    for (const line of value.split('\n')) {
      const one = line.replace(FORM_MARK, '').trim();
      if (one.length > 1 && !values.has(one)) values.set(one, tag);
    }
  }
  return values;
}


/** A short number is a value where it stands by itself: the 45 of 45 kg is not in 1450 */
const alone = (value: string, pattern: string) => (/^\d{1,3}$/.test(value) ? `(?<!\\d)${pattern}(?!\\d)` : pattern);

/**
 * Puts placeholders in place of the masked values, longest first, so a value inside another stays whole. A placeholder
 * that is there already stays as it is, as its number may be a value too.
 */
export function scrubber(values: Map<string, string>): (s: string) => string {
  if (!values.size) return (s) => s;
  const pattern = new RegExp(
    [...new Set([...values.keys(), ...values.values()])]
      .sort((a, b) => b.length - a.length)
      .map((v) => alone(v, escapeRe(v)))
      .join('|'),
    'g',
  );
  return (s) => s.replace(pattern, (v) => values.get(v) ?? v);
}

const hex = (byte: number) => `%${byte.toString(16).padStart(2, '0').replace(/[a-f]/g, (c) => `[${c}${c.toUpperCase()}]`)}`;

/** Puts placeholders in place of the masked values where a link writes them, or some of their letters, as %ED%99%8D */
function linkScrubber(values: Map<string, string>): (s: string) => string {
  const longest = [...values].sort(([a], [b]) => b.length - a.length);
  let pattern: RegExp | undefined;
  return (s) => {
    if (!longest.length || !/%[\da-f]{2}/i.test(s)) return s;
    pattern ??= new RegExp(
      [...new Set(values.values())].map(escapeRe).join('|') + '|' +
      longest
        .map(([value]) => [...value].map((c) => `(?:${escapeRe(c)}|${[...new TextEncoder().encode(c)].map(hex).join('')}${c === ' ' ? '|\\+' : ''})`).join(''))
        .map((written) => `(${written})`)
        .join('|'),
      'g',
    );
    return s.replace(pattern, (whole, ...found) => longest[found.slice(0, longest.length).findIndex((v) => v !== undefined)]?.[1] ?? whole);
  };
}

/** Mail and phone links, up to where a Hangul hyperlink command goes on. A mail may go to several, parted by semicolons as well. */
const CONTACT = /\b(mailto|tel|sms|callto):([^\s"'<>;]+(?:;[^\s"'<>;]*(?:@|%40)[^\s"'<>;]*)*)/gi;
/** An address in a web link, behind a mark: '…?email=kim@example.com'. The one of 'https://kim@host' is the name of an account. */
const MAIL_IN_LINK = /(?<=[=/?&,:#]|%3[aAdDfF]|%2[cCfF])[\w.+-]+(?:%2[bB][\w.+-]+)*(?:@|%40)[\w-]+(?:\.[\w-]+)+/g;
/** The phone number of a web link that opens a chat or a call */
const PHONE_IN_LINK = /(?<=\bwa\.me\/|[?&](?:phone|tel|mobile|number)=)(?:\+|%2[bB])?\d{7,15}(?!\d)/gi;
const WEB_LINK = /\bhttps?:\/\/[^\s"'<>]+/gi;

/**
 * Masks the values where the text was not read from, and empties links to an address or a number that is
 * not in the text read: nothing looked for personal data in them, and a link that says 메일 보내기
 * often hides the address itself. An address the text shows, masked or kept, is left to `scrub`.
 * What a mail link fills in goes as well (cc, subject, body).
 */
function hiding(scrub: (s: string) => string, read: string): (s: string) => string {
  const shows = (written: string) => {
    try {
      return read.includes(decodeURIComponent(written));
    } catch {
      return read.includes(written);
    }
  };
  return (s) =>
    scrub(s)
      .replace(CONTACT, (_, scheme: string, address: string) => {
        // A placeholder stands for what was masked
        const to = address.replace(/\?.*$/s, '').split(/([,;]|%2[cC])/).filter((one, i, all) => i % 2 === 0 && one && (/^\[[^\]]*\]$/.test(one) || shows(one) || (all.length === 1 && shows(address))));
        return `${scheme}:${to.join(',')}`;
      })
      .replace(WEB_LINK, (link) => link.replace(MAIL_IN_LINK, (at) => (shows(at) ? at : '')).replace(PHONE_IN_LINK, (number) => (shows(number) ? number : '')));
}

/** Put together first: macOS may give a name with its Hangul broken into letters, in which nothing is found */
function nameParts(given: string): [base: string, extension: string] {
  const name = given.normalize('NFC');
  // What follows the last dot may be a value as well: 보고서.홍길동
  const dot = name.search(/\.[a-z][a-z0-9]{0,11}$/i);
  return dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
}

/** A day, and the time after it, as in the name of a screenshot: with spaces for the marks between. A birth date is one of somebody. */
const TAKEN = /(?<!\d|(?:생년월일|생일|출생|dob|birth ?date|date of birth|birthday|born)[ :,(-]{0,3})20\d{2}([-. ]?)\d{2}\1\d{2}(?:[- ]*(?:오[전후] |at )?\d{2}[-.: ]?\d{2}[-.: ]?\d{2,5})?(?!\d)/gi;
/** An underscore that is no part of an e-mail address */
const UNDERSCORE = /(?<![\w.+-])_|_(?![\w.+-]*@)/g;

/**
 * A file name as text to look for values in, each character where it is in the name. 홍길동_계약서 is one
 * word to the detectors, and the time a screenshot was taken looks like a phone number to them.
 */
export const nameText = (name: string): string => nameParts(name)[0].replace(UNDERSCORE, ' ').replace(TAKEN, (at) => ' '.repeat(at.length));

/** The file name with the values found in its nameText masked */
export function maskName(name: string, spans: readonly MaskedSpan[]): string {
  const [base, extension] = nameParts(name);
  return replaceSpans(base, spans) + extension;
}

/** What the masked copy is called, with any masked value of its text masked in the name too */
export function maskedName(name: string, scrub: (s: string) => string): string {
  const [base, extension] = nameParts(name);
  return `${scrub(base)} (${FILES.masked})${extension}`;
}

function replaceSpans(text: string, spans: readonly MaskedSpan[]): string {
  let out = '';
  let pos = 0;
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.start < pos) continue;
    out += text.slice(pos, s.start) + s.tag;
    pos = s.end;
  }
  return out + text.slice(pos);
}

const TEXT_TYPES: Record<string, string> = { csv: 'text/csv', tsv: 'text/tab-separated-values', md: 'text/markdown' };

/**
 * A text file, written back with its own line ends, in UTF-8 unless it was UTF-16. A CSV or TSV file gets
 * a byte order mark, so Excel reads its Korean right.
 */
function maskText(file: DocumentFile, text: string, spans: readonly MaskedSpan[]) {
  const original = decodeText(file.bytes);
  if (original.replace(/\r\n?/g, '\n') !== text) throw new TextChanged();
  /** Where each character of the text is in the file, in which a line end may take two */
  const at = new Uint32Array(text.length + 1);
  for (let i = 0, j = 0; i <= text.length; i++, j++) {
    at[i] = j;
    if (original[j] === '\r' && original[j + 1] === '\n') j++;
  }
  const out = replaceSpans(original, spans.map((s) => ({ ...s, start: at[s.start]!, end: at[s.end]! })));
  const extension = extensionOf(file.name);
  return { type: TEXT_TYPES[extension] ?? 'text/plain', bytes: encodeLike(file.bytes, out, extension === 'csv' || extension === 'tsv') };
}

/** One white pixel, in place of the picture of the first page that an HWPX keeps */
const BLANK_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4//8/AAX+Av4zEpUUAAAAAElFTkSuQmCC'),
  (c) => c.charCodeAt(0),
);

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
const VT = 'http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes';
/** Document properties, emptied: author, last editor, company, title, template and the like */
const DOCX_PROPERTIES = new Map([
  [
    'docProps/core.xml',
    `${XML_HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties"` +
      ` xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/"` +
      ` xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"/>`,
  ],
  [
    'docProps/app.xml',
    `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="${VT}"/>`,
  ],
  [
    'docProps/custom.xml',
    `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="${VT}"/>`,
  ],
]);

/** Parts of a DOCX left out: comments and their authors, the picture of the first page, custom data, building blocks */
const DOCX_DROPPED = [
  /^word\/comments[^/]*\.xml$/i,
  /^word\/people\.xml$/i,
  /^docProps\/thumbnail\.[^/]+$/i,
  /^customXml\//i,
  /^word\/glossary\//i,
];

function droppedDocxParts(entries: Map<string, ZipEntry>): Set<string> {
  const dropped = new Set<string>();
  for (const name of entries.keys()) {
    if (!DOCX_DROPPED.some((p) => p.test(name))) continue;
    dropped.add(name);
    if (entries.has(relsOf(name))) dropped.add(relsOf(name));
  }
  return dropped;
}

type Context = {
  /** Masks the values in text that was not read, such as link targets and field codes (see `hiding`) */
  scrub: (s: string) => string;
  /** Dropped parts, by their lower case names, since part names ignore case */
  dropped: ReadonlySet<string>;
  /** New names of parts, by their lower case old names */
  renamed: ReadonlyMap<string, string>;
  /** Where the text nodes masked through the pieces start */
  masked: ReadonlySet<number>;
  /** The parts charts take their data from, by their lower case names, filled in from the charts' relationships */
  chartData: Set<string>;
};

/** What Word and Hangul call the pictures and objects they put in a file: image1.png, BIN0001.bmp */
const PLAIN_NAME = /^(?:image|img|picture|hdphoto|media|audio|video|ole|oleObject|bin|Microsoft_[a-z_]+)\d*\.[a-z0-9]{1,5}$/i;

/** New names for the pictures and objects that carry a name of their own, which may be a value: 홍길동.png */
function neutralNames(entries: Map<string, ZipEntry>, docx: boolean): Map<string, string> {
  const folders = docx ? /^word\/(?:media|embeddings)\//i : /^BinData\//i;
  const taken = new Set([...entries.keys()].map((n) => n.toLowerCase()));
  const renamed = new Map<string, string>();
  let n = 0;
  for (const name of entries.keys()) {
    const slash = name.lastIndexOf('/') + 1;
    if (!folders.test(name) || slash === name.length || PLAIN_NAME.test(name.slice(slash))) continue;
    const extension = /\.[a-z0-9]{1,5}$/i.exec(name)?.[0] ?? '';
    let to: string;
    do to = `${name.slice(0, slash)}file${++n}${extension}`;
    while (taken.has(to.toLowerCase()));
    renamed.set(name, to);
  }
  return renamed;
}

/** The edit that points an attribute at the new name of a part, if it has one. `path`: the part it names */
function repointed(a: Attribute, path: string, context: Context): Edit | undefined {
  const to = context.renamed.get(path.toLowerCase());
  if (to === undefined) return undefined;
  return { start: a.start, end: a.end, text: escapeXml(a.value.replace(/[^/]*$/, to.slice(to.lastIndexOf('/') + 1)), true) };
}

async function maskZip(bytes: Uint8Array<ArrayBuffer>, doc: ZipDocument, spans: readonly MaskedSpan[], values: Map<string, string>) {
  const docx = doc.kind === 'docx';
  const [plain, linked] = [scrubber(values), linkScrubber(values)];
  const scrub = hiding((s) => linked(plain(s)), doc.text);
  const edits = maskPieces(doc, spans);
  const masked = new Map<string, Set<number>>();
  for (const piece of doc.pieces) {
    if (!piece.from || piece.from.element) continue;
    let starts = masked.get(piece.from.part);
    if (!starts) masked.set(piece.from.part, (starts = new Set()));
    starts.add(piece.from.start);
  }
  const dropped = docx ? droppedDocxParts(doc.entries) : new Set<string>();
  const droppedLower = new Set([...dropped].map((n) => n.toLowerCase()));
  const renamed = neutralNames(doc.entries, docx);
  // A link to a part has its name decoded (resolveTarget), and the zip may not
  const renamedLower = new Map([...renamed].flatMap(([from, to]) => [from, resolveTarget('', from)].map((n) => [n.toLowerCase(), to])));
  const changed = new Map<string, Uint8Array<ArrayBuffer>>();
  const chartData = new Set<string>();
  const budget = { left: MAX_XML_BYTES };
  for (const entry of doc.entries.values()) {
    const { name } = entry;
    if (dropped.has(name)) continue;
    const properties = docx ? DOCX_PROPERTIES.get(name) : undefined;
    if (properties) {
      changed.set(name, new TextEncoder().encode(properties));
      continue;
    }
    if (!docx && /^Preview\/PrvText\./i.test(name)) {
      changed.set(name, new Uint8Array(0));
      continue;
    }
    if (!docx && /^Preview\/PrvImage\./i.test(name)) {
      changed.set(name, BLANK_PNG.slice());
      continue;
    }
    if (!/\.(xml|rels|hpf|vml)$/i.test(name)) continue;
    const raw = await unpack(bytes, entry, budget);
    let xml: string;
    try {
      xml = decodeXml(raw);
    } catch {
      continue; // not XML, so nothing reads text out of it
    }
    if (doc.parts.has(name) && doc.parts.get(name) !== xml) throw new UnreadableFile('broken');
    const partEdits = edits.get(name) ?? [];
    const context: Context = { scrub, dropped: droppedLower, renamed: renamedLower, masked: masked.get(name) ?? new Set(), chartData };
    if (docx) cleanDocxPart(name, xml, partEdits, context);
    else cleanHwpxPart(name, xml, partEdits, context);
    // Nobody sees them, and nothing looked for values in them
    visit(xml, { aside: (start, end) => partEdits.push({ start, end, text: '' }) });
    const out = applyEdits(xml, partEdits);
    if (out !== xml) changed.set(name, encodeLike(raw, out));
  }
  return {
    type: docx ? DOCX_TYPE : HWPX_TYPE,
    bytes: await rewriteZip(bytes, doc.entries, changed, dropped, renamed),
    ...leftAsIs(doc.entries, docx, dropped, chartData),
  };
}

/**
 * The edits that put the placeholders in the text nodes. A value split over several runs gets its
 * placeholder in the first and leaves the rest empty; a tab or break inside it goes.
 */
function maskPieces(doc: ZipDocument, spans: readonly MaskedSpan[]): Map<string, Edit[]> {
  const { pieces, map } = doc;
  const starts = new Uint32Array(pieces.length + 1);
  for (let i = 0; i < pieces.length; i++) starts[i + 1] = starts[i]! + pieces[i]!.text.length;
  /** The last piece that starts at or before a position */
  const pieceAt = (pos: number) => {
    let lo = 0;
    let hi = pieces.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (starts[mid + 1]! <= pos) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  const edits = new Map<string, Edit[]>();
  const add = (part: string, edit: Edit) => {
    let list = edits.get(part);
    if (!list) edits.set(part, (list = []));
    list.push(edit);
  };
  const changes = new Map<Piece, { a: number; b: number; text: string }[]>();
  for (const s of [...spans].sort((a, b) => a.start - b.start)) {
    if (s.end <= s.start) continue;
    const from = map[s.start]!;
    const to = map[s.end - 1]! + 1;
    let placed = false;
    for (let i = pieceAt(from); i < pieces.length && starts[i]! < to; i++) {
      const piece = pieces[i]!;
      const source = piece.from;
      const a = Math.max(from, starts[i]!) - starts[i]!;
      const b = Math.min(to, starts[i + 1]!) - starts[i]!;
      if (!source || a >= b) continue;
      if (source.element) {
        add(source.part, { start: source.start, end: source.end, text: '' });
        continue;
      }
      let list = changes.get(piece);
      if (!list) changes.set(piece, (list = []));
      list.push({ a, b, text: placed ? '' : s.tag });
      placed = true;
    }
  }
  const preserved = new Set<Tag>();
  for (const [piece, list] of changes) {
    const source = piece.from!;
    let value = '';
    let pos = 0;
    for (const c of list.sort((x, y) => x.a - y.a)) {
      value += piece.text.slice(pos, c.a) + c.text;
      pos = c.b;
    }
    value += piece.text.slice(pos);
    add(source.part, { start: source.start, end: source.end, text: escapeXml(value) });
    // Word drops spaces at the ends of w:t unless told to keep them
    const holder = source.holder;
    if (holder && WORD.has(holder.uri) && /^\s|\s$/.test(value) && !preserved.has(holder)) {
      preserved.add(holder);
      if (!holder.attributes.some((a) => a.name === 'xml:space')) {
        const at = holder.start + 1 + holder.name.length;
        add(source.part, { start: at, end: at, text: ' xml:space="preserve"' });
      }
    }
  }
  return edits;
}

const blank = (a: Attribute): Edit => ({ start: a.start, end: a.end, text: '' });

/** The edit that masks the values in a text node or attribute, if any are in it */
function scrubbed(value: string, start: number, end: number, scrub: Context['scrub'], inAttribute = false): Edit | undefined {
  const text = value.replace(/\r\n?/g, '\n');
  const out = scrub(text);
  return out === text ? undefined : { start, end, text: escapeXml(out, inAttribute) };
}

/** Tracked changes, accepted: what was deleted or moved away goes, with the old formatting */
const WORD_DROPPED = new Set([
  'del',
  'moveFrom',
  'moveFromRangeStart',
  'moveFromRangeEnd',
  'moveToRangeStart',
  'moveToRangeEnd',
  'rPrChange',
  'pPrChange',
  'sectPrChange',
  'tblPrChange',
  'tblPrExChange',
  'tblGridChange',
  'trPrChange',
  'tcPrChange',
  'numberingChange',
  'cellIns',
  'cellDel',
  'cellMerge',
  'customXmlInsRangeStart',
  'customXmlInsRangeEnd',
  'customXmlDelRangeStart',
  'customXmlDelRangeEnd',
  'customXmlMoveFromRangeStart',
  'customXmlMoveFromRangeEnd',
  'customXmlMoveToRangeStart',
  'customXmlMoveToRangeEnd',
  // Marks of the comments, which are left out
  'commentRangeStart',
  'commentRangeEnd',
  'commentReference',
  // Links to the custom data, which is left out
  'dataBinding',
  // Data of a field, encoded so that it cannot be masked: the authors of a citation of EndNote
  'fldData',
  // Settings that name a template path, document variables and a mail merge source
  'attachedTemplate',
  'docVars',
  'mailMerge',
]);
/** Inserted and moved text stays, without the marks of who did it */
const WORD_UNWRAPPED = new Set(['ins', 'moveTo']);
/** Alt text and picture titles, which often hold the picture's file name */
const ALT_TEXT = new Set(['descr', 'title', 'alt']);

/** Pictures and bookmarks: the `name` of a style or a font stays as it is */
const NAMED = new Set(['docPr', 'cNvPr', 'bookmarkStart']);

function cleanDocxPart(name: string, xml: string, edits: Edit[], context: Context) {
  if (name === '[Content_Types].xml') return cleanContentTypes(xml, edits, context);
  if (name.endsWith('.rels')) return cleanRels(name, xml, edits, context);
  const dropping = new Set<Tag>();
  /** The pieces of one field code. Word may write a link over several runs, and a value with it. */
  let code: { value: string; start: number; end: number }[] = [];
  const endCode = () => {
    const edit = code.length && scrubbed(code.map((c) => c.value).join(''), code[0]!.start, code[0]!.end, context.scrub);
    if (edit) edits.push(edit, ...code.slice(1).map(({ start, end }) => ({ start, end, text: '' })));
    code = [];
  };
  visit(xml, {
    open(tag, around) {
      if (tag.local === 'fldChar' || tag.local === 'p') endCode();
      if ((WORD.has(tag.uri) && WORD_DROPPED.has(tag.local)) || (tag.uri === COMPATIBILITY && tag.local === 'Fallback')) {
        dropping.add(tag);
      }
      for (const a of tag.attributes) {
        if (a.name === 'xmlns' || a.name.startsWith('xmlns:')) continue;
        if (ALT_TEXT.has(a.local) && a.value) edits.push(blank(a));
        // The day picked, which the text shows in words. Empty it is no valid date, so it goes with its name
        else if (a.local === 'fullDate' && WORD.has(tag.uri)) edits.push({ start: xml.lastIndexOf(a.name, a.start) - 1, end: a.end + 1, text: '' });
        else if (isFormValue('docx', a, tag, around.at(-1)) || a.local === 'instr' || a.local === 'tooltip' || a.local === 'anchor' || (a.local === 'name' && NAMED.has(tag.local))) {
          const edit = scrubbed(a.value, a.start, a.end, context.scrub, true);
          if (edit) edits.push(edit);
        }
      }
    },
    close(tag, inner, end) {
      if (dropping.delete(tag)) edits.push({ start: tag.start, end, text: '' });
      else if (WORD.has(tag.uri) && WORD_UNWRAPPED.has(tag.local)) {
        edits.push({ start: tag.start, end: tag.end, text: '' });
        if (inner < end) edits.push({ start: inner, end, text: '' });
      }
    },
    text(value, start, end, around) {
      if (context.masked.has(start)) return;
      if (around.at(-1)?.local === 'instrText') return void code.push({ value, start, end });
      const edit = scrubbed(value, start, end, context.scrub);
      if (edit) edits.push(edit);
    },
  });
  endCode();
}

/** Drops the relationships to dropped parts, and masks the values in links to outside the file */
function cleanRels(name: string, xml: string, edits: Edit[], context: Context) {
  const folder = name.replace(/_rels\/[^/]*$/, '');
  // The settings link to outside only for a template path or a mail merge source, both dropped
  const settings = name.toLowerCase() === 'word/_rels/settings.xml.rels';
  const chart = /^word\/charts\/_rels\//i.test(name);
  const dropping = new Set<Tag>();
  visit(xml, {
    open(tag) {
      if (tag.local !== 'Relationship') return;
      const target = tag.attributes.find((a) => a.local === 'Target');
      if (!target) return;
      const external = tag.attributes.some((a) => a.local === 'TargetMode' && a.value === 'External');
      if (!external && chart) context.chartData.add(resolveTarget(folder, target.value).toLowerCase());
      if (external && settings) dropping.add(tag);
      else if (external) {
        const edit = scrubbed(target.value, target.start, target.end, context.scrub, true);
        if (edit) edits.push(edit);
      } else if (context.dropped.has(resolveTarget(folder, target.value).toLowerCase())) dropping.add(tag);
      else {
        const edit = repointed(target, resolveTarget(folder, target.value), context);
        if (edit) edits.push(edit);
      }
    },
    close(tag, _inner, end) {
      if (dropping.delete(tag)) edits.push({ start: tag.start, end, text: '' });
    },
  });
}

function cleanContentTypes(xml: string, edits: Edit[], context: Context) {
  const dropping = new Set<Tag>();
  visit(xml, {
    open(tag) {
      const part = tag.local === 'Override' && tag.attributes.find((a) => a.local === 'PartName');
      if (!part) return;
      const edit = repointed(part, resolveTarget('', part.value), context);
      if (edit) edits.push(edit);
      else if (context.dropped.has(resolveTarget('', part.value).toLowerCase())) dropping.add(tag);
    },
    close(tag, _inner, end) {
      if (dropping.delete(tag)) edits.push({ start: tag.start, end, text: '' });
    },
  });
}

function cleanHwpxPart(name: string, xml: string, edits: Edit[], context: Context) {
  // The line layout Hangul saved no longer fits text that changed, so Hangul lays it out again
  const relayout = edits.length > 0 && /^Contents\/(section|masterpage)\d+\.xml$/i.test(name);
  const hpf = /\.hpf$/i.test(name);
  const dropping = new Set<Tag>();
  /** What an older Hangul shows in place of a newer form (hp:switch). It is not read, and a value may be split in it. */
  let instead: { value: string; start: number; end: number }[] = [];
  visit(xml, {
    open(tag) {
      if (relayout && tag.local === 'linesegarray') dropping.add(tag);
      // Who made each tracked change, and the path of a linked document
      const attribute = tag.local === 'trackChangeAuthor' ? 'name' : tag.local === 'linkinfo' ? 'path' : undefined;
      const a = attribute && tag.attributes.find((x) => x.local === attribute);
      if (a && a.value) edits.push(blank(a));
      for (const x of tag.attributes) {
        const edit =
          x.local === 'href' || x.local === 'full-path'
            ? repointed(x, resolveTarget('', x.value), context)
            : isFormValue('hwpx', x, tag, undefined) || (tag.local === 'bookmark' && x.local === 'name')
              ? scrubbed(x.value, x.start, x.end, context.scrub, true)
              : undefined;
        if (edit) edits.push(edit);
      }
    },
    close(tag, _inner, end) {
      if (dropping.delete(tag)) edits.push({ start: tag.start, end, text: '' });
      if ((tag.local !== 'p' && tag.local !== 'default') || !instead.length) return;
      const edit = scrubbed(instead.map((t) => t.value).join(''), instead[0]!.start, instead[0]!.end, context.scrub);
      if (edit) edits.push(edit, ...instead.slice(1).map((t) => ({ start: t.start, end: t.end, text: '' })));
      instead = [];
    },
    text(value, start, end, around) {
      if (context.masked.has(start)) return;
      if (around.at(-1)?.local === 't' && around.some((t, i) => t.local === 'default' && around[i - 1]?.local === 'switch')) {
        instead.push({ value, start, end });
        return;
      }
      const holder = around[around.length - 1];
      const hidden =
        // Alt text, which Hangul fills with the picture's file name
        around.some((t) => t.local === 'shapeComment') ||
        // Title, author, last editor, dates and keywords of the document
        (hpf && around.some((t) => t.local === 'metadata') && holder?.local !== 'language') ||
        // The author of a memo
        (holder?.local === 'stringParam' && holder.attributes.some((a) => a.local === 'name' && /author/i.test(a.value)));
      if (hidden) {
        if (value.trim()) edits.push({ start, end, text: '' });
        return;
      }
      const edit = scrubbed(value, start, end, context.scrub);
      if (edit) edits.push(edit);
    },
  });
}

const IMAGE = /\.(png|jpe?g|gif|bmp|tiff?|wmf|emf|svg|webp|wdp)$/i;

/**
 * Pictures and embedded objects, which are kept as they are. A chart counts once: its text is not read,
 * and the workbook it takes its data from is part of it.
 */
function leftAsIs(entries: Map<string, ZipEntry>, docx: boolean, dropped: ReadonlySet<string>, chartData: ReadonlySet<string>) {
  let images = 0;
  let objects = 0;
  for (const name of entries.keys()) {
    if (dropped.has(name) || name.endsWith('/')) continue;
    if (docx) {
      if (/^word\/media\//i.test(name)) images++;
      else if (/^word\/charts\/chart(ex)?\d*\.xml$/i.test(name)) objects++;
      else if (/^word\/embeddings\//i.test(name) && !chartData.has(name.toLowerCase())) objects++;
      else if (/^word\/diagrams\/data\d*\.xml$/i.test(name)) objects++;
    } else if (/^BinData\//i.test(name)) {
      if (IMAGE.test(name)) images++;
      else objects++;
    } else if (/^Chart\/[^/]+\.xml$/i.test(name)) objects++;
  }
  return { images, objects };
}
