# 규칙 더하기

한국어 · [English](en/rules.md)

규칙은 [rules.json](../packages/ko/src/rules.json)에 데이터로 적는다. 새 번호 꼴은 대부분 코드 없이 JSON만 고쳐서 더한다.

```json
{
  "id": "brn",
  "type": "BRN",
  "pattern": "(?<!\\d)\\d{3}-\\d{2}-\\d{5}(?!\\d)",
  "validate": "brn",
  "score": 0.95
}
```

| 필드 | 뜻 |
|---|---|
| `pattern` | 찾을 꼴(정규식, `u` 플래그로 컴파일) |
| `group` | 이 캡처 그룹만 가린다(`성명: 홍길동`에서 이름만). |
| `validate` | 검증 함수 이름(`packages/ko/src/validators.ts`). 체크섬 등 |
| `context` | 앞(`before`)이나 뒤(`after`)에서 `window` 글자 안에 단서 낱말이 있을 때만 찾는다. |
| `score` | 점수(기본 0.9). `invalidScore`를 주면 검증에 실패해도 그 점수로 남긴다. |
| `note` | 사람이 읽는 설명 |

규칙과 탐지 모델이 같은 곳을 찾으면 규칙이 남는다. 찾은 곳을 고르는 순서는 [동작 원리](how-it-works.md#찾기)에 있다.

## 고친 뒤에

- `packages/ko/test/rules.test.ts`에 맞는 예와 틀린 예를 더한다.
- `npm run eval`로 놓치거나 잘못 가린 곳이 늘지 않았는지 본다([평가](evaluation.md)).
- 예와 평가 세트에는 지어낸 값만 쓴다.\
  키와 토큰은 [v2 세트](../eval/data/v2.ts)처럼 조각으로 나눠 비밀 정보 검사에 걸리지 않게 한다.
