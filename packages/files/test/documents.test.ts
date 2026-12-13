import { describe, expect, it } from 'vitest';
import { MAX_FILE_BYTES, textFromFile, tidy, UnreadableFile } from '../src/documents';
import { hwpxParagraph, makeDocx, makeHwpx, makeZip, wordParagraph, wordPart } from './make-documents';

const read = (name: string, bytes: Uint8Array<ArrayBuffer>, type = '') => textFromFile({ name, type, bytes });

/** Why a file cannot be read, or 'read' when it can */
async function reason(name: string, bytes: Uint8Array<ArrayBuffer>, limits?: { xmlBytes: number }) {
  try {
    await textFromFile({ name, bytes }, limits);
    return 'read';
  } catch (err) {
    return err instanceof UnreadableFile ? err.reason : String(err);
  }
}

const bytesOf = (...parts: (number[] | string)[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? [...new TextEncoder().encode(p)] : p)));

describe('textFromFile on Word files', () => {
  it('joins the runs of a paragraph and puts each paragraph on its own line', async () => {
    const file = makeDocx(wordParagraph('홍', '길동 님의 연락처는') + wordParagraph('010-1234-5678입니다.'));
    expect(await read('회의록.docx', file)).toEqual({ kind: 'docx', text: '홍길동 님의 연락처는\n010-1234-5678입니다.' });
  });

  it('reads tabs and breaks inside a run, but not the tab stops of a paragraph', async () => {
    const body =
      '<w:p><w:pPr><w:tabs><w:tab w:val="left" w:pos="720"/></w:tabs></w:pPr>' +
      '<w:r><w:t>이름</w:t><w:tab/><w:t>김철수</w:t><w:br/><w:t>주소</w:t></w:r></w:p>';
    expect((await read('a.docx', makeDocx(body))).text).toBe('이름\t김철수\n주소');
  });

  it('puts a table row on one line with its cells split by tabs, and drops rows of empty cells', async () => {
    const row = (...cells: string[]) => `<w:tr>${cells.map((c) => `<w:tc>${wordParagraph(c)}</w:tc>`).join('')}</w:tr>`;
    const body = `<w:tbl>${row('', '')}${row('이름', '김철수')}${row('전화', '010-1234-5678')}</w:tbl>${wordParagraph('끝')}`;
    expect((await read('a.docx', makeDocx(body))).text).toBe('이름\t김철수\n전화\t010-1234-5678\n끝');
  });

  it('leaves out deleted text, field codes and the second copy of a text box', async () => {
    const box = `<w:txbxContent>${wordParagraph('상자 속 글')}</w:txbxContent>`;
    const body =
      '<w:p><w:r><w:t>남은 글</w:t></w:r><w:del><w:r><w:delText>지운 글</w:delText></w:r></w:del>' +
      '<w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
      `<w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx>${box}</wps:txbx></w:drawing></mc:Choice>` +
      `<mc:Fallback><w:pict><v:textbox>${box}</v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`;
    const { text } = await read('a.docx', makeDocx(body));
    expect(text).toContain('남은 글');
    expect(text).not.toContain('지운 글');
    expect(text).not.toContain('PAGE');
    expect(text.split('상자 속 글')).toHaveLength(2);
  });

  it('reads moved text once, where it was moved to', async () => {
    const body =
      `<w:moveFrom w:id="1" w:author="a">${wordParagraph('옮긴 글')}</w:moveFrom>` +
      wordParagraph('중간') +
      `<w:moveTo w:id="2" w:author="a">${wordParagraph('옮긴 글')}</w:moveTo>`;
    expect((await read('a.docx', makeDocx(body))).text).toBe('중간\n옮긴 글');
  });

  it('reads the headers, notes and footers in the order a page shows them', async () => {
    const file = makeDocx(wordParagraph('본문'), {
      extra: {
        'word/footer1.xml': wordPart('ftr', wordParagraph('꼬리말')),
        'word/endnotes.xml': wordPart('endnotes', `<w:endnote w:id="1">${wordParagraph('미주')}</w:endnote>`),
        'word/footnotes.xml': wordPart('footnotes', `<w:footnote w:id="1">${wordParagraph('각주')}</w:footnote>`),
        'word/header2.xml': wordPart('hdr', wordParagraph('둘째 머리말')),
        'word/header1.xml': wordPart('hdr', wordParagraph('첫째 머리말')),
        'word/header3.xml': wordPart('hdr', ''),
      },
    });
    expect((await read('a.docx', file)).text).toBe('첫째 머리말\n\n둘째 머리말\n\n본문\n\n각주\n\n미주\n\n꼬리말');
  });

  it('decodes character references', async () => {
    const file = makeDocx(wordParagraph('A &amp; B &lt;고객&gt; &#54861;&#xAE38;동 &quot;님&quot;'));
    expect((await read('a.docx', file)).text).toBe('A & B <고객> 홍길동 "님"');
  });

  it('reads stored as well as deflated parts, and the strict Word namespace', async () => {
    expect((await read('a.docx', makeDocx(wordParagraph('저장만 한 글'), { deflate: false }))).text).toBe('저장만 한 글');
    const strict = makeDocx(wordParagraph('엄격한 형식'), { ns: 'http://purl.oclc.org/ooxml/wordprocessingml/main' });
    expect((await read('a.docx', strict)).text).toBe('엄격한 형식');
  });
});

