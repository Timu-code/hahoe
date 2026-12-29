import type { Span } from '@hahoe/core';
import { addressEnd } from './address';
import { fits, kindOfKey, plainKey, readsAsName } from './keys';
import { withoutEnd } from './trim';
import { validators } from './validators';
import { ALSO_WORDS, NOT_NAMES } from './words';

/** A value and the name that stands for it: the head of its column, or its key */
export interface Field {
  start: number;
  end: number;
  key: string;
  /** What the key says (keys.ts) */
  kind: string | null;
  /** Fields of one row or one record share a number */
  record: number;
  /** Fields under one head, or in one place of the lines of a list without heads */
  column?: string;
}

interface Cell {
  start: number;
  end: number;
  text: string;
}

const LEAD = /^[\s"'“”‘’`*_|]*/;
const TAIL = /[\s"'“”‘’`*_|,;]/;

/** The cell without the spaces, quotes and stars around its value */
function cell(text: string, start: number, end: number): Cell {
  const raw = text.slice(start, end);
  const lead = LEAD.exec(raw)![0].length;
  const value = withoutEnd(raw.slice(lead), TAIL);
  return { start: start + lead, end: start + lead + value.length, text: value };
}

/** The cells of a line that a mark parts, where a mark in quotes parts nothing: "Nguyen, Linh",24 */
function split(text: string, start: number, end: number, mark: string): Cell[] {
  const out: Cell[] = [];
  let from = start;
  let quote = '';
  for (let i = start; i <= end; i++) {
    const c = text[i];
    if (i < end && quote) {
      if (c === quote) quote = '';
    } else if (i < end && (c === '"' || (c === "'" && /[,;(|\t]\s*$/.test(text.slice(Math.max(start, i - 3), i))))) quote = c;
    else if (i === end || c === mark) {
      out.push(cell(text, from, i));
      from = i + 1;
    }
  }
  // A row between bars starts and ends with one
  if (mark === '|') {
    if (!out[0]!.text) out.shift();
    if (out.length && !out.at(-1)!.text) out.pop();
  }
  return out;
}

/** The cells of a line that two spaces or more part */
function columns(text: string, start: number, end: number): Cell[] {
  return [...text.slice(start, end).matchAll(/\S+(?: \S+)*/g)].map((m) => cell(text, start + m.index, start + m.index + m[0].length));
}

const HEAD = /^[\p{L}#][\p{L}\p{N} _.#/()'’-]{0,32}[?:]?$/u;

/** Whether the cells are the heads of a table: short names, two of which are known, or one in a head of two */
function isHead(cells: readonly Cell[]): boolean {
  if (cells.length < 2 || !cells.every((c) => !c.text || HEAD.test(c.text))) return false;
  const known = cells.filter((c) => c.text && kindOfKey(c.text)).length;
  return known >= 2 || (known === 1 && cells.length === 2);
}

function lines(text: string): Cell[] {
  const out: Cell[] = [];
  let start = 0;
  for (let i = 0; i <= text.length; i++) {
    if (i < text.length && text[i] !== '\n') continue;
    const end = text[i - 1] === '\r' ? i - 1 : i;
    out.push({ start, end, text: text.slice(start, end) });
    start = i + 1;
  }
  return out;
}

/** Tables: values under the heads of their columns, parted by tabs, bars, commas, semicolons or two spaces. The lines of the heads go to `over`. */
function tables(text: string, next: () => number, over: Cell[]): Field[] {
  const out: Field[] = [];
  const rows = lines(text);
  for (let i = 0; i + 1 < rows.length; i++) {
    const head = rows[i]!;
    if (head.end - head.start > 400) continue;
    const mark = ['\t', '|', ',', ';', '  '].find((m) => head.text.includes(m) && isHead(m === '  ' ? columns(text, head.start, head.end) : split(text, head.start, head.end, m)));
    if (!mark) continue;
    const cut = (r: Cell) => (mark === '  ' ? columns(text, r.start, r.end) : split(text, r.start, r.end, mark));
    const heads = cut(head);
    // 'surname⇥Lomidze' over 'status⇥overdue' is the first line of a record, as keys stand under the first of the two
    const gap = rows.findIndex((r, n) => n > i && !r.text.trim());
    if (heads.length === 2 && rows.slice(i + 1, Math.min(gap < 0 ? rows.length : gap, i + 12)).some((r) => kindOfKey(cut(r)[0]?.text ?? ''))) continue;
    const found: Field[] = [];
    let n = i + 1;
    for (; n < rows.length; n++) {
      const row = rows[n]!;
      if (/^[\s|:=+-]+$/.test(row.text) && row.text.trim()) continue;
      const cells = row.end - row.start > 600 ? [] : cut(row);
      if (cells.length < 2 || cells.length > heads.length + (mark === '  ' ? 0 : 1)) break;
      const record = next();
      cells.forEach((c, at) => {
        // Where a cell is empty, columns of spaces are told by their place
        const own = mark === '  ' && cells.length < heads.length ? nearest(heads, c, head.start, row.start) : heads[at];
        if (own && c.text) found.push({ start: c.start, end: c.end, key: own.text, kind: kindOfKey(own.text), record, column: `${head.start}:${heads.indexOf(own)}` });
      });
    }
    if (found.length) {
      out.push(...found);
      over.push(head);
      i = n - 1;
    }
  }
  return out;
}

/** The head that stands over a cell: the last one that starts at its place or before, two characters aside */
function nearest(heads: readonly Cell[], c: Cell, headLine: number, line: number): Cell | undefined {
  const at = c.start - line;
  return heads.findLast((h) => h.start - headLine <= at + 2) ?? heads[0];
}

/** Rows that SQL inserts: the values in brackets under the columns in brackets, and COPY … FROM stdin */
function inserts(text: string, next: () => number): Field[] {
  const out: Field[] = [];
  for (const m of text.matchAll(/\(([\w"`[\], ]{3,400})\)\s*VALUES\s*(?=\()/gi)) {
    const heads = m[1]!.split(',').map((h) => h.replace(/[\s"`[\]]/g, ''));
    let at = m.index + m[0].length;
    while (text[at] === '(') {
      let end = at + 1;
      for (let quote = false; end < text.length && end - at < 2000 && (quote || text[end] !== ')'); end++) if (text[end] === "'") quote = !quote;
      if (text[end] !== ')') break;
      const record = next();
      split(text, at + 1, end, ',').forEach((c, i) => {
        if (heads[i] && c.text) out.push({ start: c.start, end: c.end, key: heads[i]!, kind: kindOfKey(heads[i]!), record, column: `${m.index}:${i}` });
      });
      at = end + 1 + /^[\s,]*/.exec(text.slice(end + 1, end + 40))![0].length;
    }
  }
  for (const m of text.matchAll(/\bCOPY\s+[\w."]+\s*\(([\w", ]{3,400})\)\s*FROM\s+stdin[^\n]*\n/gi)) {
    const heads = m[1]!.split(',').map((h) => h.trim());
    for (const row of lines(text.slice(m.index + m[0].length, m.index + m[0].length + 20_000))) {
      if (!row.text.includes('\t')) break;
      const from = m.index + m[0].length;
      const record = next();
      split(text, from + row.start, from + row.end, '\t').forEach((c, i) => {
        if (heads[i] && c.text) out.push({ start: c.start, end: c.end, key: heads[i]!, kind: kindOfKey(heads[i]!), record, column: `${m.index}:${i}` });
      });
    }
  }
  return out;
}

const KEY = String.raw`[\p{L}][\p{L}\p{N}_ .'’/#-]{0,39}?`;
/** "key": "value", key=value, Key: value, <key>value</key>. The value goes to its closing quote, or to a mark or the end of the line. */
const PAIR = new RegExp(
  String.raw`(?<![\p{L}\p{N}_.'’/-])(${KEY})(?:["'”’\x60]|\*{1,2}|_{2})?[ \t]*(?:\([^()\n]{1,20}\)[ \t]*)?(?::(?!//)|=>?|\|)[ \t]*(?:(?:\*{1,2}|_{2})[ \t]*)?(?:"([^"\n]{1,160})"|'([^'\n]{1,160})'|“([^”\n]{1,160})”|\x60([^\x60\n]{1,160})\x60|([^\s"'“”\x60\n][^\n"“”\x60|;&{}<>]{0,160}))`,
  'dgu',
);
const TAG = /<([\p{L}_][\p{L}\p{N}_:.-]{1,39})(?:\s[^<>]{0,200})?>([^<>]{1,400})<\//dgu;

function pairs(text: string, next: () => number): Field[] {
  const out: Field[] = [];
  let line = -1;
  let record = 0;
  const add = (key: string, start: number, end: number, quoted: boolean) => {
    // The key may start in the sentence before it: 'the wrong year. Name on portal: …'
    const kind = kindOfKey(key) ?? kindOfKey(key.replace(/^.*[.!?] +(?=\S)/, ''));
    if (!kind) return;
    // Pairs that are more than three lines apart belong to different records
    const breaks = line < 0 ? 9 : (text.slice(line, start).match(/\n/g) ?? []).length;
    if (breaks > 3) record = next();
    line = end;
    const c = cell(text, start, end);
    if (!quoted) cutValue(c, kind);
    if (c.text) out.push({ start: c.start, end: c.end, key, kind, record });
  };
  for (const m of text.matchAll(PAIR)) {
    const i = [2, 3, 4, 5, 6].find((g) => m[g] !== undefined)!;
    const [start, end] = m.indices![i]!;
    // The last words before the mark are the key: 'thanks! patient name: …'
    add(m[1]!, start, end, i < 6);
  }
  for (const m of text.matchAll(TAG)) {
    const value = m[2]!.trim();
    if (value.length <= 160 && !value.includes('\n')) add(m[1]!, ...m.indices![2]!, true);
  }
  return out;
}

const CONTACT = /^(?:item\d+\.)?(FN|N|NICKNAME|ADR|TEL|EMAIL|BDAY)(?:;[^:\n]*)?:(?:tel:|mailto:)?([^\r\n]+)/gim;
const CONTACT_KINDS: Record<string, string> = { FN: 'NAME', N: 'NAME', NICKNAME: 'NAME', ADR: 'ADDRESS', TEL: 'PHONE', EMAIL: 'EMAIL', BDAY: 'BIRTHDATE' };

/** The contacts that a phone or a mail program exports: FN:Mira Oduya, N:Oduya;Mira;;;, ADR;TYPE=home:;;3 Quay Street;Westport */
function contacts(text: string, next: () => number): Field[] {
  if (!/BEGIN:VCARD/i.test(text)) return [];
  const out: Field[] = [];
  const record = next();
  for (const m of text.matchAll(CONTACT)) {
    const key = m[1]!.toUpperCase();
    const start = m.index + m[0].length - m[2]!.length;
    const parts = key === 'N' ? split(text, start, start + m[2]!.length, ';') : [cell(text, start + /^;*/.exec(m[2]!)![0].length, start + m[2]!.length)];
    for (const c of parts) if (c.text) out.push({ start: c.start, end: c.end, key, kind: CONTACT_KINDS[key]!, record });
  }
  return out;
}

/** A value without quotes ends before what follows it: two spaces, a bracket, a dash, a comma (which an address may hold) */
function cutValue(c: Cell, kind: string) {
  const end = (kind === 'ADDRESS' ? / {2,}|\t| (?:[-–—(]|(?:phone|tel|mobile|email|dob|ssn)\b)/i : /,? {2,}|\t|,(?! (?:\p{Lu}[\p{L}'’.-]+$|(?:19|20)\d\d))| [-–—([]|(?<!(?:^|[ .])(?:\p{Lu}|Mr|Mrs|Ms|Mx|Dr|Prof|Rev|St|Jr|Sr|[A-Z][a-z]{2}))\. |\)/u).exec(c.text);
  if (end) c.text = c.text.slice(0, end.index);
  c.text = withoutEnd(c.text, /[\s,.;:)\]}]/);
  c.end = c.start + c.text.length;
}

/** Lines of one form without heads over them, at least three: 'Nguyen, Thanh  88'. Their cells have a column and no key. */
function lists(text: string, next: () => number): Field[] {
  // The lines of a contact are no rows: EMAIL;TYPE=work:…
  if (/BEGIN:VCARD/i.test(text)) return [];
  const out: Field[] = [];
  const rows = lines(text);
  for (const mark of ['\t', '|', ';', '  ', ',']) {
    const cut = rows.map((r) => (r.text.includes(mark) && r.end - r.start < 400 ? (mark === '  ' ? columns(text, r.start, r.end) : split(text, r.start, r.end, mark)) : []));
    for (let i = 0, n: number; i < rows.length; i = n) {
      n = i + 1;
      const size = cut[i]!.length;
      if (size < 2) continue;
      while (n < rows.length && cut[n]!.length === size) n++;
      if (n - i < 3) continue;
      for (let row = i; row < n; row++) {
        const record = next();
        cut[row]!.forEach((c, at) => c.text && out.push({ start: c.start, end: c.end, key: '', kind: null, record, column: `${mark}${i}:${at}` }));
      }
    }
  }
  return out;
}

/** Every value that a column or a key names, and the cells of lists without names */
export function readFields(text: string): Field[] {
  let n = 0;
  const next = () => ++n;
  const out: Field[] = [];
  const taken = new Uint8Array(text.length);
  const heads: Cell[] = [];
  const sure = [...contacts(text, next), ...inserts(text, next), ...tables(text, next, heads)];
  // In 'Staff | Payee | Start' the second is no value of the first
  for (const h of heads) taken.fill(1, h.start, h.end);
  for (const f of [...sure, ...pairs(text, next), ...lists(text, next)]) {
    if (taken.subarray(f.start, f.end).includes(1)) continue;
    taken.fill(1, f.start, f.end);
    out.push(f);
  }
  return out;
}

/** Kinds that show that a record is about a person */
const PERSONAL = new Set(['BIRTHDATE', 'PHONE', 'EMAIL', 'ADDRESS', 'NATIONAL_ID', 'PASSPORT', 'DRIVER_LICENSE', 'GENERIC_ID', 'NAME', 'ZIPCODE', 'ATTRIBUTE', 'VEHICLE_NUMBER', 'USER_ID', 'CARD_NUMBER', 'ACCOUNT_NUMBER']);
/** An account under a key that may hold a name as well: "by": "mira.o" */
const LOGIN = /^(?:[a-z]{2,}[._][a-z]|[a-z][._][a-z]{3,})\d*$/;
const isCard = (value: string) => fits('CARD_NUMBER', value) && validators.luhn!(value);

/** The personal data among the fields. 'name' or 'owner' holds a person only where the record holds something else of one, or two words that read as a name. */
export function findFields(fields: readonly Field[], text: string): Span[] {
  const about = new Set(fields.filter((f) => f.kind && PERSONAL.has(f.kind)).map((f) => f.record));
  const named = (f: Field) => plainKey(f.key).startsWith('check');
  const cards = new Set(fields.filter((f) => f.kind === 'CARD_NUMBER' || (f.kind === 'CVC' && !named(f)) || isCard(text.slice(f.start, f.end))).map((f) => f.record));
  const out: Span[] = [];
  for (const f of fields) {
    const value = text.slice(f.start, f.end);
    const once = ALSO_WORDS.has(value.toLowerCase());
    // The town and the postal code may stand on the line below 'Address: 1411 Heather Glen'. A cell of a table ends where it ends.
    const end = f.kind === 'ADDRESS' && !f.column && /^[ \t]*,?[ \t]*\r?\n/.test(text.slice(f.end, f.end + 9)) ? addressEnd(text, f.end) : f.end;
    const span = (type: string, score: number) => out.push({ start: f.start, end, type, source: 'rule', score, ...(once && { once }) });
    if (f.kind === 'SOMEBODY') {
      if (LOGIN.test(value)) span('USER_ID', 0.8);
      else if (readsAsName(value, about.has(f.record) ? 1 : 2) && !NOT_NAMES.has(value.toLowerCase())) span('NAME', 0.8);
    } else if (f.kind && f.kind !== 'OTHER' && fits(f.kind, value)) {
      // 'expires' and 'check' say something of a card only beside one
      if ((f.kind === 'CARD_EXPIRY' || (f.kind === 'CVC' && named(f))) && !cards.has(f.record)) continue;
      // A 'pan' is the number of a taxpayer or that of a card
      span(isCard(value) ? 'CARD_NUMBER' : f.kind, 0.84);
    }
  }
  return out;
}
