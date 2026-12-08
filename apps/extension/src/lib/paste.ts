/** DOM side of paste masking on AI sites. Runs in the content script. */

/** Paste events this extension dispatched itself, which the paste listener lets through */
export const ours = new WeakSet<Event>();

const TEXT_INPUTS = new Set(['text', 'search', 'email', 'url', 'tel']);

/** The text box or rich editor that a paste into `target` goes into, if any. */
export function editableFrom(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Node)) return null;
  const el = target instanceof Element ? target : target.parentElement;
  if (el instanceof HTMLTextAreaElement) return el;
  if (el instanceof HTMLInputElement) return TEXT_INPUTS.has(el.type) ? el : null;
  if (!(el instanceof HTMLElement) || !el.isContentEditable) return null;
  // The editing host: the outermost element of the editable region
  let host = el;
  while (host.parentElement?.isContentEditable) host = host.parentElement;
  return host;
}

/**
 * Put text where the paste would have gone.
 * Rich editors such as ProseMirror (Claude) and Quill (Gemini) read paste events themselves, so
 * they get a paste event that carries only the masked text and handle it like any paste.
 * Plain text boxes ignore synthetic paste events, so the text goes in as typing, which keeps the
 * browser's undo history. Signed out, ChatGPT's chat box is a plain textarea.
 */
export function insert(editor: HTMLElement, target: Element, text: string): void {
  if (!editor.contains(document.activeElement)) editor.focus();
  if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
    if (!document.execCommand('insertText', false, text)) {
      const end = editor.value.length;
      editor.setRangeText(text, editor.selectionStart ?? end, editor.selectionEnd ?? end, 'end');
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste', data: text }));
    }
    return;
  }
  const data = new DataTransfer();
  data.setData('text/plain', text);
  const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true, composed: true });
  ours.add(event);
  const handled = !(target.isConnected ? target : editor).dispatchEvent(event);
  // An editor that left the event alone gets the text as typing instead
  if (!handled) document.execCommand('insertText', false, text);
}
