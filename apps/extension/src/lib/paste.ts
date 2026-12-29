/** DOM side of paste masking on AI sites. Runs in the content script. */

/**
 * Data type on the paste events this extension dispatches with masked text. The content script now
 * leaves every untrusted paste alone, but a copy from an older version may still run in a tab after
 * an update, and it lets a paste through only with this type.
 */
const MASKED = 'application/x-hahoe-masked';

/** Ctrl+V (Cmd+V on a Mac) or Shift+Insert. KeyV also catches V typed with a Korean input method on. */
export const isPasteKey = (e: KeyboardEvent) =>
  ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyV' || e.key.toLowerCase() === 'v')) ||
  (e.shiftKey && e.key === 'Insert');

/** Kinds of input boxes that hold text */
export const TEXT_INPUTS = new Set(['text', 'search', 'email', 'url', 'tel']);

/**
 * Where an event really happened. At window level, e.target of an event inside a web component is
 * the component itself; the first entry of the composed path is the element inside it (open shadow
 * roots only: a closed one hides its inside from the page and from extensions alike).
 */
export const realTarget = (e: Event): EventTarget | null => e.composedPath()[0] ?? e.target;

/**
 * The text a paste or drop would put in. Rich text that comes without a plain text version, which a
 * few programs put on the clipboard, is turned into plain text, so that it is masked too.
 */
export function textOf(data: DataTransfer | null): string {
  if (!data) return '';
  const plain = data.getData('text/plain');
  if (plain.trim()) return plain;
  const html = data.getData('text/html');
  if (!html) return plain;
  // Parsed only, never run or shown: a parsed document runs no scripts and loads nothing
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const hidden of doc.querySelectorAll('style, script, template, noscript')) hidden.remove();
  return doc.body?.textContent || plain;
}

/** The focused element, looking inside open shadow roots */
export function deepActiveElement(): Element | null {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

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
 * Put the caret where text was dropped, as the browser would have. Text boxes do not say which
 * character lies under a point, so in those the text goes at the caret, or at the end if the box
 * did not have focus.
 */
export function caretAt(editor: HTMLElement, x: number, y: number): void {
  const focused = editor.contains(deepActiveElement());
  if (!focused) editor.focus();
  if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
    if (!focused) editor.setSelectionRange(editor.value.length, editor.value.length);
    return;
  }
  const range = document.caretRangeFromPoint(x, y);
  if (!range || !editor.contains(range.startContainer)) return;
  const selection = getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/**
 * Remember where the caret is in a text box or editor. The returned function focuses it again and puts the caret, or the
 * selection the text is to replace, back in place: something else may have taken focus meanwhile, or the user selected
 * another part of the text, which the paste would overwrite. Once the text itself has changed that place says nothing any
 * more. The text then goes where the user is, after what they have selected.
 */
export function saveCaret(editor: HTMLElement): () => Promise<void> {
  if (editor instanceof HTMLTextAreaElement || editor instanceof HTMLInputElement) {
    const { selectionStart: start, selectionEnd: end, value } = editor;
    return async () => {
      if (!editor.contains(deepActiveElement())) editor.focus();
      if (start === null) return;
      if (editor.value === value) editor.setSelectionRange(start, end ?? start);
      else editor.setSelectionRange(editor.selectionEnd, editor.selectionEnd);
    };
  }
  const before = editor.textContent;
  const selection = getSelection();
  const range = selection?.rangeCount && editor.contains(selection.getRangeAt(0).startContainer) ? selection.getRangeAt(0).cloneRange() : null;
  return async () => {
    if (!editor.contains(deepActiveElement())) editor.focus();
    const now = getSelection();
    if (!now) return;
    if (range && editor.textContent === before && editor.contains(range.startContainer)) {
      const at = now.rangeCount ? now.getRangeAt(0) : null;
      if (at && at.compareBoundaryPoints(Range.START_TO_START, range) === 0 && at.compareBoundaryPoints(Range.END_TO_END, range) === 0) return;
      now.removeAllRanges();
      now.addRange(range);
    } else if (!now.isCollapsed && editor.contains(now.focusNode)) now.collapseToEnd();
    else return;
    // Editors such as ProseMirror keep a selection of their own, and learn of this one from an event that comes a moment later
    await new Promise((done) => setTimeout(done, 20));
  };
}

/**
 * Put text where the paste would have gone.
 * Rich editors such as ProseMirror (Claude) and Quill (Gemini) read paste events themselves, so
 * they get a paste event that carries only the masked text and handle it like any paste.
 * Plain text boxes ignore synthetic paste events, so the text goes in as typing, which keeps the
 * browser's undo history. Signed out, ChatGPT's chat box is a plain textarea.
 */
export function insert(editor: HTMLElement, target: Element, text: string): void {
  if (!editor.contains(deepActiveElement())) editor.focus();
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
  data.setData(MASKED, '1');
  const event = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true, composed: true });
  const handled = !(target.isConnected ? target : editor).dispatchEvent(event);
  // An editor that left the event alone gets the text as typing instead
  if (!handled) document.execCommand('insertText', false, text);
}
