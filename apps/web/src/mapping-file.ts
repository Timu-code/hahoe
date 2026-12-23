/**
 * The mapping saved to a file locked with a password, and taken back in (#60): to restore answers on
 * another day or device. The values are encrypted here, before the file is written (@hahoe/core locked.ts).
 */
import { LockedFileError, lockMapping, MAX_LOCKED_BYTES, MIN_PASSWORD, readLocked, unlockMapping, type Mapping } from '@hahoe/core';
import { PAGE, SHARED } from '@hahoe/texts';

export interface MappingFileHost {
  /** The mapping as it stands, and how many values it holds */
  mapping(): Mapping;
  size(): number;
  /** Takes a mapping in beside the one here. Answers how many values it added, or how many disagree and nothing taken. */
  adopt(data: unknown): { added: number; clashes: number };
  /** Starts over with this mapping: the text and the mapping here go */
  replace(data: unknown): void;
  download(file: { name: string; type: string; bytes: Uint8Array<ArrayBuffer> }): void;
  announce(message: string): void;
}

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

/** "Hahoe 대응표 2026-12-22 1530.json" */
export function fileName(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return SHARED.mappingFile(`${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}${two(now.getMinutes())}`);
}

/** `cancel`: the page starts over, so a file being opened is not taken in after that */
export function setUpMappingFile(host: MappingFileHost): { sync(): void; cancel(): void } {
  const els = {
    save: byId<HTMLButtonElement>('export-mapping'),
    open: byId<HTMLButtonElement>('import-mapping'),
    picker: byId<HTMLInputElement>('import-mapping-file'),
    note: byId('mapping-file-note'),
    form: byId<HTMLFormElement>('mapping-lock'),
    text: byId('mapping-lock-text'),
    fields: byId('mapping-lock-fields'),
    password: byId<HTMLInputElement>('mapping-password'),
    againLabel: byId('mapping-password-again-label'),
    again: byId<HTMLInputElement>('mapping-password-again'),
    error: byId('mapping-lock-error'),
    yes: byId<HTMLButtonElement>('mapping-lock-yes'),
    no: byId<HTMLButtonElement>('mapping-lock-no'),
  };
  /** What the box is asking for */
  let asking: { do: 'save' } | { do: 'open'; name: string; text: string } | { do: 'replace'; data: unknown } | null = null;
  let busy = false;

  function sync() {
    els.save.hidden = host.size() === 0;
    els.save.disabled = els.open.disabled = asking !== null;
  }

  function ask(next: NonNullable<typeof asking>) {
    asking = next;
    const opening = next.do === 'open';
    const replacing = next.do === 'replace';
    els.note.textContent = '';
    els.error.hidden = true;
    els.fields.hidden = replacing;
    els.againLabel.hidden = els.again.hidden = opening || replacing;
    els.password.value = els.again.value = '';
    els.password.autocomplete = opening ? 'current-password' : 'new-password';
    els.yes.className = replacing ? 'danger' : 'primary';
    if (next.do === 'save') {
      els.text.textContent = SHARED.saveMapping;
      els.yes.textContent = SHARED.download;
    } else if (next.do === 'open') {
      els.text.textContent = SHARED.openMapping(next.name);
      els.yes.textContent = SHARED.open;
    } else {
      els.yes.textContent = SHARED.replaceMapping;
    }
    els.form.hidden = false;
    sync();
    (replacing ? els.no : els.password).focus();
  }

  function close(focus: HTMLElement = els.open) {
    asking = null;
    busy = false;
    els.form.hidden = true;
    els.password.value = els.again.value = '';
    sync();
    if (!focus.hidden) focus.focus();
  }

  function fail(message: string) {
    els.error.textContent = message;
    els.error.hidden = false;
    els.password.focus();
  }

  function took(added: number) {
    const message = added > 0 ? SHARED.imported(added) : SHARED.importedNothing;
    close();
    els.note.textContent = message;
    host.announce(message);
  }

  els.save.addEventListener('click', () => ask({ do: 'save' }));
  els.open.addEventListener('click', () => {
    els.note.textContent = '';
    els.picker.click();
  });
  els.picker.addEventListener('change', async () => {
    const file = els.picker.files?.[0];
    els.picker.value = '';
    if (!file) return;
    if (file.size > MAX_LOCKED_BYTES) {
      els.note.textContent = SHARED.notMapping;
      return;
    }
    const text = await file.text();
    try {
      readLocked(text);
    } catch {
      els.note.textContent = SHARED.notMapping;
      return;
    }
    ask({ do: 'open', name: file.name, text });
  });
  els.no.addEventListener('click', () => close());
  // Not while the password is worked on: the file would still be saved or taken in after the box closed
  els.form.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !busy) close();
  });
  els.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!asking || busy) return;
    const now = asking;
    const password = els.password.value;
    if (now.do !== 'replace' && password.length < MIN_PASSWORD) return fail(SHARED.shortPassword(MIN_PASSWORD));
    if (now.do === 'save' && password !== els.again.value) return fail(SHARED.otherPassword);
    busy = true;
    els.yes.disabled = els.no.disabled = true;
    try {
      if (now.do === 'save') {
        const text = await lockMapping(host.mapping(), password);
        host.download({ name: fileName(), type: 'application/json', bytes: new TextEncoder().encode(text) });
        close(els.save);
        els.note.textContent = SHARED.mappingSaved;
        host.announce(PAGE.mappingSavedTitle);
      } else if (now.do === 'open') {
        let data: unknown;
        try {
          data = await unlockMapping(now.text, password);
        } catch (err) {
          if (asking !== now) return;
          if (err instanceof LockedFileError && err.reason === 'wrong-password') return fail(SHARED.wrongPassword);
          return fail(SHARED.notMapping);
        }
        if (asking !== now) return;
        const { added, clashes } = host.adopt(data);
        if (clashes === 0) return took(added);
        ask({ do: 'replace', data });
        els.text.textContent = PAGE.mappingClash(clashes);
      } else {
        host.replace(now.data);
        took(host.size());
      }
    } finally {
      busy = false;
      els.yes.disabled = els.no.disabled = false;
    }
  });

  function cancel() {
    if (!asking || asking.do === 'save') return;
    asking = null;
    els.form.hidden = true;
    els.password.value = '';
    sync();
  }

  sync();
  return { sync, cancel };
}
