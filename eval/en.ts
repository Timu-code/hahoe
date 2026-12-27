/**
 * Score what finds personal data in English texts.
 *   npx tsx eval/en.ts en0                             what a build with English does: the rules and models of both languages
 *   HAHOE_MODEL=hahoe/en1 npx tsx eval/en.ts en0       the same with another English model, from train/export.py
 *   npx tsx eval/en.ts en0 korean                      only the Korean rules and model, as in a build without English
 *   npx tsx eval/en.ts en0 public/bert-small-pii       the English rules and somebody else's token-classification model,
 *                                                      as it is, from eval/external/models/
 * The sets: en0, en2 and en4 to work with; en1 and en3, held out, so only their totals are printed and nothing is tuned to their
 * texts; and wnut17, tweets and comments that people wrote, where only names of people are marked. It is not in the repository:
 * emerging.test.annotated of github.com/leondz/emerging_entities_17 (CC BY 4.0), saved as eval/external/en/wnut17-test.conll.
 *
 * The results go to eval/results/, those of a trial to train/out/eval/.
 *
 * en0 to en4 are plain text: "=== id | genre", then the document, with each piece of personal data marked ⟦TYPE|text⟧.
 * ⟦?|text⟧ is debatable (an age, an order number, a historical figure): neither counted nor a false positive.
 */
import './runtime';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import type { Detector, Span } from '@hahoe/core';
import { createEnRuleDetector, detectInBoth, ENGLISH_MODEL, rulesInBoth } from '@hahoe/en';
import { createKoRuleDetector, KOREAN_KINDS } from '@hahoe/ko';
import { createModelDetector, MODEL_ID } from '@hahoe/ko/model';
import PUBLISHED from '../packages/en/src/model-files.json' with { type: 'json' };
import { type EvalDoc, type Gold, report, runMode } from './score';
import { resultsDir } from './trial';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export function readMarked(source: string): EvalDoc[] {
  return source
    .split(/^=== /m)
    .slice(1)
    .map((block) => {
      const [head, ...lines] = block.split('\n');
      const marked = lines.join('\n').trim();
      const gold: Gold[] = [];
      const other: { start: number; end: number }[] = [];
      let text = '';
      let from = 0;
      for (const m of marked.matchAll(/⟦([^|⟦⟧]+)\|([^⟦⟧]+)⟧/g)) {
        text += marked.slice(from, m.index);
        const place = { start: text.length, end: text.length + m[2]!.length };
        text += m[2];
        from = m.index + m[0].length;
        if (m[1] === '?') other.push(place);
        else gold.push({ type: m[1]!, ...place });
      }
      text += marked.slice(from);
      const id = head!.split('|')[0]!.trim();
      if (/[⟦⟧]/.test(text)) throw new Error(`${id}: a broken mark`);
      return { id, text, gold, other };
    });
}

/**
 * Texts given as one word a line with its label, put together again. Titles and groups often hold somebody's name, and
 * account names and links are not marked, so none of these counts.
 */
