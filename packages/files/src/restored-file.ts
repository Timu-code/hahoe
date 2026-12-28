/**
 * A copy of a file the AI made from masked text, with its placeholders back to the original values,
 * made in the browser. Works on any zip of XML (DOCX, XLSX, PPTX, HWPX, OpenDocument) and on text files.
 * Where the text of a paragraph is split over several XML nodes, a placeholder split with it is found.
 */

import { restorations, restore, type MaskSession, type Restoration } from '@hahoe/core';
import { FILES } from '@hahoe/texts';
import {
  decodeText,
  decodeXml,
  encodeLike,
  extensionOf,
  MAX_XML_BYTES,
  sniff,
  UnreadableFile,
  WORD,
  type DocumentFile,
} from './documents';
import { DOCX_TYPE, HWPX_TYPE } from './masked-file';
import { applyEdits, escapeXml, visit, type Edit, type Tag } from './xml';
import { readZip, rewriteZip, unpack, ZipTooBig } from './zip';

export type RestoredFile = {
  name: string;
  type: string;
  bytes: Uint8Array<ArrayBuffer>;
  /** Placeholders put back */
  restored: number;
  /** Placeholders that are not in the mapping, each once */
  unknown: string[];
};

/** Text files an AI writes, restored as text */
const TEXT_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'html', 'htm', 'xml', 'json', 'yaml', 'yml', 'log']);

const TYPES: Record<string, string> = {
  docx: DOCX_TYPE,
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  hwpx: HWPX_TYPE,
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  html: 'text/html',
  json: 'application/json',
};

export async function restoreFile(file: DocumentFile, session: MaskSession): Promise<RestoredFile> {
  const extension = extensionOf(file.name);
  const kind = sniff(file, (f) => TEXT_EXTENSIONS.has(extensionOf(f.name)) || !!f.type?.startsWith('text/'));
  const name = restoredName(file.name, session);
  const type = file.type || TYPES[extension] || 'application/octet-stream';
  if (kind === 'text') return { name, type, ...restoreText(file.bytes, extension, session) };
  if (kind !== 'zip') throw new UnreadableFile(kind);
  try {
    return { name, type, ...(await restoreZip(file.bytes, session)) };
  } catch (err) {
    if (err instanceof UnreadableFile) throw err;
    throw new UnreadableFile(err instanceof ZipTooBig ? 'too-big' : 'broken');
  }
}

/** The file name with its values back, marked as restored instead of masked */
function restoredName(name: string, session: MaskSession): string {
  const dot = name.lastIndexOf('.');
  const [base, extension] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  return `${restore(base.replace(/ \((?:가림|masked)\)$/, ''), session).text} (${FILES.restored})${extension}`;
}

