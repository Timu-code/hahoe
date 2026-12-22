/**
 * The mapping saved to a file locked with a password, and taken back in (#60): to restore answers on
 * another day or device. The values are encrypted here, before the file is written (@hahoe/core locked.ts).
 */
import { LockedFileError, lockMapping, MAX_LOCKED_BYTES, MIN_PASSWORD, readLocked, unlockMapping, type Mapping } from '@hahoe/core';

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
  return `Hahoe 대응표 ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}${two(now.getMinutes())}.json`;
}

export function setUpMappingFile(host: MappingFileHost): { sync(): void } {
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
      els.text.textContent = `대응표를 암호 건 파일로 내려받습니다. 암호를 잊으면 아무도 열 수 없습니다. 파일은 내려받기 폴더에 남으니, 다 쓰면 지워 주세요.`;
      els.yes.textContent = '내려받기';
    } else if (next.do === 'open') {
      els.text.textContent = `이 파일을 열 암호를 입력하세요: ${next.name}`;
      els.yes.textContent = '열기';
    } else {
      els.yes.textContent = '지우고 가져오기';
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
    const message = added > 0 ? `대응표에 값 ${added}개를 가져왔습니다.` : '가져온 값이 모두 대응표에 있습니다.';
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
      els.note.textContent = 'Hahoe가 내보낸 대응표 파일이 아닙니다.';
      return;
    }
    const text = await file.text();
    try {
      readLocked(text);
    } catch {
      els.note.textContent = 'Hahoe가 내보낸 대응표 파일이 아닙니다.';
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
    if (now.do !== 'replace' && password.length < MIN_PASSWORD) return fail(`암호는 ${MIN_PASSWORD}자 이상이어야 합니다.`);
    if (now.do === 'save' && password !== els.again.value) return fail('두 암호가 다릅니다.');
    busy = true;
    els.yes.disabled = els.no.disabled = true;
    try {
      if (now.do === 'save') {
        const text = await lockMapping(host.mapping(), password);
        host.download({ name: fileName(), type: 'application/json', bytes: new TextEncoder().encode(text) });
        close(els.save);
        els.note.textContent = '대응표를 내려받았습니다.';
        host.announce('대응표를 내려받았습니다');
      } else if (now.do === 'open') {
        let data: unknown;
        try {
          data = await unlockMapping(now.text, password);
        } catch (err) {
          if (err instanceof LockedFileError && err.reason === 'wrong-password') return fail('암호가 맞지 않습니다.');
          return fail('Hahoe가 내보낸 대응표 파일이 아닙니다.');
        }
        const { added, clashes } = host.adopt(data);
        if (clashes === 0) return took(added);
        ask({ do: 'replace', data });
        els.text.textContent =
          `가져온 대응표와 지금 대응표에서 같은 자리표시자나 값이 서로 다른 곳이 ${clashes}곳 있습니다. ` +
          '지금 글과 대응표를 지우고 가져올까요? 지우면 지금 대응표로 받은 답변은 되돌릴 수 없습니다.';
      } else {
        host.replace(now.data);
        took(host.size());
      }
    } finally {
      busy = false;
      els.yes.disabled = els.no.disabled = false;
    }
  });

  sync();
  return { sync };
}
