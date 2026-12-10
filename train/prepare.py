"""Turn labelled data into token-labelled windows for fine-tuning the NER model.

KDPII dialogues (kdpii.py) are mixed with as many windows of each dataset the original model
learnt from (townboy.py, bccard.py), so it learns the dialogues without forgetting the rest.
KDPII's and townboy's labels are mapped onto the model's types, and the types they never label
(passwords, ordinary dates, CVCs, ...) are filled in from the original model, so fine-tuning does
not teach it that those are not personal data. BC Card text is labelled by the original model alone.

    python train/prepare.py --audit kdpii     what the original model predicts on each KDPII label
    python train/prepare.py                   write train/out/data/train.jsonl and valid-*.jsonl
"""

import argparse
import json
import random
from collections import Counter, defaultdict

import numpy as np
import onnxruntime as ort
from transformers import AutoTokenizer

import bccard
import kdpii
import townboy
from common import IGNORE, ROOT, original

OUT = ROOT / "train" / "out" / "data"

# Types KDPII does not label, or labels only in part (QUANTITY: ages and school years only). Where KDPII
# says O, the original model's answer for these is kept, so fine-tuning does not unlearn them.
UNLABELLED = {"DATE", "TIME", "QUANTITY", "CARD_EXPIRY", "CVC", "SECRET", "ZIPCODE", "GENERIC_ID", "IPIN"}


class Model:
    """The original model (its uint8 ONNX), run with onnxruntime"""

    def __init__(self, folder):
        self.session = ort.InferenceSession(str(folder / "onnx" / "model_quantized.onnx"))
        self.inputs = {i.name for i in self.session.get_inputs()}
        config = json.loads((folder / "config.json").read_text(encoding="utf-8"))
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


def audit(model: Model, tok, spans, limit=20000):
    """For each label of the data, the type the original model gives most of its tokens"""
    seen = defaultdict(Counter)
    for n, (text, labelled) in enumerate(spans):
        if n >= limit:
            break
        if not labelled:
            continue
        enc = tok(text, return_offsets_mapping=True, truncation=True, max_length=512)
        pred = model.predict({k: v for k, v in enc.items() if k != "offset_mapping"})
        for label, begin, end in labelled:
            types = [pred[i][2:] if pred[i] != "O" else "O" for i, (a, b) in enumerate(enc["offset_mapping"]) if a < end and begin < b and a != b]
            if types:
                seen[label][Counter(types).most_common(1)[0][0]] += 1
    for label, c in sorted(seen.items(), key=lambda x: -sum(x[1].values())):
        n = sum(c.values())
        top = ", ".join(f"{t} {v / n:.0%}" for t, v in c.most_common(3))
        print(f"{label:20} {n:5}  {top}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audit", choices=["kdpii", "townboy", "bccard"])
    ap.add_argument("--replay", type=float, default=1.0, help="windows of townboy, and of BC Card, per KDPII window in train")
    ap.add_argument("--seed", type=int, default=13)
    args = ap.parse_args()

    folder = original("config.json", "tokenizer.json", "tokenizer_config.json", "onnx/model_quantized.onnx")
    tok = AutoTokenizer.from_pretrained(folder)
    model = Model(folder)
    if args.audit == "kdpii":
        audit(model, tok, kdpii.spans("train"))
        return
    if args.audit == "townboy":
        audit(model, tok, townboy.spans("train"), limit=4000)
        return
    if args.audit == "bccard":
        pieces = list(bccard.spans("train"))
        random.Random(args.seed).shuffle(pieces)
        audit(model, tok, pieces, limit=5000)
        return

    label2id = {v: k for k, v in model.id2label.items()}
    blind = {f"{p}-{t}" for t in UNLABELLED for p in "BI"}

    def rows(windows, stats, teacher):
        for doc, text, labels in windows:
            enc = tok(text, return_offsets_mapping=True, truncation=True, max_length=512)
            gold = token_labels(enc, labels)
            pred = model.predict({k: v for k, v in enc.items() if k != "offset_mapping"})
            ids = []
            for g, p in zip(gold, pred):
                if g == "O" and p != "O" and (teacher or p in blind):
                    # Text labelled by the original model, or a type the data never labels
                    g = p
                    stats["filled from the original model"] += 1
                stats["tokens"] += 1
                stats["left out" if g is None else "O" if g == "O" else "labelled"] += 1
                ids.append(-100 if g is None else label2id[g])
            stats["windows"] += 1
            yield {"doc": doc, "text": text, "input_ids": enc["input_ids"], "labels": ids}

    def write(name, parts):
        with open(OUT / name, "w", encoding="utf-8") as f:
            for source, windows in parts:
                stats = Counter()
                for row in rows(windows, stats, teacher=source == "bccard"):
                    f.write(json.dumps(row, ensure_ascii=False) + "\n")
                print(f"{name} {source}: {dict(stats)}")

    OUT.mkdir(parents=True, exist_ok=True)
    # train.py scores every valid*.jsonl, so none may be left from an older layout
    for old in OUT.glob("valid*.jsonl"):
        old.unlink()
    dialogues = list(kdpii.windows("train"))
    n = round(len(dialogues) * args.replay)
    rng = random.Random(args.seed)
    replay = [(name, rng.sample(w, min(len(w), n))) for name, w in (("townboy", list(townboy.windows("train"))), ("bccard", list(bccard.windows("train"))))]
    write("train.jsonl", [("kdpii", dialogues), *replay])
    write("valid-kdpii.jsonl", [("kdpii", kdpii.windows("valid"))])
    write("valid-townboy.jsonl", [("townboy", townboy.windows("validation"))])
    write("valid-bccard.jsonl", [("bccard", bccard.windows("valid"))])


if __name__ == "__main__":
    main()
