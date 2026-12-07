/**
 * Evaluate on KDPII, a public Korean dialogue dataset for PII de-identification
 * (Yonsei University HamSaeM Kim's Lab and TSCIENTIFIC, CC BY 4.0, https://zenodo.org/records/10968609).
 *   npm run eval:kdpii             test split, for reporting
 *   npm run eval:kdpii -- valid    valid split, for looking at errors while improving detection
 * Downloads the split (about 6 MB) into eval/external/ once, without committing it, and writes
 * eval/results/kdpii-<split>.md. Scoring is described in score.ts.
 *
 * Each dialogue is joined into one text, the way a user would paste a whole chat. KDPII labels that
 * match a type Hahoe masks by default must be masked (TYPES). Every other label (workplace, school,
 * major, region, age, height and so on) is not counted, and masking it is not a false positive.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { env } from '@huggingface/transformers';
import { createKoRuleDetector } from '@hahoe/ko';
import { createModelDetector, MODEL_ID, MODEL_REVISION } from '@hahoe/ko/model';
import { type EvalDoc, report, runMode } from './score';

/** MD5 of each split, as published on the Zenodo record */
const SPLITS: Record<string, string> = {
  test: '08eebd98593c1bad23fbf29053b3f9d2',
  valid: '6f89923f873c840ca773d255d058150c',
};
const split = process.argv[2] ?? 'test';
const md5 = SPLITS[split];
if (!md5) throw new Error(`Unknown split "${split}" (use test or valid)`);
const SOURCE = `https://zenodo.org/api/records/10968609/files/${split}.json/content`;

const TYPES: Record<string, string> = {
  PS_NAME: 'NAME',
  PS_ID: 'USER_ID',
  TMI_EMAIL: 'EMAIL',
  QT_PHONE: 'PHONE',
  QT_MOBILE: 'PHONE',
  QT_CARD_NUMBER: 'CARD_NUMBER',
  QT_ACCOUNT_NUMBER: 'ACCOUNT_NUMBER',
  QT_RESIDENT_NUMBER: 'RRN',
  QT_ALIEN_NUMBER: 'ALIEN_ID',
  QT_PASSPORT_NUMBER: 'PASSPORT',
  QT_DRIVER_NUMBER: 'DRIVER_LICENSE',
  QT_PLATE_NUMBER: 'VEHICLE_NUMBER',
  QT_IP: 'IP_ADDRESS',
  DT_BIRTH: 'BIRTHDATE',
  // Hahoe masks these as personal attributes (ATTRIBUTE). Majors (FD_MAJOR) are MAJOR, off by default.
  TM_BLOOD_TYPE: 'ATTRIBUTE',
  OGG_RELIGION: 'ATTRIBUTE',
};
/**
 * Hahoe's ADDRESS is a place with a building number. Most KDPII addresses are regions (부산, 캐나다),
 * which Hahoe leaves visible like other places, so an address counts only when it has a number.
 */
const ADDRESS = 'LC_ADDRESS';
/** KDPII numbers often carry a bank, card company or region (롯데 3762 …, 울산 10-…). Only the number has to be masked. */
const NUMBER_TYPES = new Set(['PHONE', 'CARD_NUMBER', 'ACCOUNT_NUMBER', 'RRN', 'ALIEN_ID', 'PASSPORT', 'DRIVER_LICENSE', 'VEHICLE_NUMBER', 'IP_ADDRESS']);

interface Sentence {
  sent_idx: string;
  sentence: string;
  PII_set: { form: string; label: string; begin: number; end: number }[] | '';
}

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

async function load(): Promise<Sentence[]> {
  const path = here(`./external/kdpii-${split}.json`);
  if (!existsSync(path)) {
    console.log(`Downloading ${SOURCE}`);
    // Zenodo refuses Node's default user agent
    const res = await fetch(SOURCE, { headers: { 'user-agent': 'hahoe-eval' } });
    if (!res.ok) throw new Error(`${SOURCE} → HTTP ${res.status}`);
    mkdirSync(here('./external'), { recursive: true });
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
  }
  const buf = readFileSync(path);
  if (createHash('md5').update(buf).digest('hex') !== md5) throw new Error(`${path} does not match the published MD5`);
  return JSON.parse(buf.toString('utf8'));
}

