/**
 * Where each placeholder sits in masked text, from the spans mask() replaced (in order, each with the
 * placeholder it got). The paste preview colours these, and only these: a bracketed word that was
 * already in the pasted text is not one of Hahoe's placeholders.
 */
export function markRanges(spans: readonly { start: number; end: number; tag: string }[]): [start: number, end: number][] {
  let shift = 0;
  return spans.map((s) => {
    const start = s.start + shift;
    shift += s.tag.length - (s.end - s.start);
    return [start, start + s.tag.length];
  });
}
