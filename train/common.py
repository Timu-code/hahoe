"""What the data scripts share: paths, the window size and how sentences are packed into windows."""

import hashlib
import re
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


def original(*names):
    """The original model's files in train/out/original, downloaded once and checked"""
    for name in names:
        path, sha = ORIGINAL / name, ORIGINAL_FILES[name]
        if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == sha:
            continue
        url = f"https://huggingface.co/{ORIGINAL_ID}/resolve/{ORIGINAL_REVISION}/{name}"
        print(f"Downloading {url}")
        data = urllib.request.urlopen(url).read()
        if hashlib.sha256(data).hexdigest() != sha:
            raise SystemExit(f"{url} does not match the pinned SHA-256")
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    return ORIGINAL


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
            cut = last_end(window, r"\n", least) or last_end(window, r"[.!?。]\s", least) or last_end(window, r"\s", least) or last_end(window, r"""[,;|"'<>()\[\]{}]""", least)
            if cut is not None:
                e = s + cut
        e = max(e, s + 1)
        if text[s:e].strip():
            yield s, text[s:e]
        s = e
