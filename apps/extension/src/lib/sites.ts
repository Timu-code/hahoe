/**
 * AI chat sites where pasted text is masked. Paste masking itself works the same on every site, so a
 * site only needs its address here. Site-specific code (reading the latest answer, for example) goes
 * in the site's entry as it is added.
 */
export interface Site {
  id: string;
  name: string;
  /** Match patterns for the content script */
  matches: string[];
}

export const SITES: readonly Site[] = [
  { id: 'chatgpt', name: 'ChatGPT', matches: ['https://chatgpt.com/*'] },
  { id: 'claude', name: 'Claude', matches: ['https://claude.ai/*'] },
  { id: 'gemini', name: 'Gemini', matches: ['https://gemini.google.com/*'] },
];
