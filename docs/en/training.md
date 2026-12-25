# Fine-tuning the model

[한국어](../../train/README.md) · English

The scripts here train the PII NER model Hahoe started with ([atonlee/koelectra-ko-pii-ner](https://huggingface.co/atonlee/koelectra-ko-pii-ner)) further on Korean dialogue.\
The original model masked common spoken words as names, such as the slang words 존심 ("pride") and 현타 ("reality check"), and missed personal data in dialogue.\
The result is [hahoe-ko-pii-ner](https://huggingface.co/Timu-code/hahoe-ko-pii-ner), the model Hahoe uses now.

## Data

| Data | What it is for |
|---|---|
| [KDPII](https://zenodo.org/records/10968609) v1 train | Learning dialogue |
| [townboy/korean-pii-dataset](https://huggingface.co/datasets/townboy/korean-pii-dataset) | Not forgetting forms |
| [BCCard/privacy-filter-openpii-masking](https://huggingface.co/datasets/BCCard/privacy-filter-openpii-masking) validation | Not forgetting work and developer documents (labeled with the original model's answers) |

- 5,067 windows of 300 characters are drawn from each of the three and mixed.
- From KDPII, dates of birth, majors, nicknames, height, weight and gender are left out of training.\
  A surname with a title, such as 박 팀장 ("Team Leader Park"), is left out too when it is not labeled as a name.\
  The comments in [kdpii.py](../../train/kdpii.py) say why.
- KDPII v2 has sentences from the test set in it and is not used.
- All three are under CC BY 4.0.

## Steps

Only the training needs a GPU. A CPU is enough for the rest.

1. Set up the environment.

   ```sh
   python -m venv train/.venv
   train/.venv/Scripts/python -m pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
   train/.venv/Scripts/python -m pip install -r train/requirements.txt
   npm run fetch-model
   ```

2. Download the townboy and BCCard files into `eval/external/`, in the versions named in [townboy.py](../../train/townboy.py) and [bccard.py](../../train/bccard.py).\
   Turn the BCCard parquet into jsonl by running `python train/bccard.py` with a Python that has pandas.
3. Make the training data and pack it into one zip.\
   Both scripts download the original model into `train/out/original/`.

   ```sh
   train/.venv/Scripts/python train/prepare.py
   train/.venv/Scripts/python train/bundle.py
   ```

4. On the GPU, unpack `train/out/hahoe-kdpii.zip` and train.

   ```sh
   python train.py --init init --data data --out out/w8 --name-weight 8
   ```

5. Bring the `best` folder of the result to `train/out/w8/best`, convert it to ONNX and evaluate it.

   ```sh
   train/.venv/Scripts/python train/export.py train/out/w8/best hahoe/w8
   HAHOE_MODEL=hahoe/w8 npm run eval:kdpii -- valid
   ```

## Results

| Rules + model | Original model | Fine-tuned |
|---|---|---|
| KDPII test, fully masked | 96.4% | **97.8%** |
| KDPII test, missed / masked by mistake | 26 / 62 | **13 / 36** |
| v0, fully masked / masked by mistake | 100% / 0 | 100% / 1 |
| v1, fully masked / masked by mistake | 94.3% / 5 | 95.2% / 11 |

The settings were chosen on KDPII valid alone, and test was run once at the end.\
**The fine-tuned model learned from KDPII train, so KDPII test shows how it does on the same kind of text.**\
v0 and v1 show how it does on other text.

Trained on KDPII alone, the model masks fewer common words as names.\
But it misses given names on their own, as in 준서야 ("Hey, Junseo"), and forgets the forms and numbers it learned first.\
That is why townboy and BCCard are mixed in, and name tokens count eight times in the loss (`--name-weight 8`).
