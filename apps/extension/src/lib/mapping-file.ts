/**
 * The side panel's mapping saved to a file locked with a password, and taken back (#60), as on the web
 * page (apps/web/src/mapping-file.ts). The screen is in App.svelte; what happens on each step is here.
 */
import { LockedFileError, lockMapping, MAX_LOCKED_BYTES, MIN_PASSWORD, readLocked, unlockMapping, type Mapping } from '@hahoe/core';
import { PANEL, SHARED } from '@hahoe/texts';

/** What the box in the mapping step asks for */
export type LockAsk = { do: 'save' } | { do: 'open'; name: string; text: string } | { do: 'replace'; data: unknown; clashes: number };

/** The background takes a mapping in (or starts over with it, `replace`) */
export type Adopt = (data: unknown, replace: boolean) => Promise<{ added: number; clashes: number }>;

export const NOT_A_FILE = SHARED.notMapping;

export function lockText(ask: LockAsk): string {
  if (ask.do === 'save') return SHARED.saveMapping;
  if (ask.do === 'open') return SHARED.openMapping(ask.name);
  return PANEL.mappingClash(ask.clashes);
}

export const lockButton = (ask: LockAsk) => ({ save: SHARED.download, open: SHARED.open, replace: SHARED.replaceMapping })[ask.do];

/** "Hahoe 대응표 2026-12-22 1530.json" */
export function fileName(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return SHARED.mappingFile(`${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}${two(now.getMinutes())}`);
}

/** A file the user picked: what to ask next, or why it is not opened */
export async function picked(file: File): Promise<{ ask: LockAsk } | { note: string }> {
  if (file.size > MAX_LOCKED_BYTES) return { note: NOT_A_FILE };
  const text = await file.text();
  try {
    readLocked(text);
  } catch {
    return { note: NOT_A_FILE };
  }
  return { ask: { do: 'open', name: file.name, text } };
}

export const took = (added: number) => (added > 0 ? SHARED.imported(added) : SHARED.importedNothing);

/**
 * The box's answer: an error to show in it, a next question, or a note once it is done.
 * save: hands over the locked file's name and text. Null: `stopped` meanwhile, as the user started over.
 */
export async function answer(
  ask: LockAsk,
  password: string,
  again: string,
  host: { mapping(): Mapping; adopt: Adopt; save(name: string, text: string): void; stopped(): boolean },
): Promise<{ error: string } | { next: LockAsk } | { done: string } | null> {
  if (ask.do !== 'replace' && password.length < MIN_PASSWORD) return { error: SHARED.shortPassword(MIN_PASSWORD) };
  if (ask.do === 'save') {
    if (password !== again) return { error: SHARED.otherPassword };
    host.save(fileName(), await lockMapping(host.mapping(), password));
    return { done: SHARED.mappingSaved };
  }
  if (ask.do === 'replace') return { done: took((await host.adopt(ask.data, true)).added) };
  let data: unknown;
  try {
    data = await unlockMapping(ask.text, password);
  } catch (err) {
    return { error: err instanceof LockedFileError && err.reason === 'wrong-password' ? SHARED.wrongPassword : NOT_A_FILE };
  }
  if (host.stopped()) return null;
  const { added, clashes } = await host.adopt(data, false);
  return clashes > 0 ? { next: { do: 'replace', data, clashes } } : { done: took(added) };
}
