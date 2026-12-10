/**
 * The NER model Hahoe ships: atonlee/koelectra-ko-pii-ner trained further on Korean dialogue (train/).
 * Kept apart from model.ts so build configs can read it without loading Transformers.js.
 */
export const MODEL_ID = 'Timu-code/hahoe-ko-pii-ner';
/** Pins the downloaded files (must match scripts/fetch-model.mjs). */
export const MODEL_REVISION = '38ce904d41e0765dd00cb835b0f0bee1cc4322d6';