function readWords(source: string): EvalDoc[] {
  return source.split(/\n\s*\n/).flatMap((block, n) => {
    const doc = { id: `wnut17-${n}`, text: '', gold: [] as Gold[], other: [] as { start: number; end: number }[] };
    let glued = true;
    // An account name comes in pieces: @, tres, _, equis
    let account = false;
    for (const line of block.split('\n')) {
      const [word, label] = line.split('\t');
      if (!word || !label) continue;
      account = word === '@' || (account && (glued || word === '_'));
      if (!glued && !account && !/^(?:[,.!?:;)\]}%…]+|['’](?:s|m|re|ll|d|ve|t)|n['’]t)$/i.test(word)) doc.text += ' ';
      const place = { start: doc.text.length, end: doc.text.length + word.length };
      doc.text += word;
      glued = /^[([{#$£@]$/.test(word) || (account && word === '_');
      const kind = label.trim().slice(2);
      const list = kind === 'person' ? doc.gold : /^(?:creative-work|group)$/.test(kind) || account || /^https?:/i.test(word) ? doc.other : null;
      if (label.startsWith('I') && list?.length) list.at(-1)!.end = place.end;
      else list?.push(kind === 'person' ? { type: 'NAME', ...place } : (place as Gold));
    }
    return doc.text ? [doc] : [];
  });
}

const read = (path: string) => readFileSync(here(path), 'utf8').replace(/\r\n/g, '\n');
export const readWnut = () => readWords(read('./external/en/wnut17-test.conll'));
/** Nobody reads these, so that they show what the detectors do with texts they were not made for */
const HELD_OUT = ['en1', 'en3'];
/** What to say of the texts of a set, where 'made-up English texts' is not enough */
const ABOUT: Readonly<Record<string, string>> = {
  en1: '지어낸 영어 글(규칙과 모델을 만드는 데 쓰지 않음)',
  en3: '지어낸 영어 글(규칙과 모델을 만드는 데 쓰지 않음)',
  wnut17: '사람들이 쓴 영어 게시물과 댓글([WNUT-17](https://github.com/leondz/emerging_entities_17)의 test, CC BY 4.0, 이름만 표시됨)',
};
const SETS: Readonly<Record<string, () => EvalDoc[]>> = {
  en0: () => readMarked(read('./data/en0.txt')),
  en1: () => readMarked(read('./data/en1.txt')),
  en2: () => readMarked(read('./data/en2.txt')),
  en3: () => readMarked(read('./data/en3.txt')),
  en4: () => readMarked(read('./data/en4.txt')),
  wnut17: readWnut,
};

/** The kinds of other models, as Hahoe names them. A kind that is not here is not masked by default. */
const KINDS: Readonly<Record<string, string>> = {
  PERSON: 'NAME',
  EMAIL_ADDRESS: 'EMAIL',
  PHONE_NUMBER: 'PHONE',
  LOCATION: 'ADDRESS',
  US_SSN: 'NATIONAL_ID',
  US_ITIN: 'NATIONAL_ID',
  US_PASSPORT: 'PASSPORT',
  US_DRIVER_LICENSE: 'DRIVER_LICENSE',
  US_LICENSE_PLATE: 'VEHICLE_NUMBER',
  CREDIT_CARD: 'CARD_NUMBER',
  US_BANK_NUMBER: 'ACCOUNT_NUMBER',
  IBAN_CODE: 'ACCOUNT_NUMBER',
  IP_ADDRESS: 'IP_ADDRESS',
  PASSWORD: 'SECRET',
  URL: 'URL',
  DATE_TIME: 'DATE',
};

/** A place becomes an address when it has a number in it, joined over commas; a date becomes a birth date after such a word */
function renamed(text: string, spans: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    const type = KINDS[s.type] ?? 'OTHER';
    const last = out.at(-1);
    if (type === 'ADDRESS' && last?.type === 'ADDRESS' && /^[\s,]*$/.test(text.slice(last.end, s.start))) out[out.length - 1] = { ...last, end: s.end };
    else if (type === 'DATE' && /\b(?:born|birth|dob|d\.o\.b\.?)\b[^\n]{0,25}$/i.test(text.slice(Math.max(0, s.start - 40), s.start))) out.push({ ...s, type: 'BIRTHDATE' });
    else out.push({ ...s, type });
  }
  return out.map((s) => (s.type === 'ADDRESS' && !/\d/.test(text.slice(s.start, s.end)) ? { ...s, type: 'PLACE' } : s));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [setName = 'en0', other] = process.argv.slice(2);
  const docs = SETS[setName]?.();
  if (!docs) throw new Error(`The sets are ${Object.keys(SETS).join(', ')}`);
  env.allowRemoteModels = false;
  env.localModelPath = here('../apps/web/public/models/');
  const english = process.env.HAHOE_MODEL ?? ENGLISH_MODEL.modelId;
  let rules: Detector[] = [createKoRuleDetector()];
  let model: Detector;
  let ids = [MODEL_ID];
  if (other && other !== 'korean') {
    ids = [other];
    env.localModelPath = here('./external/models/');
    const found = await createModelDetector({ modelId: other, refine: false, device: 'auto' });
    model = { ...found, detect: async (text) => renamed(text, await found.detect(text)) };
    rules = [createEnRuleDetector()];
  } else {
    const ko = await createModelDetector({ device: 'auto' });
    model = ko;
    if (!other) {
      const en = await createModelDetector({ ...ENGLISH_MODEL, modelId: english, device: 'auto' });
      model = { ...ko, detect: (text) => detectInBoth({ ko, en }, text, 'en') };
      rules = [rulesInBoth(createKoRuleDetector(), createEnRuleDetector())];
      ids.push(process.env.HAHOE_MODEL ?? PUBLISHED.id);
    }
  }
  const results = [
    await runMode('규칙만', docs, rules),
    await runMode('모델만', docs, [model]),
    await runMode('규칙+모델', docs, [...rules, model]),
  ];
  const wrong = Object.entries(Object.groupBy(results[2]!.falsePositives, (f) => f.type)).sort(([, a], [, b]) => b!.length - a!.length);
  const intro = [
    `- ${ABOUT[setName] ?? '지어낸 영어 글'} ${docs.length}개, 가릴 곳 ${results[0]!.occurrences.length}곳`,
    `- 탐지 모델: ${ids.map((id) => `\`${id}\``).join(', ')}`,
    `- 값 밖까지 가린 글자: ${results.map((r) => `${r.mode} ${r.spill}자`).join(', ')}`,
    `- 잘못 가린 종류: ${wrong.map(([type, places]) => `${KOREAN_KINDS.name(type)} ${places!.length}`).join(', ') || '없음'}`,
  ];
  const md = (limit: number) => report(setName, intro, results, limit);
  const all = HELD_OUT.includes(setName) ? 0 : Infinity;
  console.log(md(all));
  if (!other) {
    mkdirSync(resultsDir, { recursive: true });
    // The names in wnut17 are those of real people
    writeFileSync(`${resultsDir}${setName}.md`, md(setName === 'wnut17' ? 0 : all));
  }
}
