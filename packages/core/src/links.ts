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
const unescaped = (text: string) => text.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name: string) => ENTITIES[name]!);
const plain = (html: string) => unescaped(html.split(/<[^<>]*>/).join(''));

/** Tags that stand inside a word. Any other one ends it: two cells of a table are not one word. */
const INLINE = /^<\/?(?:a|b|code|em|font|i|mark|s|small|span|strong|sub|sup|u|wbr)\b/i;
/** What the HTML says, to count words in. Every second part of the split is a tag. */
const readable = (html: string) =>
  unescaped(html.split(/(<[^<>]*>)/).map((part, i) => (i % 2 === 0 ? part : INLINE.test(part) ? '' : '\n')).join(''));

function placesOf(word: string, text: string): number[] {
  const places: number[] = [];
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length)) places.push(at);
  return places;
}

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
  /** The links with a placeholder, by where they are in what the HTML says */
  const links: { at: number; word: string; put: string; named: boolean }[] = [];
  let said = '';
  let read = 0;
  const linked = html.replace(LINK, (link, _tag: string, attributes: string, open: string, label: string, close: string, at: number) => {
    const target = placeholderInAddress(addressIn(attributes), session);
    const word = plain(label).trim();
    // Without such an address it may be a word of the page, unless the mapping has it
    const named = isPlaceholder(`[${word}]`, session) && (!!target || session.knows(`[${word}]`));
    if (!word || (!target && !named)) return link;
    const shown = named ? `[${word}]` : word;
    const address = target && target !== shown ? `(${target})` : '';
    said += readable(html.slice(read, at));
    read = at;
    links.push({ at: said.length, word, put: shown + address, named });
    const inner = `${open}${named ? label.replace(word, shown) : label}${close}`;
    if (target) return inner + address;
    // Only what is shown: the address may hold the same word
    const end = link.lastIndexOf('</');
    return link.slice(0, end - `${open}${label}${close}`.length) + inner + link.slice(end);
  });
  said += readable(html.slice(read));

  /** What to write in the text, by where it is */
  const changes: { start: number; end: number; put: string }[] = [];
  const words = new Map<string, { inHtml: number[]; inText: number[]; next: number; sure: boolean }>();
  for (const { at, word, put, named } of links) {
    let places = words.get(word);
    if (!places) {
      const inHtml = placesOf(word, said);
      const inText = placesOf(word, text);
      // The same word can be elsewhere, so it is found by how often it came before. When the text has it more or less
      // often than the HTML, such as the numbers of a list, that could be the place of someone else's value. A name
      // that always has the same value beside it is right at any of its places.
      const sure = inHtml.length === inText.length || (named && links.every((l) => l.word !== word || l.put === put));
      words.set(word, (places = { inHtml, inText, next: 0, sure }));
    }
    if (!places.sure) continue;
    while (places.inHtml[places.next]! < at) places.next++;
    const start = places.inText[places.next];
    // After a bracket it is Markdown, which still has all of it
    if (start !== undefined && text[start - 1] !== '[') changes.push({ start, end: start + word.length, put });
  }
  let pos = 0;
  let out = '';
  for (const c of changes.sort((a, b) => a.start - b.start)) {
    if (c.start < pos) continue;
    out += text.slice(pos, c.start) + c.put;
    pos = c.end;
  }
  return { text: out + text.slice(pos), html: linked };
}
