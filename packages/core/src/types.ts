/** 누가 찾았는가. 겹치면 user > rule > model 순서로 남긴다. */
export type Source = 'user' | 'rule' | 'model';

/** 글 안에서 찾은 개인정보 한 곳. start·end는 UTF-16 위치(String.slice와 같다). */
export interface Span {
  start: number;
  end: number;
  /** 종류. 예: NAME, PHONE, RRN */
  type: string;
  source: Source;
  /** 0~1 */
  score: number;
}

export interface Detector {
  readonly name: string;
  readonly source: Source;
  detect(text: string): Span[] | Promise<Span[]>;
}

/** 되돌린 값 바로 뒤에서 length 글자를 text로 바꾼다. */
export interface Replacement {
  length: number;
  text: string;
}

/** 언어마다 다른 것을 모은다. 엔진은 언어를 모른다. */
export interface LanguagePack {
  readonly id: string;
  /** 자리표시자에 쓸 이름. 예: NAME → 이름 → [이름1] */
  label(type: string): string;
  /** 기본으로 가리는 종류 */
  readonly defaultTypes: ReadonlySet<string>;
  /** 되돌린 값 뒤의 글을 문법에 맞게 고친다(한국어 조사 등). 고칠 것이 없으면 null. */
  adjustFollowing?(restored: string, following: string): Replacement | null;
}
