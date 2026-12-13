/**
 * Runs in the page's own JavaScript world on the AI sites, where the page opens its file picker. A file
 * input opened while not in the page is put into it first (lib/picker.ts), so the paste script
 * (ai.content.ts) sees the files picked and masks them like any other upload.
 * The page can undo this wrapping, which only means files picked that way are not masked.
 */
import { defineContentScript } from 'wxt/utils/define-content-script';
import { connectPicker } from '../lib/picker';
import { SITES } from '../lib/sites';

/** Marks the wrap, so a second copy of this script, as after an update, does not wrap it again */
const WRAPPED = Symbol.for('hahoe.picker');

type Marked<T> = T & { [mark: symbol]: true | undefined };

export default defineContentScript({
  matches: SITES.flatMap((s) => s.matches),
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const proto = HTMLInputElement.prototype as Marked<HTMLInputElement>;
    if (proto[WRAPPED]) return;
    proto[WRAPPED] = true;
    const { click, showPicker } = proto;
    proto.click = function (this: HTMLInputElement) {
      connectPicker(this);
      click.call(this);
    };
    proto.showPicker = function (this: HTMLInputElement) {
      connectPicker(this);
      showPicker.call(this);
    };
  },
});
