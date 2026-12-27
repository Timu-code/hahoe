import { MaskSession } from '@hahoe/core';
import { ko } from '@hahoe/ko';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mappingFileName, restoreAiFile } from '../src/files';

afterEach(() => void vi.unstubAllGlobals());

describe('restoreAiFile', () => {
  const session = new MaskSession(ko);
  session.tagFor('홍길동', 'NAME');
  const file = (text: string, name = '답변.txt') => new File([text], name, { type: 'text/plain' });

  it('puts the values back, and names what it had to leave', async () => {
    const r = await restoreAiFile(file('[이름1]는 [이름7]를 만났다'), session);
    expect(new TextDecoder().decode(r.file!.bytes)).toBe('홍길동은 [이름7]를 만났다');
    expect(r.warn).toBe(true);
    expect(r.note).toContain('[이름7]');
  });

  it('gives no file when nothing was restored, and says why', async () => {
    for (const [given, mapping] of [
      [file('자리표시자가 없는 글'), session],
      [file('[이름1]'), new MaskSession(ko)],
      [file('%PDF-1.7', '답변.pdf'), session],
    ] as const) {
      const r = await restoreAiFile(given, mapping);
      expect(r.file).toBeUndefined();
      expect(r.warn).toBe(true);
      expect(r.note).not.toBe('');
    }
  });

  it('says why in the language of the screens by then', async () => {
    vi.resetModules();
    vi.stubGlobal('__HAHOE_ENGLISH__', true);
    vi.stubGlobal('navigator', { languages: ['ko-KR'] });
    const [texts, files] = [await import('@hahoe/texts'), await import('../src/files')];
    const why = async () => (await files.restoreAiFile(file('%PDF-1.7', '답변.pdf'), session)).note;
    const korean = await why();
    texts.setLanguage('en');
    expect([korean, await why()]).toEqual([texts.textsIn('ko').SHARED.restorePdf, texts.textsIn('en').SHARED.restorePdf]);
  });
});

it('names the mapping file by the local time', () => {
  expect(mappingFileName(new Date(2026, 0, 2, 3, 4))).toBe('Hahoe 대응표 2026-01-02 0304.json');
});
