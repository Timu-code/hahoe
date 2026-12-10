"""Pack what training needs into one zip, to move to a machine with a GPU.

    python train/bundle.py     writes train/out/hahoe-kdpii.zip

The zip holds train.py, the data from prepare.py, and the model to start from: the shipped model's
PyTorch weights, taken from Hugging Face at the revision Hahoe pins. Paths inside use "/", since
some upload forms refuse the "\\" that Windows' own zip tools write.
"""

import hashlib
import urllib.request
import zipfile

from common import ROOT

MODEL_ID = "atonlee/koelectra-ko-pii-ner"
REVISION = "1e75c01e707232401883cf364151bbe2e560c708"  # as in packages/ko/src/model.ts
# SHA-256 of each file at REVISION
INIT = {
    "config.json": "65b1c2e17c4eb6d4f5be29e4374784a03c7b886229af948757e55f3b79444a23",
    "model.safetensors": "e3ed229e2bc4299c98624f0a5bfc9c15e2d9942295dc2eba8a67105e628e92dc",
    "tokenizer.json": "9bc85a2412ae3694bffac69cb152a9aafd59fd0357e540a343fa9daa62099c38",
    "tokenizer_config.json": "9cd988573a9588a6085cd353eeefa09b803dba75b03f58d0c1d302aad3078193",
}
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

init/: atonlee/koelectra-ko-pii-ner @ 1e75c01, Apache-2.0, https://huggingface.co/atonlee/koelectra-ko-pii-ner
"""


def init_files():
    """The starting model's files in train/out/init, downloaded once and checked"""
    folder = OUT / "init"
    folder.mkdir(parents=True, exist_ok=True)
    for name, sha in INIT.items():
        path = folder / name
        if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            print(f"Downloading {name}")
            url = f"https://huggingface.co/{MODEL_ID}/resolve/{REVISION}/{name}"
            data = urllib.request.urlopen(url).read()
            if hashlib.sha256(data).hexdigest() != sha:
                raise SystemExit(f"{url} does not match the pinned SHA-256")
            path.write_bytes(data)
    return folder


def main():
    data = sorted(DATA.glob("*.jsonl"))
    if not any(p.name == "train.jsonl" for p in data):
        raise SystemExit("Run python train/prepare.py first")
    init = init_files()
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