describe('textFromFile on Hangul files', () => {
  it('reads the sections in their number order', async () => {
    const file = makeHwpx({
      section0: hwpxParagraph('첫째'),
      section10: hwpxParagraph('열한째'),
      section1: hwpxParagraph('둘째'),
      section2: hwpxParagraph('셋째'),
    });
    expect(await read('공문.hwpx', file)).toEqual({ kind: 'hwpx', text: '첫째\n둘째\n셋째\n열한째' });
  });

  it('reads the master pages after the sections', async () => {
    const master =
      '<masterPage xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph"><hp:subList>' +
      hwpxParagraph('바탕쪽 글') +
      '</hp:subList></masterPage>';
    const file = makeHwpx({ section0: hwpxParagraph('본문') }, { 'Contents/masterpage0.xml': master });
    expect((await read('a.hwpx', file)).text).toBe('본문\n바탕쪽 글');
  });

  it('reads tabs, line breaks and special spaces inside the text', async () => {
    const t = '이름<hp:tab width="4000" leader="0" type="1"/>김철수<hp:lineBreak/>전화<hp:nbSpace/>010-1234-5678';
    expect((await read('a.hwpx', makeHwpx({ section0: hwpxParagraph(t) }))).text).toBe('이름\t김철수\n전화 010-1234-5678');
  });

  it('puts a table row on one line with its cells split by tabs', async () => {
    const cell = (text: string) => `<hp:tc><hp:subList>${hwpxParagraph(text)}</hp:subList></hp:tc>`;
    const table = `<hp:tbl><hp:tr>${cell('이름')}${cell('김철수')}</hp:tr><hp:tr>${cell('전화')}${cell('010-1234-5678')}</hp:tr></hp:tbl>`;
    const body = `<hp:p><hp:run>${table}</hp:run></hp:p>${hwpxParagraph('끝')}`;
    expect((await read('a.hwpx', makeHwpx({ section0: body }))).text).toBe('이름\t김철수\n전화\t010-1234-5678\n\n끝');
  });

  it('reads only the case where a switch also offers a default', async () => {
    const body = `<hp:switch><hp:case>${hwpxParagraph('새 형식')}</hp:case><hp:default>${hwpxParagraph('옛 형식')}</hp:default></hp:switch>`;
    expect((await read('a.hwpx', makeHwpx({ section0: body }))).text).toBe('새 형식');
  });

  it('refuses a file with a password', async () => {
    const manifest = '<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><odf:file-entry><odf:encryption-data/></odf:file-entry></odf:manifest>';
    expect(await reason('a.hwpx', makeHwpx({ section0: hwpxParagraph('비밀') }, { 'META-INF/manifest.xml': manifest }))).toBe('broken');
  });
});

describe('textFromFile on other files', () => {
  it('reads text files in UTF-8, UTF-16 and the older Korean encoding', async () => {
    expect(await read('메모.txt', bytesOf([0xef, 0xbb, 0xbf], '김철수 010-1234-5678'))).toEqual({ kind: 'text', text: '김철수 010-1234-5678' });
    expect((await read('a.txt', bytesOf([0xff, 0xfe, 0x4d, 0xd6, 0x38, 0xae])))).toEqual({ kind: 'text', text: '홍길' });
    expect((await read('a.txt', bytesOf([0xc8, 0xab, 0xb1, 0xe6, 0xb5, 0xbf]))).text).toBe('홍길동');
    expect((await read('notes', bytesOf('plain'), 'text/plain')).text).toBe('plain');
  });

  it('ends lines as a text box does, in text files and documents alike', async () => {
    expect((await read('a.txt', bytesOf('가\r\n나\r다\n'))).text).toBe('가\n나\n다\n');
    expect((await read('a.docx', makeDocx(wordParagraph('가&#13;&#10;나'))))).toMatchObject({ text: '가\n나' });
  });

  it('names the formats it cannot read yet', async () => {
    const compound = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0];
    expect(await reason('보고서.hwp', bytesOf(compound))).toBe('hwp');
    expect(await reason('보고서.doc', bytesOf(compound))).toBe('doc');
    expect(await reason('보고서.bin', bytesOf(compound))).toBe('unknown');
    expect(await reason('옛 문서.hwp', bytesOf('HWP Document File V3.00'))).toBe('hwp');
    expect(await reason('스캔.pdf', bytesOf('%PDF-1.7\n'))).toBe('pdf');
    expect(await reason('표.xlsx', makeZip({ 'xl/workbook.xml': '<workbook/>' }))).toBe('unknown');
    expect(await reason('사진.png', bytesOf([0x89], 'PNG'))).toBe('unknown');
  });

  it('refuses a damaged, encrypted or oversized file', async () => {
    const file = makeDocx(wordParagraph('글'));
    expect(await reason('a.docx', file.slice(0, file.length / 2))).toBe('broken');
    expect(await reason('a.docx', makeZip({ 'word/document.xml': 'x' }, { encrypted: true }))).toBe('broken');
    expect(await reason('a.docx', makeZip({ 'word/document.xml': 'not xml' }))).toBe('broken');
    expect(await reason('a.docx', makeDocx(wordParagraph('가'.repeat(2000))), { xmlBytes: 1000 })).toBe('too-big');
    expect(await reason('a.docx', new Uint8Array(MAX_FILE_BYTES + 1))).toBe('too-big');
  });
});

describe('tidy', () => {
  const regexTidy = (text: string) =>
    text
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/^\n+/, '')
      .trimEnd();

  it('drops what the plain replacements would, and maps each character left to where it was', () => {
    const alphabet = [' ', '\t', '\n', '\n', '\r', '가', 'a', '\u00a0', '\u2028'];
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31);
    for (let n = 0; n < 2000; n++) {
      const raw = Array.from({ length: next() % 24 }, () => alphabet[next() % alphabet.length]).join('');
      const { text, map } = tidy(raw);
      expect(text, JSON.stringify(raw)).toBe(regexTidy(raw));
      expect([...text].every((c, i) => raw[map[i]!] === c)).toBe(true);
      expect(map[text.length]).toBe(raw.length);
    }
  });
});
