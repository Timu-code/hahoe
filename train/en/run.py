"""Train the English model on a machine with a GPU, in the folder the zip of bundle.py was opened in.

    python run.py                    everything, one training at a time on each GPU
    python run.py --out FOLDER       write there and not in out/ next to this file
    python run.py --max-steps 30     a few steps of each, to see that everything works and how long it will take
    python run.py --hours 10         start only what is done after so many hours, as --max-steps said how long each takes

1. Three large models learn from the labels. They are far too big for a web page.
2. They say what they see in every window, also in those without labels (teach.py).
3. Small models learn from the labels and from what the large ones say.

The base models are downloaded from Hugging Face, 2.1 GB, and checked. Writes results.zip: the best checkpoint of each
small model, in half precision, with the logs of all. train/export.py turns one into the form Hahoe loads.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

from common import TOKEN_TYPES, fetch  # noqa: E402

# In the zip all scripts lie in one folder, in the repository train.py is one up
TRAIN = next(folder / "train.py" for folder in (HERE, HERE.parent) if (folder / "train.py").exists())

VOCABULARY = {
    "tokenizer.json": "ce64fce797c24f68df90b40a3f74f579b336a493db14bd583fd520ea0d8c9a98",
    "tokenizer_config.json": "a025160ef0431f1a392f6f050c1310f4c5d9fb6f275932dbccba73c4d214bf10",
    "vocab.txt": "07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3",
}
# Repository, revision and the SHA-256 of each file. All of them cut text into the same tokens, so they can learn from each other.
BASES = {
    "small": ("google/electra-small-discriminator", "fa8239aadc095e9164941d05878b98afe9b953c3", {
        "config.json": "9708dadc5705ed0b5b8f6a63e723e959fe52b18aceedd9e704d8058739d3747b",
        "pytorch_model.bin": "735154b1a8a78ba97da3c8c53c2e3d1d58b8dec5fa5caf0e144661c8bbe0e787",
        **VOCABULARY,
    }),
    "base": ("google/electra-base-discriminator", "1ae76a97c7e84a4e640876a07453fccd636f0667", {
        "config.json": "0a2f56f315dfa0c24d29126fc645031dedb65789c8ac73df486404501c4cdabb",
        "pytorch_model.bin": "ff381b988006468d184eb8c1c090be15553155daa960587e8d86465969f1a0c1",
    }),
    "large": ("google/electra-large-discriminator", "c13c3df7efadc2162f42588bd28eb4e187d602a5", {
        "config.json": "9df6e6aeb17dbb95a44b31c3ba081dc84478f168ec0d56d1e94e397a8d876ac6",
        "pytorch_model.bin": "070894f07d07a499d73946378afa5548d64aca2418d17e67d398233692497e63",
    }),
    "minilm6": ("nreimers/MiniLM-L6-H384-uncased", "3276f0fac9d818781d7a1327b3ff818fc4e643c0", {
        "config.json": "cef11b3fb3c8f8e213025b03ffa238375381c153c5f6d09c3b69e7941cc1b8a9",
        "pytorch_model.bin": "ab5048f3effe06bccb318ee923df90cba4e918b309a0ac6b00c654ede0768b87",
    }),
    "minilm12": ("microsoft/MiniLM-L12-H384-uncased", "44acabbec0ef496f6dbc93adadea57f376b7c0ec", {
        "config.json": "235fcbb1b55045e08e0e061994023b71089e101d906074f0fd88a1ee8081226e",
        "pytorch_model.bin": "bcc275fe3e183a68e629c55355be77ef51c2ee780990173ca8f8edc65152fae7",
    }),
}  # fmt: skip
# Name of the training, base model, and the options of train.py. A large model needs small steps and small batches.
TEACHERS = [
    ("teacher-large", "large", {"lr": "2e-5", "epochs": 3, "tokens": 4096}),
    ("teacher-large-2", "large", {"lr": "2e-5", "epochs": 3, "tokens": 4096, "seed": 14}),
    ("teacher-base", "base", {"lr": "5e-5", "epochs": 4, "tokens": 8192}),
]
# One small model learns from the labels alone, to see what the large ones add
ALONE = [("small-alone", "small", {"lr": "3e-4", "epochs": 8, "tokens": 8192})]
# In the order of what they tell most, since the time may run out
STUDENTS = [
    ("small", "small", {"lr": "3e-4", "epochs": 24, "tokens": 8192}),
    ("minilm12", "minilm12", {"lr": "1e-4", "epochs": 16, "tokens": 8192}),
    ("small-soft", "small", {"lr": "3e-4", "epochs": 24, "tokens": 8192, "soft-share": 0.9}),
    ("minilm6", "minilm6", {"lr": "1.5e-4", "epochs": 20, "tokens": 8192}),
    ("small-names", "small", {"lr": "3e-4", "epochs": 24, "tokens": 8192, "name-weight": 2}),
]
BEGAN = time.time()
# Kinds Hahoe finds but does not mask: how well they are found does not decide which epoch is kept
VISIBLE = "ORGANIZATION,PLACE,DATE"


def base_file(name, folder, files=None):
    """The folder of a base model, or of some of its files"""
    repo, revision, known = BASES[name]
    return fetch(Path(folder) / f"init-{name}", repo, revision, files or known)


def base_model(name, folder):
    """The folder of a base model, with the vocabulary that all of them share"""
    path, shared = base_file(name, folder), base_file("small", folder, VOCABULARY)
    for file in VOCABULARY:
        if path != shared:
            shutil.copy(shared / file, path / file)
    return path


def printed(out):
    path = out / "stdout.txt"
    return (path.read_text(encoding="utf-8", errors="replace").splitlines() if path.exists() else []) or [""]


def start(name, base, options, gpu, out, args):
    path = out / name
    path.mkdir(parents=True, exist_ok=True)
    (path / "log.jsonl").unlink(missing_ok=True)
    options = {"init": out / f"init-{base}", "data": args.data, "out": path, "types": TOKEN_TYPES, "visible": VISIBLE, **options, "max-steps": args.max_steps}
    command = [sys.executable, TRAIN, "--half", *(x for key, value in options.items() for x in (f"--{key}", value))]
    env = {**os.environ, "PYTHONUNBUFFERED": "1", "PYTHONUTF8": "1", **({} if gpu is None else {"CUDA_VISIBLE_DEVICES": str(gpu)})}
    print(f"{name} starts{'' if gpu is None else f' on GPU {gpu}'}", flush=True)
    with open(path / "stdout.txt", "w", encoding="utf-8") as f:
        return subprocess.Popen([str(c) for c in command], env=env, stdout=f, stderr=subprocess.STDOUT)


def train_all(runs, gpus, out, args):
    """One training at a time on each GPU. Gives back the names of those that worked."""
    waiting, running, done, shown = list(runs), {}, [], time.time()
    takes = json.loads(path.read_text()) if (path := out / "hours.json").exists() else {}
    while waiting or running:
        left = args.hours - (time.time() - BEGAN) / 3600
        if late := [name for name, _, _ in waiting if takes.get(name, 0) > left or left < 0]:
            print("No time left for", ", ".join(late), flush=True)
            waiting = [run for run in waiting if run[0] not in late]
        for gpu in gpus:
            if waiting and gpu not in running:
                name, base, options = waiting.pop(0)
                running[gpu] = name, start(name, base, options, gpu, out, args)
        time.sleep(2)
        for gpu, (name, process) in list(running.items()):
            if process.poll() is not None:
                del running[gpu]
                if process.returncode:
                    print(f"\n=== {name} failed", *printed(out / name)[-25:], sep="\n", flush=True)
                else:
                    done.append(name)
                    print(f"{name} is done: {printed(out / name)[-1]}", flush=True)
        if time.time() - shown > 120:
            shown = time.time()
            for name, _ in running.values():
                print(f"{name}: {printed(out / name)[-1]}", flush=True)
    return done


def epochs(path):
    """What train.py wrote down after each epoch"""
    return [row for row in map(json.loads, (path / "log.jsonl").read_text(encoding="utf-8").splitlines()) if row["step"]]


def score(path):
    return max(row["score"] for row in epochs(path))


def ask(out, done, args):
    """The file with what the large models say of every window, or nothing if there is none to ask or no time to learn from it"""
    scores = {name: score(out / name) for name in done if name.startswith("teacher")}
    print("teachers:", ", ".join(f"{name} {s:.4f}" for name, s in scores.items()) or "none", flush=True)
    if not scores or time.time() - BEGAN > args.hours * 3600:
        return None
    # A teacher that learnt much worse than the others would only confuse the small models
    good = [str(out / name / "best") for name, s in scores.items() if s > max(scores.values()) - (0.01 if not args.max_steps else 1)]
    soft = out / "soft.pt"
    command = [sys.executable, str(HERE / "teach.py"), "--data", args.data, "--out", str(soft), "--max-steps", str(args.max_steps), *good]
    return None if subprocess.run(command).returncode else soft


def hours_of(runs, takes, gpus):
    """How long these trainings take together, each on the first GPU that is free"""
    busy = [0.0] * len(gpus)
    for name, _, _ in runs:
        busy[busy.index(min(busy))] += takes.get(name, 0)
    return max(busy)


def pack(out, done, path):
    import torch
    from transformers import AutoModelForTokenClassification, AutoTokenizer

    with zipfile.ZipFile(path, "w", zipfile.ZIP_STORED) as z:
        for folder in sorted(p for p in out.iterdir() if (p / "log.jsonl").exists()):
            if folder.name in done:
                small = folder / "half"
                AutoModelForTokenClassification.from_pretrained(folder / "best").to(torch.float16).save_pretrained(small)
                AutoTokenizer.from_pretrained(folder / "best").save_pretrained(small)
                for file in sorted(small.iterdir()):
                    z.write(file, f"{folder.name}/{file.name}")
            for file in (folder / "log.jsonl", folder / "stdout.txt"):
                z.write(file, f"{folder.name}/{file.name}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(HERE / "out"))
    ap.add_argument("--data", default=str(HERE / "data"))
    ap.add_argument("--max-steps", type=int, default=0)
    ap.add_argument("--hours", type=float, default=100)
    ap.add_argument("--only", help="names with commas: leave out the other trainings")
    args = ap.parse_args()

    import torch

    out = Path(args.out)
    chosen = lambda runs: [r for r in runs if not args.only or r[0] in args.only.split(",")]
    for base in sorted({r[1] for r in chosen(TEACHERS + ALONE + STUDENTS)}):
        base_model(base, out)
    gpus = [gpu for gpu in os.environ.get("CUDA_VISIBLE_DEVICES", "").split(",") if gpu] or list(range(torch.cuda.device_count())) or [None]
    done = train_all(chosen(TEACHERS + ALONE), gpus, out, args)
    if chosen(STUDENTS) and (soft := ask(out, done, args)):
        done += train_all([(name, base, {**options, "soft": soft}) for name, base, options in chosen(STUDENTS)], gpus, out, args)

    # Whatever went wrong before, the models that are ready are kept
    path = out / "results.zip"
    pack(out, [name for name in done if not name.startswith("teacher")], path)
    print("\nmean f1 on the validation sets")
    for name in done:
        print(f"  {name:14} {score(out / name):.4f}")
    print(f"{path} {path.stat().st_size / 1e6:.0f}MB")
    if args.max_steps > 10:
        takes = {name: epochs(out / name)[-1].get("hours", 0) for name in done}
        (out / "hours.json").write_text(json.dumps(takes))
        hours = sum(hours_of(chosen(runs), takes, gpus) for runs in (TEACHERS + ALONE, STUDENTS))
        print(f"\nThe real training takes about {hours:.1f} hours, and half an hour more between the large and the small models")
    if len(done) < len(chosen(TEACHERS + ALONE + STUDENTS)):
        raise SystemExit("Not every training was done, see above")


if __name__ == "__main__":
    main()
