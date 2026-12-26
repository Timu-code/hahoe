/**
 * Compare rules only, model only, and both on one of our evaluation sets.
 *   npm run eval            (eval/data/v0.json)
 *   npm run eval -- v1      (eval/data/v1.json)
 *   npm run eval -- v2      (eval/data/v2.ts: keys are joined at run time, so it is a module)
 * Writes eval/results/<set>.md and .json. Get the model files with npm run fetch-model.
 * Scoring is described in score.ts. KDPII, a public dataset, has its own script (kdpii.ts).
 */
import './runtime';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import { createKoRuleDetector } from '@hahoe/ko';
import { createModelDetector } from '@hahoe/ko/model';
import { modelId, modelLine, resultsDir } from './trial';
import { type EvalDoc, type Gold, type ModeResult, report, runMode } from './score';

/** Each gold value is listed once and counted everywhere it appears in the text. */
export interface Doc {
  id: string;
  genre: string;
  text: string;
  pii: [type: string, value: string][];
  /** Personal data that is not masked by default (age, diagnosis) or that is debatable. Neither counted nor a false positive. */
  other?: string[];
}

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const setName = process.argv[2] ?? 'v0';
const jsonPath = here(`./data/${setName}.json`);
const docs: Doc[] = existsSync(jsonPath)
  ? JSON.parse(readFileSync(jsonPath, 'utf8'))
  : ((await import(`./data/${setName}.ts`)) as { docs: Doc[] }).docs;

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
/**
 * A set kept as a module holds keys (v2), so its results show only the start of long values:
 * written out whole, they would look like leaked keys to secret scanners.
 */
const holdsKeys = !existsSync(jsonPath);
const cut = (value: string) => (holdsKeys && value.length > 16 ? `${value.slice(0, 8)}…` : value);
function keysCut(r: ModeResult): ModeResult {
  return {
    ...r,
    occurrences: r.occurrences.map((o) => ({ ...o, value: cut(o.value) })),
    falsePositives: r.falsePositives.map((f) => ({ ...f, value: cut(f.value) })),
  };
}

const rules = createKoRuleDetector();
const model = await createModelDetector({ modelId, device: 'auto' });
const results = [
  await runMode('규칙만', evalDocs, [rules]),
  await runMode('모델만', evalDocs, [model]),
  await runMode('규칙+모델', evalDocs, [rules, model]),
].map(keysCut);

const md = report(setName, [
  `- 합성 문서 ${docs.length}개, 가릴 곳 ${results[0]!.occurrences.length}곳. 번호는 모두 체크섬만 맞춘 가짜 값이다.`,
  modelLine,
  '- 기본으로 가리는 종류만 센다. 각 열의 뜻은 [평가 문서](../../docs/evaluation.md)에 있다.',
], results);
mkdirSync(resultsDir, { recursive: true });
writeFileSync(`${resultsDir}${setName}.md`, md);
writeFileSync(
  `${resultsDir}${setName}.json`,
  JSON.stringify(
    results.map(({ ms: _ms, ...r }) => r),
    null,
    2,
  ) + '\n',
);
console.log(md);
for (const r of results) console.log(`${r.mode}: 문서당 ${(r.ms / docs.length).toFixed(1)}ms (이 PC, Node)`);
