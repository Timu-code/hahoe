# 모델 미세조정

한국어 · [English](../docs/en/training.md)

Hahoe가 처음 쓰던 개인정보 NER 모델([atonlee/koelectra-ko-pii-ner](https://huggingface.co/atonlee/koelectra-ko-pii-ner))을 한국어 대화로 더 학습한다.\
원래 모델은 대화에서 흔한 말을 이름으로 가리고("존심", "현타") 대화 속 개인정보를 놓쳤다.\
이렇게 학습한 모델이 지금 Hahoe가 쓰는 [hahoe-ko-pii-ner](https://huggingface.co/Timu-code/hahoe-ko-pii-ner)다.

## 데이터

| 데이터 | 쓰임 |
|---|---|
| [KDPII](https://zenodo.org/records/10968609) v1 train | 대화를 배운다 |
| [townboy/korean-pii-dataset](https://huggingface.co/datasets/townboy/korean-pii-dataset) | 서식 문서를 잊지 않게 한다 |
| [BCCard/privacy-filter-openpii-masking](https://huggingface.co/datasets/BCCard/privacy-filter-openpii-masking) validation | 업무·개발 문서를 잊지 않게 한다(라벨은 원래 모델의 답) |

- 세 데이터에서 300자 창을 5,067개씩 뽑아 섞는다.
- KDPII의 생년월일, 전공, 별명, 키, 몸무게, 성별, 이름으로 표시되지 않은 "성 + 직함"(박 팀장)은 학습에서 뺀다.\
  이유는 [kdpii.py](kdpii.py)의 주석에 있다.
- KDPII v2는 test 문장이 들어 있어서 쓰지 않는다.
- 세 데이터 모두 CC BY 4.0이다.

## 순서

학습만 GPU에서 하고, 나머지는 CPU로 충분하다.

1. 환경을 만든다.

   ```sh
   python -m venv train/.venv
   train/.venv/Scripts/python -m pip install torch==2.15.0 --index-url https://download.pytorch.org/whl/cpu
   train/.venv/Scripts/python -m pip install -r train/requirements.txt
   npm run fetch-model
   ```

2. townboy와 BC카드 파일을 [townboy.py](townboy.py), [bccard.py](bccard.py)에 적힌 판으로 `eval/external/`에 받는다.\
   BC카드 parquet는 pandas가 있는 파이썬으로 `python train/bccard.py`를 돌려 jsonl로 바꾼다.
3. 학습 데이터를 만들어 zip 하나로 묶는다.\
   원래 모델은 두 스크립트가 `train/out/original/`에 받아 쓴다.

   ```sh
   train/.venv/Scripts/python train/prepare.py
   train/.venv/Scripts/python train/bundle.py
   ```

4. GPU에서 `train/out/hahoe-kdpii.zip`을 풀고 학습한다.

   ```sh
   python train.py --init init --data data --out out/w8 --name-weight 8
   ```

5. 결과의 `best` 폴더를 `train/out/w8/best`로 가져와 ONNX로 바꾸고 평가한다.

   ```sh
   train/.venv/Scripts/python train/export.py train/out/w8/best hahoe/w8
   HAHOE_MODEL=hahoe/w8 npm run eval:kdpii -- valid
   ```

## 결과

| 규칙 + 모델 | 원래 모델 | 미세조정 |
|---|---|---|
| KDPII test 다 가림 | 96.4% | **97.8%** |
| KDPII test 놓침 / 잘못 가림 | 26 / 62 | **13 / 36** |
| v0 다 가림 / 잘못 가림 | 100% / 0 | 100% / 1 |
| v1 다 가림 / 잘못 가림 | 94.3% / 5 | 95.2% / 11 |

설정은 KDPII valid만 보고 골랐고, test는 마지막에 한 번만 돌렸다.\
**미세조정 모델은 KDPII train으로 배웠으므로, KDPII test는 같은 종류 글에서의 성적이다.**\
다른 글에서의 성적은 v0와 v1이 보여 준다.

KDPII만 배우면 흔한 말을 이름으로 덜 가리지만, 이름만 부른 경우("준서야")를 놓치고 처음 배운 서식 문서와 숫자도 잊는다.\
그래서 townboy와 BC카드를 섞고, 이름 토큰을 손실에서 8배로 센다(`--name-weight 8`).
