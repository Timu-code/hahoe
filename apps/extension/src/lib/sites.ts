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
  /**
   * The upload input that masked files go into when the user dropped the originals, on a site that
   * takes no drop of files made by a script. Without it they go back as a drop where the originals went.
   */
  dropInput?: string;
  /**
   * Whether masked files that go into dropInput are also dropped where the originals went, on a site
   * that takes down its "drop here" layer only at a drop with files in it (it takes none from that
   * drop). Otherwise the site hears the drag end as after a cancel (lib/upload.ts endDrag).
   */
  dropAgain?: boolean;
}

export const SITES: readonly Site[] = [
  { id: 'chatgpt', name: 'ChatGPT', home: 'https://chatgpt.com/', matches: ['https://chatgpt.com/*'] },
  {
    id: 'claude',
    name: 'Claude',
    home: 'https://claude.ai/new',
    matches: ['https://claude.ai/*'],
    // Claude takes files from a drop only if the browser made it, but takes them from its upload input,
    // and takes down its "drop here" layer only at a drop with files in it. Its upload dialog does take
    // a drop made by a script, so while a dialog is open the files go back only as a drop.
    dropInput: 'body:not(:has([role="dialog"])) input[data-testid="file-upload"]',
    dropAgain: true,
  },
  {
    id: 'gemini',
    name: 'Gemini',
    home: 'https://gemini.google.com/app',
    matches: ['https://gemini.google.com/*'],
    // Gemini takes files from a drop only if the browser made it, but takes them from its upload inputs
    dropInput: 'input.hidden-file-input',
  },
];

/** The AI site a page belongs to, from its address */
export function siteOf(url: string): Site | undefined {
  // Every match pattern is an origin followed by /*
  return SITES.find((s) => s.matches.some((m) => url.startsWith(m.slice(0, -1))));
}
