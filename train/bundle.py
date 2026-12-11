"""Pack what training needs into one zip, to move to a machine with a GPU.

    python train/bundle.py     writes train/out/hahoe-kdpii.zip

The zip holds train.py, the data from prepare.py, and the model to start from: the original model's
PyTorch weights, taken from Hugging Face at a pinned revision (common.py). Paths inside use "/", since
some upload forms refuse the "\\" that Windows' own zip tools write.
"""

import zipfile

from common import ROOT, original

INIT = ("config.json", "model.safetensors", "tokenizer.json", "tokenizer_config.json")
OUT = ROOT / "train" / "out"
DATA = OUT / "data"

NOTICE = """\
data/: windows made from three datasets by train/prepare.py in https://github.com/Timu-code/hahoe,
with their labels mapped onto the model's types or, for BC Card, given by the model.
- KDPII (Korean Dialogic Dataset for Personal Identifiable Information De-identification),
  Yonsei University HamSaeM Kim's Lab and TSCIENTIFIC, CC BY 4.0, https://zenodo.org/records/10968609
- townboy/korean-pii-dataset @ 076419f, townboy, CC BY 4.0,
  https://huggingface.co/datasets/townboy/korean-pii-dataset
- BCCard/privacy-filter-openpii-masking @ 737666e (validation split), BC Card, CC BY 4.0,
  https://huggingface.co/datasets/BCCard/privacy-filter-openpii-masking
  derived from ai4privacy/pii-masking-openpii-1.5m, Ai4Privacy / Ai Suisse SA, CC BY 4.0,
  https://huggingface.co/datasets/ai4privacy/pii-masking-openpii-1.5m

init/: atonlee/koelectra-ko-pii-ner @ 1e75c01, Apache-2.0, https://huggingface.co/atonlee/koelectra-ko-pii-ner
"""



def main():
    data = sorted(DATA.glob("*.jsonl"))
    if not any(p.name == "train.jsonl" for p in data):
        raise SystemExit("Run python train/prepare.py first")
    init = original(*INIT)
    files = {"train.py": ROOT / "train" / "train.py", "NOTICE.txt": None}
    files.update({f"data/{p.name}": p for p in data})
    files.update({f"init/{name}": init / name for name in INIT})
    zip_path = OUT / "hahoe-kdpii.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as z:
        for arcname, path in files.items():
            if path is None:
                z.writestr(arcname, NOTICE)
            else:
                z.write(path, arcname)
    with zipfile.ZipFile(zip_path) as z:
        if z.testzip() is not None:
            raise SystemExit(f"{zip_path} came out broken")
        for info in z.infolist():
            print(f"{info.filename:32} {info.file_size:>12,}")
    print(f"{zip_path} {zip_path.stat().st_size / 1e6:.1f}MB")


if __name__ == "__main__":
    main()
