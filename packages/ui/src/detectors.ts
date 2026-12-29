/** What finds personal data, in Korean and in English texts */
import { asRead, type Detector, type Span } from '@hahoe/core';
import { createEnRuleDetector, cutForPartial, languagesOf, rulesInBoth, type Finds } from '@hahoe/en';
import { createKoRuleDetector } from '@hahoe/ko';

/** The rules of every language */
export const createRules = (): Detector => rulesInBoth(createKoRuleDetector(), createEnRuleDetector());

/** The languages whose model a text needs, told from the text as the models get it (detectAll). `screens`: the language of the screens, for a text without words */
export const languagesFor = (text: string, screens: Finds): readonly Finds[] => languagesOf(asRead(text)?.text ?? text, screens);

/** What was found as it is masked: an English address or birth date that is masked in part only may be cut in two */
export const inParts = (text: string, spans: Span[], partial: ReadonlySet<string>): Span[] => (partial.size ? cutForPartial(text, spans, partial) : spans);
