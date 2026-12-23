import { describe, expect, it } from 'vitest';
import { byProgram, xmpLines } from '../src/pdf-hidden';

const xmp = (attributes: string, content: string) =>
  `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Adobe XMP Core 9.1"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about="uuid:01012345678" ${attributes}>${content}</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`;

describe('xmpLines', () => {
  it('reads names and titles from elements and attributes', () => {
    const lines = xmpLines(
      xmp(
        'xmlns:pdf="http://ns.adobe.com/pdf/1.3/" pdf:Keywords="홍길동, 계약" photoshop:AuthorsPosition="과장"',
        '<dc:creator><rdf:Seq><rdf:li>홍길동</rdf:li><rdf:li>김철수</rdf:li></rdf:Seq></dc:creator>' +
          '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">홍길동 &amp; 김철수 계약서</rdf:li></rdf:Alt></dc:title><pdfx:Company>길동 상사</pdfx:Company>',
      ),
    );
    expect(lines).toEqual(['키워드: 홍길동, 계약', '과장', '작성자: 홍길동', '작성자: 김철수', '제목: 홍길동 & 김철수 계약서', '길동 상사']);
  });

  it('reads a value whatever its name ends with, and the path of a picture put in', () => {
    const lines = xmpLines(
      xmp('', '<pdfx:Candidate>홍길동</pdfx:Candidate><xmpMM:Manifest><rdf:Bag><rdf:li><stMfs:reference><stRef:filePath>/Users/홍길동/a.png</stRef:filePath></stMfs:reference></rdf:li></rdf:Bag></xmpMM:Manifest>'),
    );
    expect(lines).toEqual(['홍길동', '/Users/홍길동/a.png']);
  });

  it('leaves out what a program wrote, but not a number of a person', () => {
    for (const [name, value] of [
      ['CreatorTool', 'Adobe InDesign 18.0 (Macintosh)'],
      ['PTEX.Fullbanner', 'This is pdfTeX, Version 3.141592653-2.6-1.40.25'],
      ['DocumentID', 'adobe:docid:indd:91273645'],
      ['ICCProfile', 'sRGB IEC61966-2.1'],
      ['KSOProductBuildVer', '1042-11.2.0.11537'],
      ['SourceModified', 'D:20261223101530'],
      ['Changed', "D:20261223101530+09'00'"],
      ['ContentTypeId', '0x010100A1B2C3D4E5F60718293A4B5C6D7E8F90'],
      ['SiteId', '{91273645-0102-3456-7890-A1B2C3D4E5F6}'],
      ['li', 'xmp.did:0180117407206811822AB0E4E5C3D1F2'],
    ] as const)
      expect(byProgram(name, value), name).toBe(true);
    for (const [name, value] of [
      ['Candidate', '홍길동'],
      ['StaffId', '880101-1234568'],
      ['identifier', '010-1234-5678'],
      ['Card', '1234567890123456'],
      ['Birthdate', '1988-01-01'],
    ] as const)
      expect(byProgram(name, value), name).toBe(false);
  });

  it('leaves out dates, ids, programs, the steps of the history and the fonts', () => {
    const lines = xmpLines(
      xmp(
        'xmp:CreatorTool="Writer 1.0" xmpMM:DocumentID="uuid:91273645-0102-3456-7890-A1B2C3D4E5F6" pdf:Producer="Writer 1.0"',
        '<xmpTPg:Fonts><rdf:Bag><rdf:li stFnt:fontName="Batang"/></rdf:Bag></xmpTPg:Fonts><xmpMM:History><rdf:Seq><rdf:li stEvt:action="saved" stEvt:softwareAgent="Editor"/></rdf:Seq></xmpMM:History>',
      ),
    );
    expect(lines).toEqual([]);
  });

  it('gives nothing for metadata that is not XML', () => {
    expect(xmpLines('')).toEqual([]);
    expect(xmpLines('<<<')).toEqual([]);
  });
});
