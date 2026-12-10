"""BCCard/privacy-filter-openpii-masking (Hugging Face, CC BY 4.0): synthetic Korean and English
finance, customer-service, security and infrastructure text with personal data.

The original model learnt from it too. It holds what neither KDPII nor townboy does: numbers that
are not personal data (ports, approval numbers, versions next to IPs) and English. Only its
validation split is used, cut in two: one part replayed in training, the other to pick the checkpoint.

Its labels do not line up with the model's types (--audit: addresses 41% ADDRESS and 31% PLACE,
ports 96% ZIPCODE), so its text is labelled by the original model instead, as in Learning without
Forgetting: replayed, it asks the model to keep doing what it did.

The split is a parquet file; convert it once with pandas and pyarrow (Anaconda has both):
    python train/bccard.py
"""

import hashlib
import json
import zlib

from common import EXTERNAL, chunks

REVISION = "737666e3be7d46d0aeed6a9d677935ebcd70d6fa"
SOURCE = f"https://huggingface.co/datasets/BCCard/privacy-filter-openpii-masking/resolve/{REVISION}/data/validation-00000-of-00001.parquet"
PARQUET = EXTERNAL / "bccard" / "validation.parquet"
JSONL = EXTERNAL / "bccard" / "validation.jsonl"
# SHA-256 of the parquet at REVISION, and of the jsonl this script makes from it
PARQUET_SHA = "44a8152dc1f262907222f997865411eb1b94ca2f74ad9f4b514a32f9e498d9b1"
JSONL_SHA = "c8c4ce0713fd6a7f78fe3b0db4415b5d9ec309c8527e08eef323980bbdc8c91c"
# Rows whose uid hashes below this share go to "valid", the rest to "train"
VALID_SHARE = 0.15


def convert():
    import pandas as pd

    if not PARQUET.exists():
        raise SystemExit(f"Get {SOURCE} and save it as {PARQUET}")
    if hashlib.sha256(PARQUET.read_bytes()).hexdigest() != PARQUET_SHA:
        raise SystemExit(f"{PARQUET} is not the file at revision {REVISION[:7]}")
    with open(JSONL, "w", encoding="utf-8", newline="\n") as f:
        for r in pd.read_parquet(PARQUET).itertuples():
            spans = [{"label": p["label"], "start": int(p["start"]), "end": int(p["end"]), "value": p["value"]} for p in r.privacy_mask]
            row = {"uid": r.uid, "language": r.language, "augmentation_type": r.augmentation_type, "source_text": r.source_text, "privacy_mask": spans}
            f.write(json.dumps(row, ensure_ascii=False) + "\n")


def load(part: str) -> list[dict]:
    """The rows of one part, "train" or "valid" """
    if not JSONL.exists():
        raise SystemExit(f"Run python train/bccard.py first, to make {JSONL}")
    data = JSONL.read_bytes()
    if hashlib.sha256(data).hexdigest() != JSONL_SHA:
        raise SystemExit(f"{JSONL} is not what train/bccard.py makes from revision {REVISION[:7]}")
    rows = [json.loads(line) for line in data.decode("utf-8").splitlines() if line.strip()]
    return [r for r in rows if (zlib.crc32(r["uid"].encode()) / 2**32 < VALID_SHARE) == (part == "valid")]


def pieces(part: str):
    """(row uid, piece start, piece, spans) for each piece of each row, cut as Hahoe cuts text"""
    for r in load(part):
        text = r["source_text"]
        for start, piece in chunks(text):
            end = start + len(piece)
            inside = [p for p in r["privacy_mask"] if start < p["end"] and p["start"] < end]
            yield r["uid"], start, piece, inside


def windows(part: str):
    """(row uid, piece, char labels) for each piece; the labels are left to the original model"""
    for uid, _, piece, _ in pieces(part):
        yield uid, piece, [None] * len(piece)


def spans(part: str):
    """(text, [(label, start, end)]) for each piece, with the dataset's own labels, for --audit"""
    for _, start, piece, inside in pieces(part):
        yield piece, [(p["label"], max(0, p["start"] - start), min(len(piece), p["end"] - start)) for p in inside]


if __name__ == "__main__":
    convert()
    print(JSONL, hashlib.sha256(JSONL.read_bytes()).hexdigest())
