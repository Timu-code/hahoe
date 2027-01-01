/**
 * Paste masking and copy restoring on AI chat sites (lib/sites.ts).
 * A paste into the chat box, or text dropped into it from another window, is stopped before the page
 * sees it, masked by the extension, and put back as masked text. If masking fails, nothing goes in:
 * the original text never reaches the page. Word, Hangul and text files pasted, dropped or picked with
 * the site's file picker are masked the same way (lib/upload.ts).
 * Text copied from the page (selected and copied, or put on the clipboard by the site's copy button)
 * is restored and written to the clipboard again. The restored text never goes into the page.
 *
 * This only holds when the script starts before the page's own scripts, which register paste
 * listeners of their own (ChatGPT has one on window). Chrome starts it that way in pages loaded after
 * the extension was installed. In a tab that was already open, the background script adds it late
 * (coverOpenTabs), and it then blocks pastes and uploads and asks for the tab to be reloaded.
 */
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { findPlaceholders, hasLinked } from '@hahoe/core';
import { standInsInBoth } from '@hahoe/en/stand-ins';
import { SITE } from '@hahoe/texts';
import { COPIED, copiedContent, parseCopied, siteMayReadClipboard, withLinksOf, writeClipboard, type Copied } from '../lib/copy';
import { followLanguage } from '../lib/language';
import { ask, PING, waitsForDownload } from '../lib/messages';
import { caretAt, deepActiveElement, editableFrom, insert, isPasteKey, realTarget, saveCaret, textOf } from '../lib/paste';
import { disconnectPicker, PICKER } from '../lib/picker';
import { watchPlaceholders } from '../lib/peek';
import { preview, previewKeys } from '../lib/preview';
import { checkSends } from '../lib/send-check';
import { siteOf, SITES } from '../lib/sites';
import { watchSite, watchSwitch } from '../lib/store';
import { discard, dismiss, notify } from '../lib/toast';
import {
  dropFiles,
  endDrag,
  failedNotice,
  keptNotice,
  maskable,
  maskUpload,
  pasteFiles,
  pickFiles,
  shownText,
  UploadFailed,
  type Upload,
} from '../lib/upload';

/** How long after a click or key press a site's copy counts as one the user asked for */
const GESTURE_MS = 2000;
/** At most one warmup request this often (see warmup below) */
const WARMUP_EVERY_MS = 30_000;

/** Takes down what is shown while a paste or an upload waits; the notice of what was masked replaces it */
const notBusy = () => [SITE.masking, SITE.maskingPdf, SITE.downloading].forEach(dismiss);

/** True once the extension was updated, reloaded or removed: this copy can no longer reach it. */
const orphaned = () => browser.runtime?.id == null;

/**
 * Sent when this script starts. After an update the background script adds the new version to open
 * tabs, so an older copy that hears this knows its copy warnings would only contradict the new one.
 * The page could send it too, which only silences those warnings.
 */
const STARTED = 'hahoe-started';

