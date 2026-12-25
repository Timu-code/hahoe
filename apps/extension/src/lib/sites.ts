/**
 * AI chat sites where pasted text is masked and copied text restored. Both work the same on every
 * site, so a site needs little more than its addresses here: the manifest (content scripts and host
 * permissions), the side panel, the open-tab check and the end-to-end tests all read this list.
 * Code for one site only goes in its entry. The privacy policy and the welcome page name the sites themselves.
 * A new site is a new permission: with that update Chrome turns the extension off until the user accepts it.
 */
export interface Site {
  id: string;
  name: string;
  /** The page a chat starts from */
  home: string;
  /** Match patterns for the content scripts */
  matches: string[];
  /** The chat's send button, for sending a message again once it has been checked (lib/send-check.ts) */
  send: string;
  /** Where a message already sent is edited and sent again: a box with a send button of its own, away from the chat box */
  edit: EditPlace;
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

export interface EditPlace {
  /** What holds the text box and its buttons */
  area: string;
  /** The send button in it */
  send: string;
  /** Whether Enter starts a new line there, so that only the button and Ctrl+Enter send */
  enterBreaks?: boolean;
}

export const SITES: readonly Site[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    home: 'https://chatgpt.com/',
    matches: ['https://chatgpt.com/*'],
    send: '[data-chatgpt-composer] button[type="submit"], button[data-testid="send-button"], #composer-submit-button',
    edit: { area: 'form:not([data-chatgpt-composer]):has([data-composer-markdown])', send: 'button[type="submit"]', enterBreaks: true },
  },
  {
    id: 'claude',
    name: 'Claude',
    home: 'https://claude.ai/new',
    matches: ['https://claude.ai/*'],
    send: 'button[data-testid="chat-input-send"], button[aria-label="Send message"], button[aria-label="메시지 보내기"]',
    edit: { area: '[data-testid="message-edit-box"]', send: 'button[data-cds-variant="primary"]' },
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
    send: 'button.send-button, button[aria-label="Send message"], button[aria-label="메시지 보내기"]',
    edit: { area: '.user-query-container.edit-mode', send: 'button.mat-mdc-unelevated-button' },
    // Gemini takes files from a drop only if the browser made it, but takes them from its upload inputs
    dropInput: 'input.hidden-file-input',
  },
];

/** The AI site a page belongs to, from its address */
export function siteOf(url: string): Site | undefined {
  // Every match pattern is an origin followed by /*
  return SITES.find((s) => s.matches.some((m) => url.startsWith(m.slice(0, -1))));
}
