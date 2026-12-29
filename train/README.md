# 탐지 모델 학습

한국어 · [English](../docs/en/training.md)

한국어 글에서 이름과 주소를 찾는 모델 [hahoe-ko-pii-ner](https://huggingface.co/Timu-code/hahoe-ko-pii-ner)를 만드는 방법이다.\
영어 모델은 [맨 아래](#영어-모델)에 있다.

공개된 모델 [atonlee/koelectra-ko-pii-ner](https://huggingface.co/atonlee/koelectra-ko-pii-ner)를 한국어 대화로 더 학습한다.\
원래 모델은 "존심", "현타" 같은 흔한 말을 이름으로 가렸다.

## 데이터

| 데이터 | 쓰임 |
|---|---|
| [KDPII](https://zenodo.org/records/10968609) v1 train | 대화를 배운다 |
| [townboy/korean-pii-dataset](https://huggingface.co/datasets/townboy/korean-pii-dataset) | 서식 문서를 잊지 않게 한다 |
| [BCCard/privacy-filter-openpii-masking](https://huggingface.co/datasets/BCCard/privacy-filter-openpii-masking) validation | 업무·개발 문서를 잊지 않게 한다 |

KDPII를 300자 안팎으로 나누면 5,067개다. 나머지 두 데이터에서도 같은 수만큼 뽑아 섞는다. 모두 CC BY 4.0이다.\
KDPII v2에는 평가에 쓰는 test 문장이 들어 있어 쓰지 않는다.

## 순서

학습만 GPU에서 하고, 나머지는 CPU로 충분하다. 명령은 윈도우의 Git Bash에서 쓰는 꼴이다.

1. 환경을 만든다.

   ```sh
   python -m venv train/.venv
   train/.venv/Scripts/python -m pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
   train/.venv/Scripts/python -m pip install -r train/requirements.txt
   npm run fetch-model
   ```

2. townboy와 BC카드 파일을 [townboy.py](townboy.py), [bccard.py](bccard.py)에 적힌 판으로 `eval/external/`에 받는다.\
   BC카드 parquet는 pandas와 pyarrow가 있는 파이썬으로 `python train/bccard.py`를 돌려 jsonl로 바꾼다.

3. 학습 데이터를 만들어 zip 하나로 묶는다.

   ```sh
   train/.venv/Scripts/python train/prepare.py
   train/.venv/Scripts/python train/bundle.py
   ```

4. PyTorch와 transformers가 있는 GPU 환경에서 `train/out/hahoe-kdpii.zip`을 풀고 학습한다.\
   `--name-weight 8`은 이름을 틀렸을 때의 손실을 8배로 센다. 이것이 없으면 이름만 부른 경우("준서야")를 놓친다.

   ```sh
   python train.py --init init --data data --out out/w8 --name-weight 8
   ```

5. 결과의 `best` 폴더를 `train/out/w8/best`로 가져와 ONNX로 바꾸고 평가한다.

   ```sh
   train/.venv/Scripts/python train/export.py train/out/w8/best hahoe/w8
   HAHOE_MODEL=hahoe/w8 npm run eval:kdpii -- valid
   ```

## 결과

두 모델을 같은 규칙과 함께 KDPII test에 돌린 결과다.

| 모델 | 놓친 곳 | 잘못 가린 곳 |
|---|---:|---:|
| 원래 모델 | 26 | 62 |
| 학습한 모델 | 13 | 36 |

그 뒤로 규칙이 바뀌었다. 지금 숫자는 [평가](../docs/evaluation.md)에 있다.

## 영어 모델

[hahoe-en-pii-ner](https://huggingface.co/Timu-code/hahoe-en-pii-ner)는 [MiniLM-L12](https://huggingface.co/microsoft/MiniLM-L12-H384-uncased)를 영어 글로 학습한 것이다.\
큰 모델 셋이 먼저 배우고, 작은 모델은 데이터의 표시와 큰 모델의 답을 함께 배운다.

1. 공개 데이터 여섯 가지를 `eval/external/en/`에 받는다. 이름과 판, 라이선스는 [public.py](en/public.py)와 [bundle.py](en/bundle.py)에 있다.\
   데이터에서 표시가 빠진 곳을 짚는 [공개 모델](https://huggingface.co/onnx-community/bert-small-pii-detection-ONNX)의 `config.json`, `tokenizer.json`, `onnx/model_quantized.onnx`는 `eval/external/models/public/bert-small-pii/`에 받는다.

2. 공개 데이터와 `train/en/`의 문장으로 학습 데이터를 만들어 zip 하나로 묶는다.\
   첫 줄은 pandas와 pyarrow가 있는 파이썬으로 돌린다.

   ```sh
   python train/en/public.py
   train/.venv/Scripts/python train/en/prepare.py
   train/.venv/Scripts/python train/en/prepare.py --tokens
   train/.venv/Scripts/python train/en/bundle.py
   ```

3. GPU 환경에서 `train/out/en/hahoe-en.zip`을 풀고 `python run.py`를 돌린다.\
   바탕 모델 2.1GB는 그때 내려받는다.

4. 나온 `results.zip`을 풀고, 그 안의 `minilm12` 폴더를 ONNX로 바꿔 평가한다.\
   `--pack`은 가중치를 4비트로 담아 파일을 반으로 줄인다.

   ```sh
   train/.venv/Scripts/python train/export.py minilm12 hahoe/en1 \
     --valid train/out/en/data/valid-texts.jsonl --pack train/out/en/data/train.jsonl
   HAHOE_MODEL=hahoe/en1 npm run eval:en -- en0
   ```
