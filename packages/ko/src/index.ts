import { createRuleDetector, type Detector, type LanguagePack, type RuleSpec, type Span } from '@hahoe/core';
import { createColumnDetector } from './columns';
import { DEFAULT_TYPES, englishLabel, label, LABELS, labels } from './labels';
import { visiblePart } from './partial';
import { adjustFollowing } from './particles';
import rulesJson from './rules.json' with { type: 'json' };
import { standInFinder, standInsFor } from './stand-ins';
import { validators } from './validators';

export const rules: readonly RuleSpec[] = rulesJson as RuleSpec[];

/** Korean pack. The NER model is imported separately from '@hahoe/ko/model' because it needs transformers.js. */
export const ko: LanguagePack = {
  id: 'ko',
  label,
  labels,
  types: Object.keys(LABELS),
  visiblePart,
  standInsFor,
  standInFinder,
  defaultTypes: DEFAULT_TYPES,
  adjustFollowing,
};

/** The same pack for an English screen, where new placeholders are [NAME1] rather than [이름1]. Both read either. */
export const koInEnglish: LanguagePack = { ...ko, label: englishLabel };

export function createKoRuleDetector(): Detector {
  const parts = [createRuleDetector(rules, validators, 'ko-rules'), createColumnDetector()];
  return { ...parts[0]!, detect: (text) => parts.flatMap((d) => d.detect(text) as Span[]) };
}

export { ENGLISH_KINDS, KOREAN_KINDS, type KindTexts } from './english';
export { DEFAULT_TYPES, englishLabel, LABELS, label, labels, TIERS, TYPE_GROUPS, TYPE_HINTS } from './labels';
export { addressVisible, birthDateVisible, PARTIAL_HINTS, PARTIAL_LABELS, PARTIAL_TYPES, visiblePart } from './partial';
export { adjustFollowing, finalSound } from './particles';
export type { FinalSound } from './particles';
export { standInFinder, standInsFor } from './stand-ins';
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
export { clockApart, refineModelSpans } from './refine';
export type { Chunk, Entity, Offset, TokenPrediction } from './align';
