"""Write down what large models say of every window of train.jsonl and more.jsonl, for train.py --soft.

    python train/en/teach.py --data DATA --out soft.pt TEACHER [TEACHER ...]

A small model learns more from this than from the labels alone: it sees how sure the large ones are, and what they find in
the windows without labels. What several teachers say is averaged. Each works on a GPU of its own if there are enough.
"""

import argparse
import queue
import random
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import torch
from transformers import AutoModelForTokenClassification

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

from train import grouped, load, tensors  # noqa: E402


@torch.no_grad()
def says(teacher, rows, starts, tokens, device, most):
    """The logits of one model for each token of the rows, one row after the other"""
    model = AutoModelForTokenClassification.from_pretrained(teacher).to(device).eval()
    out = torch.zeros(starts[-1], model.config.num_labels, dtype=torch.float16)
    batches = grouped(rows, 32, tokens, False, random.Random(0))[: most or None]
    for n, batch in enumerate(batches):
        given, _ = tensors(rows, batch, 0, device)
        with torch.autocast(device.split(":")[0], dtype=torch.float16, enabled=device != "cpu"):
            logits = model(**given).logits
        for row, j in zip(logits.half().cpu(), batch):
            out[starts[j] : starts[j + 1]] = row[: starts[j + 1] - starts[j]]
        if n % 200 == 0:
            print(f"{Path(teacher).parent.name}: {n}/{len(batches)}", flush=True)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("teachers", nargs="+")
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--tokens", type=int, default=16384)
    ap.add_argument("--max-steps", type=int, default=0, help="read only so many batches, to see that everything works")
    args = ap.parse_args()

    rows = load(Path(args.data) / "train.jsonl") + load(Path(args.data) / "more.jsonl")
    starts = torch.tensor([0] + [len(r["input_ids"]) for r in rows]).cumsum(0)
    gpus = [f"cuda:{i}" for i in range(torch.cuda.device_count())] or ["cpu"]
    free = queue.SimpleQueue()
    for gpu in gpus:
        free.put(gpu)

    def asked(teacher):
        gpu = free.get()
        try:
            return says(teacher, rows, starts, args.tokens, gpu, args.max_steps)
        finally:
            free.put(gpu)

    with ThreadPoolExecutor(len(gpus)) as pool:
        said = list(pool.map(asked, args.teachers))
    total = said[0]
    for i in range(0, len(total), 1 << 20):  # in parts, since the sum needs twice the memory
        part = torch.stack([s[i : i + (1 << 20)].float() for s in said]).mean(0)
        if not part.isfinite().all():
            raise SystemExit("A large model gives numbers that are none, so nothing can be learnt from it")
        total[i : i + (1 << 20)] = part.half()
    # No label ever told the large models what to say of [CLS] and [SEP], and train.py passes over these
    total[starts[:-1]] = total[starts[1:] - 1] = float("nan")
    torch.save({"starts": starts, "logits": total}, args.out)
    print(f"{args.out}: {len(rows)} windows, {len(total)} tokens")


if __name__ == "__main__":
    main()
