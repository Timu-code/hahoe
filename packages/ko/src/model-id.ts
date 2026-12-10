/**
 * The NER model Hahoe ships.
 * Kept apart from model.ts so build configs can read it without loading Transformers.js.
 */
export const MODEL_ID = 'atonlee/koelectra-ko-pii-ner';
/** Pins the downloaded files (must match scripts/fetch-model.mjs). */
export const MODEL_REVISION = '1e75c01e707232401883cf364151bbe2e560c708';
