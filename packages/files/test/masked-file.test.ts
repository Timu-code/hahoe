import { crc32, inflateRawSync } from 'node:zlib';
import { mask, MaskSession, type Span } from '@hahoe/core';
import { ko } from '@hahoe/ko';
import { describe, expect, it } from 'vitest';
import { textFromFile } from '../src/documents';
import { maskedName, maskFile, maskName, nameText, TextChanged } from '../src/masked-file';
import { readZip, rewriteZip } from '../src/zip';
import { hwpxParagraph, makeDocx, makeHwpx, makeZip, wordPart, wordParagraph } from './make-documents';

/** Every copy of each value, as the page would find them */
function spansOf(text: string, values: [string, string][]): Span[] {
  const spans: Span[] = [];
  for (const [value, type] of values) {
    for (let at = text.indexOf(value); at >= 0; at = text.indexOf(value, at + value.length)) {
      spans.push({ start: at, end: at + value.length, type, source: 'rule', score: 1 });
    }
  }
  return spans;
}

/** Opens a file, masks the values in its text, and saves the masked copy, as the page does */
async function maskValues(name: string, bytes: Uint8Array<ArrayBuffer>, values: [string, string][]) {
  const { text } = await textFromFile({ name, bytes });
  const result = mask(text, spansOf(text, values), new MaskSession(ko));
  const file = await maskFile({ name, bytes }, text, result.spans);
  return { text, masked: result.masked, file, reread: (await textFromFile({ name: file.name, bytes: file.bytes })).text };
}

/** The entries of a zip, unpacked by Node and checked against their CRCs, in the order they are stored */
function unzip(bytes: Uint8Array<ArrayBuffer>) {
  const files = new Map<string, { data: Buffer; method: number }>();
  for (const entry of [...readZip(bytes).values()].sort((a, b) => a.offset - b.offset)) {
    const view = new DataView(bytes.buffer);
    const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
    const stored = bytes.subarray(start, start + entry.compressed);
    const data = entry.method === 8 ? inflateRawSync(stored) : Buffer.from(stored);
    expect(crc32(data) >>> 0, entry.name).toBe(entry.crc);
    expect(data.length, entry.name).toBe(entry.size);
    files.set(entry.name, { data, method: entry.method });
  }
  return files;
}

const textOf = (bytes: Uint8Array<ArrayBuffer>, name: string) => unzip(bytes).get(name)!.data.toString('utf8');
const allText = (bytes: Uint8Array<ArrayBuffer>) => [...unzip(bytes).values()].map((f) => f.data.toString('utf8')).join('\n');

const NAME: [string, string] = ['홍길동', 'NAME'];
const PHONE: [string, string] = ['010-1234-5678', 'PHONE'];
const EMAIL: [string, string] = ['hong@example.com', 'EMAIL'];

const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

