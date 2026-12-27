"""Windows made from our own sentences: messages and forms with personal data, sentences without any, and words that
only look like a name. Every time a sentence is used its names and numbers are new, so the model learns the place
they stand in and not the values.

Marks and slots become character labels: None is not personal data, IGNORE is left out of the loss, and (type, n)
is one value.
"""

import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import traps  # noqa: E402
import values as v  # noqa: E402
from common import IGNORE  # noqa: E402

TITLE = re.compile(rf"\b(?:{v.TITLES}|the)\.? $", re.I)
CITIES = [c for c, _, _ in v.US] + [c for c, _ in v.UK] + [c for c, _, _ in v.CANADA]


def blocks(name):
    return (HERE / name).read_text(encoding="utf-8").strip().split("\n\n")


def company(r, names):
    kind = v.pick(r, traps.NAMED[0][1])
    return kind.format(L=names.last(r), L2=names.last(r), L3=names.last(r), F=names.first(r))


# What a slot of fields.txt, or a mark of messages.txt, is filled with: its type and a function of (random, names)
SLOTS = {
    "name": ("NAME", lambda r, n: n.full(r)), "first": ("NAME", lambda r, n: n.first(r)), "last": ("NAME", lambda r, n: n.last(r)), "nick": ("NAME", lambda r, n: n.nick(r) if r.random() < 0.7 else n.first(r).lower()),
    "NAME": ("NAME", lambda r, n: n.full(r).upper()), "FIRST": ("NAME", lambda r, n: n.first(r).upper()), "LAST": ("NAME", lambda r, n: n.last(r).upper()), "ilast": ("NAME", lambda r, n: f"{v.pick(r, v.UPPER)}. {n.last(r)}"),
    "phone": ("PHONE", lambda r, n: v.phone(r)), "email": ("EMAIL", v.email), "address": ("ADDRESS", v.address), "zip": ("ZIPCODE", lambda r, n: v.zipcode(r)), "dob": ("BIRTHDATE", lambda r, n: v.birthdate(r)),
    "ssn": ("NATIONAL_ID", lambda r, n: v.ssn(r)), "nino": ("NATIONAL_ID", lambda r, n: v.nino(r)), "sin": ("NATIONAL_ID", lambda r, n: v.sin(r)), "aadhaar": ("NATIONAL_ID", lambda r, n: v.aadhaar(r)), "nric": ("NATIONAL_ID", lambda r, n: v.nric(r)), "nhs": ("NATIONAL_ID", lambda r, n: v.nhs(r)),
    "natid": ("NATIONAL_ID", lambda r, n: v.national_id(r)), "uszip": ("ZIPCODE", lambda r, n: v.zipcode(r, "US")), "ukzip": ("ZIPCODE", lambda r, n: v.zipcode(r, "UK")), "passport": ("PASSPORT", lambda r, n: v.passport(r)), "license": ("DRIVER_LICENSE", lambda r, n: v.driver_license(r)),
    "card": ("CARD_NUMBER", lambda r, n: v.card(r)), "expiry": ("CARD_EXPIRY", lambda r, n: v.expiry(r)), "cvc": ("CVC", lambda r, n: v.cvc(r)), "account": ("ACCOUNT_NUMBER", lambda r, n: v.account(r)), "iban": ("ACCOUNT_NUMBER", lambda r, n: v.iban(r)),
    "password": ("SECRET", lambda r, n: v.password(r)), "pin": ("SECRET", lambda r, n: v.pin(r)), "key": ("SECRET", lambda r, n: v.key(r)), "modelkey": ("SECRET", lambda r, n: v.key(r, "model")), "cloudkey": ("SECRET", lambda r, n: v.key(r, "cloud")), "gitkey": ("SECRET", lambda r, n: v.key(r, "git")), "recovery": ("SECRET", lambda r, n: v.recovery_code(r)),
    "user": ("USER_ID", v.username), "handle": ("USER_ID", v.handle), "discord": ("USER_ID", v.discord), "genid": ("GENERIC_ID", lambda r, n: v.generic_id(r)),
    "plate": ("VEHICLE_NUMBER", lambda r, n: v.plate(r)), "vin": ("VEHICLE_NUMBER", lambda r, n: v.vin(r)), "ip": ("IP_ADDRESS", lambda r, n: v.ip(r)), "url": ("URL", v.url), "linkedin": ("URL", v.linkedin), "religion": ("ATTRIBUTE", lambda r, n: v.pick(r, v.RELIGIONS)), "blood": ("ATTRIBUTE", lambda r, n: v.pick(r, v.BLOOD)),
    # Not masked: a kind that stays visible, or no kind at all
    "date": ("DATE", lambda r, n: v.date(r)), "company": ("ORGANIZATION", company), "city": ("PLACE", lambda r, n: v.pick(r, CITIES)), "street": ("PLACE", v.street),
    "order": (None, lambda r, n: v.order(r)), "tracking": (None, lambda r, n: v.tracking(r)), "page": (None, lambda r, n: v.page(r)),
    "amount": (None, lambda r, n: v.amount(r)), "version": (None, lambda r, n: v.version(r)), "part": (None, lambda r, n: v.part(r)), "commit": (None, lambda r, n: v.commit(r)), "uuid": (None, lambda r, n: v.uuid(r)), "isbn": (None, lambda r, n: v.isbn(r)), "port": (None, lambda r, n: v.port(r)),
}
# The slot for each mark of messages.txt that is not a name
MARKS = {"PHONE": "phone", "EMAIL": "email", "ADDRESS": "address", "ZIPCODE": "zip", "BIRTHDATE": "dob", "NATIONAL_ID": "ssn", "PASSPORT": "passport", "DRIVER_LICENSE": "license", "CARD_NUMBER": "card", "CARD_EXPIRY": "expiry", "CVC": "cvc", "ACCOUNT_NUMBER": "account", "USER_ID": "user", "GENERIC_ID": "genid", "IP_ADDRESS": "ip", "URL": "url"}
# Kinds that stay as they are written, since the sentence is about that place or day
KEPT = {"ORGANIZATION", "PLACE", "DATE"}


