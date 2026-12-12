/**
 * Text out of a document file, read in the browser: Word (DOCX), Hangul (HWPX) and plain text. The file
 * never leaves the device. DOCX and HWPX are zip files of XML, so the browser's DecompressionStream and a
 * small XML reader are enough. HWP, PDF and old Word files are recognised, so the page can say what to do.
 */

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
const MAX_XML_BYTES = 64 * 1024 * 1024;

const TEXT_TYPES = new Set(['txt', 'md', 'csv', 'tsv']);

export async function textFromFile(
  file: { name: string; type?: string; bytes: Uint8Array<ArrayBuffer> },
  limits = { xmlBytes: MAX_XML_BYTES },
): Promise<{ kind: DocumentKind; text: string }> {
  const { bytes } = file;
  const extension = file.name.toLowerCase().split('.').pop() ?? '';
  if (bytes.length > MAX_FILE_BYTES) throw new UnreadableFile('too-big');
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) {
    const budget = { left: limits.xmlBytes };
    try {
      return await zipText(bytes, budget);
    } catch (err) {
      throw err instanceof UnreadableFile ? err : new UnreadableFile('broken');
    }
  }
  // HWP 5.0 and DOC are both compound files, told apart only by the name
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    throw new UnreadableFile(extension === 'hwp' ? 'hwp' : extension === 'doc' ? 'doc' : 'unknown');
  }
  if (startsWith(bytes, [...'%PDF'].map((c) => c.charCodeAt(0)))) throw new UnreadableFile('pdf');
  if (startsWith(bytes, [...'HWP Document File'].map((c) => c.charCodeAt(0)))) throw new UnreadableFile('hwp');
  if (TEXT_TYPES.has(extension) || file.type?.startsWith('text/')) return { kind: 'text', text: decodeText(bytes) };
  throw new UnreadableFile('unknown');
}

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  return bytes.length >= signature.length && signature.every((b, i) => bytes[i] === b);
}

/** UTF-8 or UTF-16 with a byte order mark, else the older Korean encoding (EUC-KR, CP949) */
function decodeText(bytes: Uint8Array<ArrayBuffer>): string {
  if (startsWith(bytes, [0xff, 0xfe])) return new TextDecoder('utf-16le').decode(bytes);
  if (startsWith(bytes, [0xfe, 0xff])) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('euc-kr').decode(bytes);
  }
}

async function zipText(bytes: Uint8Array<ArrayBuffer>, budget: Budget): Promise<{ kind: DocumentKind; text: string }> {
  const zip = readZip(bytes);
  const xml = async (name: string) => decodeXml(await unpack(bytes, zip.get(name)!, budget));
  if (zip.has('word/document.xml')) return { kind: 'docx', text: docxText(await xml('word/document.xml')) };
  const sections = [...zip.keys()]
    .map((name) => ({ name, n: /^Contents\/section(\d+)\.xml$/i.exec(name)?.[1] }))
    .filter((s) => s.n !== undefined)
    .sort((a, b) => Number(a.n) - Number(b.n));
  if (sections.length) {
    // An HWPX with a password keeps its sections encrypted, and its manifest says so
    if (zip.has('META-INF/manifest.xml') && (await xml('META-INF/manifest.xml')).includes('encryption-data')) {
      throw new UnreadableFile('broken');
    }
    const texts: string[] = [];
    for (const s of sections) texts.push(hwpxText(await xml(s.name)));
    return { kind: 'hwpx', text: tidy(texts.join('\n')) };
  }
  throw new UnreadableFile('unknown');
}

// Zip archives

type Budget = { left: number };
type ZipEntry = { flags: number; method: number; compressed: number; offset: number };

