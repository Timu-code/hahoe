"""Fine-tune the NER model on the windows from prepare.py, keeping the checkpoint that does best on the valid sets.

    python train/train.py --init <model dir or hub id> --out train/out/<run>
    python train/train.py ... --max-steps 50     time a few steps before a full run
    python train/train.py ... --name-weight 2    count a missed name twice in the loss

Uses the GPU when there is one.

The score used to pick a checkpoint is the mean entity F1 over the labelled tokens of every
valid*.jsonl: KDPII valid, and the validation split of the data the model learnt first, so a
checkpoint that has forgotten that data is not picked. The real measure is the evals after
export.py, with the rules and the filtering around the model.
"""

import argparse
import json
import math
import os
import random
import time
from collections import Counter
from pathlib import Path

import torch
from torch.nn.utils.rnn import pad_sequence
from transformers import AutoModelForTokenClassification, AutoTokenizer

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "train" / "out" / "data"


def load(path: Path) -> list[dict]:
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f]


def batches(rows: list[dict], size: int, pad_id: int, shuffle: bool, rng: random.Random, device="cpu"):
    order = list(range(len(rows)))
    if shuffle:
        rng.shuffle(order)
    for i in range(0, len(order), size):
        chunk = [rows[j] for j in order[i : i + size]]
        ids = pad_sequence([torch.tensor(r["input_ids"]) for r in chunk], batch_first=True, padding_value=pad_id)
        labels = pad_sequence([torch.tensor(r["labels"]) for r in chunk], batch_first=True, padding_value=-100)
        yield ids.to(device), (ids != pad_id).long().to(device), labels.to(device)


def entities(tags: list[str]) -> set[tuple[int, int, str]]:
    """Spans of a BIO sequence; a token left out of the loss (None) ends a span"""
    out, start, kind = set(), None, None
    for i, t in enumerate(tags + [None]):
        if start is not None and (t is None or t == "O" or t.startswith("B-") or t[2:] != kind):
            out.add((start, i, kind))
            start = None
        if t is not None and t != "O" and (t.startswith("B-") or start is None):
            start, kind = i, t[2:]
    return out


