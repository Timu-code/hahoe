"""Turn the public datasets (public.py), our own sentences and texts (own.py, texts.py) and made-up tables (tables.py)
into token-labelled windows for the English model.

    python train/en/prepare.py                       writes train/out/en/windows/: train-*, more-*, valid-* and check-oasst
    python train/en/prepare.py --only texts,tables   makes those of some sources again
    python train/en/prepare.py --tokens              cuts them into the tokens of the base models (run.py): train/out/en/data/

`more` has no labels: a large model that has learnt from `train` tells the small one what it sees there. The windows have
different lengths, so that Hahoe can choose how much text the model reads at a time.

The kinds are those of the Korean model without the Korean numbers, and NATIONAL_ID for the numbers a state gives a
person. Departments, positions, times and quantities are left out: Hahoe does not mask them, and no data marks them well.

The datasets do not mark everything. Where a public model for English finds a name or a place that they left
unmarked, the text is left out of the loss, so that the model is not taught that it is nothing.
"""

import argparse
import json
import random
import re
import sys
import zlib
from collections import Counter
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import own  # noqa: E402
import public  # noqa: E402
import tables  # noqa: E402
import texts  # noqa: E402
import traps  # noqa: E402
import values as v  # noqa: E402
from common import IGNORE, MAX_CHARS, ROOT, chunks, token_labels, token_types  # noqa: E402

OUT = ROOT / "train" / "out" / "en"
WINDOWS = OUT / "windows"
KINDS = """NAME PHONE EMAIL ADDRESS ZIPCODE BIRTHDATE NATIONAL_ID PASSPORT DRIVER_LICENSE CARD_NUMBER CARD_EXPIRY CVC ACCOUNT_NUMBER
SECRET USER_ID GENERIC_ID VEHICLE_NUMBER IP_ADDRESS URL ATTRIBUTE ORGANIZATION PLACE DATE""".split()
LABELS = ["O", *(f"{p}-{k}" for k in KINDS for p in "BI")]

# Windows of each source in train. There are not as many tweets and posts.
SIZES = {"nemotron": 18000, "gretel": 8000, "kiji": 12000, "tweets": 6000, "wnut": 6000, "oasst": 18000, "own": 28000, "texts": 28000, "tables": 16000}
# Windows without labels, from the documents that are not in train
MORE = {"nemotron": 45000, "gretel": 15000, "oasst": 15000}
VALID = 1200
# The most characters of a window, drawn for each document
LENGTHS = [300, 300, 600, 900, 1200]

# The public model that points at what the datasets left unmarked: onnx-community/bert-small-pii-detection-ONNX, Apache 2.0
SECOND = ROOT / "eval" / "external" / "models" / "public" / "bert-small-pii"
# What it is asked about. Our own sentences mark every name, so there it is asked only for the kinds that stay visible.
ASKED = {"PERSON", "LOCATION", "ORGANIZATION", "DATE_TIME", "PHONE_NUMBER", "EMAIL_ADDRESS", "US_SSN", "CREDIT_CARD", "IP_ADDRESS", "PASSWORD", "US_BANK_NUMBER", "US_DRIVER_LICENSE", "US_PASSPORT"}
VISIBLE = {"LOCATION", "ORGANIZATION", "DATE_TIME"}


class SecondOpinion:
    def __init__(self):
        import onnxruntime as ort
        from tokenizers import Tokenizer

        self.tok = Tokenizer.from_file(str(SECOND / "tokenizer.json"))
        self.tok.no_padding()
        self.tok.enable_truncation(512)
        options = ort.SessionOptions()
        # Several of these run at a time, so none keeps a processor busy with waiting
        options.intra_op_num_threads = 2
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.session = ort.InferenceSession(str(SECOND / "onnx" / "model_quantized.onnx"), options)
        self.inputs = {i.name for i in self.session.get_inputs()}
        self.names = {int(k): n for k, n in json.loads((SECOND / "config.json").read_text(encoding="utf-8"))["id2label"].items()}

    def leave_out(self, text, labels, asked, least=0.5):
        """The char labels, with IGNORE where the model finds one of the kinds asked for in unmarked text"""
        import numpy as np

        enc = self.tok.encode(text)
        ids = np.array([enc.ids], dtype=np.int64)
        feed = {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)}
        logits = self.session.run(None, {k: x for k, x in feed.items() if k in self.inputs})[0][0]
        out = list(labels)
        chances = np.exp(logits - logits.max(-1, keepdims=True))
        chances = chances[:, [i for i, n in self.names.items() if n[2:] in asked]].sum(-1) / chances.sum(-1)
        for (start, end), chance in zip(enc.offsets, chances):
            if chance > least:
                out[start:end] = [IGNORE if c is None else c for c in out[start:end]]
        return out


def document_windows(r, rows):
    """The windows of documents, cut as Hahoe cuts them"""
    for row in rows:
        labels = [None] * len(row["text"])
        for n, (start, end, kind) in enumerate(row["spans"]):
            labels[start:end] = [IGNORE if kind == IGNORE else (kind, n)] * (end - start)
        yield from cut(r, row["text"], labels)


