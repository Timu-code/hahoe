"""townboy/korean-pii-dataset (Hugging Face, CC BY 4.0): synthetic Korean documents with personal data.

The current model learnt from it, so mixing some of it back in keeps fine-tuning on KDPII from
making it forget forms, addresses and numbers in business text (replay). Its labels are mapped onto
the model's types, as kdpii.py does for KDPII.
"""

import hashlib
import json
import re

from common import EXTERNAL, MAX_CHARS

REVISION = "076419f07f7073b6b28cdfdb6fbd8b75e1278053"
SOURCE = "https://huggingface.co/datasets/townboy/korean-pii-dataset/resolve/{revision}/data/{split}.jsonl"
# SHA-256 of the raw files at REVISION
SPLITS = {
    "train": "2b87eaa15bf55f5d2b7735cff0781472be320a0dcc7e54d44b8eb8273cbbdab2",
    "validation": "9ba3b1efd377c78329a25031e98cc300eb8eb4d67f101708aec0d352f0d5b4b1",
}


def load(split: str) -> list[dict]:
    path = EXTERNAL / "townboy" / f"data-{split}.jsonl"
    if not path.exists():
        raise SystemExit(f"Get {SOURCE.format(revision=REVISION, split=split)} and save it as {path}")
    data = path.read_bytes()
    if hashlib.sha256(data).hexdigest() != SPLITS[split]:
        raise SystemExit(f"{path} is not the file at revision {REVISION[:7]}")
    return [json.loads(line) for line in data.decode("utf-8").splitlines() if line.strip()]


def spans(split: str):
    """(text, [(label, start, end)]) for each document, with the dataset's own labels, for --audit"""
    for d in load(split):
        yield d["source_text"], [(p["label"], p["start"], p["end"]) for p in d["privacy_mask"]]


# townboy label -> model type: what the current model predicts on each (prepare.py --audit), all but
# a few at 92% to 100%. So the replayed data asks of the model what it already does.
TYPES = {
    "NAME": "NAME",
    "EMAIL": "EMAIL",
    "PHONE": "PHONE",
    "NICKNAME": "USER_ID",
    "URL": "URL",
    "SCHOOL": "ORGANIZATION",
    "MAJOR": "ATTRIBUTE",
    "ADDRESS": "ADDRESS",
    "ZIPCODE": "ZIPCODE",
    "EMPLOYEE_ID": "GENERIC_ID",
    "PARTICIPANT_ID": "GENERIC_ID",
    "AGE": "ATTRIBUTE",
    "GENDER": "ATTRIBUTE",
    "MEMBER_ID": "USER_ID",
    "USER_ID": "USER_ID",
    "VEHICLE_NUMBER": "VEHICLE_NUMBER",
    "WORKPLACE": "ORGANIZATION",
    "IP_ADDRESS": "IP_ADDRESS",
    "NATIONALITY": "PLACE",
    "CITY": "PLACE",
    "POSITION": "POSITION",
    "DEPARTMENT": "DEPARTMENT",
    "PASSPORTNUM": "PASSPORT",
    "DRIVER_LICENSE": "DRIVER_LICENSE",
    "CARD_NUMBER": "CARD_NUMBER",
    "ACCOUNT_NUMBER": "ACCOUNT_NUMBER",
    "RRN": "RRN",
    "ALIEN_NUMBER": "ALIEN_ID",
    "BIRTHDATE": "BIRTHDATE",
    "BLOOD_TYPE": "ATTRIBUTE",
    "HEIGHT": "ATTRIBUTE",
    "WEIGHT": "ATTRIBUTE",
    "RELIGION": "ATTRIBUTE",
}


def chunks(text: str):
    """(start, piece) as Hahoe cuts text for the model (packages/ko/src/align.ts chunkText)"""

    def last_end(window: str, pattern: str, least: int) -> int | None:
        ends = [m.end() for m in re.finditer(pattern, window) if m.end() >= least]
        return ends[-1] if ends else None

    s = 0
    while s < len(text):
        e = min(len(text), s + MAX_CHARS)
        if e < len(text):
            window = text[s:e]
            least = max(1, MAX_CHARS // 2)
            cut = last_end(window, r"\n", least) or last_end(window, r"[.!?。]\s", least) or last_end(window, r"\s", least)
            if cut is not None:
                e = s + cut
        e = max(e, s + 1)
        if text[s:e].strip():
            yield s, text[s:e]
        s = e


def windows(split: str):
    """(document id, text, char labels) for each piece of each document, cut as Hahoe cuts it"""
    entity = 0
    for d in load(split):
        text = d["source_text"]
        chars: list = [None] * len(text)
        for p in d["privacy_mask"]:
            if p["label"] not in TYPES:
                raise SystemExit(f"Unmapped townboy label {p['label']}")
            entity += 1
            for i in range(p["start"], p["end"]):
                chars[i] = (TYPES[p["label"]], entity)
        for start, piece in chunks(text):
            yield f"townboy-{d['id']}", piece, chars[start : start + len(piece)]
