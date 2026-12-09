"""Turn KDPII (CC BY 4.0) into token-labelled windows for fine-tuning the NER model.

KDPII labels are mapped onto the model's types. A label with no clear type is left out of the loss,
and the types KDPII never labels (passwords, ordinary dates, CVCs, ...) are filled in from the
current model, so fine-tuning does not teach it that those are not personal data.

    python train/prepare.py --audit     what the current model predicts on each KDPII label
    python train/prepare.py             write train/out/data/{train,valid}.jsonl
"""

import argparse
import hashlib
import json
import re
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import onnxruntime as ort
from transformers import AutoTokenizer

ROOT = Path(__file__).resolve().parent.parent
EXTERNAL = ROOT / "eval" / "external"
MODEL_DIR = ROOT / "apps" / "web" / "public" / "models" / "atonlee" / "koelectra-ko-pii-ner"
OUT = ROOT / "train" / "out" / "data"

# MD5 of each split, as published on the Zenodo record (valid and test match eval/kdpii.ts)
SPLITS = {
    "train": "fa633403055e4e5918b92b2d11726434",
    "valid": "6f89923f873c840ca773d255d058150c",
}
SOURCE = "https://zenodo.org/api/records/10968609/files/{split}.json/content"

# Hahoe sends the model at most this many characters at a time (packages/ko/src/align.ts chunkText)
MAX_CHARS = 300

IGNORE = "IGNORE"
# KDPII label -> model type. Labels left out here are decided after --audit (see AMBIGUOUS).
TYPES = {
    "PS_NAME": "NAME",
    "PS_ID": "USER_ID",
    "TMI_EMAIL": "EMAIL",
    "TMI_SITE": "URL",
    "QT_PHONE": "PHONE",
    "QT_MOBILE": "PHONE",
    "QT_CARD_NUMBER": "CARD_NUMBER",
    "QT_ACCOUNT_NUMBER": "ACCOUNT_NUMBER",
    "QT_RESIDENT_NUMBER": "RRN",
    "QT_ALIEN_NUMBER": "ALIEN_ID",
    "QT_PASSPORT_NUMBER": "PASSPORT",
    "QT_DRIVER_NUMBER": "DRIVER_LICENSE",
    "QT_PLATE_NUMBER": "VEHICLE_NUMBER",
    "QT_IP": "IP_ADDRESS",
    "DT_BIRTH": "BIRTHDATE",
    "TM_BLOOD_TYPE": "ATTRIBUTE",
    "OGG_RELIGION": "ATTRIBUTE",
    "OG_DEPARTMENT": "DEPARTMENT",
    "CV_POSITION": "POSITION",
    "OG_WORKPLACE": "ORGANIZATION",
    "OGG_EDUCATION": "ORGANIZATION",
    "OGG_CLUB": "ORGANIZATION",
    "CV_MILITARY_CAMP": "ORGANIZATION",
    # Ages and school years: the current model calls these QUANTITY nine times in ten (--audit)
    "QT_AGE": "QUANTITY",
    "QT_GRADE": "QUANTITY",
    "LC_PLACE": "PLACE",
    "LCP_COUNTRY": "PLACE",
}
# No clear model type, so the tokens are left out of the loss and the model is taught neither way.
# Nicknames are often common words (거북), the very thing the model wrongly masks as names; the
# current model splits heights and weights between ATTRIBUTE and QUANTITY (--audit).
AMBIGUOUS = {"PS_NICKNAME", "QT_LENGTH", "QT_WEIGHT", "CV_SEX"}
# The model tags majors as ATTRIBUTE and refine.ts makes those ending so into MAJOR (off by default).
# Other majors (의대, 철학) would stay ATTRIBUTE and be masked by default, so they are left out.
MAJOR = re.compile(r"(?:과|학부|전공)$")
# Hahoe's ADDRESS is a place with a number; KDPII addresses without one are regions (부산, 캐나다)
ADDRESS = "LC_ADDRESS"
# Types KDPII does not label, or labels only in part (QUANTITY: ages and school years only). Where KDPII
# says O, the current model's answer for these is kept, so fine-tuning does not unlearn them.
UNLABELLED = {"DATE", "TIME", "QUANTITY", "CARD_EXPIRY", "CVC", "SECRET", "ZIPCODE", "GENERIC_ID", "IPIN"}
# KDPII numbers often carry a bank, card company or region; only the number is the value
NUMBER_TYPES = {"PHONE", "CARD_NUMBER", "ACCOUNT_NUMBER", "RRN", "ALIEN_ID", "PASSPORT", "DRIVER_LICENSE", "VEHICLE_NUMBER", "IP_ADDRESS"}


def load_split(split: str) -> list[dict]:
    path = EXTERNAL / f"kdpii-{split}.json"
    if not path.exists():
        print(f"Downloading {split}.json")
        # Zenodo refuses the default Python user agent
        req = urllib.request.Request(SOURCE.format(split=split), headers={"user-agent": "hahoe-eval"})
        EXTERNAL.mkdir(parents=True, exist_ok=True)
        path.write_bytes(urllib.request.urlopen(req).read())
    data = path.read_bytes()
    if hashlib.md5(data).hexdigest() != SPLITS[split]:
        raise SystemExit(f"{path} does not match the published MD5")
    return json.loads(data)