def cut(r, text, labels):
    for start, piece in chunks(text, v.pick(r, LENGTHS)):
        yield piece, labels[start : start + len(piece)]


def sample(r, windows, size):
    """So many of the windows, picked at random without keeping them all in memory"""
    kept = []
    for n, window in enumerate(windows):
        if n < size:
            kept.append(window)
        elif (i := r.randrange(n + 1)) < size:
            kept[i] = window
    return kept


def names_of(part):
    """The names of the public data, as often as they come there, and those of names.txt. Our own sentences for validation get one
    in ten of them, and those for training the others."""
    first, last = [], []
    for source in ("nemotron", "gretel", "kiji"):
        for row in public.rows(source, "train"):
            for start, end, kind in row["spans"]:
                words = row["text"][start:end].split()
                if kind == "NAME" and len(words) in (2, 3) and all(w[0].isupper() and w[1:] and w.replace("-", "").replace("'", "").isalpha() and not w.isupper() for w in words):
                    first.append(words[0])
                    last.append(words[-1])
    keep = lambda names: [n for n in names if (zlib.crc32(n.encode()) % 10 == 0) == (part == "valid")]
    world = []
    for group in own.blocks("names.txt")[1:]:
        title, firsts, lasts = group.split("\n")
        world.append((keep(firsts.split("|")), keep(lasts.split("|")), "last first" in title))
    return v.Names(keep(first), keep(last), [g for g in world if g[0] and g[1]])


def own_windows(r, names, part, count, second):
    """Windows of our own sentences, one or several to a window. One sentence and one word in eight is only used for validation."""
    keep = lambda items: [x for i, x in enumerate(items) if (i % 8 == 3) == (part == "valid")]
    messages, fields, plains = (keep(own.blocks(f)) for f in ("messages.txt", "fields.txt", "plain.txt"))
    words = {group: keep(listed) for group, (listed, _, _) in traps.KINDS.items()}

    def text():
        """A sentence with its char labels, and whether the second opinion is asked about it"""
        k = r.random()
        if k < 0.32:
            return *own.message(r, names, v.pick(r, messages)), True
        if k < 0.66:
            return *own.slots(r, names, v.pick(r, fields)), True
        if k < 0.92:
            return *own.trap(r, names, words), False
        plain = v.pick(r, plains)
        return plain, [None] * len(plain), True

    made = 0
    while made < count:
        parts, most = [text()], v.pick(r, LENGTHS)
        while r.random() < (0.45 if most <= MAX_CHARS else 0.7) and sum(len(p[0]) for p in parts) < most:
            parts.append(text())
        gap = v.pick(r, ["\n", "\n", "\n\n", " "])
        whole, labels = "", []
        for n, (piece, chars, ask) in enumerate(parts):
            if whole:
                whole, labels = whole + gap, labels + [None] * len(gap)
            # The number of a value is only its own within its sentence
            chars = [c if c in (None, IGNORE) else (c[0], (n, c[1])) for c in chars]
            whole, labels = whole + piece, labels + (second.leave_out(piece, chars, VISIBLE) if ask else chars)
        for window in cut(r, *own.cased(r, whole, labels)):
            yield window
            made += 1


def written_windows(r, names, part, count):
    """Windows of the texts in texts/, short ones two or three to a window"""
    marked = texts.texts(part)
    pool, made, order = texts.written_names(marked), 0, []
    while made < count:
        whole, labels, most = "", [], v.pick(r, LENGTHS)
        while not whole or (len(whole) < most / 3 and r.random() < 0.35):
            # Every text once before one comes again
            order = order or r.sample(marked, len(marked))
            text, chars = texts.variant(r, names, pool, order.pop())
            gap = "" if not whole else v.pick(r, ["\n", "\n\n", "\n---\n"])
            whole, labels = whole + gap + text, labels + [None] * len(gap) + [c if c in (None, IGNORE) else (c[0], (len(whole), c[1])) for c in chars]
        for window in cut(r, *own.cased(r, whole, labels, lower=0.05, upper=0.01)):
            yield window
            made += 1


def table_windows(r, names, count):
    made = 0
    while made < count:
        for window in cut(r, *own.cased(r, *tables.table(r, names), lower=0.06, upper=0.02)):
            yield window
            made += 1


def runs(labels):
    """The char labels as spans of (start, end, kind), to keep in a file"""
    out, prev = [], None
    for i, c in enumerate(labels):
        if c is not None and c == prev:
            out[-1][1] = i + 1
        elif c is not None:
            out.append([i, i + 1, c if c == IGNORE else c[0]])
        prev = c
    return out