export default defineContentScript({
  matches: SITES.flatMap((s) => s.matches),
  // Before the page's own scripts, so this paste listener runs first
  runAt: 'document_start',
  main() {
    // A notice that waits is taken down by its words (dismiss), so none stays in the old language
    followLanguage(discard);
    /** Set by the background script when it adds this script to a tab that was already open */
    const late = (globalThis as { hahoeLate?: boolean }).hahoeLate === true;

    // Tell older copies first, then listen, so this copy does not hear itself
    document.dispatchEvent(new CustomEvent(STARTED));
    let replaced = false;
    document.addEventListener(STARTED, () => (replaced = true));

    const autoMask = watchSwitch('autoMask');
    const autoRestore = watchSwitch('autoRestore');
    /** The user may turn Hahoe off on this site alone, in the settings */
    const site = siteOf(location.href);
    const siteOn = site ? watchSite(site.id) : { on: true };
    const masking = { get on() { return autoMask.on && siteOn.on; } };
    const restoring = { get on() { return autoRestore.on && siteOn.on; } };
    /** Notices that only say what was done. Warnings and errors show whatever this says. */
    const doneNotices = watchSwitch('doneNotices');
    const done = (text: string, editor?: HTMLElement | null) => {
      if (doneNotices.on) notify(text, 'info', 5000, editor);
      else notBusy();
    };
    /** Show masked pastes before they go in, if the user asked for it */
    const previewing = watchSwitch('pastePreview');
    window.addEventListener('keydown', previewKeys, true);
    const { standInFinder } = standInsInBoth;
    /** Made-up values in the mapping, asked for when the user comes back to the page and after each paste, upload or message masked here */
    let findMadeUp = standInFinder([]);
    let loadingMadeUp = Promise.resolve();
    const loadMadeUp = () => {
      if (orphaned()) return;
      loadingMadeUp = ask({ type: 'standIns' }).then(
        (r) => void (findMadeUp = standInFinder(r.entries)),
        (err: unknown) => console.warn('Could not get the made-up values', err),
      );
    };
    loadMadeUp();
    window.addEventListener('focus', loadMadeUp);
    /** What Hahoe wrote in a text: placeholders and made-up values, in order */
    const findWritten = (text: string): { start: number; end: number }[] => {
      return [...findPlaceholders(text), ...findMadeUp(text)].sort((a, b) => a.start - b.start);
    };
    // Original values in a bubble over the page (lib/peek.ts). They come from the background script
    // one placeholder at a time, as a copy of that placeholder alone would be restored.
    const peeking = watchSwitch('placeholderPeek');
    watchPlaceholders({
      find: findWritten,
      get on() {
        return peeking.on && siteOn.on && !orphaned();
      },
      async lookup(placeholder) {
        const r = await ask({ type: 'restore', text: placeholder });
        return r.restored === 1 ? r.text : null;
      },
    });
    // What the user typed is checked before it is sent (lib/send-check.ts). After previewKeys, so an
    // Enter that answers the box is not taken for a send. A copy replaced by an update leaves it to the new one.
    const sendChecking = watchSwitch('sendCheck');
    if (site) {
      checkSends({
        get on() {
          return sendChecking.on && siteOn.on && !replaced && !orphaned();
        },
        send: site.send,
        edit: site.edit,
        masked: loadMadeUp,
      });
    }
    /** Counts copies, so a slow restore of an earlier copy never overwrites a later one */
    let copies = 0;

    // The background script asks before adding this script to an open tab
    browser.runtime.onMessage.addListener((msg: unknown, _sender, sendResponse) => {
      if ((msg as { type?: unknown } | null)?.type !== PING) return false;
      sendResponse(true);
      return false;
    });

    let lastGesture = -Infinity;
    /** What was selected, when the last click or key made a copy of it */
    let selected: Copied | null = null;
    // Copies are restored after the fact, so unlike pastes they work in a tab the script was added to late.
    // The page's copy goes through untouched (with placeholders); the restored text then replaces it.
    window.addEventListener(
      'copy',
      (e) => {
        const id = ++copies;
        if (!e.isTrusted) return;
        lastGesture = performance.now();
        // If the site puts its own version on the clipboard instead (Markdown, for example), the page
        // world script reports it right after (COPIED), and that later copy replaces this one.
        const copied = (selected = copiedContent());
        setTimeout(() => {
          if (copied) void restoreCopy(id, copied);
        });
      },
      true,
    );
    // A site's copy button writes the clipboard right after the click, key press or copy that asked for it.
    // The page can send COPIED itself, so it only counts that soon after a real one.
    for (const type of ['click', 'keydown']) {
      window.addEventListener(
        type,
        (e) => {
          if (!e.isTrusted) return;
          lastGesture = performance.now();
          // A button may copy another answer that reads the same
          selected = null;
        },
        true,
      );
    }
    document.addEventListener(COPIED, (e) => {
      const id = ++copies;
      if (performance.now() - lastGesture > GESTURE_MS) return;
      const copied = parseCopied((e as CustomEvent<unknown>).detail);
      if (copied) void restoreCopy(id, withLinksOf(selected, copied));
    });

    /** Where the drag under way began, if on this page */
    let dragSource: Node | null = null;
    window.addEventListener(
      'dragstart',
      (e) => {
        const from = realTarget(e);
        if (e.isTrusted) dragSource = from instanceof Node ? from : null;
      },
      true,
    );
    // A drag the page cancels has no dragend, nor one whose element it took away. The pointer moves again
    // only once a drag is over.
    for (const type of ['dragend', 'pointermove']) window.addEventListener(type, () => (dragSource = null), true);
    /** dragSource, but null for files alone, which come from outside: an image of the page has its address with it */
    const draggedFrom = (e: DragEvent): Node | null => (e.dataTransfer?.types.some((type) => type !== 'Files') ? dragSource : null);
    /**
     * The text a drop hands to the page, or '' if the drop is not ours to stop. Text moved within the
     * chat box is already in it, so that drop is left alone; text from anywhere else is masked like a paste.
     * Outside a text box there is only a drop where the page takes it, and then the page could read
     * the text (Gemini takes drops anywhere), so it is stopped there too. Text dragged from the page
     * itself and files (see takeFiles) are left to the page.
     */
    const dropped = (e: DragEvent): string => {
      if (!e.isTrusted) return '';
      const from = draggedFrom(e);
      const editor = editableFrom(realTarget(e));
      if (editor ? from && editor.contains(from) : from || e.dataTransfer?.types.includes('Files')) return '';
      return textOf(e.dataTransfer);
    };

    if (late) {
      // The page's listeners run before this one, so a paste event would show them the original.
      // Keyboard pastes are stopped at the key press, before there is a paste event at all.
      window.addEventListener(
        'keydown',
        (e) => {
          if (!masking.on || !isPasteKey(e)) return;
          // Outside a text box too, since sites take such a paste into their chat box (see block)
          const at = realTarget(e);
          const editor = editableFrom(at);
          if (!editor && at instanceof HTMLInputElement) return;
          e.preventDefault();
          notify(SITE.reload, 'error', 10_000, editor);
        },
        true,
      );
      // Pastes from the context menu have no key press to stop
      window.addEventListener('paste', (e) => void block(e, clipboardText(e)), true);
      window.addEventListener(
        'paste',
        (e) => {
          if (!masking.on || !e.isTrusted || !e.clipboardData?.types.includes('Files')) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          notify(SITE.lateFiles, 'error', 10_000, editableFrom(realTarget(e)));
        },
        true,
      );
      // Drops are refused while still being dragged: the page only gets to read what is dragged in the
      // drop event, which then never comes. Text is refused over a text box, files wherever they are.
      window.addEventListener(
        'dragover',
        (e) => {
          const data = e.dataTransfer;
          if (!masking.on || !e.isTrusted || !data || draggedFrom(e)) return;
          const editor = editableFrom(realTarget(e));
          const files = data.types.includes('Files');
          const text = data.types.includes('text/plain') || data.types.includes('text/html');
          if (!files && !(text && editor)) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          data.dropEffect = 'none';
          notify(files ? SITE.reloadFiles : SITE.reload, 'error', 10_000, editor);
        },
        true,
      );
      window.addEventListener('drop', (e) => void block(e, dropped(e)), true);
      // File pickers are refused at the click that opens them, which most sites make themselves
      window.addEventListener(
        'click',
        (e) => {
          const input = realTarget(e);
          if (!masking.on || !(input instanceof HTMLInputElement) || input.type !== 'file') return;
          e.preventDefault();
          notify(SITE.reloadFiles, 'error', 10_000, editableFrom(deepActiveElement()));
          setTimeout(() => disconnectPicker(input));
        },
        true,
      );
      // And one opened without a click (showPicker), once something is picked
      takePicks();
      return;
    }

    // Load the model (about 200 MB) once the user heads for a text box, so a paste seldom waits for
    // it, while a page that is only read loads nothing. Each warmup also keeps a loaded model from
    // being unloaded as idle, so while the user works in the chat box it stays ready.
    let warmed = -Infinity;
    const warmup = (e: Event) => {
      if (!masking.on || !e.isTrusted || performance.now() - warmed < WARMUP_EVERY_MS || !editableFrom(realTarget(e))) return;
      warmed = performance.now();
      ask({ type: 'warmup' }).catch(() => {});
    };
    for (const type of ['pointerdown', 'keydown', 'contextmenu', 'dragenter']) window.addEventListener(type, warmup, true);
    window.addEventListener('paste', (e) => void putMasked(e, clipboardText(e)), true);
    window.addEventListener('drop', (e) => void putMasked(e, dropped(e)), true);
    takeFiles();
    takePicks();

    /**
     * Files pasted or dropped. Added after the listeners above, so a paste or drop of text they stopped
     * never gets here: text that comes with an image, as from a spreadsheet, goes in alone, masked.
     */
    function takeFiles() {
      // Read now: the files are gone from the event once it is over
      const filesIn = (data: DataTransfer | null) => [...(data?.files ?? [])];
      /** Where to hand masked files: where the originals went, or if that is gone, `instead` */
      const still = (at: EventTarget | null, instead: () => EventTarget | null) =>
        (at instanceof Node && at.isConnected ? at : instead()) ?? document.body;

      window.addEventListener(
        'paste',
        (e) => {
          if (!e.isTrusted) return;
          const at = realTarget(e);
          const anchor = editableFrom(at) ?? editableFrom(deepActiveElement());
          void putFiles(e, filesIn(e.clipboardData), anchor, (files) => pasteFiles(still(at, () => anchor), files));
        },
        true,
      );
      window.addEventListener(
        'drop',
        (e) => {
          // Files dragged from the page itself, such as an image in an answer, are on it already
          if (!e.isTrusted || draggedFrom(e)) return;
          const at = realTarget(e);
          const spot = () => still(at, () => document.elementFromPoint(e.clientX, e.clientY));
          let handed = false;
          void putFiles(
            e,
            filesIn(e.dataTransfer),
            editableFrom(at),
            (masked) => {
              handed = true;
              // Looked for first, as the drop can close a dialog that the input is left alone for
              const input = site?.dropInput ? document.querySelector<HTMLInputElement>(site.dropInput) : null;
              // Back as the drop the page did not get, which also takes down its "drop here" layer
              if (!input || site?.dropAgain) dropFiles(spot(), e, masked);
              else endDrag(spot());
              if (input) pickFiles(input, masked);
            },
            undefined,
            () => {
              if (!handed) endDrag(spot());
            },
          );
        },
        true,
      );
    }

    /** Files picked with the site's file picker */
    function takePicks() {
      // A file input put into the page only for its picker goes once the pick is over (lib/picker.ts).
      // Before the listener below, which may stop the change event.
      for (const type of ['change', 'cancel']) {
        window.addEventListener(
          type,
          (e) => {
            const input = realTarget(e);
            if (e.isTrusted && input instanceof HTMLInputElement && input.hasAttribute(PICKER)) setTimeout(() => disconnectPicker(input));
          },
          true,
        );
      }
      // A pick fires input, then change. The first one the page would hear is stopped, and the input
      // emptied at once, so the page cannot read the originals from it; the other is stopped too.
      const held = new Set<HTMLInputElement>();
      const pick = (e: Event) => {
        const input = realTarget(e);
        if (!e.isTrusted || !(input instanceof HTMLInputElement) || input.type !== 'file') return;
        if (held.has(input)) {
          e.stopImmediatePropagation();
          return;
        }
        // change does not leave a web component, so it is stopped where the input is too
        const root = input.getRootNode();
        const stopChange = (c: Event) => c.isTrusted && c.target === input && c.stopImmediatePropagation();
        const files = [...(input.files ?? [])];
        void putFiles(
          e,
          files,
          editableFrom(deepActiveElement()),
          (masked) => pickFiles(input, masked),
          () => {
            held.add(input);
            input.files = new DataTransfer().files;
            if (root instanceof ShadowRoot) root.addEventListener('change', stopChange, true);
            // Until the change is through: files picked while these are masked are an upload of their own
            setTimeout(() => {
              held.delete(input);
              root.removeEventListener('change', stopChange, true);
            });
          },
        );
      };
      window.addEventListener('input', pick, true);
      window.addEventListener('change', pick, true);
    }

    /**
     * Pasted text, read now: it is gone once the event is over. Only a real paste has any. A paste the
     * page makes up (or our own masked one) is left to the page: the page already has its text, and
     * masking it would let the page test guessed values against the mapping, since a value seen before
     * comes back as its old placeholder, even one pasted on another site.
     */
    function clipboardText(e: ClipboardEvent): string {
      return e.isTrusted ? textOf(e.clipboardData) : '';
    }

    /**
     * Stop a paste or drop of text. Answers the text box to put the masked text in, or null if there
     * is nothing for Hahoe to put in: masking is off, there is no text, or this copy cannot mask.
     *
     * A paste outside a text box is stopped too. The page could read it, and sites put it into their
     * chat box themselves: ChatGPT moves the focus there on the key press, Claude once it has read
     * the paste. It goes into the text box that has the focus, if there is one. A drop outside goes
     * nowhere: the user did not aim it at a text box. A field that Hahoe does not mask, such as a
     * password, keeps its paste or drop.
     */
    function block(e: Event, text: string): HTMLElement | null {
      if (!masking.on || !text.trim()) return null;
      const at = realTarget(e);
      let editor = editableFrom(at);
      if (!editor) {
        if (at instanceof HTMLInputElement) return null;
        if (e.type === 'paste') editor = editableFrom(deepActiveElement());
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      if (late || orphaned()) {
        notify(SITE.reload, 'error', 10_000, editor);
        return null;
      }
      if (!editor) notify(e.type === 'paste' ? SITE.stray : SITE.strayDrop, 'warn', 10_000);
      return editor;
    }

    /** Where an answer to what was just masked gets its values back */
    const wayBack = async () => (restoring.on && !(await siteMayReadClipboard()) ? SITE.restoresOnCopy : SITE.restoreInPanel);

    async function restoreCopy(id: number, copied: Copied) {
      if (!restoring.on) return;
      await loadingMadeUp;
      if (id !== copies || (findWritten(copied.text).length === 0 && !hasLinked(copied.html ?? ''))) return;
      if (orphaned()) {
        // The newer copy restores it
        if (!replaced) notify(SITE.copyUpdated, 'warn', 10_000);
        return;
      }
      if (await siteMayReadClipboard()) {
        notify(
          SITE.copyWatched,
          'warn',
          10_000,
        );
        return;
      }
      try {
        const r = await ask({ type: 'restore', text: copied.text, html: copied.html });
        // A later copy has taken the clipboard since
        if (id !== copies) return;
        if (r.restored === 0) {
          if (r.unknown > 0) {
            notify(SITE.copyUnmapped, 'warn', 10_000);
          }
          return;
        }
        await writeClipboard({ text: r.text, html: r.html });
        const back = SITE.copyRestored(r.restored);
        if (r.unknown > 0) notify(`${back} ${SITE.copyUnknown(r.unknown)}`, 'warn', 10_000);
        else done(back);
      } catch (err) {
        console.error(err);
        notify(SITE.copyFailed, 'warn', 10_000);
      }
    }

    /** Mask pasted or dropped text and put it where the original would have gone. */
    async function putMasked(e: ClipboardEvent | DragEvent, text: string) {
      const editor = block(e, text);
      if (!editor) return;
      const where = realTarget(e);
      // A paste from outside the text box goes to the box itself
      const target = where instanceof Element && editableFrom(where) === editor ? where : editor;
      if (e instanceof DragEvent) caretAt(editor, e.clientX, e.clientY);
      const caret = saveCaret(editor);
      // Asked now, so that the notice after the paste comes at once and never over one that came later
      const way = wayBack();
      let slow: ReturnType<typeof setTimeout> | undefined;
      try {
        const download = await waitsForDownload(text);
        slow = setTimeout(() => notify(download ? SITE.downloadingModel : SITE.masking, 'info', 0, editor), 300);
        const r = await ask({ type: 'paste', text });
        loadMadeUp();
        clearTimeout(slow);
        if (previewing.on) {
          notBusy();
          const yes = await preview({
            text: r.masked,
            marks: r.marks,
            anchor: editor,
            ...(r.model === 'ready'
              ? { summary: SITE.masked(r.count) }
              : r.model === 'off'
                ? { summary: `${SITE.maskedByRules(r.count)} ${SITE.modelOff}` }
                : { summary: SITE.maskedByRules(r.count), warn: download ? SITE.notDownloaded : SITE.noModel }),
          });
          // The user saw what was masked, so no notice follows
          if (!yes) return;
          await caret();
          insert(editor, target, r.masked);
          return;
        }
        await caret();
        insert(editor, target, r.masked);
        if (r.model === 'off') {
          // The user turned the model off and knows what that means, so this is news, not a warning
          const what = r.count > 0 ? SITE.maskedByRules(r.count) : SITE.pastedAsIsByRules;
          done(`${what} ${SITE.modelOff}`, editor);
        } else if (r.model !== 'ready') {
          notify(download ? SITE.notDownloaded : SITE.noModelPasted, 'warn', 10_000, editor);
        } else if (r.count > 0) {
          const back = await way;
          done(`${SITE.masked(r.count)} ${back}`, editor);
        } else {
          done(SITE.pastedAsIs, editor);
        }
      } catch (err) {
        clearTimeout(slow);
        console.error(err);
        notify(SITE.notPasted, 'error', 10_000, editor);
      }
    }

    /**
     * Mask uploaded files and give them to the page with `hand`, the files Hahoe cannot read among
     * them as they are. If it can read none of them, the upload goes on untouched, with a warning.
     * `hold` runs as the upload is stopped, and `release` once it is handed over or dropped.
     * If a file Hahoe can read fails to mask, none of the files go. Nor do they where this copy cannot mask.
     */
    async function putFiles(
      e: Event,
      files: File[],
      anchor: HTMLElement | null,
      hand: (files: File[]) => void,
      hold?: () => void,
      release?: () => void,
    ) {
      if (!masking.on || files.length === 0) return;
      if (!files.some(maskable)) {
        notify(keptNotice({ kept: files.map((f) => f.name), images: 0, objects: 0 }), 'warn', 10_000, anchor);
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      hold?.();
      const conversation = location.pathname;
      /** The files belong to the conversation they were picked in, and the user may have opened another one meanwhile */
      const movedOn = () => {
        if (location.pathname === conversation) return false;
        notify(SITE.filesElsewhere, 'warn', 10_000);
        return true;
      };
      try {
        if (late || orphaned()) {
          notify(SITE.reloadFiles, 'error', 10_000, anchor);
          return;
        }
        const busy = files.some((f) => /\.pdf$/i.test(f.name) || f.type === 'application/pdf') ? SITE.maskingPdf : SITE.masking;
        const way = wayBack();
        let downloading = false;
        const say = (what: string) => {
          downloading = true;
          notify(what, 'info', 0, anchor);
        };
        /** The model for the text was not there yet when it was asked for */
        let download = false;
        const slow = setTimeout(() => downloading || notify(busy, 'info', 0, anchor), 300);
        let upload: Upload;
        try {
          upload = await maskUpload(
            files,
            async (text) => {
              if (await waitsForDownload(text)) {
                download = true;
                say(SITE.downloadingModel);
              }
              return ask({ type: 'paste', text }).finally(loadMadeUp);
            },
            () => say(SITE.downloading),
          );
        } finally {
          clearTimeout(slow);
        }
        const { count, model } = upload;
        const n = upload.shown.length;
        const kept = keptNotice(upload, previewing.on);
        if (previewing.on) {
          notBusy();
          const summary =
            model === 'ready'
              ? SITE.filesMasked(n, count)
              : model === 'off'
                ? `${SITE.filesMaskedByRules(n, count)} ${SITE.modelOff}`
                : SITE.filesMaskedByRules(n, count);
          const noModel = model === 'ready' || model === 'off' ? '' : download ? SITE.notDownloaded : SITE.noModel;
          const warn = [noModel, kept].filter(Boolean).join(' ');
          const yes = await preview({ ...shownText(upload), anchor, files: true, pictures: upload.pictures, summary, ...(warn && { warn }) });
          if (yes && !movedOn()) hand(upload.files);
          return;
        }
        if (movedOn()) {
          notBusy();
          return;
        }
        hand(upload.files);
        let what: string;
        let warn = kept !== '';
        if (model === 'off') {
          what = `${SITE.filesUploadedByRules(n, count)} ${SITE.modelOff}`;
        } else if (model !== 'ready') {
          what = download ? SITE.notDownloaded : SITE.noModelUploaded;
          warn = true;
        } else if (count > 0) {
          const back = await way;
          what = `${SITE.filesUploaded(n, count)} ${back}`;
        } else {
          what = SITE.filesUploaded(n, 0);
        }
        const text = kept ? `${what} ${kept}` : what;
        if (warn) notify(text, 'warn', 10_000, anchor);
        else done(text, anchor);
      } catch (err) {
        if (!(err instanceof UploadFailed)) console.error(err);
        notify(err instanceof UploadFailed ? failedNotice(err) : SITE.notUploaded, 'error', 10_000, anchor);
      } finally {
        release?.();
      }
    }
  },
});
