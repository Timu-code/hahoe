export type { Detector, LanguagePack, Replacement, Source, Span } from './types';
export { detectAll, mergeSpans, spreadSpans } from './detect';
export { createDictionaryDetector, createRuleDetector } from './rules';
export type { DictionaryEntry, RuleSpec, Validator } from './rules';
export { findPlaceholders, mask, MaskSession, placeholdersIn, restorations, restore } from './session';
export type { Entry, Mapping, MaskedSpan, MaskOptions, MaskResult, PlaceholderAt, Restoration, RestoreOptions, RestoreResult, TaggedEntry } from './session';
