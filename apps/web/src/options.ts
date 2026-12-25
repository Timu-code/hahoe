/**
 * What the user chose to mask, for the desktop program: it is ended and started again with the PC, and a kind turned
 * off would come back each day. Only what differs from the defaults is kept, so a kind added later starts as it should.
 * The words that are always masked can be personal data, and are kept only when the user asks.
 * The privacy policy tells the user what is kept (apps/web/privacy.html, with its date).
 */
import { DEFAULT_TYPES, PARTIAL_TYPES, TYPE_GROUPS } from '@hahoe/ko';

const KEY = 'hahoe-options';
const NUMBERS_KEY = 'hahoe-numbers';

interface Saved {
  types?: Record<string, boolean>;
  partial?: string[];
  standIns?: boolean;
  words?: string;
}

/** Puts the choices kept on this PC into the sets. Returns the rest: the words are null when they were not kept. */
export function savedOptions(types: Set<string>, partial: Set<string>): { words: string | null; standIns: boolean } {
  try {
    const saved = (JSON.parse(localStorage.getItem(KEY) ?? 'null') ?? {}) as Saved;
    // Only what has a box in the settings: anything else could not be turned back
    for (const type of TYPE_GROUPS.flatMap(([, group]) => group)) {
      const on = saved.types?.[type];
      if (on === true) types.add(type);
      else if (on === false) types.delete(type);
    }
    for (const type of PARTIAL_TYPES) if (saved.partial?.includes?.(type)) partial.add(type);
    return { words: typeof saved.words === 'string' ? saved.words : null, standIns: saved.standIns === true };
  } catch {
    return { words: null, standIns: false }; // Broken or blocked storage: the defaults
  }
}

export function keepOptions(types: ReadonlySet<string>, partial: ReadonlySet<string>, standIns: boolean, words: string | null): void {
  const changed: Record<string, boolean> = {};
  for (const type of types) if (!DEFAULT_TYPES.has(type)) changed[type] = true;
  for (const type of DEFAULT_TYPES) if (!types.has(type)) changed[type] = false;
  const saved: Saved = { types: changed, partial: [...partial], ...(standIns && { standIns }), ...(words !== null && { words }) };
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Storage can be blocked; the choices then last until the program ends
  }
}

/**
 * The highest number given to each kind before the program was ended. Going on after them, an answer from before
 * finds nothing in the new mapping rather than the value of someone else. Only the numbers are kept, never a value.
 */
export function savedNumbers(): Record<string, number> {
  try {
    const saved = Object.entries((JSON.parse(localStorage.getItem(NUMBERS_KEY) ?? 'null') ?? {}) as Record<string, unknown>);
    return Object.fromEntries(saved.filter((e): e is [string, number] => Number.isSafeInteger(e[1]) && (e[1] as number) > 0));
  } catch {
    return {}; // Broken or blocked storage: from 1
  }
}

export function keepNumbers(numbers: Record<string, number>): void {
  try {
    localStorage.setItem(NUMBERS_KEY, JSON.stringify(numbers));
  } catch {
    // Storage can be blocked; the numbers then start again with the program
  }
}
