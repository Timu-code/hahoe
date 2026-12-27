import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// install.mjs beside it runs the installer. This one only reads it, so it needs neither Windows nor a build.
const script = readFileSync(new URL('../../../install.ps1', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const table = /\$InEnglish = @\{\n(.+?)\n\}/s.exec(script)![1]!;
const english = new Map([...table.matchAll(/^ {2}'(.+)' = '(.+)'$/gm)].map((m) => [m[1]!, m[2]!]));
const code = script.replace(table, '').replace(/^\s*#.*$/gm, '');

test('the install menu says everything in English too', () => {
  const said = new Set([...code.matchAll(/\bText '([^']+)'/g)].map((m) => m[1]!));
  // Looked up by the names of the states
  for (const state of ['진행', '완료', '실패', '대기']) said.add(state);
  expect([...said].filter((text) => !english.has(text))).toEqual([]);
  expect([...english.keys()].filter((text) => !said.has(text))).toEqual([]);

  // What is Korean besides: the states, the name, and the values of the Korean example
  const rest = code.replace(/\b(?:Text|Chip) '[^']+'/g, '').match(/'[^'\n]*'|"[^"\n]*"/g)!.filter((text) => /[가-힣]/.test(text));
  expect([...new Set(rest)]).toEqual(["'완료'", "'실패'", "'진행'", "'[하회] Hahoe'", "'김철수'", "'[이름1]'", "'[전화1]'", "'서울 마포구 독막로 999'", "'[주소1]'", "'대기'"]);
});

test('the English of the install menu keeps the values, and fits where the Korean stood', () => {
  const values = (text: string) => (text.match(/\{\d\}/g) ?? []).sort();
  for (const [korean, text] of english) {
    expect(values(text), korean).toEqual(values(korean));
    // PowerShell takes the curly apostrophe for a quote as well
    expect(text).not.toMatch(/[가-힣'’‘“”]/);
  }
  const width = (text: string) => english.get(text)!.replace(/\{\d\}/g, '10.10.10').length;
  // The columns of Done and Get-Finished, and a hint of a choice in a window of 60 columns
  for (const [, step] of code.matchAll(/\bBegin \(Text '([^']+)'/g)) expect(width(step!), step).toBeLessThanOrEqual(26);
  for (const [, name] of code.matchAll(/\(Fit \(Text '([^']+)'\) 18\)/g)) expect(width(name!), name).toBeLessThanOrEqual(18);
  for (const [, , hint] of code.matchAll(/New-Choice \((Text '[^']+')\) \(Text '([^']+)'/g)) expect(width(hint!), hint).toBeLessThanOrEqual(49);
});
