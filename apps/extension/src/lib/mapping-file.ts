/**
 * The side panel's mapping saved to a file locked with a password, and taken back (#60), as on the web
 * page (apps/web/src/mapping-file.ts). The screen is in App.svelte; what happens on each step is here.
 */
import { LockedFileError, lockMapping, MAX_LOCKED_BYTES, MIN_PASSWORD, readLocked, unlockMapping, type Mapping } from '@hahoe/core';

/** What the box in the mapping step asks for */
export type LockAsk = { do: 'save' } | { do: 'open'; name: string; text: string } | { do: 'replace'; data: unknown; clashes: number };

/** The background takes a mapping in (or starts over with it, `replace`) */
export type Adopt = (data: unknown, replace: boolean) => Promise<{ added: number; clashes: number }>;

export const NOT_A_FILE = 'Hahoe가 내보낸 대응표 파일이 아닙니다.';

export function lockText(ask: LockAsk): string {
  if (ask.do === 'save') return '대응표를 암호 건 파일로 내려받습니다. 암호를 잊으면 아무도 열 수 없습니다. 파일은 내려받기 폴더에 남으니, 다 쓰면 지워 주세요.';
  if (ask.do === 'open') return `이 파일을 열 암호를 입력하세요: ${ask.name}`;
  return `가져온 대응표와 지금 대응표에서 같은 자리표시자나 값이 서로 다른 곳이 ${ask.clashes}곳 있습니다. 지금 대응표를 지우고 가져올까요? 지우면 지금 대응표로 받은 답변은 되돌릴 수 없습니다.`;
}

export const lockButton = (ask: LockAsk) => ({ save: '내려받기', open: '열기', replace: '지우고 가져오기' })[ask.do];

/** "Hahoe 대응표 2026-12-22 1530.json" */
export function fileName(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `Hahoe 대응표 ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}${two(now.getMinutes())}.json`;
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

export const took = (added: number) => (added > 0 ? `대응표에 값 ${added}개를 가져왔습니다.` : '가져온 값이 모두 대응표에 있습니다.');

/**
 * The box's answer: an error to show in it, a next question, or a note once it is done.
 * save: hands over the locked file's name and text.
 */
export async function answer(
  ask: LockAsk,
  password: string,
  again: string,
  host: { mapping(): Mapping; adopt: Adopt; save(name: string, text: string): void },
): Promise<{ error: string } | { next: LockAsk } | { done: string }> {
  if (ask.do !== 'replace' && password.length < MIN_PASSWORD) return { error: `암호는 ${MIN_PASSWORD}자 이상이어야 합니다.` };
  if (ask.do === 'save') {
    if (password !== again) return { error: '두 암호가 다릅니다.' };
    host.save(fileName(), await lockMapping(host.mapping(), password));
    return { done: '대응표를 내려받았습니다.' };
  }
  if (ask.do === 'replace') return { done: took((await host.adopt(ask.data, true)).added) };
  let data: unknown;
  try {
    data = await unlockMapping(ask.text, password);
  } catch (err) {
    return { error: err instanceof LockedFileError && err.reason === 'wrong-password' ? '암호가 맞지 않습니다.' : NOT_A_FILE };
  }
  const { added, clashes } = await host.adopt(data, false);
  return clashes > 0 ? { next: { do: 'replace', data, clashes } } : { done: took(added) };
}
