import { readFileSync } from 'node:fs';
import { DEFAULT_TYPES, LABELS } from '@hahoe/ko';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fromSettingsFile, toSettingsFile, type SettingsValues } from '../src/lib/settings-file';
import { SITES } from '../src/lib/sites';
import { applySettings, getEnabledTypes, getKeepDictionary, getMapping, getSettings, setEnabledTypes } from '../src/lib/store';

type Stored = Record<string, unknown>;
let local: Stored = {};
let memory: Stored = {};
// The browser's storage, as much of it as store.ts uses
vi.mock('wxt/browser', () => {
  const area = (stored: () => Stored) => ({
    get: async (key: string) => (key in stored() ? { [key]: structuredClone(stored()[key]) } : {}),
    set: async (values: Stored) => void Object.assign(stored(), structuredClone(values)),
    remove: async (keys: string | string[]) => [keys].flat().forEach((key) => delete stored()[key]),
  });
  return { browser: { storage: { local: area(() => local), session: area(() => memory), onChanged: { addListener: () => {} } } } };
});
beforeEach(() => {
  local = {};
  memory = {};
});

/** Files and storage as each released version wrote them, made with its code: see packages/ko/test/saved-mappings.test.ts */
const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
// As the settings screen gives them
const known = { sites: SITES.map((s) => s.id), types: Object.keys(LABELS) };

const FIRST: SettingsValues = {
  autoMask: false,
  autoRestore: true,
  useModel: false,
  doneNotices: true,
  pastePreview: true,
  offSites: ['claude'],
  enabledTypes: ['NAME', 'PHONE', 'EMAIL', 'ORGANIZATION', 'CUSTOM'],
  dictionary: '하회 🎭, 탈춤\n"별신굿"',
};
const VERSIONS: [version: string, chosen: SettingsValues][] = [
  // 0.4.2 to 0.5.3 wrote the same
  ['0.4.2', FIRST],
  ['0.5.4', { ...FIRST, placeholderPeek: true, sendCheck: false }],
  ['0.6.0', { ...FIRST, placeholderPeek: true, sendCheck: false, partialTypes: ['ADDRESS'] }],
  ['0.7.0', { ...FIRST, placeholderPeek: true, sendCheck: false, partialTypes: ['ADDRESS'], standIns: true }],
];
/** What a version did not know yet is as it was before it came, and a kind it did not know is masked */
const LATER: SettingsValues = { placeholderPeek: true, sendCheck: true, partialTypes: [], standIns: false };
const since = (chosen: SettingsValues): SettingsValues => ({ ...LATER, ...chosen, enabledTypes: [...chosen.enabledTypes!, 'NATIONAL_ID'] });

describe('settings saved by an older version', () => {
  it.each(VERSIONS)('open from a file of %s', async (version, chosen) => {
    const settings = fromSettingsFile(fixture(`settings-${version}.json`), known);
    expect(settings).toEqual(chosen);
    // Turned on before in this browser: the file replaces them
    Object.assign(local, { standIns: true, partialTypes: ['BIRTHDATE'] });
    await applySettings(settings!);
    expect(await getSettings(true)).toEqual(since(chosen));
  });

  it.each(VERSIONS)('stay after an update from %s', async (version, chosen) => {
    local = JSON.parse(fixture(`storage-${version}.json`)) as Stored;
    expect(await getSettings(true)).toEqual(since(chosen));
    expect(await getKeepDictionary()).toBe(true);
    // Kept since 0.7.0: the numbers go on, so an answer from before the update never gets a new value
    expect((await getMapping()).tagFor('독막로 396', 'ADDRESS')).toBe(version === '0.7.0' ? '[주소2]' : '[주소1]');
  });

  it('keep a kind off that came later once it was turned off, in this browser and in a file', async () => {
    await setEnabledTypes(new Set(['NAME', 'CUSTOM']));
    expect([...(await getEnabledTypes())]).toEqual(['NAME', 'CUSTOM']);
    const file = toSettingsFile(await getSettings(false));
    local = {};
    await applySettings(fromSettingsFile(file, known)!);
    expect([...(await getEnabledTypes())]).toEqual(['NAME', 'CUSTOM']);
    await setEnabledTypes(new Set(['NAME', 'NATIONAL_ID', 'CUSTOM']));
    expect([...(await getEnabledTypes())]).toEqual(['NAME', 'NATIONAL_ID', 'CUSTOM']);
  });

  it('are the defaults when nothing was changed', async () => {
    expect(await getSettings(false)).toEqual({ ...LATER, autoMask: true, autoRestore: true, useModel: true, doneNotices: true, pastePreview: false, offSites: [], enabledTypes: [...DEFAULT_TYPES] });
  });
});