/** A value that was masked in such a file is written that way already: ?a=1&amp;b=2 */
const markup = (written: RegExp) => (v: string) => escapeXml(v, true).replace(written, '&$1;');
const html = markup(/&amp;(#\d+|#x[\da-f]+|[a-z]\w*);/gi);
// XML knows only these five by name
const xml = markup(/&amp;(#\d+|#x[\da-fA-F]+|amp|lt|gt|quot|apos);/g);

/** How a value is written into text of each kind */
const ESCAPES: Record<string, (value: string) => string> = {
  html,
  htm: html,
  xml,
  json: (v) => JSON.stringify(v).slice(1, -1),
};

function restoreText(bytes: Uint8Array<ArrayBuffer>, extension: string, session: MaskSession) {
  const text = decodeText(bytes);
  const delimited = extension === 'csv' || extension === 'tsv';
  // A value over two lines gets the line ends of the file. A cell of a table has its own.
  const windows = text.includes('\r\n') && !/(?<!\r)\n/.test(text);
  const escape = ESCAPES[extension] ?? (windows ? (v: string) => v.replace(/\r?\n/g, '\r\n') : undefined);
  const r = delimited ? restoreDelimited(text, extension === 'tsv' ? '\t' : ',', session) : restore(text, session, { escape });
  return { bytes: encodeLike(bytes, r.text, delimited), restored: r.restored, unknown: [...new Set(r.unknown)] };
}

/** A quote in a quoted field is written twice, unless all of them are: the value was masked in such a file */
const inQuotes = (v: string) => (/(?<!")(?:"")*"(?!")/.test(v) ? v.replaceAll('"', '""') : v);

/**
 * A CSV or TSV file, restored field by field. A value with a delimiter, quote or line break in it gets
 * the field quoted, so the columns stay where they were.
 */
function restoreDelimited(text: string, delimiter: string, session: MaskSession) {
  let out = '';
  let pos = 0;
  let restored = 0;
  const unknown = new Set<string>();
  let i = 0;
  for (;;) {
    const start = i;
    const quoted = text[i] === '"';
    if (quoted) {
      let q = text.indexOf('"', i + 1);
      while (q >= 0 && text[q + 1] === '"') q = text.indexOf('"', q + 2);
      i = q < 0 ? text.length : q + 1;
    }
    // Up to the next delimiter or line end
    let end = i;
    while (end < text.length && text[end] !== delimiter && text[end] !== '\n' && text[end] !== '\r') end++;
    const field = text.slice(start, end);
    let toQuote = false;
    const asIs = (v: string) => {
      toQuote ||= v.includes(delimiter) || /["\r\n]/.test(v);
      return v;
    };
    const r = restore(field, session, { escape: quoted ? inQuotes : asIs });
    for (const u of r.unknown) unknown.add(u);
    if (r.restored) {
      restored += r.restored;
      out += text.slice(pos, start) + (toQuote ? `"${restore(field.replace(/"/g, '""'), session, { escape: inQuotes }).text}"` : r.text);
      pos = end;
    }
    if (end >= text.length) break;
    i = text[end] === '\r' && text[end + 1] === '\n' ? end + 2 : end + 1;
  }
  return { text: out + text.slice(pos), restored, unknown };
}

async function restoreZip(bytes: Uint8Array<ArrayBuffer>, session: MaskSession) {
  const entries = readZip(bytes);
  const changed = new Map<string, Uint8Array<ArrayBuffer>>();
  const budget = { left: MAX_XML_BYTES };
  let restored = 0;
  const unknown = new Set<string>();
  for (const entry of entries.values()) {
    if (!/\.(xml|rels|hpf)$/i.test(entry.name)) continue;
    const raw = await unpack(bytes, entry, budget);
    let xml: string;
    try {
      xml = decodeXml(raw);
    } catch {
      continue; // not XML, so nothing reads text out of it
    }
    const part = restoreXml(entry.name, xml, session);
    restored += part.restored;
    for (const u of part.unknown) unknown.add(u);
    const out = applyEdits(xml, part.edits);
    if (out !== xml) changed.set(entry.name, encodeLike(raw, out));
  }
  return { bytes: changed.size ? await rewriteZip(bytes, entries, changed) : bytes, restored, unknown: [...unknown] };
}

const ODF_TEXT = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
/** Elements whose text is read as one: paragraphs, and the strings of a spreadsheet */
const isParagraph = (tag: Tag) => tag.local === 'p' || tag.local === 'si' || tag.local === 'is' || (tag.uri === ODF_TEXT && tag.local === 'h');
/** Elements that hold text, so even their spaces count */
const HOLDERS = new Set(['t', 'delText', 'instrText', 'v', 'f']);

type TextNode = { start: number; end: number; value: string; holder: Tag | undefined };

/** Puts the values back in one part: in its text, paragraph by paragraph, and in its attributes, such as link targets */
function restoreXml(name: string, xml: string, session: MaskSession) {
  const edits: Edit[] = [];
  let restored = 0;
  const unknown = new Set<string>();
  const paragraphs: TextNode[][] = [];
  const preserved = new Set<Tag>();
  // Hangul lays out a changed section again, without the line layout it saved
  const hwpx = /^Contents\/(section|masterpage)\d+\.xml$/i.test(name);
  const lines: Edit[] = [];

  const restoreNodes = (nodes: TextNode[]) => {
    const { found, unknown: missing } = restorations(nodes.map((n) => n.value).join(''), session);
    for (const u of missing) unknown.add(u);
    restored += found.length;
    if (found.length) for (const e of placeValues(nodes, found, preserved)) edits.push(e);
  };

  visit(xml, {
    open(tag) {
      for (const a of tag.attributes) {
        if (a.name === 'xmlns' || a.name.startsWith('xmlns:') || !/[[［【]/.test(a.value)) continue;
        const r = restore(a.value, session);
        for (const u of r.unknown) unknown.add(u);
        if (!r.restored) continue;
        restored += r.restored;
        edits.push({ start: a.start, end: a.end, text: escapeXml(r.text, true) });
      }
      if (isParagraph(tag)) paragraphs.push([]);
    },
    close(tag, _inner, end) {
      if (isParagraph(tag)) restoreNodes(paragraphs.pop()!);
      if (hwpx && tag.local === 'linesegarray') lines.push({ start: tag.start, end, text: '' });
    },
    text(value, start, end, around) {
      const holder = around[around.length - 1];
      const holds = holder !== undefined && (HOLDERS.has(holder.local) || holder.uri === ODF_TEXT);
      if (!holds && !value.trim()) return; // spaces between elements
      const node = { start, end, value, holder };
      const paragraph = paragraphs[paragraphs.length - 1];
      if (paragraph) paragraph.push(node);
      else restoreNodes([node]);
    },
  });
  if (edits.length) for (const l of lines) edits.push(l);
  return { edits, restored, unknown };
}

/** Each value goes where its placeholder starts; the rest of a placeholder split over nodes goes */
function placeValues(nodes: TextNode[], found: Restoration[], preserved: Set<Tag>): Edit[] {
  const changes = new Map<TextNode, { a: number; b: number; text: string }[]>();
  let at = 0;
  const starts = nodes.map((n) => (at += n.value.length) - n.value.length);
  for (const r of found) {
    let placed = false;
    nodes.forEach((node, i) => {
      const a = Math.max(r.start, starts[i]!) - starts[i]!;
      const b = Math.min(r.end, starts[i]! + node.value.length) - starts[i]!;
      if (a >= b) return;
      let list = changes.get(node);
      if (!list) changes.set(node, (list = []));
      list.push({ a, b, text: placed ? '' : r.text });
      placed = true;
    });
  }
  const edits: Edit[] = [];
  for (const [node, list] of changes) {
    let value = '';
    let pos = 0;
    for (const c of list) {
      value += node.value.slice(pos, c.a) + c.text;
      pos = c.b;
    }
    value += node.value.slice(pos);
    edits.push({ start: node.start, end: node.end, text: escapeXml(value.replace(/\r\n?/g, '\n')) });
    // Word drops spaces at the ends of w:t unless told to keep them
    const holder = node.holder;
    if (holder && WORD.has(holder.uri) && holder.local === 't' && /^\s|\s$/.test(value) && !preserved.has(holder)) {
      preserved.add(holder);
      if (!holder.attributes.some((a) => a.name === 'xml:space')) {
        const at = holder.start + 1 + holder.name.length;
        edits.push({ start: at, end: at, text: ' xml:space="preserve"' });
      }
    }
  }
  return edits;
}
