/** Files the page and the extension's side panel save and restore alike */
import type { MaskSession } from '@hahoe/core';
import { MAX_FILE_BYTES, restoreFile, UnreadableFile, type RestoredFile, type Unreadable } from '@hahoe/files';
import { SHARED } from '@hahoe/texts';

/** Why a file the AI made could not be restored */
const unrestorable = (why: Unreadable) =>
  ({
    pdf: SHARED.restorePdf,
    hwp: SHARED.restoreHwp,
    doc: SHARED.restoreDoc,
    broken: SHARED.unreadable,
    'too-big': SHARED.tooBig(MAX_FILE_BYTES / 1024 / 1024),
    unknown: SHARED.restoreTypes,
  })[why];

/**
 * A copy of a file the AI made, with the values of the mapping back in place of its placeholders, and
 * the note that says how that went. file is there only when something was restored.
 */
export async function restoreAiFile(file: File, session: MaskSession): Promise<{ note: string; warn: boolean; file?: RestoredFile }> {
  try {
    if (file.size > MAX_FILE_BYTES) throw new UnreadableFile('too-big');
    if (session.size === 0) return { note: SHARED.emptyMapping, warn: true };
    const bytes = new Uint8Array(await file.arrayBuffer());
    const restored = await restoreFile({ name: file.name, type: file.type, bytes }, session);
    const unknown = restored.unknown.length ? ' ' + SHARED.leftAsIs(restored.unknown.join(' ')) : '';
    if (!restored.restored) return { note: SHARED.fileNothing(file.name, unknown), warn: true };
    return { note: SHARED.fileRestored(file.name, restored.restored, unknown), warn: unknown !== '', file: restored };
  } catch (err) {
    if (!(err instanceof UnreadableFile)) console.error(err);
    return { note: unrestorable(err instanceof UnreadableFile ? err.reason : 'broken'), warn: true };
  }
}

/** Save a file to the downloads, as a link with the download attribute does */
export function saveFile(file: { name: string; type: string; bytes: Uint8Array<ArrayBuffer> }): void {
  const url = URL.createObjectURL(new Blob([file.bytes], { type: file.type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** "Hahoe 대응표 2026-12-22 1530.json" */
export function mappingFileName(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return SHARED.mappingFile(`${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}${two(now.getMinutes())}`);
}
