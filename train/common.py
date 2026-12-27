"""What the data scripts share: paths, the window size and how sentences are packed into windows."""

import hashlib
import http.client
import re
import unicodedata
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXTERNAL = ROOT / "eval" / "external"

# Hahoe sends the model at most this many characters at a time (packages/ko/src/align.ts chunkText)
MAX_CHARS = 300

# A char label is None (not personal data), IGNORE (left out of the loss) or (type, entity number)
IGNORE = "IGNORE"

# The model fine-tuning starts from, and labels BC Card text with: the one Hahoe shipped before its own
ORIGINAL_ID = "atonlee/koelectra-ko-pii-ner"
ORIGINAL_REVISION = "1e75c01e707232401883cf364151bbe2e560c708"
ORIGINAL = ROOT / "train" / "out" / "original"
# SHA-256 of each file at ORIGINAL_REVISION
ORIGINAL_FILES = {
    "config.json": "65b1c2e17c4eb6d4f5be29e4374784a03c7b886229af948757e55f3b79444a23",
    "model.safetensors": "e3ed229e2bc4299c98624f0a5bfc9c15e2d9942295dc2eba8a67105e628e92dc",
    "tokenizer.json": "9bc85a2412ae3694bffac69cb152a9aafd59fd0357e540a343fa9daa62099c38",
    "tokenizer_config.json": "9cd988573a9588a6085cd353eeefa09b803dba75b03f58d0c1d302aad3078193",
    "onnx/model_quantized.onnx": "9eadc789f994ecc59cecafb9ac159a5e9799b389ef3ced0f7a2c76a9f99103f0",
}


def fetch(folder, repo, revision, files):
    """Files of a Hugging Face repository, {name: SHA-256}, downloaded once into the folder and checked"""
    for name, sha in files.items():
        path = folder / name
        if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == sha:
            continue
        url = f"https://huggingface.co/{repo}/resolve/{revision}/{name}"
        print(f"Downloading {url}", flush=True)
        for left in (2, 1, 0):
            try:
                data = urllib.request.urlopen(url, timeout=60).read()
                break
            except (OSError, http.client.HTTPException):
                if not left:
                    raise
        if hashlib.sha256(data).hexdigest() != sha:
            raise SystemExit(f"{url} does not match the pinned SHA-256")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return folder


def original(*names):
    """The original model's files in train/out/original"""
    return fetch(ORIGINAL, ORIGINAL_ID, ORIGINAL_REVISION, {name: ORIGINAL_FILES[name] for name in names})


def pack(pieces):
    """Join (text, char labels) pieces with newlines into windows of at most MAX_CHARS characters.

    A piece longer than MAX_CHARS becomes a window of its own."""
    text, labels = "", []
    for piece, chars in pieces:
        if text and len(text) + 1 + len(piece) > MAX_CHARS:
            yield text, labels
            text, labels = "", []
        if text:
            text, labels = text + "\n", labels + [None]
        text, labels = text + piece, labels + chars
    if text:
        yield text, labels


def chunks(text: str, most: int = MAX_CHARS):
    """(start, piece) as Hahoe cuts text for the model (packages/ko/src/align.ts chunkText), `most` characters at a time"""

    def last_end(window: str, pattern: str, least: int) -> int | None:
        ends = [m.end() for m in re.finditer(pattern, window) if m.end() >= least]
        return ends[-1] if ends else None

    s = 0
    while s < len(text):
        e = min(len(text), s + most)
        if e < len(text):
            window = text[s:e]
            least = max(1, most // 2)
            cut = last_end(window, r"\n", least) or last_end(window, r"[.!?。]\s", least) or last_end(window, r"\s", least) or last_end(window, r"""[,;|"'<>()\[\]{}]""", least)
            if cut is not None:
                e = s + cut
        e = max(e, s + 1)
        if text[s:e].strip():
            yield s, text[s:e]
        s = e


def token_labels(enc, labels: list, text: str = "") -> list[str | None]:
    """BIO label of each token from the char labels; None leaves the token out of the loss.

    A tokenizer that keeps the space before a word in its token needs the text, to find where the word starts."""
    out, prev = [], None
    for start, end in enc["offset_mapping"]:
        while start < end and text[start : start + 1].isspace():
            start += 1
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


# How many different values token_types gives
TOKEN_TYPES = 12


def token_types(text: str, offsets) -> list[int]:
    """How the word of each token is written and what stands before it (packages/ko/src/align.ts tokenTypes).

    An uncased tokenizer drops both, and they say much about names. A model for English gets them as token_type_ids:
    0 to 3 for a word without capitals, with a first one, all in capitals, or with one inside (iPhone), 4 more at the
    start of a line, 8 more after a gap as between the columns of a table."""
    group = [unicodedata.category(c) for c in text]
    out = []
    for start, end in offsets:
        if start == end:  # [CLS], [SEP]
            out.append(0)
            continue
        a, b = start, start
        while a and group[a - 1][0] in "LM":
            a -= 1
        while b < len(text) and group[b][0] in "LM":
            b += 1
        letters = [g for g in group[a:b] if g[0] == "L"] if b > start else []
        capitals = letters.count("Lu")
        written = 0 if not capitals else 2 if capitals == len(letters) > 1 else 1 if letters[0] == "Lu" else 3
        gap = start
        while gap and text[gap - 1].isspace():
            gap -= 1
        before = text[gap:start]
        out.append(written + (4 if not gap or "\n" in before else 8 if "\t" in before or len(before) > 1 else 0))
    return out