describe('maskFile on Word files', () => {
  it('masks a value split over runs, and reads back as the masked text', async () => {
    const body =
      wordParagraph('담당: 홍', '길동 님') +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>연락처</w:t></w:r></w:p></w:tc>' +
      '<w:tc><w:p><w:r><w:t>010-1234-</w:t></w:r><w:r><w:t>5678</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      wordParagraph('홍길동 &amp; 동료');
    const { masked, file, reread } = await maskValues('회의록.docx', makeDocx(body), [NAME, PHONE]);
    expect(masked).toBe('담당: [이름1] 님\n연락처\t[전화1]\n[이름1] & 동료');
    expect(reread).toBe(masked);
    const xml = textOf(file.bytes, 'word/document.xml');
    expect(xml).toContain('<w:t xml:space="preserve">담당: [이름1]</w:t>');
    expect(xml).toContain('<w:t xml:space="preserve"> 님</w:t>');
    expect(xml).toContain('[이름1] &amp; 동료');
    expect(file.type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  });

  it('keeps the space Word would drop at the end of a run that lost its value', async () => {
    const body = '<w:p><w:r><w:t>님 홍</w:t></w:r><w:r><w:t>길동</w:t></w:r><w:r><w:t>길동 님</w:t></w:r></w:p>';
    const { file, reread, masked } = await maskValues('a.docx', makeDocx(body), [['홍길동길동', 'NAME']]);
    expect(reread).toBe(masked);
    expect(textOf(file.bytes, 'word/document.xml')).toContain('<w:r><w:t xml:space="preserve"> 님</w:t></w:r>');
  });

  it('drops a tab or break inside a value, and keeps the paragraphs around it', async () => {
    const body = '<w:p><w:r><w:t>서울</w:t><w:tab/><w:t>강남구</w:t></w:r></w:p>' + wordParagraph('끝');
    const { file, reread, masked } = await maskValues('a.docx', makeDocx(body), [['서울\t강남구', 'ADDRESS']]);
    expect(masked).toBe('[주소1]\n끝');
    expect(reread).toBe(masked);
    expect(textOf(file.bytes, 'word/document.xml')).not.toContain('<w:tab/>');
  });

  it('reads and masks the headers, footnotes and footers, in the order a page shows them', async () => {
    const file = makeDocx(wordParagraph('본문의 홍길동'), {
      extra: {
        'word/header1.xml': wordPart('hdr', wordParagraph('머리말 010-1234-5678')),
        'word/footnotes.xml': wordPart('footnotes', `<w:footnote w:id="1">${wordParagraph('각주 홍길동')}</w:footnote>`),
        'word/footer1.xml': wordPart('ftr', wordParagraph('꼬리말')),
      },
    });
    const { text, masked, reread } = await maskValues('a.docx', file, [NAME, PHONE]);
    expect(text).toBe('머리말 010-1234-5678\n\n본문의 홍길동\n\n각주 홍길동\n\n꼬리말');
    expect(reread).toBe(masked);
    expect(reread).not.toContain('홍길동');
  });

  it('accepts tracked changes, and leaves out comments, properties, custom data and the page picture', async () => {
    const body =
      '<w:p><w:commentRangeStart w:id="0"/>' +
      '<w:ins w:id="1" w:author="홍길동" w:date="2026-01-01T00:00:00Z"><w:r><w:t>새로 넣은 글</w:t></w:r></w:ins>' +
      '<w:del w:id="2" w:author="홍길동"><w:r><w:delText>지운 홍길동 010-9999-0000</w:delText></w:r></w:del>' +
      '<w:commentRangeEnd w:id="0"/><w:r><w:commentReference w:id="0"/></w:r></w:p>' +
      '<w:p><w:r><w:rPr><w:b/><w:rPrChange w:id="3" w:author="홍길동"><w:rPr/></w:rPrChange></w:rPr><w:t>홍길동</w:t></w:r>' +
      '<w:fldSimple w:instr=" HYPERLINK &quot;mailto:hong@example.com&quot; "><w:r><w:t>hong@example.com</w:t></w:r></w:fldSimple>' +
      '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> MERGEFIELD 홍길동 </w:instrText></w:r></w:p>' +
      '<w:p><w:r><w:drawing><wp:inline><wp:docPr id="1" name="홍길동 사진.jpg" descr="홍길동 증명사진" title="사진"/>' +
      '<a:graphic><a:graphicData><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="홍길동.jpg" descr="얼굴"/></pic:nvPicPr></pic:pic>' +
      '</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>' +
      '<w:p><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>' +
      wordParagraph('상자 속 글') +
      '</w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape alt="홍길동"><v:textbox><w:txbxContent>' +
      wordParagraph('상자 속 글 홍길동 따로 적힘') +
      '</w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>';
    const original = makeDocx(body, {
      extra: {
        '[Content_Types].xml':
          '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="jpeg" ContentType="image/jpeg"/>' +
          '<Override PartName="/word/document.xml" ContentType="a"/><Override PartName="/word/comments.xml" ContentType="b"/>' +
          '<Override PartName="/docProps/core.xml" ContentType="c"/><Override PartName="/customXml/itemProps1.xml" ContentType="d"/></Types>',
        '_rels/.rels':
          '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          `<Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/>` +
          `<Relationship Id="rId2" Type="${R}/metadata/thumbnail" Target="docProps/thumbnail.jpeg"/>` +
          `<Relationship Id="rId3" Type="${R}/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
        'word/_rels/document.xml.rels':
          '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          `<Relationship Id="rId1" Type="${R}/comments" Target="comments.xml"/>` +
          `<Relationship Id="rId2" Type="${R}/hyperlink" Target="mailto:hong@example.com" TargetMode="External"/>` +
          `<Relationship Id="rId3" Type="${R}/customXml" Target="../customXml/item1.xml"/>` +
          `<Relationship Id="rId4" Type="${R}/settings" Target="settings.xml"/></Relationships>`,
        'word/comments.xml': wordPart('comments', `<w:comment w:id="0" w:author="홍길동">${wordParagraph('확인 바람')}</w:comment>`),
        'word/_rels/comments.xml.rels': '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
        'word/people.xml': '<?xml version="1.0"?><w15:people xmlns:w15="w15"><w15:person w15:author="홍길동"/></w15:people>',
        'word/settings.xml': wordPart(
          'settings',
          '<w:attachedTemplate r:id="rId1"/><w:docVars><w:docVar w:name="담당" w:val="홍길동"/></w:docVars><w:zoom w:percent="100"/>',
        ),
        'word/_rels/settings.xml.rels':
          '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          `<Relationship Id="rId1" Type="${R}/attachedTemplate" Target="file:///C:/Users/홍길동/Normal.dotm" TargetMode="External"/></Relationships>`,
        'docProps/core.xml':
          '<?xml version="1.0"?><cp:coreProperties xmlns:cp="cp" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
          '<dc:creator>홍길동</dc:creator><cp:lastModifiedBy>홍길동</cp:lastModifiedBy></cp:coreProperties>',
        'docProps/app.xml': '<?xml version="1.0"?><Properties xmlns="p"><Company>홍길동 상사</Company></Properties>',
        'docProps/thumbnail.jpeg': new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]),
        'customXml/item1.xml': '<?xml version="1.0"?><data><owner>홍길동</owner></data>',
        'customXml/itemProps1.xml': '<?xml version="1.0"?><ds:datastoreItem xmlns:ds="ds"/>',
      },
    });
    const { file, masked, reread } = await maskValues('보고서.docx', original, [NAME, EMAIL]);
    // The paragraph with the picture is empty
    expect(masked).toBe('새로 넣은 글\n[이름1][이메일1]\n\n상자 속 글');
    expect(reread).toBe(masked);
    const files = unzip(file.bytes);
    for (const gone of [
      'word/comments.xml',
      'word/_rels/comments.xml.rels',
      'word/people.xml',
      'docProps/thumbnail.jpeg',
      'customXml/item1.xml',
      'customXml/itemProps1.xml',
    ]) {
      expect(files.has(gone), gone).toBe(false);
    }
    const all = allText(file.bytes);
    for (const leak of ['홍길동', 'hong@example.com', '010-9999-0000', '확인 바람', 'Normal.dotm', '증명사진', '얼굴']) {
      expect(all, leak).not.toContain(leak);
    }
    const xml = textOf(file.bytes, 'word/document.xml');
    expect(xml).toContain('<w:r><w:t>새로 넣은 글</w:t></w:r>');
    expect(xml).not.toMatch(/<w:ins\b|<w:del\b|rPrChange|comment|mc:Fallback/);
    expect(xml).toContain('mailto:[이메일1]');
    expect(xml).toContain('MERGEFIELD [이름1]');
    expect(textOf(file.bytes, 'word/settings.xml')).toContain('<w:zoom w:percent="100"/>');
    expect(textOf(file.bytes, 'word/_rels/document.xml.rels')).toContain('Target="mailto:[이메일1]"');
    expect(textOf(file.bytes, 'word/_rels/document.xml.rels')).toContain('Target="settings.xml"');
    expect(textOf(file.bytes, '_rels/.rels')).toContain('Target="docProps/core.xml"');
    expect(textOf(file.bytes, '[Content_Types].xml')).toContain('/docProps/core.xml');
    expect(textOf(file.bytes, '[Content_Types].xml')).not.toMatch(/comments|customXml/);
  });

  it('masks a value in comments, in links that write it as %ED%99%8D, and in the names of pictures', async () => {
    const encoded = encodeURIComponent('홍길동');
    const rels = (...lines: string[]) =>
      `<?xml version="1.0"?><!-- 홍길동 --><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${lines.join('')}</Relationships>`;
    const link = (id: string, target: string) => `<Relationship Id="${id}" Type="${R}/hyperlink" Target="${target}" TargetMode="External"/>`;
    const original = makeDocx(`<!-- 작성 홍길동 --><?memo 홍길동?><w:p><w:bookmarkStart w:id="0" w:name="홍길동"/><w:hyperlink w:anchor="홍길동"/></w:p>${wordParagraph('홍<!-- 길동 -->길동')}<w:p><w:r><w:t><![CDATA[<!-- 남는 글 -->]]></w:t></w:r></w:p>`, {
      extra: {
        '[Content_Types].xml':
          '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/>' +
          `<Override PartName="/word/media/${encoded}.png" ContentType="image/png"/></Types>`,
        'word/_rels/document.xml.rels': rels(
          link('rId1', `https://example.com/${encoded}?q=${encoded.toLowerCase()}`),
          link('rId2', `https://example.com/홍${encodeURIComponent('길')}동/100%25`),
          link('rId3', `mailto:${encodeURIComponent('hong@example.com')}`),
          `<Relationship Id="rId4" Type="${R}/image" Target="media/${encoded}.png"/>`,
          `<Relationship Id="rId5" Type="${R}/image" Target="media/image1.png"/>`,
        ),
        'word/drawings/vmlDrawing1.vml': '<xml xmlns:v="urn:schemas-microsoft-com:vml"><!-- 홍길동 --><v:shape alt="홍길동"/></xml>',
        'word/media/홍길동.png': new Uint8Array([1, 2, 3]),
        'word/media/image1.png': new Uint8Array([4]),
      },
    });
    const { file, masked, reread } = await maskValues('보고서.docx', original, [NAME]);
    expect(masked).toBe('[이름1]\n<!-- 남는 글 -->');
    expect(reread).toBe(masked);
    const files = unzip(file.bytes);
    expect([...files.keys()].join()).not.toContain('홍길동');
    expect([...files.get('word/media/file1.png')!.data]).toEqual([1, 2, 3]);
    expect(files.has('word/media/image1.png')).toBe(true);
    const all = allText(file.bytes);
    for (const leak of ['홍길동', encoded, encoded.toLowerCase(), encodeURIComponent('길'), 'hong', 'memo']) expect(all, leak).not.toContain(leak);
    const links = textOf(file.bytes, 'word/_rels/document.xml.rels');
    expect(links).toMatch(/^<\?xml version="1.0"\?><Relationships/);
    expect(links).toContain('Target="https://example.com/[이름1]?q=[이름1]"');
    expect(links).toContain('Target="https://example.com/[이름1]/100%25"');
    expect(links).toContain('Target="media/file1.png"');
    expect(links).toContain('Target="media/image1.png"');
    expect(textOf(file.bytes, '[Content_Types].xml')).toContain('PartName="/word/media/file1.png"');
    expect(file.images).toBe(2);
  });

  it('masks a value in the titles, choices and defaults of a form, but not in the name of a style', async () => {
    const body =
      '<w:p><w:pPr><w:pStyle w:val="홍길동체"/></w:pPr><w:r><w:t>홍길동</w:t></w:r></w:p><w:p><w:sdt><w:sdtPr><w:alias w:val="홍길동 서명"/><w:tag w:val="홍길동"/>' +
      '<w:dropDownList w:lastValue="홍길동"><w:listItem w:displayText="홍길동" w:value="홍길동"/></w:dropDownList></w:sdtPr><w:sdtContent><w:r><w:t>고르기</w:t></w:r></w:sdtContent></w:sdt></w:p>' +
      '<w:p><w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="홍길동"/><w:statusText w:type="text" w:val="홍길동 적기"/><w:textInput><w:default w:val="홍길동"/></w:textInput></w:ffData></w:fldChar></w:r></w:p>';
    const { file } = await maskValues('양식.docx', makeDocx(body), [NAME]);
    const xml = textOf(file.bytes, 'word/document.xml');
    expect(xml.match(/홍길동[^"<]*/g)).toEqual(['홍길동체']);
    expect(xml).toContain('<w:listItem w:displayText="[이름1]" w:value="[이름1]"/>');
  });

  it('reads and masks what only a form holds, such as a choice nobody picked', async () => {
    const choice = (text: string, value = text) => `<w:listItem w:displayText="${text}" w:value="${value}"/>`;
    const body =
      '<w:p><w:r><w:t>담당: </w:t></w:r><w:sdt><w:sdtPr><w:alias w:val="담당자"/><w:tag w:val="goog_rdk_12"/><w:dropDownList w:lastValue="홍길동">' +
      `${choice('홍길동')}${choice('김영희', 'M12345678')}${choice('없음', '1')}</w:dropDownList></w:sdtPr><w:sdtContent><w:r><w:t>홍길동</w:t></w:r></w:sdtContent></w:sdt></w:p>` +
      '<w:p><w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:name w:val="Text1"/><w:helpText w:type="text" w:val="문의: hong@example.com"/></w:ffData></w:fldChar></w:r></w:p>';
    const values: [string, string][] = [NAME, ['김영희', 'NAME'], ['M12345678', 'PASSPORT'], EMAIL];
    const { text, masked, file, reread } = await maskValues('양식.docx', makeDocx(body), values);
    expect(text).toBe('담당: 홍길동\n\n양식 항목:\n• 담당자\n• 김영희\n• M12345678\n• 없음\n• 문의: hong@example.com');
    expect(reread).toBe(masked);
    expect(allText(file.bytes)).not.toMatch(/홍길동|김영희|M12345678|hong@/);
    expect(textOf(file.bytes, 'word/document.xml')).toContain('w:displayText="없음" w:value="1"');
  });

  it('reads a user name among the choices, but not a name a program gave', async () => {
    const list = '<w:p><w:sdt><w:sdtPr><w:tag w:val="goog_rdk_12"/><w:comboBox><w:listItem w:displayText="hong1234" w:value="7"/></w:comboBox></w:sdtPr></w:sdt></w:p>';
    const { text, file } = await maskValues('양식.docx', makeDocx(list), [['hong1234', 'USER_ID']]);
    expect(text).toBe('양식 항목:\n• hong1234');
    expect(allText(file.bytes)).not.toContain('hong1234');
  });

  it('drops the day a date picker keeps next to its text', async () => {
    const date =
      '<w:p><w:sdt><w:sdtPr><w:date w:fullDate="1988-03-05T00:00:00Z"><w:dateFormat w:val="yyyy-MM-dd"/></w:date></w:sdtPr><w:sdtContent><w:r><w:t>1988년 3월 5일</w:t></w:r></w:sdtContent></w:sdt></w:p>';
    const { file } = await maskValues('양식.docx', makeDocx(date), [['1988년 3월 5일', 'BIRTHDATE']]);
    expect(textOf(file.bytes, 'word/document.xml')).toContain('<w:date><w:dateFormat w:val="yyyy-MM-dd"/></w:date>');
  });

  it('masks each line of a help text when its names are taken for one value', async () => {
    const help = '<w:p><w:r><w:fldChar w:fldCharType="begin"><w:ffData><w:helpText w:type="text" w:val="김영희 &#10;박민수 "/></w:ffData></w:fldChar></w:r></w:p>';
    const { file } = await maskValues('양식.docx', makeDocx(help), [['김영희\n박민수', 'NAME']]);
    expect(allText(file.bytes)).not.toMatch(/김영희|박민수/);
  });

  it('drops the data of a citation, which holds the authors encoded', async () => {
    const data = Buffer.from('<EndNote><Cite><Author>홍길동</Author></Cite></EndNote>').toString('base64');
    const cite =
      `<w:p><w:r><w:fldChar w:fldCharType="begin"><w:fldData xml:space="preserve">${data}</w:fldData></w:fldChar></w:r><w:r><w:instrText> ADDIN EN.CITE </w:instrText></w:r>` +
      '<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>(홍길동, 2020)</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>';
    const { file, reread } = await maskValues('논문.docx', makeDocx(cite), [NAME]);
    expect(reread).toBe('([이름1], 2020)');
    expect(textOf(file.bytes, 'word/document.xml')).not.toContain('fldData');
  });

  it('masks each choice of a form when two are taken for one value', async () => {
    const list = '<w:p><w:sdt><w:sdtPr><w:comboBox><w:listItem w:displayText="김영희"/><w:listItem w:displayText="박민수"/></w:comboBox></w:sdtPr></w:sdt></w:p>';
    const { file } = await maskValues('양식.docx', makeDocx(list), [['김영희\n• 박민수', 'NAME']]);
    expect(allText(file.bytes)).not.toMatch(/김영희|박민수/);
  });

  it('copies the parts it does not change as they were, and counts the pictures and objects in it', async () => {
    const styles = wordPart('styles', '<w:style w:styleId="홍길동체"/>');
    const original = makeDocx(wordParagraph('홍길동'), {
      extra: {
        'word/styles.xml': styles,
        'word/media/image1.png': new Uint8Array([1, 2, 3]),
        'word/media/image2.jpeg': new Uint8Array([4, 5]),
        'word/embeddings/oleObject1.bin': new Uint8Array([6]),
      },
    });
    const { file } = await maskValues('a.docx', original, [NAME]);
    expect(textOf(file.bytes, 'word/styles.xml')).toBe(styles);
    expect([...unzip(file.bytes).get('word/media/image1.png')!.data]).toEqual([1, 2, 3]);
    expect(file).toMatchObject({ images: 2, objects: 1 });
  });

  it('empties mail and phone links whose address the text does not show', async () => {
    const link = (id: string, text: string) =>
      `<w:p><w:hyperlink xmlns:r="${R}" r:id="${id}"><w:r><w:t>${text}</w:t></w:r></w:hyperlink></w:p>`;
    const body =
      link('rId1', '메일 보내기') +
      '<w:p><w:fldSimple w:instr=" HYPERLINK &quot;tel:010-9876-5432&quot; "><w:r><w:t>전화 걸기</w:t></w:r></w:fldSimple></w:p>' +
      link('rId2', '문의 help@example.com') +
      link('rId3', '홈페이지');
    const original = makeDocx(body, {
      extra: {
        'word/_rels/document.xml.rels':
          '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          `<Relationship Id="rId1" Type="${R}/hyperlink" Target="mailto:hong@example.com?subject=%ED%9A%8C%EC%8B%A0" TargetMode="External"/>` +
          `<Relationship Id="rId2" Type="${R}/hyperlink" Target="mailto:help@example.com" TargetMode="External"/>` +
          `<Relationship Id="rId3" Type="${R}/hyperlink" Target="https://example.com/about" TargetMode="External"/></Relationships>`,
      },
    });
    const { file, reread, text } = await maskValues('연락처.docx', original, []);
    expect(reread).toBe(text);
    const all = allText(file.bytes);
    for (const leak of ['hong@example.com', '010-9876-5432']) expect(all, leak).not.toContain(leak);
    const rels = textOf(file.bytes, 'word/_rels/document.xml.rels');
    expect(rels).toContain('Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="mailto:"');
    // The text shows these, so the user saw them and chose whether to mask them
    expect(rels).toContain('Target="mailto:help@example.com"');
    expect(rels).toContain('Target="https://example.com/about"');
    expect(textOf(file.bytes, 'word/document.xml')).toContain('w:instr=" HYPERLINK &quot;tel:&quot; "');
  });

  it('masks the values in charts, and counts each chart as one object, with its workbook or without', async () => {
    const original = makeDocx(wordParagraph('담당 홍길동'), {
      extra: {
        'word/charts/chart1.xml':
          '<?xml version="1.0"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart">' +
          '<c:pt idx="0"><c:v>홍길동</c:v></c:pt><c:pt idx="1"><c:v>김철수</c:v></c:pt></c:chartSpace>',
        'word/charts/_rels/chart1.xml.rels':
          '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          `<Relationship Id="rId1" Type="${R}/package" Target="../embeddings/Microsoft_Excel_Worksheet.xlsx"/></Relationships>`,
        'word/charts/colors1.xml': '<?xml version="1.0"?><cs:colorStyle xmlns:cs="cs"/>',
        'word/embeddings/Microsoft_Excel_Worksheet.xlsx': new Uint8Array([7]),
        // Its data is in a workbook outside the file
        'word/charts/chart2.xml':
          '<?xml version="1.0"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:v>박영희</c:v></c:chartSpace>',
      },
    });
    const { file } = await maskValues('보고서.docx', original, [NAME]);
    expect(textOf(file.bytes, 'word/charts/chart1.xml')).toContain('<c:v>[이름1]</c:v>');
    expect(file).toMatchObject({ images: 0, objects: 2 });
  });

  it('masks the values in the file name too', async () => {
    const { file } = await maskValues('홍길동 이력서.docx', makeDocx(wordParagraph('홍길동')), [NAME]);
    expect(file.name).toBe('[이름1] 이력서 (가림).docx');
  });

  it('leaves the digit of a placeholder in the file name alone', async () => {
    const { file } = await maskValues('주문_[수량1]_kg.docx', makeDocx(wordParagraph('1 kg')), [['1', 'QUANTITY']]);
    expect(file.name).toBe('주문_[수량1]_kg (가림).docx');
    const weight = await maskValues('몸무게_72_kg_1720.docx', makeDocx(wordParagraph('72 kg')), [['72', 'QUANTITY']]);
    expect(weight.file.name).toBe('몸무게_[수량1]_kg_1720 (가림).docx');
  });

  it('masks what is found in the file name alone', () => {
    const name = '홍길동_계약서 v1.2.docx';
    const { spans } = mask(nameText(name), spansOf(nameText(name), [NAME]), new MaskSession(ko));
    expect(maskName(name, spans)).toBe('[이름1]_계약서 v1.2.docx');
    // Not every last part is an extension
    expect(nameText('보고서.홍길동')).toBe('보고서.홍길동');
    expect(maskedName('상담.010-1234-5678', (s) => s.replace('010-1234-5678', '[전화1]'))).toBe('상담.[전화1] (가림)');
    // As macOS may give it
    expect(nameText(name.normalize('NFD'))).toBe(nameText(name));
    expect(maskName(name.normalize('NFD'), spans)).toBe('[이름1]_계약서 v1.2.docx');
  });

  it('reads a file name as words, without the time it was made', () => {
    expect(nameText('홍길동_계약서.docx')).toBe('홍길동 계약서');
    for (const name of ['스크린샷 2026-12-22 110203.png', 'KakaoTalk_20261222_101500123.jpg', '캡처 2026.12.22.png']) {
      expect(nameText(name)).toHaveLength(name.length - 4);
      expect(nameText(name)).not.toMatch(/\d/);
    }
    // A birth date is no such time, and an address keeps its underscore
    expect(nameText('생년월일_20041015.txt')).toBe('생년월일 20041015');
    expect(nameText('DOB_2001-04-15.txt')).toBe('DOB 2001-04-15');
    expect(nameText('이력서_hong_gd@example.com.txt')).toBe('이력서 hong_gd@example.com');
    // A number that only starts like a day stays
    expect(nameText('2026122212345 010-1234-5678.txt')).toBe('2026122212345 010-1234-5678');
  });

  it('refuses a text that is not the text of the file', async () => {
    const bytes = makeDocx(wordParagraph('홍길동'));
    await expect(maskFile({ name: 'a.docx', bytes }, '홍길동 고침', [])).rejects.toBeInstanceOf(TextChanged);
  });
});

describe('maskFile on a value that goes past the text', () => {
  const past = { start: 0, end: 4, type: 'NAME', source: 'model', score: 1, tag: '[이름1]' } as const;

  it.each([
    ['a.docx', makeDocx(wordParagraph('홍길동'))],
    ['a.txt', new TextEncoder().encode('홍길동')],
  ])('makes no file of %s rather than one with the value in it', async (name, bytes) => {
    await expect(maskFile({ name, bytes }, '홍길동', [past])).rejects.toBeInstanceOf(TextChanged);
  });
});

describe('maskFile on Hangul files', () => {
  it('reads and masks what only a form holds: a choice, a hint, and what is written in a box', async () => {
    const form =
      '<hp:p><hp:run><hp:comboBox name="ComboBox1" selectedValue=""><hp:listItem displayText="김영희" value="김영희"/></hp:comboBox><hp:edit name="Edit1"><hp:text>010-1234-5678</hp:text></hp:edit>' +
      '<hp:ctrl><hp:fieldBegin type="CLICK_HERE" name=""><hp:parameters><hp:stringParam name="Direction">홍길동 서명</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl></hp:run></hp:p>';
    const { text, masked, file, reread } = await maskValues('양식.hwpx', makeHwpx({ section0: hwpxParagraph('신청서') + form }), [NAME, ['김영희', 'NAME'], PHONE]);
    expect(text).toBe('신청서\n\n양식 항목:\n• 김영희\n• 010-1234-5678\n• 홍길동 서명');
    expect(reread).toBe(masked);
    expect(allText(file.bytes)).not.toMatch(/홍길동|김영희|010-/);
  });

  const lines = '<hp:linesegarray><hp:lineseg textpos="0" vertpos="0" horzsize="42520"/></hp:linesegarray>';

  it('masks the sections and master pages, and leaves the line layout to Hangul', async () => {
    const paragraph =
      '<hp:p id="0" paraPrIDRef="0" styleIDRef="0"><hp:run charPrIDRef="0"><hp:t>담당 홍</hp:t></hp:run>' +
      `<hp:run charPrIDRef="1"><hp:t>길동<hp:tab width="4000"/>010-1234-5678</hp:t></hp:run>${lines}</hp:p>`;
    const original = makeHwpx(
      { section0: paragraph, section1: hwpxParagraph('다음 구역') + lines },
      {
        'Contents/masterpage0.xml':
          '<?xml version="1.0"?><masterPage xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph"><hp:subList>' +
          hwpxParagraph('바탕쪽 홍길동') +
          '</hp:subList></masterPage>',
      },
    );
    const { text, masked, reread, file } = await maskValues('공문.hwpx', original, [NAME, PHONE]);
    expect(text).toBe('담당 홍길동\t010-1234-5678\n다음 구역\n바탕쪽 홍길동');
    expect(reread).toBe(masked);
    expect(textOf(file.bytes, 'Contents/section0.xml')).not.toContain('linesegarray');
    expect(textOf(file.bytes, 'Contents/section0.xml')).toContain('<hp:tab width="4000"/>');
    // A section with nothing masked is copied as it was
    expect(textOf(file.bytes, 'Contents/section1.xml')).toContain('linesegarray');
    expect(file.type).toBe('application/hwp+zip');
  });

  it('empties the preview, document properties, alt text and authors, and keeps the mimetype first and stored', async () => {
    const original = makeHwpx(
      {
        section0:
          hwpxParagraph('홍길동') +
          '<hp:p><hp:run><hp:pic><hp:shapeComment>그림입니다.\n원본 그림의 이름: 홍길동 사진.png</hp:shapeComment></hp:pic>' +
          '<hp:ctrl><hp:fieldBegin type="MEMO"><hp:parameters><hp:stringParam name="Author">김메모</hp:stringParam>' +
          '<hp:stringParam name="Path">mailto:hong@example.com</hp:stringParam></hp:parameters></hp:fieldBegin></hp:ctrl>' +
          '<hp:t>hong@example.com</hp:t></hp:run></hp:p>',
      },
      {
        'Contents/content.hpf':
          '<?xml version="1.0"?><opf:package xmlns:opf="http://www.idpf.org/2007/opf/"><opf:metadata>' +
          '<opf:title>홍길동 공문</opf:title><opf:language>ko</opf:language>' +
          '<opf:meta name="creator" content="text">작성자 김작성</opf:meta>' +
          '<opf:meta name="lastsaveby" content="text">수정자 박수정</opf:meta></opf:metadata>' +
          '<opf:manifest><opf:item id="image1" href="BinData/image1.png"/></opf:manifest></opf:package>',
        'Contents/header.xml':
          '<?xml version="1.0"?><hh:head xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head"><hh:trackChangeAuthors>' +
          '<hh:trackChangeAuthor name="최변경" mark="1" id="1"/></hh:trackChangeAuthors>' +
          '<hh:docOption><hh:linkinfo path="C:\\Users\\홍길동\\원본.hwpx"/></hh:docOption></hh:head>',
        'Preview/PrvText.txt': '<홍길동>\r\n<hong@example.com>',
        'Preview/PrvImage.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 9, 9]),
        'BinData/image1.png': new Uint8Array([1]),
        'BinData/ole1.ole': new Uint8Array([2]),
      },
    );
    const { file, masked, reread } = await maskValues('공문.hwpx', original, [NAME, EMAIL]);
    expect(reread).toBe(masked);
    const all = allText(file.bytes);
    for (const leak of ['홍길동', 'hong@example.com', '김메모', '김작성', '박수정', '최변경', '원본.hwpx']) {
      expect(all, leak).not.toContain(leak);
    }
    const files = unzip(file.bytes);
    expect([...files.keys()][0]).toBe('mimetype');
    expect(files.get('mimetype')).toMatchObject({ method: 0 });
    expect(files.get('Preview/PrvText.txt')!.data.length).toBe(0);
    expect([...files.get('Preview/PrvImage.png')!.data.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    expect(textOf(file.bytes, 'Contents/content.hpf')).toContain('<opf:language>ko</opf:language>');
    expect(textOf(file.bytes, 'Contents/section0.xml')).toContain('mailto:[이메일1]');
    expect(file).toMatchObject({ images: 1, objects: 1 });
  });

  it('masks a value in comments and links, and gives a picture named after someone another name', async () => {
    const original = makeHwpx(
      {
        section0:
          `<!-- 홍길동 -->${hwpxParagraph('홍길동')}<hp:p><hp:run><hp:ctrl><hp:bookmark name="홍길동"/></hp:ctrl><hp:comboBox name="담당" selectedValue="홍길동"><hp:listItem displayText="홍길동" value="홍길동"/></hp:comboBox><hp:ctrl><hp:fieldBegin type="HYPERLINK" name="홍길동"><hp:parameters>` +
          `<hp:stringParam name="Command">https\\://example.com/${encodeURIComponent('홍길동')};1;0;0;</hp:stringParam>` +
          '</hp:parameters></hp:fieldBegin></hp:ctrl><hp:t>누리집</hp:t></hp:run></hp:p>',
      },
      {
        'Contents/content.hpf':
          '<?xml version="1.0"?><opf:package xmlns:opf="http://www.idpf.org/2007/opf/"><opf:manifest>' +
          '<opf:item id="image1" href="BinData/홍길동 사진.png"/><opf:item id="image2" href="BinData/image2.png"/></opf:manifest></opf:package>',
        'BinData/홍길동 사진.png': new Uint8Array([1]),
        'BinData/image2.png': new Uint8Array([2]),
      },
    );
    const { file, masked, reread } = await maskValues('공문.hwpx', original, [NAME]);
    expect(reread).toBe(masked);
    const files = unzip(file.bytes);
    expect([...files.keys()].join() + allText(file.bytes)).not.toMatch(/홍길동|%ED/);
    expect([...files.get('BinData/file1.png')!.data]).toEqual([1]);
    expect(textOf(file.bytes, 'Contents/content.hpf')).toContain('href="BinData/file1.png"');
    expect(textOf(file.bytes, 'Contents/content.hpf')).toContain('href="BinData/image2.png"');
    expect(textOf(file.bytes, 'Contents/section0.xml')).toContain('example.com/[이름1];1;0;0;');
  });

  it('empties mail links whose address the text does not show', async () => {
    const original = makeHwpx({
      section0:
        '<hp:p><hp:run><hp:ctrl><hp:fieldBegin type="HYPERLINK"><hp:parameters>' +
        '<hp:stringParam name="Path">mailto:hong@example.com</hp:stringParam>' +
        '<hp:stringParam name="Command">mailto:hong@example.com;1;0;0;</hp:stringParam>' +
        '</hp:parameters></hp:fieldBegin></hp:ctrl><hp:t>메일 보내기</hp:t></hp:run></hp:p>',
    });
    const { file } = await maskValues('공문.hwpx', original, []);
    const xml = textOf(file.bytes, 'Contents/section0.xml');
    expect(xml).not.toContain('hong@example.com');
    expect(xml).toContain('<hp:stringParam name="Command">mailto:;1;0;0;</hp:stringParam>');
  });
});

describe('maskFile on text files', () => {
  const encode = (s: string) => new TextEncoder().encode(s);

  it('keeps the line ends of the file', async () => {
    const { file, masked } = await maskValues('메모.txt', encode('홍길동\r\n010-1234-5678\r\n'), [NAME, PHONE]);
    expect(masked).toBe('[이름1]\n[전화1]\n');
    expect(new TextDecoder().decode(file.bytes)).toBe('[이름1]\r\n[전화1]\r\n');
    expect(file).toMatchObject({ name: '메모 (가림).txt', type: 'text/plain', images: 0, objects: 0 });
  });

  it('writes UTF-8, with a byte order mark for a CSV so Excel reads it', async () => {
    const eucKr = new Uint8Array([0xc8, 0xab, 0xb1, 0xe6, 0xb5, 0xbf, 0x2c, 0x31]); // 홍길동,1
    const { file } = await maskValues('명단.csv', eucKr, [NAME]);
    expect([...file.bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(file.bytes)).toBe('[이름1],1');
    expect(file.type).toBe('text/csv');
  });

  it('refuses a text that is not the text of the file', async () => {
    await expect(maskFile({ name: 'a.txt', bytes: encode('홍길동') }, '김철수', [])).rejects.toBeInstanceOf(TextChanged);
  });
});

describe('rewriteZip', () => {
  it('changes and leaves out entries, and copies the rest as they were stored', async () => {
    const original = makeZip({ mimetype: 'application/hwp+zip', 'a.xml': '<a>홍길동</a>', 'b.png': 'png', 'c.xml': '<c/>' }, { stored: ['mimetype'] });
    const changed = new Map([['a.xml', new TextEncoder().encode('<a>[이름1]</a>')]]);
    const files = unzip(await rewriteZip(original, readZip(original), changed, new Set(['c.xml'])));
    expect([...files.keys()]).toEqual(['mimetype', 'a.xml', 'b.png']);
    expect(files.get('mimetype')).toMatchObject({ method: 0 });
    expect(files.get('a.xml')).toMatchObject({ method: 8 });
    expect(files.get('a.xml')!.data.toString()).toBe('<a>[이름1]</a>');
    expect(files.get('b.png')!.data.toString()).toBe('png');
  });
});

describe('what a file may hide', () => {
  const RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const relationships = (...all: [string, string, string, string?][]) =>
    `<Relationships xmlns="${RELS}">${all.map(([id, type, target, mode]) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"${mode ? ` TargetMode="${mode}"` : ''}/>`).join('')}</Relationships>`;

  it('reads the parts of a Word file by their relationships, whatever their names', async () => {
    const original = makeZip({
      '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
      '_rels/.rels': relationships(['rId1', 'officeDocument', 'word/document2.xml']),
      'word/document2.xml': wordPart('document', `<w:body>${wordParagraph('본문의 홍길동')}</w:body>`),
      'word/_rels/document2.xml.rels': relationships(['rId1', 'header', 'header.xml']),
      'word/header.xml': wordPart('hdr', wordParagraph('머리말 홍길동')),
    });
    const { text, file } = await maskValues('a.docx', original, [NAME]);
    expect(text).toBe('머리말 홍길동\n\n본문의 홍길동');
    expect(allText(file.bytes)).not.toContain('홍길동');
  });

  it('refuses a Word file that holds a whole document of another format', async () => {
    const bytes = makeDocx(wordParagraph('월간 보고'), { extra: { 'word/_rels/document.xml.rels': relationships(['rId9', 'aFChunk', 'afchunk.htm']), 'word/afchunk.htm': '<p>hong@example.com</p>' } });
    await expect(textFromFile({ name: 'a.docx', bytes })).rejects.toMatchObject({ reason: 'unknown' });
  });

  it.each([
    'mailto:help@example.com?cc=hong@example.com',
    'mailto:help@example.com,hong@example.com',
    'mailto:?to=hong@example.com',
    'https://wa.me/821012345678',
    'https://example.com/form?email=hong%40example.com',
  ])('leaves no address in a link that the text does not show: %s', async (link) => {
    const body = `<w:p><w:hyperlink xmlns:r="${R}" r:id="rId1"><w:r><w:t>문의 help@example.com</w:t></w:r></w:hyperlink></w:p>`;
    const original = makeDocx(body, { extra: { 'word/_rels/document.xml.rels': relationships(['rId1', 'hyperlink', link, 'External']) } });
    const { file } = await maskValues('a.docx', original, []);
    expect(allText(file.bytes)).not.toMatch(/hong|821012345678/);
  });

  it('puts the pieces of a field code together', async () => {
    const run = (inner: string) => `<w:r>${inner}</w:r>`;
    const body = `<w:p>${run('<w:fldChar w:fldCharType="begin"/>')}${run('<w:instrText> HYPERLINK "mailto:ho</w:instrText>')}${run('<w:instrText>ng@example.com" </w:instrText>')}${run('<w:fldChar w:fldCharType="separate"/>')}${run('<w:t>메일</w:t>')}${run('<w:fldChar w:fldCharType="end"/>')}</w:p>`;
    const { file } = await maskValues('a.docx', makeDocx(body), []);
    expect(textOf(file.bytes, 'word/document.xml')).not.toMatch(/ho<|ng@example/);
  });

  it('masks a value split in what an older Hangul shows instead', async () => {
    const section = '<hp:p><hp:run><hp:switch><hp:case><hp:t>hong@example.com</hp:t></hp:case><hp:default><hp:t>hong@</hp:t><hp:t>example.com</hp:t></hp:default></hp:switch></hp:run></hp:p>';
    const { file } = await maskValues('a.hwpx', makeHwpx({ section0: section }), [EMAIL]);
    expect(textOf(file.bytes, 'Contents/section0.xml')).not.toMatch(/hong@|example\.com/);
  });

  it('reads a text of an older Western Windows, and still one of a Korean one', async () => {
    const western = new Uint8Array([...'Name: Mary O'].map((c) => c.charCodeAt(0)).concat(0x92, ...[...'Neill, Jos'].map((c) => c.charCodeAt(0)), 0xe9));
    expect((await textFromFile({ name: 'a.txt', bytes: western })).text).toBe('Name: Mary O’Neill, José');
    expect((await textFromFile({ name: 'a.txt', bytes: new Uint8Array([0xc8, 0xab, 0xb1, 0xe6, 0xb5, 0xbf]) })).text).toBe('홍길동');
  });

  it('refuses a zip whose entries share their bytes', () => {
    const bytes = makeZip({ 'a.txt': 'x'.repeat(5000) }, { deflate: false });
    const view = new DataView(bytes.buffer);
    const at = bytes.length - 22 - (46 + 5);
    const directory = bytes.slice(at, bytes.length - 22);
    const twice = new Uint8Array(bytes.length + directory.length);
    twice.set(bytes.subarray(0, bytes.length - 22));
    directory.set([98], 46); // b.txt
    twice.set(directory, bytes.length - 22);
    twice.set(bytes.subarray(bytes.length - 22), bytes.length - 22 + directory.length);
    new DataView(twice.buffer).setUint16(twice.length - 22 + 10, 2, true);
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    expect(() => readZip(twice)).toThrow();
  });
});
