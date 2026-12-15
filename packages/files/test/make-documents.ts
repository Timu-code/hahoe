import { crc32, deflateRawSync } from 'node:zlib';

/** A zip file for tests, laid out like any archiver writes it: local headers, then the central directory */
export function makeZip(
  files: Record<string, string | Uint8Array>,
  { deflate = true, encrypted = false, stored = [] as string[] } = {},
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = typeof content === 'string' ? encoder.encode(content) : content;
    const packed = deflate && !stored.includes(name);
    const data = packed ? new Uint8Array(deflateRawSync(raw)) : raw;
    const nameBytes = encoder.encode(name);
    const flags = 0x800 | (encrypted ? 1 : 0); // UTF-8 names
    const method = packed ? 8 : 0;
    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, flags, true);
    l.setUint16(8, method, true);
    l.setUint32(14, crc32(raw), true);
    l.setUint32(18, data.length, true);
    l.setUint32(22, raw.length, true);
    l.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    const central = new Uint8Array(46 + nameBytes.length);
    const c = new DataView(central.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, flags, true);
    c.setUint16(10, method, true);
    c.setUint32(16, crc32(raw), true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, raw.length, true);
    c.setUint16(28, nameBytes.length, true);
    c.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const directorySize = centrals.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, centrals.length, true);
  e.setUint16(10, centrals.length, true);
  e.setUint32(12, directorySize, true);
  e.setUint32(16, offset, true);
  const out = new Uint8Array(offset + directorySize + end.length);
  let at = 0;
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

const WORD_PREFIXES =
  ` xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"` +
  ` xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" xmlns:v="urn:schemas-microsoft-com:vml"` +
  ` xmlns:o="urn:schemas-microsoft-com:office:office"` +
  ` xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"` +
  ` xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"` +
  ` xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"` +
  ` xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"`;

/** A Word part, as w:document, w:hdr or w:footnotes, with the prefixes declared as Word does */
export const wordPart = (root: string, content: string, ns = WORD_NS) =>
  `${XML}<w:${root} xmlns:w="${ns}"${WORD_PREFIXES}>${content}</w:${root}>`;

/** A DOCX holding the given body XML, plus any other parts */
export function makeDocx(body: string, { ns = WORD_NS, deflate = true, extra = {} as Record<string, string | Uint8Array> } = {}) {
  return makeZip(
    {
      '[Content_Types].xml': `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>`,
      'word/document.xml': wordPart('document', `<w:body>${body}</w:body>`, ns),
      ...extra,
    },
    { deflate },
  );
}

/** A Word paragraph with one run per text */
export const wordParagraph = (...texts: string[]) =>
  `<w:p>${texts.map((t) => `<w:r><w:t xml:space="preserve">${t}</w:t></w:r>`).join('')}</w:p>`;

/** An HWPX whose sections hold the given XML, plus any other parts. The mimetype comes first, stored, as Hangul writes it. */
export function makeHwpx(sections: Record<string, string>, extra: Record<string, string | Uint8Array> = {}) {
  const files: Record<string, string | Uint8Array> = { mimetype: 'application/hwp+zip' };
  for (const [name, body] of Object.entries(sections)) {
    files[`Contents/${name}.xml`] =
      `${XML}<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section"` +
      ` xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">${body}</hs:sec>`;
  }
  return makeZip({ ...files, ...extra }, { stored: ['mimetype'] });
}

/** An HWPX paragraph whose one run holds the given hp:t content */
export const hwpxParagraph = (content: string) =>
  `<hp:p id="0" paraPrIDRef="0" styleIDRef="0"><hp:run charPrIDRef="0"><hp:t>${content}</hp:t></hp:run></hp:p>`;
