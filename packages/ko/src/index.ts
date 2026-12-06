import { createRuleDetector, type Detector, type LanguagePack, type RuleSpec } from '@hahoe/core';
import { DEFAULT_TYPES, label } from './labels';
import rulesJson from './rules.json' with { type: 'json' };
import { validators } from './validators';

export const rules: readonly RuleSpec[] = rulesJson as RuleSpec[];

/** 한국어 팩 */
export const ko: LanguagePack = {
  id: 'ko',
  label,
  defaultTypes: DEFAULT_TYPES,
};

export function createKoRuleDetector(): Detector {
  return createRuleDetector(rules, validators, 'ko-rules');
}

export { DEFAULT_TYPES, LABELS, label, TIERS } from './labels';
export { accountDigits, brnChecksum, ipv4, luhn, rrnChecksum, validators } from './validators';