/** Narrow a span to its first through last digit */
function digitsOnly(text: string, start: number, end: number): [number, number] {
  const s = text.slice(start, end);
  const first = s.search(/\d/);
  if (first < 0) return [start, end];
  const throughLast = /^[^]*\d/.exec(s)![0].length;
  return [start + first, start + throughLast];
}

function toDocs(sentences: Sentence[]): EvalDoc[] {
  const docs = new Map<string, EvalDoc>();
  for (const s of sentences) {
    const id = s.sent_idx.split('_')[0]!;
    let doc = docs.get(id);
    if (!doc) docs.set(id, (doc = { id, text: '', gold: [], other: [] }));
    const offset = doc.text.length === 0 ? 0 : doc.text.length + 1;
    doc.text = doc.text.length === 0 ? s.sentence : `${doc.text}\n${s.sentence}`;
    for (const p of Array.isArray(s.PII_set) ? s.PII_set : []) {
      let start = offset + p.begin;
      let end = offset + p.end;
      const type = TYPES[p.label] ?? (p.label === ADDRESS && /\d/.test(p.form) ? 'ADDRESS' : undefined);
      if (!type) {
        doc.other!.push({ start, end });
        continue;
      }
      if (NUMBER_TYPES.has(type)) [start, end] = digitsOnly(doc.text, start, end);
      doc.gold.push({ type, start, end });
    }
  }
  return [...docs.values()];
}

const sentences = await load();
const docs = toDocs(sentences);

env.allowRemoteModels = false;
env.localModelPath = here('../apps/web/public/models/');
const rules = createKoRuleDetector();
const model = await createModelDetector();
const results = [
  await runMode('규칙만', docs, [rules]),
  await runMode('모델만', docs, [model]),
  await runMode('규칙+모델', docs, [rules, model]),
];
// KDPII has no label for passwords, so a masked password would look like a false positive.
for (const r of results) r.falsePositives = r.falsePositives.filter((f) => f.type !== 'SECRET');

const md = report(
  `KDPII ${split}`,
  [
    `- 데이터: [KDPII](https://zenodo.org/records/10968609)의 ${split} 세트(연세대학교 김한샘 연구실, TSCIENTIFIC, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). 대화 ${docs.length}개(문장 ${sentences.length}개)를 대화마다 하나의 글로 이어 붙였다.`,
    `- 가려야 할 곳 ${results[0]!.occurrences.length}곳: KDPII 라벨 중 Hahoe가 기본으로 가리는 종류로 옮길 수 있는 것만 센다. 주소는 번지가 있는 것만 센다. 직장, 학교, 전공, 지역, 나이, 키 같은 나머지 라벨은 세지 않고, 그곳을 가려도 잘못 가림으로 치지 않는다.`,
    '- 번호는 앞뒤에 붙은 은행·카드사·지역 이름을 빼고 숫자 부분만 본다.',
    '- KDPII에는 비밀번호 라벨이 없다. 그래서 비밀정보로 가린 곳은 잘못 가림으로 세지 않는다.',
    `- 탐지 모델: \`${MODEL_ID}\` @ \`${MODEL_REVISION.slice(0, 7)}\` (q8). 라벨 대응과 채점 기준은 \`eval/kdpii.ts\`, \`eval/score.ts\` 참고.`,
  ],
  results,
  30,
);
mkdirSync(here('./results'), { recursive: true });
writeFileSync(here(`./results/kdpii-${split}.md`), md);
// Every miss and false positive, for error analysis. It quotes the data, so it stays in the ignored folder.
writeFileSync(here(`./external/kdpii-${split}-results.json`), JSON.stringify(results, null, 1));
console.log(md);
for (const r of results) console.log(`${r.mode}: 대화당 ${(r.ms / docs.length).toFixed(1)}ms (이 PC, Node)`);
