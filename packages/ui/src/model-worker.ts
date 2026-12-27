/**
 * The models as the workers of the page and of the extension run them. Each is loaded once a text needs it, as most
 * people write in one language only.
 */
import type { Span } from '@hahoe/core';
import { detectInBoth, ENGLISH_MODEL, type Finds } from '@hahoe/en';
import { createModelDetector, type ModelDetector } from '@hahoe/ko/model';
import { OFFERED } from '@hahoe/texts/language';

/** download: gets the files of the model for English, for the extension and the Windows program, which come without them */
export function createModels(download: () => Promise<void> = async () => {}) {
  const models: Partial<Record<Finds, ModelDetector>> = {};
  /**
   * The scan in progress for each channel. A newer text on the same channel aborts the older scan, so edits to a long
   * text do not queue up, while a paste on an AI site or from the Windows program is never cut short by them.
   */
  const current = new Map<string, AbortController>();
  return {
    async load(language: Finds): Promise<void> {
      if (OFFERED && language === 'en') await download();
      models[language] = await createModelDetector(OFFERED && language === 'en' ? ENGLISH_MODEL : {});
    },

    /** Spans in text, or null if a newer call on the same channel replaced this one before it finished. */
    async detect(text: string, channel: string, screens: Finds): Promise<Span[] | null> {
      if (!models.ko && !models.en) throw new Error('No model is loaded yet');
      current.get(channel)?.abort();
      const controller = new AbortController();
      const { signal } = controller;
      current.set(channel, controller);
      try {
        const found = await (OFFERED ? detectInBoth(models, text, screens, { signal }) : models.ko!.detect(text, { signal }));
        // The last stretch of a text runs to its end, also once the scan is stopped
        return signal.aborted ? null : found;
      } catch (err) {
        if (signal.aborted) return null;
        throw err;
      } finally {
        if (current.get(channel) === controller) current.delete(channel);
      }
    },
  };
}
