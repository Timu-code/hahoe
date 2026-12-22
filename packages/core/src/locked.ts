/**
 * The mapping in a file locked with a password, to restore answers on another day or device.
 * Locked and unlocked on the device with the browser's own Web Crypto: PBKDF2 makes a key from the
 * password, AES-GCM encrypts and checks the mapping. Nothing outside the file is needed to open it but
 * the password, and nothing opens it without.
 */
import type { Mapping } from './session';

export const LOCKED_FORMAT = 'hahoe-mapping-locked';

export interface LockedMapping {
  format: typeof LOCKED_FORMAT;
  version: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: { name: 'AES-GCM'; iv: string };
  /** The mapping as JSON (toMapping), encrypted */
  data: string;
}

/** OWASP's figure for PBKDF2 with SHA-256 in 2023; well under a second in a browser */
const ITERATIONS = 600_000;
/** A file asking for more is not one Hahoe wrote, and would keep the page busy for minutes */
const MOST_ITERATIONS = 10_000_000;
export const MIN_PASSWORD = 8;
/** Far larger than the mapping of any conversation */
export const MAX_LOCKED_BYTES = 10_000_000;

/** Why a locked file did not open */
export class LockedFileError extends Error {
  constructor(readonly reason: 'not-a-file' | 'wrong-password') {
    super(reason === 'wrong-password' ? 'Wrong password' : 'Not a mapping file');
    this.name = 'LockedFileError';
  }
}

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, [
    'encrypt',
    'decrypt',
  ]);
}

/** The file's text */
export async function lockMapping(mapping: Mapping, password: string, iterations = ITERATIONS): Promise<string> {
  if (password.length < MIN_PASSWORD) throw new Error(`The password needs ${MIN_PASSWORD} characters at least`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFor(password, salt, iterations);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(mapping))));
  const file: LockedMapping = {
    format: LOCKED_FORMAT,
    version: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    cipher: { name: 'AES-GCM', iv: toBase64(iv) },
    data: toBase64(data),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What is in the file, still locked; throws LockedFileError('not-a-file') */
export function readLocked(text: string): LockedMapping {
  let file: unknown;
  try {
    file = JSON.parse(text);
  } catch {
    throw new LockedFileError('not-a-file');
  }
  const ok =
    isRecord(file) &&
    file.format === LOCKED_FORMAT &&
    file.version === 1 &&
    isRecord(file.kdf) &&
    file.kdf.name === 'PBKDF2' &&
    file.kdf.hash === 'SHA-256' &&
    Number.isSafeInteger(file.kdf.iterations) &&
    (file.kdf.iterations as number) >= 1 &&
    (file.kdf.iterations as number) <= MOST_ITERATIONS &&
    typeof file.kdf.salt === 'string' &&
    isRecord(file.cipher) &&
    file.cipher.name === 'AES-GCM' &&
    typeof file.cipher.iv === 'string' &&
    typeof file.data === 'string';
  if (!ok) throw new LockedFileError('not-a-file');
  return file as unknown as LockedMapping;
}

/**
 * The mapping in a locked file, as toMapping() gave it: pass it to MaskSession.fromMapping or adopt().
 * Throws LockedFileError.
 */
export async function unlockMapping(text: string, password: string): Promise<unknown> {
  const file = readLocked(text);
  let salt: Uint8Array<ArrayBuffer>, iv: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>;
  try {
    [salt, iv, data] = [fromBase64(file.kdf.salt), fromBase64(file.cipher.iv), fromBase64(file.data)];
  } catch {
    throw new LockedFileError('not-a-file');
  }
  if (iv.length !== 12 || salt.length < 8) throw new LockedFileError('not-a-file');
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await keyFor(password, salt, file.kdf.iterations), data);
  } catch {
    // AES-GCM tells a wrong key from a changed file no better than this
    throw new LockedFileError('wrong-password');
  }
  let mapping: unknown;
  try {
    mapping = JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new LockedFileError('not-a-file');
  }
  // Locked by something else than lockMapping: it would read as a mapping with nothing in it
  const m = mapping as Partial<Mapping> | null;
  if (typeof m !== 'object' || m === null || m.format !== 'hahoe-mapping' || m.version !== 1 || !Array.isArray(m.entries)) {
    throw new LockedFileError('not-a-file');
  }
  return mapping;
}
