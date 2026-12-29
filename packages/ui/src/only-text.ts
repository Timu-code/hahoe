/**
 * Lets nothing but text out of a view of masked text that is copied or dragged by hand. The marks in it carry the values
 * they stand for (data-twin, title), and the browser would take those along as HTML, unseen, into a mail or a chat.
 *
 * Heard on the document: a selection may begin above the view, and the event then goes to where it begins.
 * `take` gets the selected text and answers what goes out, or null for nothing.
 */
export function onlyTextLeaves(view: () => HTMLElement | null | undefined, take: (selected: string, way: 'copy' | 'drag') => string | null): () => void {
  const give = (e: ClipboardEvent | DragEvent) => {
    const at = view();
    const selection = getSelection();
    if (!at || !selection || selection.isCollapsed) return;
    // Firefox lets more than one part be selected
    if (!Array.from({ length: selection.rangeCount }, (_, i) => selection.getRangeAt(i)).some((r) => r.intersectsNode(at))) return;
    // Out of a text box, whose selection is its own
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
    const drag = e instanceof DragEvent;
    // A link or a picture that is dragged while something is selected
    if (drag && e.target instanceof HTMLElement && e.target.draggable) return;
    const text = take(selection.toString(), drag ? 'drag' : 'copy');
    const data = drag ? e.dataTransfer : e.clipboardData;
    // Dragging goes on with what is set here, while a copy would still be made by the browser
    if (!drag || text === null) e.preventDefault();
    data?.clearData();
    if (text !== null) data?.setData('text/plain', text);
  };
  // Before what else listens to a copy (program-screen.ts)
  document.addEventListener('copy', give, true);
  document.addEventListener('dragstart', give, true);
  return () => {
    document.removeEventListener('copy', give, true);
    document.removeEventListener('dragstart', give, true);
  };
}
