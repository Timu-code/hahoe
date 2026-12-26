import { inflateRawSync } from 'node:zlib';
import { mask, MaskSession, type Span } from '@hahoe/core';
import { ko } from '@hahoe/ko';
import { describe, expect, it } from 'vitest';
import { textFromFile, UnreadableFile } from '../src/documents';
import { maskFile } from '../src/masked-file';
import { restoreFile } from '../src/restored-file';
import { readZip } from '../src/zip';
import { hwpxParagraph, makeDocx, makeHwpx, makeZip, wordParagraph } from './make-documents';

const span = (text: string, value: string, type: string): Span => {
  const start = text.indexOf(value);
  return { start, end: start + value.length, type, source: 'rule', score: 1 };
};

/** A mapping holding 홍길동 as [이름1], 010-1234-5678 as [전화1] and an address with a comma as [주소1] */
function mapping() {
  const session = new MaskSession(ko);
  const text = '홍길동 010-1234-5678 서울시 마포구, 3층';
  mask(text, [span(text, '홍길동', 'NAME'), span(text, '010-1234-5678', 'PHONE'), span(text, '서울시 마포구, 3층', 'ADDRESS')], session);
  return session;
}

const encode = (s: string) => new TextEncoder().encode(s);
/** Text as written, a byte order mark included */
const decode = (bytes: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);

function entry(bytes: Uint8Array<ArrayBuffer>, name: string): string {
  const e = readZip(bytes).get(name)!;
  const view = new DataView(bytes.buffer);
  const start = e.offset + 30 + view.getUint16(e.offset + 26, true) + view.getUint16(e.offset + 28, true);
  const data = bytes.subarray(start, start + e.compressed);
  return (e.method === 8 ? inflateRawSync(data) : Buffer.from(data)).toString('utf8');
}

