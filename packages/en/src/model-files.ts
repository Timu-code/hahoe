/** The NER model for English texts (train/en/): where its files are, and the SHA-256 that each must have */
import MODEL from './model-files.json' with { type: 'json' };

/**
 * Its folder below models/. The name holds the revision: an extension that is already installed asks the demo site for the
 * files it was built with, also after the site has moved on to a newer model. With two parts only, as transformers.js looks
 * in models/ for nothing else.
 */
export const ENGLISH_MODEL_ID = `${MODEL.id}-${MODEL.revision.slice(0, 7)}`;

/** Each file by its path under the site, with its SHA-256 */
export const ENGLISH_PATHS: ReadonlyMap<string, string> = /* @__PURE__ */ new Map(
  /* @__PURE__ */ Object.entries(MODEL.files).map(([file, sha]) => [`models/${ENGLISH_MODEL_ID}/${file}`, sha] as const),
);