class Builder:
    """A text put together piece by piece, with a label for each character"""

    def __init__(self):
        self.text, self.labels, self.n = "", [], 0

    def add(self, piece, kind=None):
        self.n += 1
        label = kind if kind in (None, IGNORE) else (kind, self.n)
        self.text += piece
        self.labels += [label] * len(piece)

    def done(self):
        return self.text, self.labels


def like(old, new):
    """The new value in the same case as the old one: maya -> imani, MAYA -> IMANI"""
    return new.lower() if old == old.lower() else new.upper() if old == old.upper() and len(old) > 2 else new


def another_name(r, names, old, before):
    """A name of the same form: one word, a full name, "Last, First", or an initial and a last name"""
    if ", " in old:
        return f"{names.last(r)}, {names.first(r)}"
    if re.match(r"[A-Z]\. ", old):
        return f"{v.pick(r, v.UPPER)}. {names.last(r)}"
    if " " in old:
        return names.full(r)
    if TITLE.search(before) or before.endswith(","):  # Mr. Baker, or the second column of a table
        return names.last(r)
    if old == old.lower():
        return names.nick(r) if r.random() < 0.5 else names.first(r)
    return names.nick(r).capitalize() if r.random() < 0.15 else names.first(r)


def message(r, names, marked, keep=0.2):
    """A message of messages.txt with other names and numbers.

    A name stays when the message plays with it (Will will call, or a mark ⟦=NAME|...⟧), and in some of the copies."""
    unmarked = re.sub(r"⟦[^⟧]*⟧", " ", marked).lower()
    stay, given, b, end = r.random() < keep, {}, Builder(), 0
    for m in re.finditer(r"⟦(=?)([^|⟧]+)\|([^⟧]+)⟧", marked):
        fixed, kind, old = bool(m[1]), m[2], m[3]
        b.add(marked[end : m.start()])
        end = m.end()
        if kind == "?" or kind in KEPT:
            b.add(old, IGNORE if kind == "?" else kind)
            continue
        new = given.get((kind, old))
        if new is None:
            if kind == "NAME":
                fixed = fixed or stay or re.search(rf"\b{re.escape(old.lower())}\b", unmarked) or marked[end : end + 2] == "' " or "''" in old
                # Pinheiro after Marcelo Pinheiro is the same family
                family = next((full.split()[-1] for (k, o), full in given.items() if k == "NAME" and " " in o and "," not in o and o.split()[-1] == old), None)
                new = old if fixed else family or like(old, another_name(r, names, old, b.text))
            elif kind == "SECRET":
                new = v.pin(r) if old.isdigit() else v.password(r) if len(old) < 20 else v.key(r, "git" if "GIT" in b.text else None)
            elif kind == "ATTRIBUTE":
                new = v.pick(r, v.BLOOD if old in v.BLOOD else v.RELIGIONS)
            elif kind == "VEHICLE_NUMBER":
                new = v.vin(r) if len(old) == 17 else v.plate(r)
            elif kind == "USER_ID" and re.search(r"[@#]", old):
                new = v.handle(r, names) if old[0] == "@" else v.discord(r, names)
            elif kind == "ACCOUNT_NUMBER" and re.match(r"[A-Z]{2}\d\d ", old):
                new = v.iban(r, old[:2])
            elif kind == "IP_ADDRESS":
                new = v.ip(r, short=b.text.endswith("/") or marked[end : end + 1] in (":", "/"))
            else:
                new = SLOTS[MARKS[kind]][1](r, names)
            given[kind, old] = new
        b.add(new, kind)
    b.add(marked[end:])
    return b.done()


