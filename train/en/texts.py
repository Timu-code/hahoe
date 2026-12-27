"""Windows made from the texts in texts/: whole messages, letters, chats, forms and logs, as people paste them into an AI chat.

Each text is used many times. Unlike own.py, which makes new values for its slots, a value here keeps its form: a phone
number keeps its spaces and a staff number its letters while the digits change, and a name of three words gets another of
three words. The numbers that are nobody's change in the same way, so that only the words around tell the two apart.
"""

import re
import sys
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import own  # noqa: E402
import values as v  # noqa: E402
from common import IGNORE  # noqa: E402

FOLDER = HERE / "texts"
MARK = re.compile(r"⟦([A-Z_]+|\?)\|([^⟦⟧]+)⟧")
PARTICLES = set("de da do dos das del della di du la le los las van von der den ter ten bin bint binti ibn al el ap ab y e of the san".split())
INITIAL = re.compile(r"^(?:[^\W\d_]\.){1,3}[^\W\d_]?$|^[^\W\d_]$|^[A-Z]{2}$")
# Numbers that stay as they are written: a year, a day, a span of numbers, and the name of a format (sha256)
FIXED = re.compile(r"^(?:(?:18|19|20)\d\d|\d{4}[-/]\d\d?[-/]\d\d?(?:T\d+)?|\d\d?[-/]\d\d?(?:[-/]\d{2,4})?|\d\d?[-/][A-Za-z]{3,9}[-/]\d{2,4}|\d{1,3}|[a-z]+\d{1,3})$")
NUMBER = re.compile(r"(?<![\w.,:/@$£€¥₹₦₱+-])(?=[\w/-]*\d{2})[A-Za-z]{0,6}[-_/#]?\d[\w/-]{2,}(?![\w@])")


def texts(part):
    """The texts of all files. One in eight of each is only used for validation."""
    out = []
    for path in sorted(FOLDER.glob("*.txt")):
        found = [t.strip("\n") for t in re.split(r"^===\s*$", path.read_text(encoding="utf-8"), flags=re.M) if t.strip()]
        out += [t for i, t in enumerate(found) if (i % 8 == 3) == (part == "valid")]
    return out


def written_names(marked):
    """The names in the texts by the number of their words. They have forms the public data lacks."""
    pool = defaultdict(set)
    for text in marked:
        for kind, value in MARK.findall(text):
            words = value.split()
            if kind == "NAME" and not re.search(r"[,.()\"\d]", value) and all(w[0].isupper() or w in PARTICLES for w in words) and not value.isupper():
                pool[len(words)].add(value)
    return {n: sorted(found) for n, found in pool.items()}


def renumbered(r, value, code=True):
    """Other digits in the same places, and now and then other letters in a code. A country code and a leading zero stay."""
    first = re.match(r"\+\d{1,3}|0\d?", value)
    kept = len(first[0]) if first else 0
    letters = code and r.random() < 0.4 and re.search(r"\d", value) and not re.search(r"[A-Za-z]{4}", value)
    out = []
    for i, c in enumerate(value):
        if i >= kept and c.isascii() and c.isdigit():
            out.append(r.choice("123456789" if c != "0" and not (i and value[i - 1].isdigit()) else "0123456789"))
        elif letters and c.isascii() and c.isalpha():
            out.append(r.choice(v.UPPER if c.isupper() else v.LOWER))
        else:
            out.append(c)
    return "".join(out)


def other_names(r, names, pool, marks, unmarked, keep):
    """For each word of the names in a text the word that takes its place, the same wherever it stands"""
    new = {}
    for value in sorted({m[2] for m in marks if m[1] == "NAME"}, key=lambda x: -len(x)):
        words = re.findall(r"[^\s,]+", value)
        real = [w for w in words if w.lower() not in PARTICLES and not INITIAL.match(w)]
        # The text plays with the name, or it stands without its mark in a link or a login
        if keep or any(w.lower() in unmarked for w in real):
            for w in words:
                new.setdefault(w.lower(), w)
            continue
        same = pool.get(len(words))
        firsts, lasts, _ = names.group(r)
        borrowed = v.pick(r, same).split() if same and r.random() < 0.35 and "," not in value and len(real) == len(words) else None
        for i, w in enumerate(words):
            if w.lower() in new:
                continue
            if borrowed:
                new[w.lower()] = borrowed[i]
            elif w.lower() in PARTICLES:
                new[w.lower()] = w
            elif INITIAL.match(w):
                new[w.lower()] = re.sub(r"[^\W\d_]", lambda _: v.pick(r, v.UPPER), w)
            else:
                last = len(words) > 1 and (i == 0 if "," in value else i == len(words) - 1)
                new[w.lower()] = v.pick(r, lasts) if last else names.nick(r).capitalize() if len(words) == 1 and r.random() < 0.1 else v.pick(r, firsts)
    return new