def model_type(label: str, form: str) -> str | None:
    if label == ADDRESS:
        return "ADDRESS" if re.search(r"\d", form) else "PLACE"
    if label == "FD_MAJOR":
        return "ATTRIBUTE" if MAJOR.search(form) else IGNORE
    if label in AMBIGUOUS:
        return IGNORE
    return TYPES.get(label)


def windows(sentences: list[dict]):
    """Yield (dialogue id, text, char labels) windows of whole sentences, at most MAX_CHARS long.

    A char label is None (not personal data), IGNORE, or (type, entity number)."""
    dialogues = defaultdict(list)
    for s in sentences:
        dialogues[s["sent_idx"].split("_")[0]].append(s)
    entity = 0
    for doc, sents in dialogues.items():
        text, labels = "", []
        for s in sents:
            sent = s["sentence"]
            chars: list = [None] * len(sent)
            for p in s["PII_set"] or []:
                t = model_type(p["label"], p["form"])
                if t is None:
                    raise SystemExit(f"Unmapped KDPII label {p['label']}")
                start, end = p["begin"], p["end"]
                if t in NUMBER_TYPES:
                    # Leave the bank or region around the number out of the loss
                    digits = [i for i in range(start, end) if sent[i].isdigit()]
                    if digits:
                        for i in range(start, end):
                            chars[i] = IGNORE
                        start, end = digits[0], digits[-1] + 1
                entity += 1
                for i in range(start, end):
                    chars[i] = IGNORE if t == IGNORE else (t, entity)
            if text and len(text) + 1 + len(sent) > MAX_CHARS:
                yield doc, text, labels
                text, labels = "", []
            if text:
                text, labels = text + "\n", labels + [None]
            text, labels = text + sent, labels + chars
        if text:
            yield doc, text, labels


class Model:
    """The current model (the uint8 ONNX that Hahoe ships), run with onnxruntime"""

    def __init__(self):
        self.session = ort.InferenceSession(str(MODEL_DIR / "onnx" / "model_quantized.onnx"))
        self.inputs = {i.name for i in self.session.get_inputs()}
        config = json.loads((MODEL_DIR / "config.json").read_text(encoding="utf-8"))
        self.id2label = {int(k): v for k, v in config["id2label"].items()}

    def predict(self, enc) -> list[str]:
        feed = {k: np.array([v], dtype=np.int64) for k, v in enc.items() if k in self.inputs}
        logits = self.session.run(None, feed)[0][0]
        return [self.id2label[int(i)] for i in logits.argmax(-1)]


def token_labels(enc, labels: list) -> list[str | None]:
    """BIO label of each token from the char labels; None leaves the token out of the loss"""
    out, prev = [], None
    for start, end in enc["offset_mapping"]:
        if start == end:  # [CLS], [SEP]
            out.append(None)
            prev = None
            continue
        span = labels[start:end]
        if any(c == IGNORE for c in span):
            out.append(None)
            prev = None
        elif span[0] is None:
            out.append("O")
            prev = None
        else:
            t, ent = span[0]
            out.append(("I-" if prev == ent else "B-") + t)
            prev = ent
    return out


def audit(model: Model, tok, sentences):
    """For each KDPII label, the type the current model gives most of its tokens"""
    seen = defaultdict(Counter)
    for s in sentences[:20000]:
        sent = s["sentence"]
        if not s["PII_set"]:
            continue
        enc = tok(sent, return_offsets_mapping=True, truncation=True, max_length=512)
        pred = model.predict({k: v for k, v in enc.items() if k != "offset_mapping"})
        for p in s["PII_set"]:
            types = [pred[i][2:] if pred[i] != "O" else "O" for i, (a, b) in enumerate(enc["offset_mapping"]) if a < p["end"] and p["begin"] < b and a != b]
            if types:
                seen[p["label"]][Counter(types).most_common(1)[0][0]] += 1
    for label, c in sorted(seen.items(), key=lambda x: -sum(x[1].values())):
        n = sum(c.values())
        top = ", ".join(f"{t} {v / n:.0%}" for t, v in c.most_common(3))
        print(f"{label:20} {n:5}  {top}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audit", action="store_true")
    args = ap.parse_args()

    tok = AutoTokenizer.from_pretrained(MODEL_DIR)
    model = Model()
    blind = {f"{p}-{t}" for t in UNLABELLED for p in "BI"}

    if args.audit:
        audit(model, tok, load_split("train"))
        return

    OUT.mkdir(parents=True, exist_ok=True)
    label2id = {v: k for k, v in model.id2label.items()}
    for split in SPLITS:
        stats = Counter()
        with open(OUT / f"{split}.jsonl", "w", encoding="utf-8") as f:
            for doc, text, labels in windows(load_split(split)):
                enc = tok(text, return_offsets_mapping=True, truncation=True, max_length=512)
                gold = token_labels(enc, labels)
                pred = model.predict({k: v for k, v in enc.items() if k != "offset_mapping"})
                ids = []
                for g, p in zip(gold, pred):
                    if g == "O" and p in blind:
                        # A type KDPII never labels: keep what the current model says
                        g = p
                        stats["filled from the current model"] += 1
                    stats["tokens"] += 1
                    stats["left out" if g is None else "O" if g == "O" else "labelled"] += 1
                    ids.append(-100 if g is None else label2id[g])
                stats["windows"] += 1
                f.write(json.dumps({"doc": doc, "text": text, "input_ids": enc["input_ids"], "labels": ids}, ensure_ascii=False) + "\n")
        print(split, dict(stats))


if __name__ == "__main__":
    main()
