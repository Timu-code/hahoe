import { createRuleDetector, type Detector, type LanguagePack, type RuleSpec } from '@hahoe/core';
import { DEFAULT_TYPES, label } from './labels';
import { adjustFollowing } from './particles';
import rulesJson from './rules.json' with { type: 'json' };
import { validators } from './validators';

export const rules: readonly RuleSpec[] = rulesJson as RuleSpec[];

/** Korean pack. The NER model is imported separately from '@hahoe/ko/model' because it needs transformers.js. */
export const ko: LanguagePack = {
  id: 'ko',
  label,
  defaultTypes: DEFAULT_TYPES,
  adjustFollowing,
};

export function createKoRuleDetector(): Detector {
  return createRuleDetector(rules, validators, 'ko-rules');
}

export { DEFAULT_TYPES, LABELS, label, TIERS, TYPE_GROUPS, TYPE_HINTS } from './labels';
export { adjustFollowing, finalSound } from './particles';
export type { FinalSound } from './particles';
export {
  accountDigits,
  brnChecksum,
  ipv4,
  luhn,
  notFuture,
  notPlaceholder,
  randomToken,
  rrnChecksum,
  validators,
} from './validators';
export { alignTokens, chunkText, groupEntities } from './align';
export { refineModelSpans } from './refine';
export type { Chunk, Entity, Offset, TokenPrediction } from './align';
