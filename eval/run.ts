/**
 * Compare rules only, model only, and both on one of our evaluation sets.
 *   npm run eval            (eval/data/v0.json)
 *   npm run eval -- v1      (eval/data/v1.json)
 * Writes eval/results/<set>.md and .json. Get the model files with npm run fetch-model.
 * Scoring is described in score.ts. KDPII, a public dataset, has its own script (kdpii.ts).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import { createKoRuleDetector } from '@hahoe/ko';
import { createModelDetector, MODEL_ID, MODEL_REVISION } from '@hahoe/ko/model';
import { type EvalDoc, type Gold, report, runMode } from './score';

/** Each gold value is listed once and counted everywhere it appears in the text. */
interface Doc {
  id: string;
  genre: string;
  text: string;
  pii: [type: string, value: string][];
  /** Personal data that is not masked by default (age, diagnosis) or that is debatable. Neither counted nor a false positive. */
  other?: string[];
}

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const setName = process.argv[2] ?? 'v0';
const docs: Doc[] = JSON.parse(readFileSync(here(`./data/${setName}.json`), 'utf8'));

env.allowRemoteModels = false;
env.localModelPath = here('../apps/web/public/models/');

function placesOf(doc: Doc, value: string): { start: number; end: number }[] {
  if (!doc.text.includes(value)) throw new Error(`${doc.id}: "${value}" is not in the text`);
  const out = [];
  for (let i = doc.text.indexOf(value); i !== -1; i = doc.text.indexOf(value, i + value.length)) {
    out.push({ start: i, end: i + value.length });
  }
  return out;
}

/** Every place a gold value appears, except inside a longer gold value (수빈 inside 임수빈). */
function goldOf(doc: Doc): Gold[] {
  const all: Gold[] = doc.pii.flatMap(([type, value]) => placesOf(doc, value).map((p) => ({ type, ...p })));
  return all.filter(
    (o) => !all.some((p) => p !== o && p.start <= o.start && o.end <= p.end && p.end - p.start > o.end - o.start),
  );
}

const evalDocs: EvalDoc[] = docs.map((d) => ({
  id: d.id,
  text: d.text,
  gold: goldOf(d),
  other: (d.other ?? []).flatMap((v) => placesOf(d, v)),
}));
const rules = createKoRuleDetector();
const model = await createModelDetector();
const results = [
  await runMode('규칙만', evalDocs, [rules]),
  await runMode('모델만', evalDocs, [model]),
  await runMode('규칙+모델', evalDocs, [rules, model]),
];

const md = report(setName, [
  `- 합성 문서 ${docs.length}개, 가릴 곳 ${results[0]!.occurrences.length}곳. 번호는 모두 체크섬만 맞춘 가짜 값이다.`,
  `- 탐지 모델: \`${MODEL_ID}\` @ \`${MODEL_REVISION.slice(0, 7)}\` (q8)`,
  '- 기본으로 가리는 종류만 센다. 각 열의 뜻은 [평가 문서](../../docs/evaluation.md)에 있다.',
], results);
mkdirSync(here('./results'), { recursive: true });
writeFileSync(here(`./results/${setName}.md`), md);
writeFileSync(
  here(`./results/${setName}.json`),
  JSON.stringify(
    results.map(({ ms: _ms, ...r }) => r),
    null,
    2,
  ) + '\n',
);
console.log(md);
for (const r of results) console.log(`${r.mode}: 문서당 ${(r.ms / docs.length).toFixed(1)}ms (이 PC, Node)`);
