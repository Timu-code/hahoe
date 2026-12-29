import { createRuleDetector, type Detector, type Span } from '@hahoe/core';
import { findAddresses } from './address';
import { findFields, readFields } from './fields';
import { findIbans } from './iban';
import { kindOfKey } from './keys';
import { ENGLISH_MODEL_ID } from './model-files';
import { aboutThing } from './numbers';
import { refineEnglishSpans } from './refine';
import { rules } from './rules';
import { validators } from './validators';

/** The name of the next column is no value: 'handle' beside 'card_no' */
const aKey = (value: string) => value.includes('_') && ![null, 'OTHER'].includes(kindOfKey(value));

/**
 * What the patterns find. Streets and postal codes have loose edges, so they count no more than what the model finds
 * ('source: model'), and refineEnglishSpans joins them with what it finds.
 */
export function createEnRuleDetector(): Detector {
  const fixed = createRuleDetector(rules, validators, 'en-rules');
  return {
    name: 'en-rules',
    source: 'rule',
    detect: (text) => [
      ...(fixed.detect(text) as Span[]).filter((s) => !aboutThing(text, s) && !aKey(text.slice(s.start, s.end))),
      ...findIbans(text),
      ...findFields(readFields(text), text),
      ...findAddresses(text),
    ],
  };
}

/** What createModelDetector() of @hahoe/ko/model needs to know to read the English model */
export const ENGLISH_MODEL = { modelId: ENGLISH_MODEL_ID, words: true, maxChars: 600, refine: refineEnglishSpans } as const;

export { detectInBoth, languagesOf, rulesInBoth, type Finds } from './languages';
export { cutForPartial } from './partial';
export { rules } from './rules';
export { validators } from './validators';
export { refineEnglishSpans } from './refine';
