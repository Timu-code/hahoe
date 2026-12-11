export type { Detector, LanguagePack, Replacement, Source, Span } from './types';
export { detectAll, mergeSpans, spreadSpans } from './detect';
export { createDictionaryDetector, createRuleDetector } from './rules';
export type { DictionaryEntry, RuleSpec, Validator } from './rules';
export { mask, MaskSession, placeholdersIn, restore } from './session';
export type { Entry, MaskedSpan, MaskResult, RestoreOptions, RestoreResult } from './session';
