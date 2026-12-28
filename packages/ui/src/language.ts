/** What follows the language of the screens besides the texts: the names of the kinds and of placeholders, and the texts written in the HTML pages */
import { standInsInBoth } from '@hahoe/en/stand-ins';
import { ENGLISH_KINDS, ko, koInEnglish, KOREAN_KINDS, type KindTexts } from '@hahoe/ko';
import { LANGUAGE, OFFERED, setLanguage, type Language } from '@hahoe/texts';

/** Without the kind that is found in English texts only, for a build that does not look at those (detectors.ts) */
const inKoreanTexts = (kinds: KindTexts): KindTexts => ({ ...kinds, groups: kinds.groups.map(([title, types]) => [title, types.filter((t) => t !== 'NATIONAL_ID')]) });

const kindsIn = (language: Language) => (language === 'en' ? ENGLISH_KINDS : KOREAN_KINDS);
/** The kinds as the options list them */
export let KINDS = OFFERED ? kindsIn(LANGUAGE) : inKoreanTexts(KOREAN_KINDS);

const packIn = (language: Language) => ({ ...(language === 'en' ? koInEnglish : ko), ...standInsInBoth });
/** New placeholders are written in the language of the screens. Both are read back in either. */
export let PACK = OFFERED ? packIn(LANGUAGE) : ko;

/** Turns the texts, the names of the kinds and new placeholders to another language */
export function useLanguage(language: Language): void {
  if (!OFFERED) return;
  setLanguage(language);
  KINDS = kindsIn(language);
  PACK = packIn(language);
}

/** href: a link to a document that there is in English too */
const ATTRIBUTES = ['data-empty', 'content', 'aria-label', 'title', 'placeholder', 'data-app-text', 'data-program-text', 'href'];
export const keyOfText = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Puts a page into English. The HTML is Korean, and texts has the English for each piece of it, by the
 * Korean. Called before anything else reads or changes the page.
 */
export function translatePage(texts: Readonly<Record<string, string>>): void {
  if (!OFFERED || LANGUAGE !== 'en') return;
  document.documentElement.lang = 'en';
  const nodes = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  for (let node = nodes.nextNode() as Text | null; node; node = nodes.nextNode() as Text | null) {
    const to = texts[keyOfText(node.data)];
    if (to === undefined) continue;
    // A full stop and an ’s go right after the element before them
    const before = /^[.,’]/.test(to) ? '' : node.data.match(/^\s*/)![0];
    node.data = before + to + node.data.slice(node.data.trimEnd().length);
  }
  for (const name of ATTRIBUTES) {
    for (const el of document.querySelectorAll(`[${name}]`)) {
      const to = texts[keyOfText(el.getAttribute(name)!)];
      if (to !== undefined) el.setAttribute(name, to);
    }
  }
}
