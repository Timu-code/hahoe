# Evaluation

[한국어](../evaluation.md) · English

These are the results of the default setup, rules and model together. Only the kinds masked by default are counted.

| Set | Text | Places to mask | Fully masked | Masked by mistake |
|---|---|---:|---:|---:|
| KDPII test | 458 public Korean dialogues | 906 | **97.8%** (886) | 44 |
| v2 | 8 synthetic developer documents | 19 | 100% (19) | 12 |
| v1 | 24 synthetic documents | 105 | 95.2% (100) | 2 |
| v0 | 16 synthetic documents | 78 | 100% (78) | 0 |

- **Fully masked:** places to mask that were masked without a single character left.\
  A place masked only in part counts as leaked, not as masked.
- **Masked by mistake:** places that were masked but are not personal data

The results for each set, with a list of the mistakes, are in [eval/results/](../../eval/results/).

## Reading the numbers

**None of the sets is entirely new to Hahoe.**

- The rules were fixed while looking at the mistakes in v0, v1, v2 and KDPII valid, so these come out better than real use.
- The detection model was trained further on KDPII train.\
  KDPII test is the same kind of dialogue, so it comes out better than other text would.
- KDPII test was not looked at when fixing rules or choosing training settings.\
  It was skimmed when deciding how to convert the labels, and run once at the end on the chosen model.
- For other kinds of text, go by v0, v1 and v2.

## Weak spots left

- **Masked by mistake:** mostly common words the model took for names, such as `명세서` (statement), `노안` (presbyopia) and `제수` (sister-in-law).
- **Missed:** mostly dates of birth without a word saying so, and short given names without a surname, such as `명수` (Myeongsu) and `수미` (Sumi).
- **Other kinds of text (v1):** names of religions, such as `불교` (Buddhism) and `기독교` (Christianity), are sometimes masked although they are not about a person.\
  Numbers with a label before them that says what they are, such as order, invoice and version numbers and commit hashes, are dropped even if the model finds them.
- **Code and settings (v2):** rules find every key and token, and on their own mask nothing by mistake.\
  All 12 places masked by mistake come from the model.\
  It took `Bearer` for a name, `checkout@` for an email, and hashes for card numbers or secrets.

## Running it

```
npm run eval                  # v0
npm run eval -- v1            # v1
npm run eval -- v2            # v2
npm run eval:kdpii            # KDPII test (downloads 6 MB the first time)
npm run eval:kdpii -- valid   # KDPII valid
```

The results are written to `eval/results/`, and the scoring is in `eval/score.ts`.

## More

<details>
<summary><b>The sets</b>: the public dialogue data KDPII, and the synthetic documents v0, v1 and v2</summary>

| Set | What is in it |
|---|---|
| [KDPII](https://zenodo.org/records/10968609) | Public Korean dialogues. Scores come from test, and valid is looked at when fixing rules. |
| v0 | Everyday work: customer inquiries, meeting notes, server logs, contracts |
| v1 | Hard cases: names in Latin letters, dates of birth in tables, numbers with spaces, and order numbers, versions and codes that look like personal data |
| v2 | What developers paste: settings files, curl commands, logs, CI settings, keys and tokens in code, fake keys from examples |

The numbers, keys and passwords in the synthetic sets are all made up.\
The keys in v2 are [joined at run time](../../eval/data/v2.ts), so they do not trip the repository's secret scanning.

</details>

<details>
<summary><b>Changes by version</b>: fully masked on KDPII test, from 80.2% (v0.1.0) to 97.8%</summary>

| | v0.1.0 | v0.2.0 | v0.4.0 | v0.5.0 |
|---|---:|---:|---:|---:|
| Fully masked | 80.2% | 95.5% | 97.8% | **97.8%** |
| Masked by mistake | 79 | 62 | 36 | **44** |
| Date of birth | 3/70 | 57/70 | 62/70 | 62/70 |
| Blood type, religion | 3/92 | 75/92 | 88/92 | 88/92 |

- **v0.2.0:** rules find dates of birth, blood types and religions.
- **v0.4.0:** rules find more ways of stating a religion ("기독교라서", "because I am Christian") and dates followed by an age.\
  Changing the model to [hahoe-ko-pii-ner](https://huggingface.co/Timu-code/hahoe-ko-pii-ner) accounts for fully masked 96.4% → 97.8% and masked by mistake 62 → 36.
- **v0.5.0:** a value that was found is masked in the whole text.\
  With the model off, fully masked rises from 62.6% to 63.7%.\
  With the model on, a wrongly found word spreads as well, and places masked by mistake went from 36 to 44.

</details>

<details>
<summary><b>Converting the KDPII labels</b>: which are counted and which are not</summary>

- **As they are:** name, user ID, email, IP address and date of birth, and phone, card, account, resident registration, foreigner registration, passport, license and vehicle numbers
- **As attributes:** blood type, religion
- **Addresses:** only those with a building or lot number.\
  Hahoe takes an area such as `부산` (Busan) for a place and does not mask it.
- **Numbers:** only the digits, without the names of banks, card companies or regions around them
- **Not counted:** labels that are not masked by default, such as workplace, school, major, age and height, and passwords, which KDPII does not label.\
  Masking these is not counted as a mistake.

</details>

## Source

KDPII was made by Hansaem Kim's lab at Yonsei University and TSCIENTIFIC, and published under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).\
It is not in this repository. The evaluation downloads it from Zenodo and checks its MD5.
