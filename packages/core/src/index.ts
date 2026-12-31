export type { Detector, LanguagePack, Replacement, Source, Span, StandIn, StandInFound, StandInGiver } from './types';
export { asRead } from './as-read';
export { detectAll, leftBehind, lengthenSpans, mergeSpans, spreadSpans } from './detect';
export { createDictionaryDetector, createRuleDetector } from './rules';
export type { DictionaryEntry, RuleSpec, Validator } from './rules';
export { escapeRe, findPlaceholders, fromEarlier, mask, MaskSession, placeholdersIn, restorations, restore } from './session';
export { LOCKED_FORMAT, LockedFileError, lockMapping, MAX_LOCKED_BYTES, MIN_PASSWORD, readLocked, unlockMapping } from './locked';
export type { LockedMapping } from './locked';
export type { Entry, Mapping, MaskedSpan, MaskOptions, MaskResult, PlaceholderAt, Restoration, RestoreOptions, RestoreResult, TaggedEntry } from './session';
