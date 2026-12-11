/**
 * AI chat sites where pasted text is masked and copied text restored. Both work the same on every
 * site, so a site needs only its addresses here: the manifest (content scripts and host permissions),
 * the side panel, the open-tab check and the end-to-end tests all read this list.
 * Code for one site only (reading its latest answer, for example) goes in its entry if it is ever needed.
 */
export interface Site {
  id: string;
  name: string;
  /** The page a chat starts from */
  home: string;
  /** Match patterns for the content scripts */
  matches: string[];
}

export const SITES: readonly Site[] = [
  { id: 'chatgpt', name: 'ChatGPT', home: 'https://chatgpt.com/', matches: ['https://chatgpt.com/*'] },
  { id: 'claude', name: 'Claude', home: 'https://claude.ai/new', matches: ['https://claude.ai/*'] },
  { id: 'gemini', name: 'Gemini', home: 'https://gemini.google.com/app', matches: ['https://gemini.google.com/*'] },
];

/** The AI site a page belongs to, from its address */
export function siteOf(url: string): Site | undefined {
  // Every match pattern is an origin followed by /*
  return SITES.find((s) => s.matches.some((m) => url.startsWith(m.slice(0, -1))));
}