def slots(r, names, template, extra=None):
    """A template with its slots filled; a slot named twice gets the same value both times"""
    b, end, given = Builder(), 0, dict(extra or {})
    for m in re.finditer(r"\{([A-Za-z]+?)(\d?)\}", template):
        if m[1] not in SLOTS and m[0][1:-1] not in given:
            continue
        b.add(template[end : m.start()])
        end = m.end()
        slot = m[0][1:-1]
        if slot not in given:
            kind, make = SLOTS[m[1]]
            value = make(r, names)
            # A value inside quotes or a table row stays on one line
            given[slot] = (value.replace("\n", ", ") if re.search(r"[\"'|;,]$", b.text[-2:]) or m[2] and m[1] == "address" else value, kind)
        value, kind = given[slot]
        # A quote inside the quotes of a query is written twice
        b.add(value.replace("'", "''") if b.text.endswith("'") and re.search(r"\b(?:VALUES|WHERE)\b", b.text) else value, kind)
    b.add(template[end:])
    return b.done()


def trap(r, names, words):
    """A sentence with words that only look like a name, sometimes next to a real one. `words`: those of each group of traps.py to use"""
    if r.random() < 0.3:
        kind, patterns = v.pick(r, traps.NAMED)
        templates = traps.NAMED_ORG if kind == "ORGANIZATION" else traps.NAMED_PLACE
        chosen = [v.pick(r, patterns).format(L=names.last(r), L2=names.last(r), L3=names.last(r), F=names.first(r)) for _ in range(3)]
    else:
        group = v.pick(r, sorted(words))
        _, kind, templates = traps.KINDS[group]
        chosen = r.sample(words[group], min(3, len(words[group])))
        templates = templates if r.random() < 0.75 else traps.ANY
    template = v.pick(r, templates).replace("{N}", "{first}")
    x, y, z = (chosen * 3)[:3]
    return slots(r, names, template, {"x": (x, kind), "y": (y, kind), "z": (z, kind)})


def typed(r, text):
    """The text with the quotes that a phone sets, or without its line breaks as out of a PDF. No character moves."""
    if r.random() < 0.2:
        text = re.sub(r'(^|[\s(\[{:,])"', "\\1“", text).replace('"', "”").replace("'", "’")
    return text.replace("\n", " ") if r.random() < 0.06 else text


def cased(r, text, labels, lower=0.15, upper=0.03):
    """Some texts all in small or all in capital letters, as people also write"""
    k = r.random()
    changed = text.lower() if k < lower else text.upper() if k < lower + upper else text
    return (changed, labels) if len(changed) == len(text) else (text, labels)
