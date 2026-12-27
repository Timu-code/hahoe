/**
 * The settings as a file, to move them to another browser or device. It holds settings only, and
 * the words always masked only when the user asks for them: never the mapping or any pasted text.
 */
import { PARTIAL_TYPES } from '@hahoe/ko';

export interface SettingsValues {
  autoMask?: boolean;
  autoRestore?: boolean;
  useModel?: boolean;
  doneNotices?: boolean;
  pastePreview?: boolean;
  placeholderPeek?: boolean;
  sendCheck?: boolean;
  standIns?: boolean;
  offSites?: string[];
  /** As typesToKeep writes them */
  enabledTypes?: string[];
  partialTypes?: string[];
  dictionary?: string;
}

/**
 * Kinds that came after lists of kinds had been kept. An older list lacks them though nobody turned them off, so a list
 * written since says when one is off, with a minus before it.
 */
const LATER_TYPES = ['NATIONAL_ID'];
export const typesToKeep = (types: ReadonlySet<string>): string[] => [...types, ...LATER_TYPES.filter((t) => !types.has(t)).map((t) => `-${t}`)];
export const keptTypes = (kept: readonly string[]): ReadonlySet<string> =>
  new Set([...kept.filter((t) => !t.startsWith('-')), ...LATER_TYPES.filter((t) => !kept.includes(`-${t}`))]);

const SWITCHES = ['autoMask', 'autoRestore', 'useModel', 'doneNotices', 'pastePreview', 'placeholderPeek', 'sendCheck', 'standIns'] as const;

/** As much as the browser keeps for an extension, so that every file Hahoe writes can be read again */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const toSettingsFile = (settings: SettingsValues): string =>
  `${JSON.stringify({ app: 'hahoe', kind: 'settings', version: 1, settings }, null, 2)}\n`;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * The settings in a file Hahoe wrote, or null if it is not one. Only the settings Hahoe knows are
 * taken, and only sites and types that exist, so a hand-edited file cannot store anything else.
 */
export function fromSettingsFile(text: string, known: { sites: readonly string[]; types: readonly string[] }): SettingsValues | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(data) || data.app !== 'hahoe' || data.kind !== 'settings' || data.version !== 1 || !isObject(data.settings)) return null;
  const s = data.settings;
  const out: SettingsValues = {};
  for (const key of SWITCHES) if (typeof s[key] === 'boolean') out[key] = s[key];
  const pick = (v: unknown, allowed: readonly string[]) =>
    Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && allowed.includes(x)))] : undefined;
  const offSites = pick(s.offSites, known.sites);
  if (offSites) out.offSites = offSites;
  const types = pick(s.enabledTypes, known.types.flatMap((t) => [t, `-${t}`]));
  // The words always masked have no box of their own: they are off when the field is empty
  if (types) out.enabledTypes = [...new Set([...types, 'CUSTOM'])];
  const partial = pick(s.partialTypes, PARTIAL_TYPES);
  if (partial) out.partialTypes = partial;
  if (typeof s.dictionary === 'string') out.dictionary = s.dictionary;
  return out;
}
