"""What the data scripts share: paths, the window size and how sentences are packed into windows."""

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
