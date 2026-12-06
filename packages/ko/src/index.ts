import { createRuleDetector, type Detector, type LanguagePack, type RuleSpec } from '@hahoe/core';
import { DEFAULT_TYPES, label } from './labels';
import { adjustFollowing } from './particles';
import rulesJson from './rules.json' with { type: 'json' };
import { validators } from './validators';

export const rules: readonly RuleSpec[] = rulesJson as RuleSpec[];

/** 한국어 팩. 탐지 모델은 '@hahoe/ko/model'에서 따로 불러온다(transformers.js가 필요해서). */
export const ko: LanguagePack = {
  id: 'ko',
  label,
  defaultTypes: DEFAULT_TYPES,
  adjustFollowing,
};

export function createKoRuleDetector(): Detector {
  return createRuleDetector(rules, validators, 'ko-rules');
}

export { DEFAULT_TYPES, LABELS, label, TIERS } from './labels';
export { adjustFollowing, finalSound } from './particles';
export type { FinalSound } from './particles';
export { accountDigits, brnChecksum, ipv4, luhn, rrnChecksum, validators } from './validators';
export { alignTokens, chunkText, groupEntities } from './align';
export type { Chunk, Entity, Offset, TokenPrediction } from './align';