def cased(old, new):
    """The new word written as the old one is: maya -> imani, MAYA -> IMANI"""
    if old == old.lower():
        return new.lower()
    return new.upper() if len(old) > 1 and old == old.upper() and "." not in old else new


def variant(r, names, pool, marked, keep=0.3):
    """One of the texts with other names and numbers, and the label of each of its characters"""
    marks = list(MARK.finditer(marked))
    unmarked = set(re.findall(r"[^\W\d_]{3,}", MARK.sub(" ", marked).lower()))
    stays = r.random() < keep
    new_words = other_names(r, names, pool, marks, unmarked, stays)
    given, b, end = {}, own.Builder(), 0
    numbers = r.random() < 0.7

    def plain(text):
        """Text without a mark. Its longer numbers change too, the same number always to the same one."""
        if not numbers:
            return text
        return NUMBER.sub(lambda m: m[0] if FIXED.match(m[0]) else given.setdefault(m[0], renumbered(r, m[0])), text)

    def other(kind, old):
        if kind == "NAME":
            return re.sub(r"[^\s,]+", lambda m: cased(m[0], new_words.get(m[0].lower(), m[0])), old)
        if kind in ("EMAIL", "USER_ID", "URL"):
            new = old
            for word, name in sorted(new_words.items(), key=lambda x: -len(x[0])):
                if len(v.letters(word)) > 2:
                    new = re.sub(re.escape(v.letters(word)), v.letters(name) or word, new, flags=re.I)
            if new != old or r.random() < 0.4:
                return new
            # Nobody in the text has that login or address, so it may be anybody's
            made = {"EMAIL": v.email, "USER_ID": v.username}.get(kind) if re.fullmatch(r"@?[\w.+-]+(?:@[\w-]+\.[\w.-]+)?", old) else None
            return "@" * (old[0] == "@") + made(r, names) if made else renumbered(r, old)
        if kind == "SECRET":
            if old.startswith("{"):
                return own.SLOTS[old[1:-1]][1](r, names)
            k = r.random()
            return old if k < 0.25 else renumbered(r, old) if k < 0.6 or " " in old or re.fullmatch(r"\W?\d+\W?", old) else v.password(r) if len(old) < 24 else v.key(r)
        if kind == "BIRTHDATE":
            return old if r.random() < 0.5 or "\n" in old or not re.search(r"\d{4}", old) else v.birthdate(r)
        if kind == "ADDRESS":
            k = r.random()
            return old if k < 0.25 else renumbered(r, old) if k < 0.75 or "\n" in old else v.address(r, names).replace("\n", ", ")
        if kind == "CARD_NUMBER" and r.random() < 0.5 and len(re.sub(r"\D", "", old)) > 14:
            return v.card(r)
        if kind == "ATTRIBUTE" or kind in own.KEPT:
            return old
        if kind == "IP_ADDRESS":  # The last two of its four numbers. Any digits would make 704.976.5.85.
            return re.sub(r"(?<=\.)\d{1,3}(?![\d.]*\.\d+\.)", lambda _: str(r.randint(1, 254)), old)
        if kind == "CARD_EXPIRY":
            return re.sub(r"^\d\d(\D+(?:20)?)\d\d$", lambda m: f"{r.randint(1, 12):02d}{m[1]}{r.randint(26, 34)}", old)
        return renumbered(r, old, code=kind != "PHONE")  # The letters of a phone number are its extension: x4471

    for m in marks:
        b.add(plain(marked[end : m.start()]))
        end = m.end()
        kind, old = m[1], m[2]
        if kind == "?":
            b.add(old, IGNORE)
        elif stays and kind == "NAME":
            b.add(old, kind)
        else:
            if (kind, old) not in given:
                given[kind, old] = given.get(old) or other(kind, old)
            b.add(given[kind, old], kind)
    b.add(plain(marked[end:]))
    return b.done()
