import { describe, expect, it } from 'vitest';
import { fromSettingsFile, MAX_FILE_BYTES, toSettingsFile } from '../src/lib/settings-file';

const known = { sites: ['chatgpt', 'claude', 'gemini'], types: ['NAME', 'PHONE', 'CUSTOM'] };

describe('settings file', () => {
  it('reads back what it wrote', () => {
    const settings = {
      autoMask: false,
      doneNotices: true,
      offSites: ['claude'],
      enabledTypes: ['NAME', 'CUSTOM'],
      partialTypes: ['ADDRESS'],
      dictionary: '하회, 탈춤',
    };
    expect(fromSettingsFile(toSettingsFile(settings), known)).toEqual(settings);
  });

  it('may hold thousands of words', () => {
    const file = toSettingsFile({ dictionary: Array.from({ length: 12_000 }, (_, i) => `거래처 ${i}`).join('\n') });
    expect(new TextEncoder().encode(file).length).toBeLessThan(MAX_FILE_BYTES);
  });

  it('turns down a file that is not a Hahoe settings file', () => {
    expect(fromSettingsFile('not json', known)).toBeNull();
    expect(fromSettingsFile('[]', known)).toBeNull();
    expect(fromSettingsFile(JSON.stringify({ app: 'other', kind: 'settings', version: 1, settings: {} }), known)).toBeNull();
    expect(fromSettingsFile(JSON.stringify({ app: 'hahoe', kind: 'settings', version: 2, settings: {} }), known)).toBeNull();
    expect(fromSettingsFile(JSON.stringify({ app: 'hahoe', kind: 'settings', version: 1, settings: [] }), known)).toBeNull();
  });

  it('takes only the settings, sites and types it knows, with the right kinds of value', () => {
    const file = JSON.stringify({
      app: 'hahoe',
      kind: 'settings',
      version: 1,
      settings: {
        autoMask: 'no',
        useModel: false,
        mapping: [['[이름1]', '홍길동']],
        offSites: ['claude', 'example', 3, 'claude'],
        enabledTypes: ['PHONE', 'MADE_UP'],
        partialTypes: ['BIRTHDATE', 'NAME'],
        dictionary: 42,
      },
    });
    expect(fromSettingsFile(file, known)).toEqual({
      useModel: false,
      offSites: ['claude'],
      enabledTypes: ['PHONE', 'CUSTOM'],
      partialTypes: ['BIRTHDATE'],
    });
  });
});
