import { describe, expect, it } from 'vitest';
import { LockedFileError, lockMapping, MaskSession, unlockMapping, type LanguagePack, type Mapping } from '../src';

// WHO shares the name of NAME, as an unknown type shares that of the words always masked
const names: Record<string, string> = { NAME: '이름', PHONE: '전화', WHO: '이름' };
const pack: LanguagePack = { id: 'test', label: (t) => names[t] ?? t, labels: (t) => [names[t] ?? t, t], defaultTypes: new Set(['NAME', 'PHONE']) };

const sessionWith = (...values: [string, string][]) => {
  const s = new MaskSession(pack);
  for (const [type, value] of values) s.tagFor(value, type);
  return s;
};
// Few rounds keep the tests quick; files Hahoe writes use 600,000
const FAST = 1000;

describe('a mapping locked with a password', () => {
  it('opens with its password only, and holds the values only inside the lock', async () => {
    const mapping = sessionWith(['NAME', '김철수'], ['PHONE', '010-1234-5678']).toMapping();
    const file = await lockMapping(mapping, 'correct horse', FAST);
    expect(file).not.toContain('김철수');
    // Three digits alone turn up in the locked bytes by chance
    expect(file).not.toContain('010-1234-5678');
    expect(JSON.parse(file)).toMatchObject({ format: 'hahoe-mapping-locked', version: 1, kdf: { iterations: FAST } });
    expect(await unlockMapping(file, 'correct horse')).toEqual(mapping);
    await expect(unlockMapping(file, 'correct horsf')).rejects.toEqual(new LockedFileError('wrong-password'));
  });

  it('locks the same mapping differently each time', async () => {
    const mapping = sessionWith(['NAME', '김철수']).toMapping();
    const [a, b] = await Promise.all([lockMapping(mapping, 'password1', FAST), lockMapping(mapping, 'password1', FAST)]);
    expect(JSON.parse(a).data).not.toBe(JSON.parse(b).data);
  });

  it('refuses a short password, and files it did not write', async () => {
    await expect(lockMapping(sessionWith().toMapping(), 'short', FAST)).rejects.toThrow('8 characters');
    const file = JSON.parse(await lockMapping(sessionWith(['NAME', '김철수']).toMapping(), 'password1', FAST));
    for (const broken of [
      'not json',
      JSON.stringify({ format: 'hahoe-mapping', version: 1, entries: [] }),
      JSON.stringify({ ...file, version: 2 }),
      JSON.stringify({ ...file, kdf: { ...file.kdf, iterations: 1e9 } }),
      JSON.stringify({ ...file, cipher: { ...file.cipher, iv: '!!' } }),
    ]) {
      await expect(unlockMapping(broken, 'password1')).rejects.toEqual(new LockedFileError('not-a-file'));
    }
    // A changed byte is caught by AES-GCM, which cannot tell it from a wrong password
    const data = file.data as string;
    const changed = JSON.stringify({ ...file, data: (data[0] === 'A' ? 'B' : 'A') + data.slice(1) });
    await expect(unlockMapping(changed, 'password1')).rejects.toEqual(new LockedFileError('wrong-password'));
  });
});

describe('adopting a mapping', () => {
  it('adds what is new, skips what is here already, and continues the numbers after it', () => {
    const before = sessionWith(['NAME', '김철수']);
    const other = sessionWith(['NAME', '김철수'], ['NAME', '이영희'], ['PHONE', '010-1234-5678']);
    expect(before.adopt(other.toMapping())).toEqual({ added: 2, clashes: 0 });
    expect(before.entries.map((e) => `${e.tag}=${e.original}`)).toEqual(['[이름1]=김철수', '[이름2]=이영희', '[전화1]=010-1234-5678']);
    expect(before.lookup('NAME', 2)?.original).toBe('이영희');
    expect(before.tagFor('박민수', 'NAME')).toBe('[이름3]');
    expect(before.adopt(other.toMapping())).toEqual({ added: 0, clashes: 0 });
  });

  it('takes nothing when a placeholder or a value disagrees', () => {
    const here = sessionWith(['NAME', '김철수']);
    // [이름1] is someone else there
    expect(here.adopt(sessionWith(['NAME', '이영희'], ['PHONE', '010-1234-5678']).toMapping())).toEqual({ added: 0, clashes: 1 });
    // 김철수 is [이름2] there
    expect(here.adopt({ format: 'hahoe-mapping', version: 1, entries: [{ type: 'NAME', n: 2, original: '김철수' }] })).toEqual({ added: 0, clashes: 1 });
    expect(here.entries.map((e) => e.tag)).toEqual(['[이름1]']);
    expect(here.adopt('nothing')).toEqual({ added: 0, clashes: 0 });
  });

  it('takes nothing when two new entries would share a placeholder, and one copy of an entry given twice', () => {
    const empty = sessionWith();
    const shared = [{ type: 'NAME', n: 1, original: '김철수' }, { type: 'WHO', n: 1, original: '박민수' }];
    expect(empty.adopt({ format: 'hahoe-mapping', version: 1, entries: shared })).toEqual({ added: 0, clashes: 1 });
    const twice = [{ type: 'NAME', n: 1, original: '김철수' }, { type: 'NAME', n: 1, original: '김철수' }];
    expect(empty.adopt({ format: 'hahoe-mapping', version: 1, entries: twice })).toEqual({ added: 1, clashes: 0 });
  });
});

describe('a locked file that holds no mapping', () => {
  it('is not taken for an empty mapping', async () => {
    const odd = await lockMapping({} as Mapping, 'password1', FAST);
    await expect(unlockMapping(odd, 'password1')).rejects.toEqual(new LockedFileError('not-a-file'));
  });
});
