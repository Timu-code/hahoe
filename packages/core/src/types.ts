/** Who found a span. When spans overlap, user > rule > model wins. */
export type Source = 'user' | 'rule' | 'model';

/** One piece of personal data found in the text. start and end are UTF-16 offsets, as in String.slice. */
export interface Span {
  start: number;
  end: number;
  /** Kind of data, e.g. NAME, PHONE, RRN */
  type: string;
  source: Source;
  /** 0 to 1 */
  score: number;
}

export interface Detector {
  readonly name: string;
  readonly source: Source;
  detect(text: string): Span[] | Promise<Span[]>;
}

/** Replace `length` characters right after a restored value with `text`. */
export interface Replacement {
  length: number;
  text: string;
}

/** Everything that differs by language. The engine itself knows no language. */
export interface LanguagePack {
  readonly id: string;
  /** Name used in new placeholders, e.g. NAME → 이름 → [이름1] */
  label(type: string): string;
  /** Every name restore() reads for a type, one per language placeholders are written in. Default: label(type) */
  labels?(type: string): readonly string[];
  /** Every type the pack has a name for, so a placeholder of a type the mapping lacks is still known as one */
  readonly types?: readonly string[];
  /**
   * For partial masking: how many characters at the start of a value stay visible, e.g. 7 for the
   * 서울 마포구 of an address. 0 masks all of it.
   */
  visiblePart?(type: string, value: string): number;
  /** Types masked by default */
  readonly defaultTypes: ReadonlySet<string>;
  /** Fix the text after a restored value so it stays grammatical (Korean particles, for example). null if nothing changes. */
  adjustFollowing?(restored: string, following: string): Replacement | null;
}
