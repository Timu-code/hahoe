# Training the detection model

[한국어](../../train/README.md) · English

This is how to make [hahoe-ko-pii-ner](https://huggingface.co/Timu-code/hahoe-ko-pii-ner), the model that finds names and addresses.\
It is the public model [atonlee/koelectra-ko-pii-ner](https://huggingface.co/atonlee/koelectra-ko-pii-ner), trained further on Korean dialogue.\
The original model masked common words as names, such as the slang words 존심 ("pride") and 현타 ("reality check").

## Data

| Data | What it is for |
|---|---|
| [KDPII](https://zenodo.org/records/10968609) v1 train | Learning dialogue |
| [townboy/korean-pii-dataset](https://huggingface.co/datasets/townboy/korean-pii-dataset) | Not forgetting form documents |
| [BCCard/privacy-filter-openpii-masking](https://huggingface.co/datasets/BCCard/privacy-filter-openpii-masking) validation | Not forgetting work and developer documents |

Cut into pieces of about 300 characters, KDPII gives 5,067 pieces.\
The same number is drawn from each of the other two and mixed in. All three are under CC BY 4.0.\
KDPII v2 has sentences of the test set in it, so it is not used.

## Steps

Only the training needs a GPU. A CPU is enough for the rest. The commands are written for Git Bash on Windows.

1. Set up the environment.

   ```sh
   python -m venv train/.venv
   train/.venv/Scripts/python -m pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
   train/.venv/Scripts/python -m pip install -r train/requirements.txt
   npm run fetch-model
   ```

2. Download the townboy and BCCard files into `eval/external/`, in the versions named in [townboy.py](../../train/townboy.py) and [bccard.py](../../train/bccard.py).\
   Turn the BCCard parquet into jsonl by running `python train/bccard.py` with a Python that has pandas and pyarrow.

3. Make the training data and pack it into one zip.

   ```sh
   train/.venv/Scripts/python train/prepare.py
   train/.venv/Scripts/python train/bundle.py
   ```

4. On a machine with a GPU, PyTorch and transformers, unpack `train/out/hahoe-kdpii.zip` and train.\
   `--name-weight 8` gives mistakes in names eight times the weight in the loss.\
   Without it, the model misses people called by their given name alone, as in 준서야 ("Hey, Junseo").

   ```sh
   python train.py --init init --data data --out out/w8 --name-weight 8
   ```

5. Bring the `best` folder of the result to `train/out/w8/best`, convert it to ONNX and evaluate it.

   ```sh
   train/.venv/Scripts/python train/export.py train/out/w8/best hahoe/w8
   HAHOE_MODEL=hahoe/w8 npm run eval:kdpii -- valid
   ```

## Results

These are the results of both models on KDPII test, with the same rules.

| Model | Missed | Masked by mistake |
|---|---:|---:|
| Original model | 26 | 62 |
| Trained model | 13 | 36 |

The rules have changed since. The numbers now are in the [evaluation](evaluation.md).
