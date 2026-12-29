# Evaluation

[한국어](../evaluation.md) · English

These results show how completely Hahoe masks personal data.\
They were measured with the default settings, which use the rules and the detection model together.

## Results

### Korean texts

| Set | Text | Places to mask | Fully masked | Masked by mistake |
|---|---|---:|---:|---:|
| KDPII test | 458 public Korean dialogues | 906 | **97.5%** (883) | 46 |
| v0 | 16 work texts | 78 | 100% (78) | 0 |
| v1 | 24 texts that are hard to mask | 105 | 97.1% (102) | 2 |
| v2 | 8 texts pasted while developing software | 19 | 100% (19) | 11 |

- **Fully masked:** places masked without a single character left.\
  Of the other 23 places in KDPII test, 15 were missed and 8 were masked only in part.
- **Masked by mistake:** places that were masked but are not personal data

v0, v1 and v2 were made for this evaluation, with made-up values. The results of each set and the mistakes are in [eval/results/](../../eval/results/).

### English texts

| Set | Text | Places to mask | Fully masked | Masked by mistake |
|---|---|---:|---:|---:|
| en3 | 122 English texts | 524 | **96.2%** (504) | 28 |
| en1 | 80 English texts | 299 | 100% (299) | 2 |
| en0 | 78 English texts | 315 | 99.7% (314) | 3 |
| en2 | 185 English texts | 744 | 97.8% (728) | 8 |
| en4 | 120 English texts | 490 | 98.4% (482) | 5 |
| WNUT-17 test | 1,287 public posts and comments | 429 | 84.6% (363) | 33 |

The texts of en0 to en4 and the values in them are made up.\
[WNUT-17](https://github.com/leondz/emerging_entities_17) holds texts that people really wrote.\
Several kinds of names are marked in it, and only those of people are counted.

## Common mistakes

- **Missed in Korean texts:** dates of birth that come without a word such as "birthday", and short given names without a surname, such as `명수` (Myeongsu) and `수미` (Sumi)
- **Missed in English texts:** customer or employee numbers written without saying what they are, and names that are also ordinary words, such as `mark` and `will`, in texts written all in small letters
- **Masked by mistake:** words that look like names, such as `명세서` (statement) and `노안` (presbyopia), names of religions mentioned without any link to a person, and hashes in code

## Reading the numbers

**In real use, it may miss more than this.**

- The detection model was trained on other dialogues from the same KDPII dataset.\
  It may miss more in text that is not dialogue.
- KDPII test was not looked at when fixing rules or choosing the model.\
  It was only skimmed when deciding [how to convert the labels](#converting-the-kdpii-labels).
- en1 and en3 were not used to fix rules or to choose the model.
- With v0, v1 and v2 as well as en0, en2 and en4, the rules were fixed while looking at the mistakes.

## Measuring it yourself

The first time, run `npm install` and then `npm run fetch-model`.

```
npm run eval                  # v0
npm run eval -- v1            # v1
npm run eval -- v2            # v2
npm run eval:kdpii            # KDPII test (downloads 6 MB the first time)
npm run eval:kdpii -- valid   # KDPII valid, which is looked at when fixing rules
npm run eval:en -- en3        # English texts (en0 to en4)
```

## Converting the KDPII labels

[KDPII](https://zenodo.org/records/10968609) was published by Hansaem Kim's lab at Yonsei University and TSCIENTIFIC under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).\
Of its labels, only the kinds that Hahoe masks by default are counted.

- Of the addresses, only those with a number in them are counted. Areas such as `부산` (Busan) are not.
- For numbers, such as card, account and phone numbers, only the part from the first digit to the last is looked at, without the name of a bank and the like around it.
- Labels that are not masked by default, such as workplace, school and age, are not counted.\
  Masking them is not counted as a mistake.
