"""Fine-tune the NER model on the windows from prepare.py, keeping the checkpoint that does best on the valid sets.

    python train/train.py --init <model dir or hub id> --out train/out/<run>
    python train/train.py ... --max-steps 50     time a few steps before a full run
    python train/train.py ... --name-weight 2    count a missed name twice in the loss
    python train/train.py ... --soft soft.pt     learn from what a larger model says too (train/en/teach.py)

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
import torch.nn.functional as F
from torch.nn.utils.rnn import pad_sequence
from transformers import AutoModelForTokenClassification, AutoTokenizer

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "train" / "out" / "data"


def load(path: Path) -> list[dict]:
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f]


def grouped(rows: list[dict], size: int, tokens: int, shuffle: bool, rng: random.Random) -> list[list[int]]:
    """The rows of each batch: `size` of them or, with `tokens`, as many of about the same length as fit into so many tokens"""
    order = list(range(len(rows)))
    if shuffle:
        rng.shuffle(order)
    if not tokens:
        return [order[i : i + size] for i in range(0, len(order), size)]
    out = []
    for i in range(0, len(order), 8192):
        batch, longest = [], 0
        for j in sorted(order[i : i + 8192], key=lambda j: len(rows[j]["input_ids"])):
            longest = max(longest, len(rows[j]["input_ids"]))
            if batch and longest * (len(batch) + 1) > tokens:
                out.append(batch)
                batch, longest = [], len(rows[j]["input_ids"])
            batch.append(j)
        out.append(batch)
    if shuffle:
        rng.shuffle(out)
    return out


def tensors(rows: list[dict], batch: list[int], pad_id: int, device="cpu"):
    """What the model is given for a batch, and its labels"""
    column = lambda key, fill: pad_sequence([torch.tensor(rows[j][key]) for j in batch], batch_first=True, padding_value=fill)
    ids = column("input_ids", pad_id)
    given = {"input_ids": ids, "attention_mask": (ids != pad_id).long()}
    if "token_type_ids" in rows[batch[0]]:
        given["token_type_ids"] = column("token_type_ids", 0)
    return {k: x.to(device) for k, x in given.items()}, column("labels", -100).to(device)


def load_model(path, revision=None, types=0, **head):
    """A model for token classification. With `types` it takes more kinds of token types, which start out like the first one."""
    model = AutoModelForTokenClassification.from_pretrained(path, revision=revision, **head)
    old = model.base_model.embeddings.token_type_embeddings
    if types > old.num_embeddings:
        new = torch.nn.Embedding(types, old.embedding_dim)
        new.weight.data = old.weight.data[:1].repeat(types, 1)
        model.base_model.embeddings.token_type_embeddings = new
        model.config.type_vocab_size = types
    return model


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
def evaluate(model, rows, pad_id, id2label, tokens=0, device="cpu", half=False, visible=()) -> dict:
    model.eval()
    tp, fp, fn, loss_sum, n = Counter(), Counter(), Counter(), 0.0, 0
    for batch in grouped(rows, 32, tokens, False, random.Random(0)):
        given, labels = tensors(rows, batch, pad_id, device)
        with torch.autocast(device, dtype=torch.float16, enabled=half):
            out = model(**given, labels=labels)
        loss_sum += out.loss.item() * len(batch)
        n += len(batch)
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
    total = [sum(n for t, n in c.items() if t not in visible) for c in (tp, fp, fn)]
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
    ap.add_argument("--tokens", type=int, default=0, help="fill batches with windows of about the same length up to so many tokens, instead of --batch windows")
    ap.add_argument("--half", action="store_true", help="compute in half precision, which a GPU does about twice as fast")
    ap.add_argument("--warmup", type=float, default=0.1)
    ap.add_argument("--max-steps", type=int, default=0, help="stop early, to time a run")
    ap.add_argument("--visible", default="", help="kinds with commas that are trained, but do not count when the best epoch is chosen")
    ap.add_argument("--seed", type=int, default=13)
    # Fine-tuned on KDPII, the model stops masking common words as names but also misses given
    # names said alone. Weighting the name tokens in the loss pushes it back toward finding them.
    ap.add_argument("--name-weight", type=float, default=1.0, help="loss weight of tokens whose label is a name")
    ap.add_argument("--types", type=int, default=0, help="how many kinds of token_type_ids the data has, if more than the model knows")
    ap.add_argument("--soft", help="what a larger model says of the windows of train.jsonl and more.jsonl. The latter have no labels and are only used with it.")
    ap.add_argument("--soft-share", type=float, default=0.5, help="how much of the loss comes from the larger model")
    args = ap.parse_args()

    torch.manual_seed(args.seed)
    rng = random.Random(args.seed)
    torch.set_num_threads(os.cpu_count() or 4)
    device = "cuda" if torch.cuda.is_available() else "cpu"
    half = args.half and device == "cuda"
    print(f"device {device}")
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    tok = AutoTokenizer.from_pretrained(args.init, revision=args.revision)
    # A model that has not been trained on any kinds yet gets the ones the data is labelled with
    kinds = Path(args.data) / "labels.json"
    names = json.loads(kinds.read_text(encoding="utf-8")) if kinds.exists() else []
    head = {"id2label": dict(enumerate(names)), "label2id": {n: i for i, n in enumerate(names)}} if names else {}
    model = load_model(args.init, args.revision, args.types, **head)
    model.to(device)
    id2label = model.config.id2label
    weights = torch.tensor([args.name_weight if id2label[i].endswith("-NAME") else 1.0 for i in range(len(id2label))], device=device)
    train = load(Path(args.data) / "train.jsonl")
    soft = torch.load(args.soft, mmap=True) if args.soft else None
    if soft:
        train += load(Path(args.data) / "more.jsonl")

    def loss_of(logits, labels, batch):
        """Cross entropy with the labels, and with what the larger model says of each token"""
        flat, gold = logits.view(-1, logits.size(-1)).float(), labels.view(-1)
        hard = F.cross_entropy(flat, gold, weight=weights, ignore_index=-100, reduction="sum") / weights[gold[gold >= 0]].sum().clamp(min=1)
        if not soft:
            return hard
        # At twice the temperature, so that also its second and third choice count
        said = pad_sequence([soft["logits"][soft["starts"][j] : soft["starts"][j + 1]] for j in batch], batch_first=True, padding_value=float("nan")).to(device).float().view(-1, logits.size(-1))
        real = ~said[:, 0].isnan()
        taught = 4 * F.kl_div(F.log_softmax(flat[real] / 2, -1), F.log_softmax(said[real] / 2, -1), log_target=True, reduction="batchmean")
        return hard * (1 - args.soft_share) + taught * args.soft_share

    valids = {p.stem: load(p) for p in sorted(Path(args.data).glob("valid*.jsonl"))}

    def score() -> tuple[float, dict]:
        results = {name: evaluate(model, rows, tok.pad_token_id, id2label, args.tokens, device, half, args.visible.split(",")) for name, rows in valids.items()}
        for name, r in results.items():
            print(f"  {name}: f1 {r['f1']:.4f} fp {r['fp']} fn {r['fn']} loss {r['loss']:.4f}")
        return sum(r["f1"] for r in results.values()) / len(results), results

    # With --tokens the number of batches changes a little from epoch to epoch
    full = len(grouped(train, args.batch, args.tokens, True, random.Random(0))) * args.epochs
    total = args.max_steps or full
    warmup = int(total * args.warmup)

    no_decay = ("bias", "LayerNorm.weight", "norm.weight")
    groups = [
        {"params": [p for n, p in model.named_parameters() if not any(k in n for k in no_decay)], "weight_decay": 0.01},
        {"params": [p for n, p in model.named_parameters() if any(k in n for k in no_decay)], "weight_decay": 0.0},
    ]
    opt = torch.optim.AdamW(groups, lr=args.lr)
    sched = torch.optim.lr_scheduler.LambdaLR(
        opt, lambda s: (s + 1) / max(1, warmup) if s < warmup else max(0.0, (total - s) / max(1, total - warmup))
    )

    scaler = torch.amp.GradScaler(device, enabled=half)

    log = open(out / "log.jsonl", "a", encoding="utf-8")
    print("before:")
    started = time.time()
    before, results = score()
    scoring = time.time() - started
    log.write(json.dumps({"step": 0, "score": before, **results}, ensure_ascii=False) + "\n")
    # The score of a head with random weights says nothing
    best, step, wrong, started = -1.0 if names else before, 0, 0, time.time()
    model.train()
    for epoch in range(args.epochs):
        order = grouped(train, args.batch, args.tokens, True, rng)
        if args.max_steps:  # The longest windows need the most memory: a trial shows whether they fit
            order.insert(0, max(order, key=lambda batch: max(len(train[j]["input_ids"]) for j in batch)))
        for batch in order:
            given, labels = tensors(train, batch, tok.pad_token_id, device)
            with torch.autocast(device, dtype=torch.float16, enabled=half):
                logits = model(**given).logits
            loss = loss_of(logits, labels, batch)
            scaler.scale(loss).backward()
            scaler.unscale_(opt)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt)
            scaler.update()
            sched.step()
            opt.zero_grad()
            step += 1
            if step == 10:  # The first steps are slow and say little about the others
                tenth = time.time()
            if step % 50 == 0:
                rate = (time.time() - started) / step
                print(f"step {step}/{total} loss {loss.item():.4f} {rate:.2f}s/step, about {rate * (total - step) / 60:.0f} min left")
                wrong = 0 if math.isfinite(loss.item()) else wrong + 1
                if wrong == 3:
                    raise SystemExit("The loss is no number any more, so the model does not learn")
            if args.max_steps and step >= args.max_steps:
                break
        if step > 10 and step == args.max_steps:
            loss.item()  # A GPU is behind: wait for it
            hours = ((time.time() - tenth) / (step - 10) * full + scoring * (args.epochs + 1)) / 3600
            print(f"all {full} steps would take about {hours:.1f} hours")
        print(f"epoch {epoch + 1}:")
        now, results = score()
        print(f"  mean f1 {now:.4f}")
        log.write(json.dumps({"step": step, "epoch": epoch + 1, "score": now, **({"hours": hours} if step == args.max_steps > 10 else {}), **results}, ensure_ascii=False) + "\n")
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
