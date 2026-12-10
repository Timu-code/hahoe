"""What the data scripts share: paths, the window size and how sentences are packed into windows."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EXTERNAL = ROOT / "eval" / "external"

# Hahoe sends the model at most this many characters at a time (packages/ko/src/align.ts chunkText)
MAX_CHARS = 300

# A char label is None (not personal data), IGNORE (left out of the loss) or (type, entity number)
IGNORE = "IGNORE"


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
            cut = last_end(window, r"\n", least) or last_end(window, r"[.!?。]\s", least) or last_end(window, r"\s", least)
            if cut is not None:
                e = s + cut
        e = max(e, s + 1)
        if text[s:e].strip():
            yield s, text[s:e]
        s = e
