/** What a PDF says about itself in its XMP metadata, which PDF.js reads only in part */

import { visit } from './xml';

/** Named in Korean, so the detectors know what kind of value to look for */
const LABELS: Record<string, string> = {
  creator: '작성자',
  author: '작성자',
  title: '제목',
  description: '주제',
  subject: '키워드',
  keywords: '키워드',
};
/** The steps of its history, its fonts and colours, and how XMP itself is written */
const TECHNICAL = /^(?:xmpTPg|stEvt|stFnt|pdfaid|pdfaSchema|pdfaExtension|pdfaProperty|pdfxid|xmlns|rdf|xml|x):|^xmlns$/i;
/** Names of programs and colours, and ids of files, by the whole name: "Candidate" ends like a date and holds a person */
const PROGRAM_NAME = /^(?:creatortool|producer|ptex\.fullbanner|format|documentid|instanceid|originaldocumentid|grammarlydocumentid|ksoproductbuildver|iccprofile)$/i;
/** A date as PDF writes it, a number in hex and a UUID, under any name */
const PROGRAM_VALUE = /^(?:D:(?:19|20)\d{6,12}[Z+\-\d']*|0x[\da-f]+|(?:uuid:|xmp\.[di]id:)?\{?[\da-f]{8}-?(?:[\da-f]{4}-?){3}[\da-f]{12}\}?)$/i;

/** Whether a program wrote this value. The model takes many of these for names and card numbers. */
export const byProgram = (name: string, value: string): boolean => PROGRAM_NAME.test(name) || PROGRAM_VALUE.test(value.trim());

/** Its values, one a line: "작성자: 홍길동" */
export function xmpLines(xmp: string): string[] {
  const lines = new Set<string>();
  const add = (name: string, value: string) => {
    const local = name.slice(name.indexOf(':') + 1);
    if (!value.trim() || byProgram(local, value)) return;
    const label = LABELS[local.toLowerCase()];
    lines.add(label ? `${label}: ${value.trim()}` : value.trim());
  };
  visit(xmp, {
    open(tag, around) {
      if (![...around, tag].some((t) => TECHNICAL.test(t.name) && !/^(?:rdf|x):/i.test(t.name)))
        for (const a of tag.attributes) if (!TECHNICAL.test(a.name)) add(a.name, a.value);
    },
    text(value, _start, _end, around) {
      // <dc:creator><rdf:Seq><rdf:li>: the name is on the closest element that is not RDF's own
      const named = around.filter((t) => !/^(?:rdf|x):/i.test(t.name));
      if (named.length && !named.some((t) => TECHNICAL.test(t.name))) add(named.at(-1)!.name, value);
    },
  });
  return [...lines];
}
