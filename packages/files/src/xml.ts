/**
 * A small XML reader for the parts of a document, with the position of every tag, attribute value and
 * text, so a part can be edited in place. Unlike DOMParser it runs in workers and in Node for the tests,
 * and leaves everything it does not edit byte for byte as it was.
 */

export type Attribute = { name: string; local: string; value: string; start: number; end: number };
export type Tag = { name: string; uri: string; local: string; start: number; end: number; attributes: Attribute[] };
export type XmlHandler = {
  open(tag: Tag, parent: Tag | undefined): void;
  /** `inner` is where the closing tag starts and `end` is just past it; both are `tag.end` for an empty element */
  close(tag: Tag, inner: number, end: number): void;
  /** `start` and `end` span the text as written, entities and CDATA markup included */
  text(value: string, start: number, end: number): void;
  /** A comment or a processing instruction, but not the XML declaration */
  aside?(start: number, end: number): void;
};

const TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)((?:\s+[^\s=/>]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTRIBUTE = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

/** Walks well-formed XML, resolving each element's namespace */
export function walkXml(xml: string, on: XmlHandler) {
  const tags: Tag[] = [];
  const scopes: Map<string, string>[] = [new Map()];
  let last = 0;
  for (const m of xml.matchAll(TOKEN)) {
    if (m.index > last) on.text(decodeEntities(xml.slice(last, m.index)), last, m.index);
    last = m.index + m[0].length;
    if (m[1] !== undefined) on.text(m[1], m.index, last);
    else if (m[2] !== undefined) {
      const tag = tags.pop();
      scopes.pop();
      if (tag) on.close(tag, m.index, last);
    } else if (m[3] !== undefined) {
      let scope = scopes[scopes.length - 1]!;
      const attributes: Attribute[] = [];
      const offset = m.index + 1 + m[3].length;
      for (const a of (m[4] ?? '').matchAll(ATTRIBUTE)) {
        const [, name = '', double, single] = a;
        const raw = double ?? single ?? '';
        // The value starts after the opening quote, which is the last character before it
        const end = offset + a.index + a[0].length - 1;
        const value = decodeEntities(raw);
        attributes.push({ name, local: name.slice(name.indexOf(':') + 1), value, start: end - raw.length, end });
        if (name !== 'xmlns' && !name.startsWith('xmlns:')) continue;
        if (scope === scopes[scopes.length - 1]) scope = new Map(scope);
        scope.set(name.slice(6), value);
      }
      const colon = m[3].indexOf(':');
      const uri = scope.get(colon < 0 ? '' : m[3].slice(0, colon)) ?? '';
      const tag: Tag = { name: m[3], uri, local: m[3].slice(colon + 1), start: m.index, end: last, attributes };
      on.open(tag, tags[tags.length - 1]);
      if (m[5] === '/') on.close(tag, last, last);
      else {
        tags.push(tag);
        scopes.push(scope);
      }
    } else if (/^<(?:!--|\?(?!xml\s))/.test(m[0])) on.aside?.(m.index, last);
  }
  if (last < xml.length) on.text(decodeEntities(xml.slice(last)), last, xml.length);
}

/** Walks a part with the open elements around each node */
export function visit(
  xml: string,
  on: {
    open?(tag: Tag, around: Tag[]): void;
    close?(tag: Tag, inner: number, end: number): void;
    text?(value: string, start: number, end: number, around: Tag[]): void;
    aside?(start: number, end: number): void;
  },
) {
  const around: Tag[] = [];
  walkXml(xml, {
    open(tag) {
      on.open?.(tag, around);
      around.push(tag);
    },
    close(tag, inner, end) {
      around.pop();
      on.close?.(tag, inner, end);
    },
    text: (value, start, end) => on.text?.(value, start, end, around),
    aside: (start, end) => on.aside?.(start, end),
  });
}

const ENTITY = /&(?:#(\d+)|#x([0-9a-fA-F]+)|(lt|gt|amp|quot|apos));/g;
const NAMED: Record<string, string> = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };

export function decodeEntities(s: string): string {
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

/** Text as XML writes it, in an element or in a double-quoted attribute */
export function escapeXml(s: string, inAttribute = false): string {
  let out = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#xD;');
  if (inAttribute) out = out.replace(/"/g, '&quot;').replace(/\t/g, '&#x9;').replace(/\n/g, '&#xA;');
  return out;
}

export type Edit = { start: number; end: number; text: string };

/** Applies edits that do not overlap; an edit inside a removed range (empty text) is dropped */
export function applyEdits(xml: string, edits: Edit[]): string {
  const sorted = [...edits].sort((a, b) => a.start - b.start || b.end - a.end);
  let out = '';
  let pos = 0;
  for (const e of sorted) {
    if (e.start < pos) continue;
    out += xml.slice(pos, e.start) + e.text;
    pos = e.end;
  }
  return out + xml.slice(pos);
}
