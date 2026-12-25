# Adding rules

[한국어](../rules.md) · English

Rules are written as data in [rules.json](../../packages/ko/src/rules.json). Most new number shapes need a change to the JSON only, and no code.\
This one finds the registration numbers of Korean businesses.

```json
{
  "id": "brn",
  "type": "BRN",
  "pattern": "(?<!\\d)\\d{3}-\\d{2}-\\d{5}(?!\\d)",
  "validate": "brn",
  "score": 0.95
}
```

| Field | Meaning |
|---|---|
| `pattern` | The shape to find (a regular expression, compiled with the `u` flag) |
| `group` | Masks only this capture group, such as only the name in `성명: 홍길동` ("Name: Hong Gildong") |
| `validate` | The name of a check in `packages/ko/src/validators.ts`, such as a checksum |
| `context` | Finds the value only if a cue word is within `window` characters before (`before`) or after (`after`) it. |
| `score` | The score (0.9 by default). With `invalidScore`, a value that fails the check is kept with that score. |
| `note` | A description for people |

When a rule and the detection model find the same place, the rule is kept. The order of choice is in [How it works](how-it-works.md#finding).

## After a change

- Add examples that match and examples that do not to `packages/ko/test/rules.test.ts`.
- Run `npm run eval` and see that no more is missed or masked by mistake ([Evaluation](evaluation.md)).
- Use only made-up values in the examples and evaluation sets.\
  Split keys and tokens into pieces as the [v2 set](../../eval/data/v2.ts) does, so they do not trip secret scanning.
