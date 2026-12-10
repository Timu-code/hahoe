/**
 * Which model the eval runs. HAHOE_MODEL names a folder under apps/web/public/models/ (such as
 * hahoe/run1 from train/export.py) to try in place of the shipped model. Its results then go to
 * train/out/eval/<name>/, so the committed results stay those of the shipped model.
 *   HAHOE_MODEL=hahoe/run1 npm run eval:kdpii -- valid
 */
import { fileURLToPath } from 'node:url';
import { MODEL_ID, MODEL_REVISION } from '@hahoe/ko/model';

const trial = process.env.HAHOE_MODEL;
const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export const modelId = trial ?? MODEL_ID;
export const modelLine = trial
  ? `- 탐지 모델: \`${trial}\` (q8, 시험 중)`
  : `- 탐지 모델: \`${MODEL_ID}\` @ \`${MODEL_REVISION.slice(0, 7)}\` (q8)`;
/** Where reports go: eval/results/ for the shipped model, train/out/eval/<name>/ for a trial */
export const resultsDir = trial ? here(`../train/out/eval/${trial.replace(/[\\/]/g, '-')}/`) : here('./results/');
/** Where the per-occurrence results (which quote the data) go: never committed */
export const externalDir = trial ? resultsDir : here('./external/');
