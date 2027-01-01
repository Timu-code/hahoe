/**
 * An AI that writes [이름1]([전화1]) writes a Markdown link without meaning to: the site shows 이름1, and the number is
 * only the address of it. A copy then has neither placeholder in its text.
 */
import { findPlaceholders, type MaskSession } from './session';

/** What the sites make of such an address: resolved against the page, or a search for it (Gemini) */
const MADE_OF = /^(?:https:\/\/(?:chatgpt\.com|claude\.ai|gemini\.google\.com)\/(?:[^?#]*\/)?|https:\/\/www\.google\.com\/search\?q=([^&]*).*)/;

/**
 * A link, or what Claude leaves of one in a selection, around nothing but text. Each part stops at the next < and only
 * a few tags may stand inside, so that a long run of them does not take the square of its length.
 */
const LINK = /<(a|span(?=[^<>]*\sdata-copy-unwrap))\b((?:"[^"]*"|'[^']*'|[^'"<>])*)>((?:<\w[^<>]*>){0,8})([^<]+)((?:<\/\w+>)*?)<\/\1>/gi;
const HREF = /\shref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const plain = (html: string) => html.split(/<[^<>]*>/).join('').replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name]!);

/** An address as the AI wrote it, without what the site made of it */
function written(address: string): string {
  try {
    return decodeURIComponent(address.replace(MADE_OF, (_, query?: string) => query ?? ''));
  } catch {
    return address;
  }
}

/** The address of a link, from its attributes */
function addressIn(attributes: string): string {
  const href = HREF.exec(attributes);
  return href ? plain(href[1] ?? href[2] ?? href[3]!) : '';
}

/** The placeholder an address consists of, or null for any other address */
export function placeholderInAddress(address: string, session: MaskSession): string | null {
  const bare = written(address);
  return isPlaceholder(bare, session) ? bare : null;
}

/** Whether copied HTML has links that look like placeholders, for where there is no mapping to ask */
export function hasLinked(html: string): boolean {
  const whole = (text: string) => findPlaceholders(text).some((p) => p.start === 0 && p.end === text.length);
  return [...html.matchAll(LINK)].some(([, tag, attributes, , label]) => whole(tag!.toLowerCase() === 'a' ? written(addressIn(attributes!)) : `[${plain(label!).trim()}]`));
}

function isPlaceholder(text: string, session: MaskSession): boolean {
  const [first] = text.matchAll(session.placeholders);
  return first?.[0] === text;
}

/** A copied text with its HTML, both with the placeholders back that were turned into links */
export function unlink(text: string, html: string, session: MaskSession): { text: string; html: string } {
  /** What to write in the text, by where it is */
  const changes: { start: number; end: number; put: string }[] = [];
  const linked = html.replace(LINK, (link, _tag: string, attributes: string, open: string, label: string, close: string, at: number) => {
    const target = placeholderInAddress(addressIn(attributes), session);
    const word = plain(label).trim();
    // Without such an address it may be a word of the page, unless the mapping has it
    const named = isPlaceholder(`[${word}]`, session) && (!!target || session.knows(`[${word}]`));
    if (!word || (!target && !named)) return link;
    const shown = named ? `[${word}]` : word;
    const address = target && target !== shown ? `(${target})` : '';
    // The same word can be elsewhere in the text, so it is looked for by how often it came before
    let start = -1;
    for (let n = plain(html.slice(0, at)).split(word).length; n > 0; n--) {
      start = text.indexOf(word, start + 1);
      if (start < 0) break;
    }
    // After a bracket it is Markdown, which still has all of it
    if (start >= 0 && text[start - 1] !== '[') changes.push({ start, end: start + word.length, put: shown + address });
    const inner = `${open}${named ? label.replace(word, shown) : label}${close}`;
    return target ? inner + address : link.replace(`${open}${label}${close}`, () => inner);
  });
  let pos = 0;
  let out = '';
  for (const c of changes.sort((a, b) => a.start - b.start)) {
    if (c.start < pos) continue;
    out += text.slice(pos, c.start) + c.put;
    pos = c.end;
  }
  return { text: out + text.slice(pos), html: linked };
}
