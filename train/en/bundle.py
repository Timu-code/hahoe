"""Pack what training the English model needs into one zip, to move to a machine with a GPU.

    python train/en/bundle.py     writes train/out/en/hahoe-en.zip

The zip holds the scripts and the data from prepare.py --tokens. The base models are downloaded where they are trained.
"""

import sys
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

from common import ROOT  # noqa: E402

OUT = ROOT / "train" / "out" / "en"

NOTICE = """\
data/: windows made by train/en/prepare.py in https://github.com/Timu-code/hahoe from its own sentences and texts and from
six datasets, with their labels mapped onto Hahoe's kinds.
- nvidia/Nemotron-PII @ b70ffaf, NVIDIA, CC BY 4.0, https://huggingface.co/datasets/nvidia/Nemotron-PII
- gretelai/gretel-pii-masking-en-v1 @ e06eb14, Gretel, Apache-2.0,
  https://huggingface.co/datasets/gretelai/gretel-pii-masking-en-v1
- DataikuNLP/kiji-pii-training-data @ 0275550, Dataiku, Apache-2.0,
  https://huggingface.co/datasets/DataikuNLP/kiji-pii-training-data
- Broad Twitter Corpus (Derczynski, Bontcheva and Roberts, 2016) @ d766cb8, University of Sheffield, CC BY 4.0,
  https://huggingface.co/datasets/GateNLP/broad_twitter_corpus
- WNUT-17 Emerging Entities (Derczynski, Nichols, van Erp and Limsopatham, 2017) @ e52a2d2, CC BY 4.0,
  https://github.com/leondz/emerging_entities_17
- OpenAssistant Conversations oasst1 @ fdf72ae, OpenAssistant, Apache-2.0,
  https://huggingface.co/datasets/OpenAssistant/oasst1
Text that onnx-community/bert-small-pii-detection-ONNX @ 6cb4e77 (Apache-2.0) finds unmarked is left out of the loss.
"""


def main():
    data = sorted((OUT / "data").glob("*.json*"))
    if not any(p.name == "labels.json" for p in data):  # prepare.py writes it last
        raise SystemExit("Run python train/en/prepare.py and python train/en/prepare.py --tokens first")
    files = {**{p.name: p for p in (HERE / "run.py", HERE / "teach.py", HERE.parent / "train.py", HERE.parent / "common.py")}, **{f"data/{p.name}": p for p in data}}
    path = OUT / "hahoe-en.zip"
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("NOTICE.txt", NOTICE)
        for name, file in files.items():
            z.write(file, name)
    with zipfile.ZipFile(path) as z:
        if z.testzip() is not None:
            raise SystemExit(f"{path} came out broken")
        for info in z.infolist():
            print(f"{info.filename:36} {info.file_size:>12,}")
    print(f"{path} {path.stat().st_size / 1e6:.1f}MB")


if __name__ == "__main__":
    main()
