# Evaluation

[한국어](../evaluation.md) · English

These results show how completely Hahoe masks personal data.\
They were measured with the default settings, which use the rules and the detection model together.

## Results

| Set | Text | Places to mask | Fully masked | Masked by mistake |
|---|---|---:|---:|---:|
| KDPII test | 458 public Korean dialogues | 906 | **97.8%** (886) | 44 |
| v0 | 16 work texts | 78 | 100% (78) | 0 |
| v1 | 24 texts that are hard to mask | 105 | 95.2% (100) | 2 |
| v2 | 8 texts pasted while developing software | 19 | 100% (19) | 12 |

- **Fully masked:** places masked without a single character left.\
  Of the other 20 places in KDPII test, 13 were missed and 7 were masked only in part.
- **Masked by mistake:** places that were masked but are not personal data

v0, v1 and v2 were written by hand with made-up values. The results of each set and the mistakes are in [eval/results/](../../eval/results/).

## Common mistakes

- **Missed:** dates of birth that come without a word such as "birthday", and short given names without a surname, such as `명수` (Myeongsu) and `수미` (Sumi)
- **Masked by mistake:** words that look like names, such as `명세서` (statement) and `노안` (presbyopia), names of religions mentioned without any link to a person, and hashes in code

## Reading the numbers

**In real use, it may miss more than this.**

- The detection model was trained on other dialogues from the same KDPII dataset.\
  It may miss more in text that is not dialogue.
- KDPII test was not looked at when fixing rules or choosing the model.\
  It was only skimmed when deciding [how to convert the labels](#converting-the-kdpii-labels).
- With v0, v1 and v2, the rules were fixed while looking at the mistakes.

## Measuring it yourself

```
npm run eval                  # v0
npm run eval -- v1            # v1
npm run eval -- v2            # v2
npm run eval:kdpii            # KDPII test (downloads 6 MB the first time)
npm run eval:kdpii -- valid   # KDPII valid, which is looked at when fixing rules
```

## Converting the KDPII labels

[KDPII](https://zenodo.org/records/10968609) was published by Hansaem Kim's lab at Yonsei University and TSCIENTIFIC under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).\
Of its labels, only the kinds that Hahoe masks by default are counted.

- Of the addresses, only those with a number in them are counted. Areas such as `부산` (Busan) are not.
- For numbers, such as card, account and phone numbers, only the part from the first digit to the last is looked at, without the name of a bank and the like around it.
- Labels that are not masked by default, such as workplace, school and age, are not counted.\
  Masking them is not counted as a mistake.
