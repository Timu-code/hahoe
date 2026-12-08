/**
 * Runs in the page's own JavaScript world on the AI sites: only there can it see what the page writes
 * to the clipboard, as the sites' copy buttons do. After each write it tells the paste script
 * (ai.content.ts) what was written, which is text already on the page. Copy buttons write either
 * with the Clipboard API or in a copy event, with setData, that the page may keep from reaching
 * listeners further out (ChatGPT, since 2026-12).
 * It never sees the original values: the extension restores the text and the paste script puts the
 * result on the clipboard, out of the page's reach.
 * The page can undo this wrapping, which only means its copies are not restored.
 */
import { defineContentScript } from 'wxt/utils/define-content-script';
import { COPIED, type Copied } from '../lib/copy';
import { SITES } from '../lib/sites';

/**
 * Marks what is wrapped. After an update a tab that was open runs this script a second time, next to
 * the older copy, so each wrap is done once. With a mark of its own per wrap, a newer copy still adds
 * the wraps the older one did not have. A wrap that changes later needs a new mark.
 */
const CLIPBOARD_WRAPPED = Symbol.for('hahoe.clipboard');
const SETDATA_WRAPPED = Symbol.for('hahoe.clipboard.setData');

type Marked<T> = T & { [mark: symbol]: true | undefined };
type Tell = (copied: Copied) => void;

export default defineContentScript({
  matches: SITES.flatMap((s) => s.matches),
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    const tell: Tell = (copied) => document.dispatchEvent(new CustomEvent(COPIED, { detail: JSON.stringify(copied) }));
    wrapClipboard(tell);
    wrapSetData(tell);
  },
});

/** Copy buttons that write with the Clipboard API */
function wrapClipboard(tell: Tell) {
  if (typeof Clipboard === 'undefined') return;
  const proto = Clipboard.prototype as Marked<Clipboard>;
  if (proto[CLIPBOARD_WRAPPED]) return;
  proto[CLIPBOARD_WRAPPED] = true;
  const { writeText, write } = proto;
  const read = async (item: ClipboardItem, type: string) =>
    item.types.includes(type) ? (await item.getType(type)).text() : undefined;

  proto.writeText = function (this: Clipboard, data: string) {
    const done = writeText.call(this, data);
    done.then(() => tell({ text: String(data) }), () => {});
    return done;
  };
  proto.write = function (this: Clipboard, items: ClipboardItems) {
    const done = write.call(this, items);
    done.then(async () => {
      try {
        const item = items[0];
        const text = item && (await read(item, 'text/plain'));
        if (text !== undefined) tell({ text, html: await read(item!, 'text/html') });
      } catch {
        // The page's own write went through; only restoring this copy is lost
      }
    }, () => {});
    return done;
  };
}

/** Copy buttons that fill a copy event with setData */
function wrapSetData(tell: Tell) {
  const proto = DataTransfer.prototype as Marked<DataTransfer>;
  if (proto[SETDATA_WRAPPED]) return;
  proto[SETDATA_WRAPPED] = true;

  // What the page puts into the copy event under way, if any
  let filling: { data: DataTransfer; set: Map<string, string> } | null = null;
  window.addEventListener(
    'copy',
    (e) => {
      if (!e.isTrusted || !e.clipboardData) return;
      const current = { data: e.clipboardData, set: new Map<string, string>() };
      filling = current;
      // After the page's listeners, which may stop the event before it gets anywhere else
      setTimeout(() => {
        if (filling === current) filling = null;
        const text = current.set.get('text/plain');
        if (text !== undefined) tell({ text, html: current.set.get('text/html') });
      });
    },
    true,
  );
  const { setData } = proto;
  proto.setData = function (this: DataTransfer, format: string, data: string) {
    setData.call(this, format, data);
    if (filling?.data !== this) return;
    const type = format.toLowerCase();
    filling.set.set(type === 'text' ? 'text/plain' : type, String(data));
  };
}