/** The files in a zip, from its central directory at the end */
function readZip(bytes: Uint8Array<ArrayBuffer>): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new UnreadableFile('broken');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const names = new TextDecoder();
  const entries = new Map<string, ZipEntry>();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new UnreadableFile('broken');
    const nameLength = view.getUint16(at + 28, true);
    entries.set(names.decode(bytes.subarray(at + 46, at + 46 + nameLength)), {
      flags: view.getUint16(at + 8, true),
      method: view.getUint16(at + 10, true),
      compressed: view.getUint32(at + 20, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

async function unpack(bytes: Uint8Array<ArrayBuffer>, entry: ZipEntry, budget: Budget): Promise<Uint8Array<ArrayBuffer>> {
  if (entry.flags & 1) throw new UnreadableFile('broken'); // encrypted
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const at = entry.offset;
  if (view.getUint32(at, true) !== 0x04034b50) throw new UnreadableFile('broken');
  const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
  const data = bytes.subarray(start, start + entry.compressed);
  if (data.length !== entry.compressed) throw new UnreadableFile('broken');
  if (entry.method === 0) {
    spend(budget, data.length);
    return data;
  }
  if (entry.method === 8) return inflate(data, budget);
  throw new UnreadableFile('broken');
}

function spend(budget: Budget, size: number) {
  if (size > budget.left) throw new UnreadableFile('too-big');
  budget.left -= size;
}

/** Inflates a deflated entry, stopping as soon as it grows past the budget */
async function inflate(data: Uint8Array<ArrayBuffer>, budget: Budget): Promise<Uint8Array<ArrayBuffer>> {
  const reader = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > budget.left) throw new UnreadableFile('too-big');
      parts.push(value);
    }
  } catch (err) {
    reader.cancel().catch(() => {});
    throw err instanceof UnreadableFile ? err : new UnreadableFile('broken');
  }
  budget.left -= size;
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

// XML

function decodeXml(bytes: Uint8Array<ArrayBuffer>): string {
  const encoding = startsWith(bytes, [0xff, 0xfe]) ? 'utf-16le' : startsWith(bytes, [0xfe, 0xff]) ? 'utf-16be' : 'utf-8';
  const xml = new TextDecoder(encoding).decode(bytes);
  // An encrypted or damaged part is not XML
  if (!xml.trimStart().startsWith('<')) throw new UnreadableFile('broken');
  return xml;
}

type Tag = { uri: string; local: string };
type XmlHandler = {
  open(tag: Tag, parent: Tag | undefined): void;
  close(tag: Tag): void;
  text(value: string): void;
};

const TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/**
 * Walks well-formed XML, resolving each element's namespace. Enough for the parts of a document, and
 * unlike DOMParser it also runs in workers and in Node for the tests.
 */
function walkXml(xml: string, on: XmlHandler) {
  const tags: Tag[] = [];
  const scopes: Map<string, string>[] = [new Map()];
  let last = 0;
  for (const m of xml.matchAll(TOKEN)) {
    if (m.index > last) on.text(decodeEntities(xml.slice(last, m.index)));
    last = m.index + m[0].length;
    if (m[1] !== undefined) on.text(m[1]);
    else if (m[2] !== undefined) {
      const tag = tags.pop();
      scopes.pop();
      if (tag) on.close(tag);
    } else if (m[3] !== undefined) {
      let scope = scopes[scopes.length - 1]!;
      for (const [, key = '', double, single] of (m[4] ?? '').matchAll(ATTRIBUTE)) {
        if (key !== 'xmlns' && !key.startsWith('xmlns:')) continue;
        if (scope === scopes[scopes.length - 1]) scope = new Map(scope);
        scope.set(key.slice(6), decodeEntities(double ?? single ?? ''));
      }
      const colon = m[3].indexOf(':');
      const tag = { uri: scope.get(colon < 0 ? '' : m[3].slice(0, colon)) ?? '', local: m[3].slice(colon + 1) };
      on.open(tag, tags[tags.length - 1]);
      if (m[5] === '/') on.close(tag);
      else {
        tags.push(tag);
        scopes.push(scope);
      }
    }
  }
  if (last < xml.length) on.text(decodeEntities(xml.slice(last)));
}

const ENTITY = /&(?:#(\d+)|#x([0-9a-fA-F]+)|(lt|gt|amp|quot|apos));/g;
const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

function decodeEntities(s: string): string {
  if (!s.includes('&')) return s;
  return s.replace(ENTITY, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return NAMED[name] ?? all;
    try {
      return String.fromCodePoint(dec ? Number(dec) : parseInt(hex!, 16));
    } catch {
      return '';
    }
  });
}

/** No spaces or tabs at the ends of lines (empty table cells leave them) and no runs of blank lines */
function tidy(text: string): string {
  return text
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .trimEnd();
}

/** Builds the text: a paragraph ends a line, and a table cell ends with a tab instead */
function textBuilder() {
  const out: string[] = [];
  return {
    out,
    push: (s: string) => out.push(s),
    endParagraph: () => out.push('\n'),
    endCell: () => {
      if (out[out.length - 1] === '\n') out[out.length - 1] = '\t';
    },
    endRow: () => {
      if (out[out.length - 1] === '\t') out[out.length - 1] = '\n';
    },
    text: () => tidy(out.join('')),
  };
}

const WORD = new Set([
  'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
  'http://purl.oclc.org/ooxml/wordprocessingml/main',
]);
const COMPATIBILITY = 'http://schemas.openxmlformats.org/markup-compatibility/2006';

/**
 * The text of word/document.xml. Text sits in w:t inside runs; tabs and breaks inside a run are
 * characters too. Deleted text (w:delText) and field codes (w:instrText) are left out, and so is the
 * fallback copy of a text box that newer Word also writes.
 */
function docxText(xml: string): string {
  const doc = textBuilder();
  let inText = false;
  let skip = 0;
  const inRun = (parent: Tag | undefined) => parent !== undefined && WORD.has(parent.uri) && parent.local === 'r';
  walkXml(xml, {
    open(tag, parent) {
      if (skip) return void skip++;
      if (tag.uri === COMPATIBILITY && tag.local === 'Fallback') return void (skip = 1);
      if (!WORD.has(tag.uri) || !inRun(parent)) return;
      if (tag.local === 't') inText = true;
      else if (tag.local === 'tab') doc.push('\t');
      else if (tag.local === 'br' || tag.local === 'cr') doc.push('\n');
      else if (tag.local === 'noBreakHyphen') doc.push('-');
    },
    close(tag) {
      if (skip) return void skip--;
      if (!WORD.has(tag.uri)) return;
      if (tag.local === 't') inText = false;
      else if (tag.local === 'p') doc.endParagraph();
      else if (tag.local === 'tc') doc.endCell();
      else if (tag.local === 'tr') doc.endRow();
    },
    text(value) {
      if (inText && !skip) doc.push(value);
    },
  });
  return doc.text();
}

/**
 * The text of one HWPX section. Text sits in hp:t, which also holds tabs, line breaks and special
 * spaces as elements. Where hp:switch offers a case and a default, only the case is read.
 */
function hwpxText(xml: string): string {
  const doc = textBuilder();
  let inText = false;
  let skip = 0;
  const paragraph = (tag: Tag) => tag.uri.endsWith('/paragraph');
  walkXml(xml, {
    open(tag, parent) {
      if (skip) return void skip++;
      if (tag.local === 'default' && parent?.local === 'switch') return void (skip = 1);
      if (!paragraph(tag)) return;
      if (tag.local === 't') inText = true;
      else if (parent?.local !== 't') return;
      else if (tag.local === 'tab') doc.push('\t');
      else if (tag.local === 'lineBreak') doc.push('\n');
      else if (tag.local === 'nbSpace' || tag.local === 'fwSpace') doc.push(' ');
      else if (tag.local === 'hyphen') doc.push('-');
    },
    close(tag) {
      if (skip) return void skip--;
      if (!paragraph(tag)) return;
      if (tag.local === 't') inText = false;
      else if (tag.local === 'p') doc.endParagraph();
      else if (tag.local === 'tc') doc.endCell();
      else if (tag.local === 'tr') doc.endRow();
    },
    text(value) {
      if (inText && !skip) doc.push(value);
    },
  });
  return doc.text();
}