def windows_of(source, part, size, names, seed):
    """The windows of one source as lines for a file, and how many values of each kind they hold"""
    r = random.Random(f"{source} {part} {seed}")
    if source in ("own", "texts", "tables"):
        found = own_windows(r, names, part, size, SecondOpinion()) if source == "own" else written_windows(r, names, part, size) if source == "texts" else table_windows(r, names, size)
    else:
        rows = public.rows(source, "train" if part == "more" else part)
        # The documents that give windows without labels are not those that give the others
        rows = rows[1::2] if part == "more" else rows[::2] if part == "train" and source in MORE else rows
        found = sample(r, document_windows(r, rows), size)
        if part != "more":
            second = SecondOpinion()
            # Nothing at all is marked in the questions to an AI, so there the smallest doubt counts
            found = [own.cased(r, t, second.leave_out(t, c, ASKED, 0.15 if source == "oasst" else 0.5), lower=0.08, upper=0.02) for t, c in found]
    lines, kinds = [], Counter()
    for text, labels in found:
        spans = runs(labels) if part != "more" else [[0, len(text), IGNORE]]
        kinds.update(k for _, _, k in spans)
        lines.append(json.dumps({"doc": source, "text": own.typed(r, text) if part != "valid" else text, "spans": spans}, ensure_ascii=False) + "\n")
    return lines, kinds


def write_windows(seed, share=1.0, only=()):
    WINDOWS.mkdir(parents=True, exist_ok=True)
    names = {part: names_of(part) for part in ("train", "valid")}
    for part, n in names.items():
        firsts, lasts = ({name for group in (n.common, *n.world) for name in group[i]} for i in (0, 1))
        print(f"{part}: {len(firsts)} first names, {len(lasts)} last names")
    # Questions to an AI say how often the model is wrong, and nothing about what it finds, so train.py does not choose by them
    files = [(f"train-{s}", s, "train", n) for s, n in SIZES.items()] + [(f"more-{s}", s, "more", n) for s, n in MORE.items()]
    files += [(f"{'check' if s == 'oasst' else 'valid'}-{s}", s, "valid", VALID) for s in SIZES]
    with ProcessPoolExecutor(3) as pool:
        jobs = {pool.submit(windows_of, s, part, int(size * share), names.get(part), seed): file for file, s, part, size in files if not only or s in only}
        for job in as_completed(jobs):
            lines, kinds = job.result()
            (WINDOWS / f"{jobs[job]}.jsonl").write_text("".join(lines), encoding="utf-8", newline="\n")
            print(f"  {jobs[job]}: {len(lines)} windows, {dict(kinds.most_common())}", flush=True)


def write_tokens():
    from transformers import AutoTokenizer

    from run import BASES, base_file

    # All files of the base model but its weights
    tok = AutoTokenizer.from_pretrained(base_file("small", OUT, {file: sha for file, sha in BASES["small"][2].items() if file != "pytorch_model.bin"}))
    out = OUT / "data"
    out.mkdir(parents=True, exist_ok=True)
    for old in out.glob("*.json*"):
        old.unlink()
    ids = {name: i for i, name in enumerate(LABELS)}
    # All of train-* go into one file, and so do all of more-*
    files = {path.stem: re.sub(r"^(train|more)-.*", r"\1", path.stem) for path in sorted(WINDOWS.glob("*-*.jsonl"))}
    for name in sorted(set(files.values())):
        stats = Counter()
        with open(out / f"{name}.jsonl", "w", encoding="utf-8", newline="\n") as f:
            for line in (line for stem, into in files.items() if into == name for line in open(WINDOWS / f"{stem}.jsonl", encoding="utf-8")):
                row = json.loads(line)
                labels = [None] * len(row["text"])
                for n, (start, end, kind) in enumerate(row["spans"]):
                    labels[start:end] = [IGNORE if kind == IGNORE else (kind, n)] * (end - start)
                enc = tok(row["text"], return_offsets_mapping=True, truncation=True, max_length=512)
                gold = token_labels(enc, labels, row["text"])
                stats["windows"] += 1
                stats["tokens"] += len(gold)
                stats["labelled"] += sum(g not in (None, "O") for g in gold)
                stats["left out"] += sum(g is None for g in gold)
                f.write(json.dumps({"input_ids": enc["input_ids"], "token_type_ids": token_types(row["text"], enc["offset_mapping"]), "labels": [-100 if g is None else ids[g] for g in gold]}, separators=(",", ":")) + "\n")
        print(f"{name}: {dict(stats)}", flush=True)
    # Last of all: bundle.py takes it as the sign that nothing is missing
    (out / "labels.json").write_text(json.dumps(LABELS), encoding="utf-8")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--tokens", action="store_true", help="cut the windows into tokens")
    ap.add_argument("--seed", type=int, default=13)
    ap.add_argument("--share", type=float, default=1.0, help="make only this share of the windows, for a trial")
    ap.add_argument("--only", default="", help="sources with commas: make only their windows again")
    args = ap.parse_args()
    if args.tokens:
        write_tokens()
    else:
        write_windows(args.seed, args.share, [s for s in args.only.split(",") if s])
