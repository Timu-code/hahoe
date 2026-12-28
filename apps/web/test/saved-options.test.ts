import { readFileSync } from 'node:fs';
import { mask, MaskSession, restore } from '@hahoe/core';
import { DEFAULT_TYPES, ko } from '@hahoe/ko';
import { beforeEach, expect, it, vi } from 'vitest';
import { savedMapping, saveMapping } from '../src/keep';
import { savedNumbers, savedOptions } from '../src/options';

let kept: Record<string, string> = {};
let window: Record<string, string> = {};
const storage = (stored: () => Record<string, string>) => ({
  getItem: (key: string) => stored()[key] ?? null,
  setItem: (key: string, value: string) => void (stored()[key] = value),
});
beforeEach(() => {
  kept = {};
  window = {};
  vi.stubGlobal('localStorage', storage(() => kept));
  vi.stubGlobal('sessionStorage', storage(() => window));
  // Opened as an installed app
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(display-mode: standalone)' }));
});

it('opens the choices and the numbers that the program kept in 0.7.0', () => {
  kept = JSON.parse(readFileSync(new URL('./fixtures/local-storage-0.7.0.json', import.meta.url), 'utf8')) as Record<string, string>;
  const types = new Set(DEFAULT_TYPES);
  const partial = new Set<string>();
  expect(savedOptions(types, partial)).toEqual({ words: '하회 🎭, 탈춤\n"별신굿"', standIns: true });
  expect(types).toEqual(new Set([...DEFAULT_TYPES, 'ORGANIZATION'].filter((type) => type !== 'URL')));
  expect(partial).toEqual(new Set(['BIRTHDATE']));
  expect(savedNumbers()).toEqual({ NAME: 2, PHONE: 1, EMAIL: 1, ADDRESS: 1, SECRET: 1, CUSTOM: 1 });
});

// The window of the app stays open over an update, so the page of a new version reads what the one before kept
it.each(['0.5.4', '0.6.0', '0.7.0'])('opens the mapping that the installed app kept in %s', (version) => {
  kept = { 'hahoe-keep-mapping': 'on' };
  window = { 'hahoe-mapping': readFileSync(new URL(`../../../packages/ko/test/fixtures/mapping-${version}.json`, import.meta.url), 'utf8') };
  const mapping = savedMapping(ko);
  expect(mapping.size).toBe(7);
  expect(restore('[이름1], [이름2], [전화1]', mapping).text).toBe('홍길동, 길동, 010-1234-5678');
});

it('goes on after the numbers of the app before it was closed, also after one that a text held without a value', () => {
  kept = { 'hahoe-keep-mapping': 'on' };
  const session = new MaskSession(ko);
  mask('[이름1]에 적을 번호는 010-1234-5678', [{ start: 13, end: 26, type: 'PHONE', source: 'rule', score: 1 }], session);
  saveMapping(session);
  expect(savedMapping(ko).entries).toEqual(session.entries);
  expect(savedMapping(ko).tagFor('홍길동', 'NAME')).toBe('[이름2]');
  // Also when nothing was masked yet
  const empty = new MaskSession(ko);
  mask('[이름1]에 적어 주세요', [], empty);
  saveMapping(empty);
  expect(savedMapping(ko).tagFor('홍길동', 'NAME')).toBe('[이름2]');
});
