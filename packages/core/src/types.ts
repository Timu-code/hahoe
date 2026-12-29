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
  /** The value is also an everyday word (Will, Grace): it is masked where it was found, and not wherever it stands */
  once?: boolean;
  /**
   * A kind that only masks when the user turns it on, found beside the others. It never takes the place of another find:
   * a day that is somebody's birthday elsewhere in the text stays a birthday here, also while dates are turned off.
   */
  aside?: boolean;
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

/** A value of the mapping and the made-up one written for it (탁도헌 for 홍길동) */
export interface StandIn {
  type: string;
  original: string;
  shown: string;
}

/** A made-up value for the n-th value of its type, or null where there is none to give and a placeholder is written */
export type StandInGiver = (type: string, original: string, n: number) => string | null;

export interface StandInFound {
  start: number;
  end: number;
  /** What it stands for: the value, or the part of it that the text names. null when that is not clear. */
  value: string | null;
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
  /**
   * Gives made-up values to write instead of placeholders, unlike each other and those in `given`. `text` holds
   * everything they must not be like: the text they go into and the values of the mapping. It is made once for
   * a text, as a long list asks for thousands. `own` is the text they go into alone, whose language they follow.
   */
  standInsFor?(text: string, given: readonly StandIn[], own?: string): StandInGiver;
  /** Finds these made-up values in texts, also in the forms an AI rewrites them to. In order, without overlaps. */
  standInFinder?(entries: readonly StandIn[]): (text: string) => StandInFound[];
  /** Types masked by default */
  readonly defaultTypes: ReadonlySet<string>;
  /** Fix the text after a restored value so it stays grammatical (Korean particles, for example). null if nothing changes. */
  adjustFollowing?(restored: string, following: string): Replacement | null;
}
