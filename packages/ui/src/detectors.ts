/**
 * What finds personal data in this build: Korean data in every one, and English data only where English screens are
 * offered too (OFFERED in packages/texts/src/language.ts).
 */
import { asRead, type Detector, type Span } from '@hahoe/core';
import { createEnRuleDetector, cutForPartial, languagesOf, rulesInBoth, type Finds } from '@hahoe/en';
import { createKoRuleDetector } from '@hahoe/ko';
import { OFFERED } from '@hahoe/texts';

/** The rules of every language */
export const createRules = (): Detector => (OFFERED ? rulesInBoth(createKoRuleDetector(), createEnRuleDetector()) : createKoRuleDetector());

const KOREAN: readonly Finds[] = ['ko'];
/** The languages whose model a text needs, told from the text as the models get it (detectAll). `screens`: the language of the screens, for a text without words */
export const languagesFor = (text: string, screens: Finds): readonly Finds[] => (OFFERED ? languagesOf(asRead(text)?.text ?? text, screens) : KOREAN);

/** What was found as it is masked: an English address or birth date that is masked in part only may be cut in two */
export const inParts = (text: string, spans: Span[], partial: ReadonlySet<string>): Span[] => (OFFERED && partial.size ? cutForPartial(text, spans, partial) : spans);
