/**
 * Compare rules only, model only, and both on an evaluation set.
 *   npm run eval            (eval/data/v0.json)
 *   npm run eval -- v1      (eval/data/v1.json)
 * Writes eval/results/<set>.md and .json. Get the model files with npm run fetch-model.
 *
 * Only detections of the types masked by default (DEFAULT_TYPES) count.
 * The report is in Korean; its column names are given in brackets.
 *   caught (가림)              every character of the gold value is masked
 *   partial (일부만)           only some characters are masked, so the rest still leaks
 *   missed (놓침)              nothing is masked
 *   false positive (잘못 가림)  a masked span that overlaps no gold value
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import { detectAll, type Detector, type Span } from '@hahoe/core';
import { createKoRuleDetector, DEFAULT_TYPES, label } from '@hahoe/ko';
import { createModelDetector, MODEL_ID, MODEL_REVISION } from '@hahoe/ko/model';

interface Doc {
  id: string;
  genre: string;
  text: string;
  pii: [type: string, value: string][];
}

interface Occurrence {
  doc: string;
  type: string;
  value: string;
  start: number;
  end: number;
}

type Status = 'caught' | 'partial' | 'missed';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const setName = process.argv[2] ?? 'v0';
const docs: Doc[] = JSON.parse(readFileSync(here(`./data/${setName}.json`), 'utf8'));

env.allowRemoteModels = false;
env.localModelPath = here('../apps/web/public/models/');

/** Every place a gold value appears, except inside a longer gold value (수빈 inside 임수빈). */
function occurrencesOf(doc: Doc): Occurrence[] {
  const all: Occurrence[] = [];
  for (const [type, value] of doc.pii) {
    for (let i = doc.text.indexOf(value); i !== -1; i = doc.text.indexOf(value, i + value.length)) {
      all.push({ doc: doc.id, type, value, start: i, end: i + value.length });
    }
    if (!doc.text.includes(value)) throw new Error(`${doc.id}: gold value "${value}" is not in the text`);
  }
  return all.filter(
    (o) => !all.some((p) => p !== o && p.start <= o.start && o.end <= p.end && p.end - p.start > o.end - o.start),
  );
}

function statusOf(o: Occurrence, spans: readonly Span[]): Status {
  let covered = 0;
  for (let i = o.start; i < o.end; i++) if (spans.some((s) => s.start <= i && i < s.end)) covered++;
  return covered === o.end - o.start ? 'caught' : covered > 0 ? 'partial' : 'missed';
}

interface ModeResult {
  mode: string;
  occurrences: (Occurrence & { status: Status })[];
  falsePositives: { doc: string; type: string; value: string }[];
  ms: number;
}

async function runMode(mode: string, detectors: Detector[]): Promise<ModeResult> {
  const result: ModeResult = { mode, occurrences: [], falsePositives: [], ms: 0 };
  for (const doc of docs) {
    const t0 = performance.now();
    const spans = (await detectAll(doc.text, detectors)).filter((s) => DEFAULT_TYPES.has(s.type));
    result.ms += performance.now() - t0;
    const occ = occurrencesOf(doc);
    for (const o of occ) result.occurrences.push({ ...o, status: statusOf(o, spans) });
    for (const s of spans) {
      if (!occ.some((o) => s.start < o.end && o.start < s.end)) {
        result.falsePositives.push({ doc: doc.id, type: s.type, value: doc.text.slice(s.start, s.end) });
      }
    }
  }
  return result;
}

const pct = (n: number, d: number) => (d === 0 ? '-' : `${((100 * n) / d).toFixed(1)}%`);
const count = (r: ModeResult, s: Status) => r.occurrences.filter((o) => o.status === s).length;

const rules = createKoRuleDetector();
const model = await createModelDetector();
const results = [
  await runMode('규칙만', [rules]),
  await runMode('모델만', [model]),
  await runMode('규칙+모델', [rules, model]),
];

const total = results[0]!.occurrences.length;
const lines: string[] = [];
lines.push(`# 평가 결과: ${setName}`, '');
lines.push(
  `- 문서 ${docs.length}개, 가려야 할 곳 ${total}곳 (모두 합성 데이터)`,
  `- 탐지 모델: \`${MODEL_ID}\` @ \`${MODEL_REVISION.slice(0, 7)}\` (q8)`,
  '- 기본으로 가리는 종류만 센다. 기준은 `eval/run.ts` 맨 위 설명 참고.',
  '',
);
lines.push('| 방식 | 가림 | 일부만 | 놓침 | 잘못 가림 |', '|---|---:|---:|---:|---:|');
for (const r of results) {
  lines.push(
    `| ${r.mode} | ${pct(count(r, 'caught'), total)} (${count(r, 'caught')}) | ${count(r, 'partial')} | ${count(r, 'missed')} | ${r.falsePositives.length} |`,
  );
}

lines.push('', '## 종류별 (가림 / 전체)', '', `| 종류 | 전체 | ${results.map((r) => r.mode).join(' | ')} |`);
lines.push(`|---|---:|${results.map(() => '---:').join('|')}|`);
const types = [...new Set(results[0]!.occurrences.map((o) => o.type))];
for (const t of types) {
  const n = results[0]!.occurrences.filter((o) => o.type === t).length;
  const cells = results.map((r) => {
    const c = r.occurrences.filter((o) => o.type === t && o.status === 'caught').length;
    return `${c}/${n}`;
  });
  lines.push(`| ${label(t)} (${t}) | ${n} | ${cells.join(' | ')} |`);
}

const best = results[2]!;
lines.push('', `## ${best.mode}: 다 가리지 못한 곳`, '');
const misses = best.occurrences.filter((o) => o.status !== 'caught');
if (misses.length === 0) lines.push('없음');
for (const o of misses) {
  lines.push(`- \`${o.doc}\` ${label(o.type)} "${o.value}": ${o.status === 'partial' ? '일부만 가림' : '놓침'}`);
}
lines.push('', `## ${best.mode}: 잘못 가린 곳`, '');
if (best.falsePositives.length === 0) lines.push('없음');
for (const f of best.falsePositives) lines.push(`- \`${f.doc}\` ${label(f.type)} "${f.value}"`);

const md = lines.join('\n') + '\n';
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
