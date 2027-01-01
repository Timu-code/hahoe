/**
 * DOM side of restoring copied text on AI sites. Shared by the paste script and the clipboard watcher
 * in the page's world, so it must not use extension APIs.
 */
import { hasLinked } from '@hahoe/core';
import { deepActiveElement } from './paste';

/** Sent by the clipboard watcher (ai-clipboard.content.ts) with what the page wrote to the clipboard */
export const COPIED = 'hahoe-page-copied';

export interface Copied {
  text: string;
  html?: string;
}

/** The detail of a COPIED event, or null if it is not one. The page can send these events too. */
export function parseCopied(detail: unknown): Copied | null {
  if (typeof detail !== 'string') return null;
  try {
    const value = JSON.parse(detail) as { text?: unknown; html?: unknown } | null;
    if (typeof value?.text !== 'string') return null;
    return { text: value.text, html: typeof value.html === 'string' ? value.html : undefined };
  } catch {
    return null;
  }
}

/** What a copy takes: the selected part of a text box, or the selection with its HTML. */
export function copiedContent(): Copied | null {
  const active = deepActiveElement();
  if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
    const { selectionStart: start, selectionEnd: end, value } = active;
    if (start === null || end === null || start === end) return null;
    return { text: value.slice(start, end) };
  }
  const selection = getSelection();
  if (!selection || selection.isCollapsed) return null;
  const box = document.createElement('div');
  for (let i = 0; i < selection.rangeCount; i++) box.append(selection.getRangeAt(i).cloneContents());
  return { text: selection.toString(), html: box.innerHTML };
}

/**
 * What the page wrote for a selection, with the HTML of the selection if only that still has the placeholders that
 * became links. Claude takes them out of the copy it writes (2027-01).
 */
export function withLinksOf(selected: Copied | null, copied: Copied): Copied {
  if (!selected?.html || hasLinked(copied.html ?? '') || !hasLinked(selected.html)) return copied;
  return selected.text.trim() === copied.text.trim() ? { text: copied.text, html: selected.html } : copied;
}

/**
 * Whether the site may read the clipboard without asking. Such a site could read restored values
 * back: it could even write placeholders itself on a click and read what Hahoe made of them.
 */
export async function siteMayReadClipboard(): Promise<boolean> {
  try {
    const status = await navigator.permissions.query({ name: 'clipboard-read' as PermissionName });
    return status.state === 'granted';
  } catch {
    return false;
  }
}

/** Put text on the clipboard, with its HTML when there is one. */
export function writeClipboard({ text, html }: Copied): Promise<void> {
  if (html === undefined) return navigator.clipboard.writeText(text);
  return navigator.clipboard.write([
    new ClipboardItem({
      'text/plain': new Blob([text], { type: 'text/plain' }),
      'text/html': new Blob([html], { type: 'text/html' }),
    }),
  ]);
}
