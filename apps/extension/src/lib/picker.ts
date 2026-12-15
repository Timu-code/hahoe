/**
 * File inputs a site opens its file picker from without putting them in the page. Events on such an
 * input reach no further than the input itself, so the paste script could not see the files picked
 * with it. The page world script (ai-files.content.ts) puts the input into the page as the picker
 * opens, hidden and marked with this attribute; the paste script takes it out once the pick is over.
 */
export const PICKER = 'data-hahoe-picker';

/** Put a file input that is not in the page into it, hidden, before its picker opens */
export function connectPicker(input: HTMLInputElement): void {
  if (input.type !== 'file' || input.isConnected) return;
  // Whether it was hidden already, to leave it as it was when it goes
  input.setAttribute(PICKER, input.hidden ? 'hidden' : '');
  input.hidden = true;
  document.documentElement.append(input);
}

/**
 * Take a file input put into the page by connectPicker out again, as it was. One the page took back
 * meanwhile is left where the page put it: Claude takes an input of its own out of the page to open
 * its picker, and puts it back at once, so it is out of the page only as the picker opens.
 */
export function disconnectPicker(input: HTMLInputElement): void {
  const was = input.getAttribute(PICKER);
  if (was === null) return;
  input.removeAttribute(PICKER);
  input.hidden = was === 'hidden';
  if (input.parentNode === document.documentElement) input.remove();
}
