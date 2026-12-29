/**
 * Leaves out what stands at the end, one character of `marks` after the other. /[.!]+$/ would start again at every
 * mark of a long row of them that is not at the end, and a page of them would then hold up the whole scan.
 */
export function withoutEnd(text: string, marks: RegExp): string {
  let end = text.length;
  while (end > 0 && marks.test(text[end - 1]!)) end--;
  return text.slice(0, end);
}
