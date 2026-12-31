import { expect, test } from 'vitest';
import { bringsEnglish } from '../src/lib/news';

test('only the update that brings English is told', () => {
  expect(bringsEnglish('0.7.2', '0.8.0')).toBe(true);
  // One who skipped it still hears of it
  expect(bringsEnglish('0.5.4', '1.0.0')).toBe(true);
  expect(bringsEnglish('0.8.0', '0.8.1')).toBe(false);
  expect(bringsEnglish('0.7.1', '0.7.2')).toBe(false);
  expect(bringsEnglish('0.10.0', '0.11.0')).toBe(false);
});
