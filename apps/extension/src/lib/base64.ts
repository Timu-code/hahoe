/** Files cross between the parts of the extension as text in messages, which carry no bytes */

/** Bytes in one message, a multiple of 3 so each part is whole. A message may hold 64 MB of text. */
export const PART_BYTES = 6 * 1024 * 1024;

export const partsOf = (bytes: Uint8Array) => Math.max(1, Math.ceil(bytes.length / PART_BYTES));

export function encodePart(bytes: Uint8Array, part: number): string {
  let text = '';
  const from = part * PART_BYTES;
  const to = Math.min(bytes.length, from + PART_BYTES);
  // fromCharCode takes only so many arguments
  for (let i = from; i < to; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, Math.min(to, i + 0x8000)));
  return btoa(text);
}

export function decodeParts(parts: readonly string[]): Uint8Array<ArrayBuffer> {
  const texts = parts.map((part) => atob(part));
  const out = new Uint8Array(texts.reduce((n, t) => n + t.length, 0));
  let at = 0;
  for (const text of texts) for (let i = 0; i < text.length; i++) out[at++] = text.charCodeAt(i);
  return out;
}