describe('restoreFile on Word, Excel, PowerPoint and Hangul files', () => {
  it('puts the values back for made-up ones, in the text and the file name', async () => {
    const session = new MaskSession(ko);
    session.standIns = true;
    const bytes = makeDocx(wordParagraph('담당: 홍', '길동 님') + wordParagraph('길동 님 전화는 010-1234-5678'));
    const { text } = await textFromFile({ name: 'a.docx', bytes });
    const spans: Span[] = ['홍길동', '010-1234-5678'].map((v, i) => ({ start: text.indexOf(v), end: text.indexOf(v) + v.length, type: i ? 'PHONE' : 'NAME', source: 'rule', score: 1 }));
    const r = mask(text, spans, session);
    const copy = await maskFile({ name: 'a.docx', bytes }, text, r.spans);
    const masked = (await textFromFile(copy)).text;
    expect(masked).toBe(r.masked);
    expect(masked).not.toMatch(/홍길동|\[/);
    const back = await restoreFile({ name: `${masked.slice(4, 7)}_상담.docx`, bytes: copy.bytes }, session);
    expect((await textFromFile(back)).text).toBe(text);
    expect(back.name).toBe('홍길동_상담 (되돌림).docx');
  });

  it('puts a value back where its placeholder starts, even split over runs, and fixes the particle after it', async () => {
    const body =
      '<w:p><w:r><w:t>담당: [이</w:t></w:r><w:r><w:t>름1]</w:t></w:r><w:r><w:t>가 연락</w:t></w:r></w:p>' +
      wordParagraph('전화 [전화1], 모르는 [이름9]');
    const file = await restoreFile({ name: '[이름1] 보고서 (가림).docx', bytes: makeDocx(body) }, mapping());
    expect(file).toMatchObject({ name: '홍길동 보고서 (되돌림).docx', restored: 2, unknown: ['[이름9]'] });
    expect((await textFromFile({ name: file.name, bytes: file.bytes })).text).toBe('담당: 홍길동이 연락\n전화 010-1234-5678, 모르는 [이름9]');
    // The fixed particle goes in with the value, and the run left with a leading space keeps it
    expect(entry(file.bytes, 'word/document.xml')).toContain(
      '<w:t>담당: 홍길동이</w:t></w:r><w:r><w:t></w:t></w:r><w:r><w:t xml:space="preserve"> 연락</w:t>',
    );
    expect(file.type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  });

  it('restores link targets and alt text too', async () => {
    const rels =
      '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="hyperlink" Target="tel:[전화1]" TargetMode="External"/></Relationships>';
    const body = '<w:p><w:r><w:drawing><wp:docPr id="1" name="그림" descr="[이름1] 사진"/></w:drawing></w:r></w:p>';
    const file = await restoreFile({ name: 'a.docx', bytes: makeDocx(body, { extra: { 'word/_rels/document.xml.rels': rels } }) }, mapping());
    expect(entry(file.bytes, 'word/_rels/document.xml.rels')).toContain('Target="tel:010-1234-5678"');
    expect(entry(file.bytes, 'word/document.xml')).toContain('descr="홍길동 사진"');
    expect(file.restored).toBe(2);
  });

  it('restores the strings, rich text and formula results of a spreadsheet', async () => {
    const sheet =
      '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1">' +
      '<c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>[전화1]</t></is></c>' +
      '<c r="C1" t="str"><f>"[이름1]"&amp;"님"</f><v>[이름1]님</v></c></row></sheetData></worksheet>';
    const strings =
      '<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<si><r><t>[이</t></r><r><rPr><b/></rPr><t>름1]</t></r></si><si><t>[주소1]</t></si></sst>';
    const xlsx = makeZip({ 'xl/worksheets/sheet1.xml': sheet, 'xl/sharedStrings.xml': strings });
    const file = await restoreFile({ name: '명단.xlsx', bytes: xlsx }, mapping());
    expect(entry(file.bytes, 'xl/sharedStrings.xml')).toContain('<si><r><t>홍길동</t></r><r><rPr><b/></rPr><t></t></r></si><si><t>서울시 마포구, 3층</t></si>');
    expect(entry(file.bytes, 'xl/worksheets/sheet1.xml')).toContain('<is><t>010-1234-5678</t></is>');
    expect(entry(file.bytes, 'xl/worksheets/sheet1.xml')).toContain('<f>"홍길동"&amp;"님"</f><v>홍길동님</v>');
    expect(file).toMatchObject({ restored: 5, type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  });

  it('restores the text of slides', async () => {
    const slide =
      '<?xml version="1.0"?><p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"' +
      ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:txBody>' +
      '<a:p><a:r><a:t>발표자 [이름1]</a:t></a:r></a:p>\n  <a:p><a:r><a:t>[전화1]</a:t></a:r></a:p></p:txBody></p:sld>';
    const file = await restoreFile({ name: '발표.pptx', bytes: makeZip({ 'ppt/slides/slide1.xml': slide }) }, mapping());
    expect(entry(file.bytes, 'ppt/slides/slide1.xml')).toContain('<a:t>발표자 홍길동</a:t></a:r></a:p>\n  <a:p><a:r><a:t>010-1234-5678</a:t>');
  });

  it('leaves the line layout of a changed Hangul section for Hangul to redo', async () => {
    const lines = '<hp:linesegarray><hp:lineseg textpos="0"/></hp:linesegarray>';
    const hwpx = makeHwpx({ section0: hwpxParagraph('[이름1] 님') + lines, section1: hwpxParagraph('그대로') + lines });
    const file = await restoreFile({ name: '공문.hwpx', bytes: hwpx }, mapping());
    expect(entry(file.bytes, 'Contents/section0.xml')).not.toContain('linesegarray');
    expect(entry(file.bytes, 'Contents/section1.xml')).toContain('linesegarray');
    expect((await textFromFile({ name: file.name, bytes: file.bytes })).text).toBe('홍길동 님\n그대로');
  });

  it('gives back the original text of a file it masked', async () => {
    const text = '홍길동 님(010-1234-5678)의 주소는 서울시 마포구, 3층입니다.';
    const session = new MaskSession(ko);
    const original = makeDocx(wordParagraph('홍길', '동 님(010-1234-5678)의 주소는 서울시 마포구, 3층입니다.'));
    const result = mask(text, [span(text, '홍길동', 'NAME'), span(text, '010-1234-5678', 'PHONE'), span(text, '서울시 마포구, 3층', 'ADDRESS')], session);
    const masked = await maskFile({ name: 'a.docx', bytes: original }, text, result.spans);
    const restored = await restoreFile({ name: masked.name, bytes: masked.bytes }, session);
    expect(restored.name).toBe('a (되돌림).docx');
    expect((await textFromFile({ name: restored.name, bytes: restored.bytes })).text).toBe(text);
  });

  it('returns the file as it was when it holds no placeholder', async () => {
    const bytes = makeDocx(wordParagraph('자리표시자 없음'));
    const file = await restoreFile({ name: 'a.docx', bytes }, mapping());
    expect(file).toMatchObject({ restored: 0, unknown: [] });
    expect(file.bytes).toBe(bytes);
  });
});

describe('restoreFile on text files', () => {
  const restoreText = async (name: string, text: string) => {
    const file = await restoreFile({ name, bytes: encode(text) }, mapping());
    return { ...file, text: decode(file.bytes) };
  };

  it('keeps the line ends, and reads the brackets Markdown escapes', async () => {
    expect(await restoreText('답변.md', '- \\[이름1\\]: [전화1]\r\n- [이름2]\r\n')).toMatchObject({
      text: '- 홍길동: 010-1234-5678\r\n- [이름2]\r\n',
      restored: 2,
      unknown: ['[이름2]'],
      type: 'text/markdown',
    });
  });

  it('escapes the values for HTML and JSON', async () => {
    const session = new MaskSession(ko);
    mask('A&B "회사"', [{ start: 0, end: 10, type: 'CUSTOM', source: 'user', score: 1 }], session);
    const tag = session.entries[0]!.tag;
    const html = await restoreFile({ name: 'a.html', bytes: encode(`<p title="${tag}">${tag}</p>`) }, session);
    expect(decode(html.bytes)).toBe('<p title="A&amp;B &quot;회사&quot;">A&amp;B &quot;회사&quot;</p>');
    const json = await restoreFile({ name: 'a.json', bytes: encode(`{"name": "${tag}"}`) }, session);
    expect(JSON.parse(decode(json.bytes))).toEqual({ name: 'A&B "회사"' });
  });

  it('escapes what only looks escaped', async () => {
    const session = new MaskSession(ko);
    mask('&copy; a"b""c', [{ start: 0, end: 13, type: 'CUSTOM', source: 'user', score: 1 }], session);
    const tag = session.entries[0]!.tag;
    // XML does not know &copy;
    const xml = await restoreFile({ name: 'a.xml', bytes: encode(`<p>${tag}</p>`) }, session);
    expect(decode(xml.bytes)).toBe('<p>&amp;copy; a&quot;b&quot;&quot;c</p>');
    const csv = await restoreFile({ name: 'a.csv', bytes: encode(`"${tag}",1`) }, session);
    expect(decode(csv.bytes)).toBe('\ufeff"&copy; a""b""""c",1');
    // HTML does, so there the value was masked as it is written
    const html = await restoreFile({ name: 'a.html', bytes: encode(`<p>${tag}</p>`) }, session);
    expect(decode(html.bytes)).toBe('<p>&copy; a&quot;b&quot;&quot;c</p>');
  });

  it('quotes a CSV field when its value holds a comma, and keeps the other columns', async () => {
    const csv = '이름,주소,메모\r\n[이름1],[주소1],"말하길 ""[이름1]"""\r\n[이름1]님,"[전화1]",끝';
    const { text, restored } = await restoreText('명단.csv', csv);
    expect(text).toBe('﻿이름,주소,메모\r\n홍길동,"서울시 마포구, 3층","말하길 ""홍길동"""\r\n홍길동님,"010-1234-5678",끝');
    expect(restored).toBe(5);
  });

  it('takes a field with very many placeholders it does not know', async () => {
    const many = '[IP1]'.repeat(200_000);
    const r = await restoreFile({ name: 'a.csv', bytes: encode(`${many},[이름1]\n`) }, mapping());
    expect(r.restored).toBe(1);
    expect(r.unknown).toEqual(['[IP1]']);
  });

  it('splits a TSV file at tabs', async () => {
    expect((await restoreText('a.tsv', '[주소1]\t[이름1]\n')).text).toBe('﻿서울시 마포구, 3층\t홍길동\n');
  });
});

describe('restoreFile on files it cannot restore', () => {
  it('names PDF, HWP and unknown files', async () => {
    const reason = (name: string, bytes: Uint8Array<ArrayBuffer>) =>
      restoreFile({ name, bytes }, mapping()).then(
        () => 'restored',
        (err) => (err instanceof UnreadableFile ? err.reason : String(err)),
      );
    expect(await reason('a.pdf', encode('%PDF-1.7'))).toBe('pdf');
    expect(await reason('a.hwp', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toBe('hwp');
    expect(await reason('a.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('unknown');
    expect(await reason('a.docx', encode('PK\x03\x04 broken'))).toBe('broken');
  });
});

describe('restoreFile on a large table', () => {
  it('takes a moment, not one search through the mapping for each cell', async () => {
    const session = new MaskSession(ko);
    session.standIns = true;
    const tags = Array.from({ length: 1000 }, (_, i) => session.tagFor(`user${i}@naver.com`, 'EMAIL'));
    const row = (i: number, value: string) => `${i},${value},메모,완료\n`;
    const rows = Array.from({ length: 20000 }, (_, i) => i);
    const begun = performance.now();
    const file = await restoreFile({ name: 'a.csv', bytes: encode(rows.map((i) => row(i, tags[i % 1000]!)).join('')) }, session);
    // It took 40 seconds when every cell went through the mapping again
    expect(performance.now() - begun).toBeLessThan(5000);
    // Without the byte order mark Excel needs
    expect(new TextDecoder().decode(file.bytes)).toBe(rows.map((i) => row(i, `user${i % 1000}@naver.com`)).join(''));
  });
});