@torch.no_grad()
def evaluate(model, rows, pad_id, id2label, batch_size=32, device="cpu") -> dict:
    model.eval()
    tp, fp, fn, loss_sum, n = Counter(), Counter(), Counter(), 0.0, 0
    for ids, mask, labels in batches(rows, batch_size, pad_id, False, random.Random(0), device):
        out = model(input_ids=ids, attention_mask=mask, labels=labels)
        loss_sum += out.loss.item() * len(ids)
        n += len(ids)
        pred = out.logits.argmax(-1)
        for p_row, g_row in zip(pred.tolist(), labels.tolist()):
            keep = [g != -100 for g in g_row]
            gold = [id2label[g] if k else None for g, k in zip(g_row, keep)]
            # Score the prediction only where there is a gold label, as the loss does
            guess = [id2label[p] if k else None for p, k in zip(p_row, keep)]
            g_ents, p_ents = entities(gold), entities(guess)
            for e in p_ents & g_ents:
                tp[e[2]] += 1
            for e in p_ents - g_ents:
                fp[e[2]] += 1
            for e in g_ents - p_ents:
                fn[e[2]] += 1
    model.train()
    f1 = lambda t: 2 * tp[t] / max(1, 2 * tp[t] + fp[t] + fn[t])
    kinds = sorted(set(tp) | set(fp) | set(fn))
    total = sum(tp.values()), sum(fp.values()), sum(fn.values())
    return {
        "loss": loss_sum / n,
        "f1": 2 * total[0] / max(1, 2 * total[0] + total[1] + total[2]),
        "fp": total[1],
        "fn": total[2],
        "by_type": {t: round(f1(t), 3) for t in kinds},
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--init", required=True, help="model to start from (local dir or hub id)")
    ap.add_argument("--revision", default=None)
    ap.add_argument("--out", required=True)
    ap.add_argument("--data", default=str(DATA), help="folder with train.jsonl and valid*.jsonl from prepare.py")
    ap.add_argument("--epochs", type=int, default=3)
    ap.add_argument("--lr", type=float, default=3e-5)
    ap.add_argument("--batch", type=int, default=16)
    ap.add_argument("--warmup", type=float, default=0.1)
    ap.add_argument("--max-steps", type=int, default=0, help="stop early, to time a run")
    ap.add_argument("--seed", type=int, default=13)
    # Fine-tuned on KDPII, the model stops masking common words as names but also misses given
    # names said alone. Weighting the name tokens in the loss pushes it back toward finding them.
    ap.add_argument("--name-weight", type=float, default=1.0, help="loss weight of tokens whose label is a name")
    args = ap.parse_args()

    torch.manual_seed(args.seed)
    rng = random.Random(args.seed)
    torch.set_num_threads(os.cpu_count() or 4)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"device {device}")
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    tok = AutoTokenizer.from_pretrained(args.init, revision=args.revision)
    model = AutoModelForTokenClassification.from_pretrained(args.init, revision=args.revision)
    model.to(device)
    id2label = model.config.id2label
    weights = torch.tensor([args.name_weight if id2label[i].endswith("-NAME") else 1.0 for i in range(len(id2label))], device=device)
    loss_fn = torch.nn.CrossEntropyLoss(weight=weights, ignore_index=-100)
    train = load(Path(args.data) / "train.jsonl")
    valids = {p.stem: load(p) for p in sorted(Path(args.data).glob("valid*.jsonl"))}

    def score() -> tuple[float, dict]:
        results = {name: evaluate(model, rows, tok.pad_token_id, id2label, device=device) for name, rows in valids.items()}
        for name, r in results.items():
            print(f"  {name}: f1 {r['f1']:.4f} fp {r['fp']} fn {r['fn']} loss {r['loss']:.4f}")
        return sum(r["f1"] for r in results.values()) / len(results), results

    steps_per_epoch = math.ceil(len(train) / args.batch)
    total = args.max_steps or steps_per_epoch * args.epochs
    warmup = int(total * args.warmup)

    no_decay = ("bias", "LayerNorm.weight")
    groups = [
        {"params": [p for n, p in model.named_parameters() if not any(k in n for k in no_decay)], "weight_decay": 0.01},
        {"params": [p for n, p in model.named_parameters() if any(k in n for k in no_decay)], "weight_decay": 0.0},
    ]
    opt = torch.optim.AdamW(groups, lr=args.lr)
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda s: (s + 1) / max(1, warmup) if s < warmup else max(0.0, (total - s) / max(1, total - warmup))
    )

    log = open(out / "log.jsonl", "a", encoding="utf-8")
    print("before:")
    before, results = score()
    log.write(json.dumps({"step": 0, "score": before, **results}, ensure_ascii=False) + "\n")
    best, step, started = before, 0, time.time()
    model.train()
    for epoch in range(args.epochs):
        for ids, mask, labels in batches(train, args.batch, tok.pad_token_id, True, rng, device):
            logits = model(input_ids=ids, attention_mask=mask).logits
            loss = loss_fn(logits.view(-1, logits.size(-1)), labels.view(-1))
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            opt.step()
            sched.step()
            opt.zero_grad()
            step += 1
            if step % 50 == 0:
                rate = (time.time() - started) / step
                print(f"step {step}/{total} loss {loss.item():.4f} {rate:.2f}s/step, about {rate * (total - step) / 60:.0f} min left")
            if args.max_steps and step >= args.max_steps:
                break
        print(f"epoch {epoch + 1}:")
        now, results = score()
        print(f"  mean f1 {now:.4f}")
        log.write(json.dumps({"step": step, "epoch": epoch + 1, "score": now, **results}, ensure_ascii=False) + "\n")
        log.flush()
        if now > best:
            best = now
            model.save_pretrained(out / "best")
            tok.save_pretrained(out / "best")
            print(f"  saved {out / 'best'}")
        if args.max_steps and step >= args.max_steps:
            break
    print(f"best mean f1 {best:.4f} (was {before:.4f}), {(time.time() - started) / 60:.1f} min")


if __name__ == "__main__":
    main()
