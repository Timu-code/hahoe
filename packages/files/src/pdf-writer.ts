/**
 * Writes a PDF whose pages are pictures, each with its text laid over it unseen, so it can still be
 * searched, copied and read by an AI. Nothing of the original file goes in: no text, fonts or properties.
 */

import type { Box } from './ocr';

export type PicturePage = {
  /** The page as a JPEG */
  jpeg: Uint8Array;
  /** Pixels of the picture */
  width: number;
  height: number;
  /** Size on paper, in points */
  paper: { width: number; height: number };
  text: { box: Box; text: string }[];
};

const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
const num = (n: number) => String(Number(n.toFixed(3)));

/** Says that each character code is its own Unicode number, in ranges that keep to one high byte as the format asks */
function toUnicode(): string {
  const ranges = Array.from({ length: 256 }, (_, high) => `<${hex(high << 8)}> <${hex((high << 8) | 0xff)}> <${hex(high << 8)}>`);
  const blocks: string[] = [];
  for (let i = 0; i < ranges.length; i += 100) {
    const block = ranges.slice(i, i + 100);
    blocks.push(`${block.length} beginbfrange\n${block.join('\n')}\nendbfrange`);
  }
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${blocks.join('\n')}
endcmap
CMapName currentdict /CMap defineresource pop
end
end`;
}

/** Every character of the unseen font is this wide, in thousandths of its size */
const ADVANCE = 500;

export function writePdf(pages: readonly PicturePage[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const put = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, dict: string, stream?: string | Uint8Array) => {
    offsets[id] = length;
    const body = typeof stream === 'string' ? encoder.encode(stream) : stream;
    put(`${id} 0 obj\n${body ? dict.replace(/>>$/, `/Length ${body.length} >>`) : dict}\n`);
    if (body) {
      put('stream\n');
      put(body);
      put('\nendstream\n');
    }
    put('endobj\n');
  };
  const FIRST = 7;
  const pageId = (i: number) => FIRST + i * 3;

  put('%PDF-1.5\n');
  put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`);
  object(3, '<< /Type /Font /Subtype /Type0 /BaseFont /Unseen /Encoding /Identity-H /DescendantFonts [4 0 R] /ToUnicode 6 0 R >>');
  object(4, `<< /Type /Font /Subtype /CIDFontType2 /BaseFont /Unseen /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor 5 0 R /DW ${ADVANCE} >>`);
  object(5, '<< /Type /FontDescriptor /FontName /Unseen /Flags 4 /FontBBox [0 -200 1000 800] /ItalicAngle 0 /Ascent 800 /Descent -200 /CapHeight 700 /StemV 80 >>');
  object(6, '<< >>', toUnicode());

  pages.forEach((page, i) => {
    const { width, height } = page.paper;
    const x = (v: number) => (v * width) / page.width;
    const y = (v: number) => height - (v * height) / page.height;
    const text = page.text.map(({ box, text }) => {
      const size = Math.max(1, (y(box.y0) - y(box.y1)) * 0.8);
      const natural = (text.length * ADVANCE * size) / 1000;
      const codes = Array.from({ length: text.length }, (_, k) => hex(text.charCodeAt(k))).join('');
      // Tr 3 draws nothing; Tz stretches the text over the width it has on the page
      return `BT /F0 ${num(size)} Tf 3 Tr ${num(Math.max(1, ((x(box.x1) - x(box.x0)) / natural) * 100))} Tz ${num(x(box.x0))} ${num(y(box.y1) + size * 0.25)} Td <${codes}> Tj ET`;
    });
    const id = pageId(i);
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(width)} ${num(height)}] /Resources << /XObject << /P ${id + 2} 0 R >> /Font << /F0 3 0 R >> >> /Contents ${id + 1} 0 R >>`);
    object(id + 1, '<< >>', `q ${num(width)} 0 0 ${num(height)} 0 0 cm /P Do Q\n${text.join('\n')}`);
    object(id + 2, `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode >>`, page.jpeg);
  });

  const xref = length;
  const count = FIRST + pages.length * 3;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let id = 1; id < count; id++) put(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
