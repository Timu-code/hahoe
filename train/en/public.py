"""The public datasets the English model learns from, with their labels turned into Hahoe's kinds.

  nemotron   nvidia/Nemotron-PII, CC BY 4.0: long documents of many trades, written around made-up people
  gretel     gretelai/gretel-pii-masking-en-v1, Apache 2.0: short records with many kinds of numbers
  kiji       DataikuNLP/kiji-pii-training-data, Apache 2.0: chats, mails and letters (its English part)
  tweets     GateNLP/broad_twitter_corpus, CC BY 4.0: tweets, with the names in them marked by people
  wnut       leondz/emerging_entities_17, CC BY 4.0: posts and comments, marked in the same way
  oasst      OpenAssistant/oasst1, Apache 2.0: what people asked an AI and what others answered, without any marks

Save the files named below under eval/external/en/ and convert them once with pandas and pyarrow (Anaconda has both):

    python train/en/public.py        writes eval/external/en/<name>-<part>.jsonl

A row is {"id", "text", "spans": [[start, end, kind]]}. IGNORE is left out of the loss: text that one dataset calls
personal data and Hahoe leaves open (an age, a sort code, the address of a network card).
"""

import ast
import hashlib
import html
import json
import re
import sys
from collections import Counter
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

from common import EXTERNAL, IGNORE  # noqa: E402
from values import TITLES  # noqa: E402

DATA = EXTERNAL / "en"
HUB = "https://huggingface.co/datasets/{}/resolve/{}/{}"
# Name and part: repository, revision, file and its SHA-256
FILES = {
    ("nemotron", "train"): ("nvidia/Nemotron-PII", "b70ffaf5ff39e079776134c5bf4381f00a9fd1ed", "data/train-00000-of-00001.parquet", "9cb1a88c339ab84ddbc35ccdde4f6bb713300f5585881f9e02b8db1e0dfdbece"),
    ("gretel", "train"): ("gretelai/gretel-pii-masking-en-v1", "e06eb1499ca8d54470f085021cd8e54f9efac7fd", "data/train-00000-of-00001.parquet", "93169003eaa23d0499dbbe26794514216af22bc1bbee71b7b1e1f23edca5ce79"),
    ("gretel", "valid"): ("gretelai/gretel-pii-masking-en-v1", "e06eb1499ca8d54470f085021cd8e54f9efac7fd", "data/validation-00000-of-00001.parquet", "3de64be0dddd0dc8a6a1a1368533cc1efe8a9ec290f87feaa064e4e78a5d22b8"),
    ("kiji", "train"): ("DataikuNLP/kiji-pii-training-data", "0275550f0b1f1b8f2dc9356fd31ac1c788b8228b", "data/train-00000-of-00001.parquet", "9b37af7eea2718af8cb6696fbe01a4bfd01dc6160716c272c2ce0835e71846de"),
    ("kiji", "valid"): ("DataikuNLP/kiji-pii-training-data", "0275550f0b1f1b8f2dc9356fd31ac1c788b8228b", "data/test-00000-of-00001.parquet", "916c63792345bf3c2e0888941b3d14526c43b7c7fe8af60e0d283fed71b1234d"),
}
TWEETS = ("GateNLP/broad_twitter_corpus", "d766cb8a7497d0d507d81f5f681a8d58deedf495")
# h.conll is the part its makers set aside for development; f.conll, their test part, is not used
TWEET_FILES = {"train": ["train/a.conll", "train/b.conll", "train/e.conll", "train/g.conll"], "valid": ["dev/h.conll"]}
# The training and the development part of WNUT-17. Its test part is one of the test sets (eval/en.ts).
WNUT = ("leondz/emerging_entities_17", "e52a2d2a71ac1a051ca2d532eef28653c5c02603")
WNUT_FILES = {
    "wnut17train.conll": "731820e13f71af324c6b55a1575ec2ce59fbaa2a0806f8f0400b98d56cd6a7a5",
    "emerging.dev.conll": "e053b752b8155113ca66e7db08af5f2f5f43ab993694e4774f1ec5bad42312d8",
}
OASST = ("OpenAssistant/oasst1", "fdf72ae0827c1cda404aff25b6603abec9e3399b", "2023-04-12_oasst_ready.messages.jsonl.gz", "286a6e9a5a413b3272ae9c0b5a20d327983dea1c24342ae28cb244a6da65185c")
# One in this many documents is kept for validation where the data has no part for it
NEMOTRON_VALID = 60
WNUT_VALID = 8
OASST_VALID = 20

# The labels of the four datasets. A label that is not here is no personal data to Hahoe (a job, a time, a language).
KINDS = {
    "NAME": "first_name last_name name FIRSTNAME SURNAME PER person",
    "PHONE": "phone_number fax_number PHONENUMBER",
    "EMAIL": "email EMAIL",
    "ADDRESS": "street_address address STREET BUILDINGNUM",
    "ZIPCODE": "postcode ZIP",
    "PLACE": "country state city county CITY STATE COUNTRY LOC location",
    "ORGANIZATION": "company_name COMPANYNAME ORG corporation group",
    "DATE": "date date_time",
    "BIRTHDATE": "date_of_birth DATEOFBIRTH",
    "NATIONAL_ID": "ssn SSN NATIONALID IDCARDNUM",
    "PASSPORT": "PASSPORTID",
    "DRIVER_LICENSE": "DRIVERLICENSENUM",
    "CARD_NUMBER": "credit_debit_card credit_card_number CREDITCARDNUMBER",
    "CVC": "cvv",
    "ACCOUNT_NUMBER": "account_number IBAN",
    "SECRET": "password pin api_key PASSWORD SECURITYTOKEN",
    "USER_ID": "user_name USERNAME",
    "GENERIC_ID": "customer_id medical_record_number health_plan_beneficiary_number employee_id biometric_identifier certificate_license_number unique_identifier MEDICARE",
    "VEHICLE_NUMBER": "vehicle_identifier license_plate LICENSEPLATENUM",
    "IP_ADDRESS": "ipv4 ipv6",
    "ATTRIBUTE": "religious_belief blood_type",
    "URL": "url URL",
    IGNORE: "age AGE swift_bic bank_routing_number mac_address device_identifier http_cookie coordinate race_ethnicity political_view sexuality unique_id tax_id TAXNUM DOMAIN",
}
KIND = {label: kind for kind, labels in KINDS.items() for label in [*labels.split(), *([IGNORE] if kind == IGNORE else [])]}

TITLE = re.compile(rf"^(?:{TITLES})\b\.?\s+", re.I)
# A number after one of these words is about a thing and nobody, whatever the dataset calls it: "Order ID: ECOM-152086" is
# marked as a customer's number in one of them. Hahoe leaves it open (packages/en/src/numbers.ts).
OF_A_THING = re.compile(
    r"(?<![^\W_])(?:order|po|p\.o\.|invoice|inv|quote|receipt|tracking|parcel|shipment|waybill|package|item|product|sku|part|model|serial|asset|meter|lot|batch|ticket|issue|incident|request|job|build|run|version|room|gate|seat|voucher|coupon|"
    r"error|event|transaction|txn|flight|route|docket|manifest|contract|tender|project|ledger|barcode|imei|warranty|device|unit|printer|terminal|trace|span|session|equipment|container)s?(?![^\W\d_])"
    r"[\"']?[ \t]{0,3}(?:(?:number|num|no|nr|id|ref|reference|code|is|was)\b\.?|[:=#(*\"'`|]|-(?=\s)|\s){0,8}$",
    re.I,
)
OF_SOMEBODY = re.compile(r"\b(?:customer|client|employee|staff|member|student|patient|policy|user|account|licen[cs]e|passport|phone|contact|card)", re.I)
# A link that shows who somebody is: a profile, or a page under somebody's name
PROFILE = re.compile(
    r"^(?:https?://)?(?:www\.)?(?:linkedin\.com/in|github\.com|gitlab\.com|twitter\.com|x\.com|instagram\.com|facebook\.com|tiktok\.com/@|youtube\.com/@|medium\.com/@|behance\.net|dribbble\.com|t\.me|reddit\.com/u(?:ser)?|soundcloud\.com|twitch\.tv|strava\.com/athletes|calendly\.com)/?[\w.@-]{2,}(?:/30min)?/?$"
    r"|/(?:users?|people|profiles?|members?|u|author|in)/[\w.@%-]{2,}|/~\w{2,}",
    re.I,
)
# Common words that are also names. Where such a word comes again, it says nothing about who is meant.
WORD_NAMES = set("""will mark bill may april june august rose joy hope faith grace dawn summer rich frank pat chase drew grant art jack sue rob bob dean carter mason hunter cook baker young price stone king long brown white black green gray wood woods hall hill
lake banks page day snow fields bell cross chance miles penny melody harmony amber pearl ruby jade crystal violet iris lily olive ivy holly daisy ginger carol gene guy lance victor earl duke marshall judge angel destiny sky star rain river forest robin
van don max parker cooper fisher porter potter walker shepherd bishop pope knight noble sharp small short strong best love rice pepper cherry flowers bush reed park parks street lane ford bridges wells waters pool beach west north winter winters spring
bond case law church temple gold silver steel wolf fox lamb crane rivers early ace bear chef""".split())


def tidy(text, spans):
    """Spans of (start, end, label) as Hahoe marks them: one name for first and last name, one address with its city"""
    kept = []
    for start, end, label in sorted(spans, key=lambda s: s[0] - s[1]):  # of two that overlap, the longer one
        if label in KIND and not (KIND[label] == "URL" and not PROFILE.search(text[start:end])) and not any(start < e and s < end for s, e, _ in kept):
            kept.append((start, end, label))
    out = []
    for start, end, label in sorted(kept):
        kind = KIND[label]
        value = text[start:end]
        if kind == "NAME":
            start += len(TITLE.match(value)[0]) if TITLE.match(value) else 0
            end -= 2 if re.search(r"['’]s$", value) else 0
        elif kind == "CARD_NUMBER" and len(re.sub(r"\D", "", value)) < 12:
            kind = IGNORE
        elif label == "certificate_license_number" and re.search(r"driv", text[max(0, start - 40) : start], re.I):
            kind = "DRIVER_LICENSE"
        elif label == "license_plate" and not re.search(r"plate|vehicle|car|registr|truck|van", text[max(0, start - 60) : start], re.I):
            kind = IGNORE
        while start < end and text[start].isspace():
            start += 1
        while end > start and text[end - 1].isspace():
            end -= 1
        if start == end:
            continue
        line = text[max(text.rfind("\n", 0, start) + 1, start - 50) : start]
        if kind == "GENERIC_ID" and OF_A_THING.search(line) and not OF_SOMEBODY.search(line):
            continue
        gap = text[out[-1][1] : start] if out else None
        if out and kind == "NAME" and out[-1][2] == "NAME" and re.fullmatch(r" (?:[A-Z]\.? )?", gap):
            out[-1][1] = end
        elif out and out[-1][2] == "ADDRESS" and kind in ("ADDRESS", "PLACE", "ZIPCODE") and label not in ("country", "COUNTRY") and re.fullmatch(r"[\s,]{0,3}|(?:,? (?:apartment|apt\.?|unit|suite|flat|#) ?)", gap, re.I):
            out[-1][1] = end
        else:
            out.append([start, end, kind])
    for s in out:  # a street without a number is a place
        if s[2] == "ADDRESS" and not re.search(r"\d", text[s[0] : s[1]]):
            s[2] = "PLACE"
    return repeated(text, out)


def repeated(text, spans):
    """The datasets mark a name where it is first written. Mark it, and its parts, wherever else it stands."""
    names = {part for s, e, k in spans if k == "NAME" for part in [text[s:e], *text[s:e].split()] if len(part) > 2 and part[0].isupper()}
    if not names:
        return spans
    taken = [(s, e) for s, e, _ in spans]
    found = []
    for m in re.finditer(r"(?<![\w@./-])(?:" + "|".join(map(re.escape, sorted(names, key=len, reverse=True))) + r")(?![\w@]|\.\w)", text):
        if any(s < m.end() and m.start() < e for s, e in taken):
            continue
        found.append([m.start(), m.end(), IGNORE if m[0].lower() in WORD_NAMES else "NAME"])
    out = []
    for s in sorted(spans + found):
        if out and s[2] == out[-1][2] == "NAME" and text[out[-1][1] : s[0]] == " ":
            out[-1][1] = s[1]
        else:
            out.append(s)
    return out


def listed(value):
    """Nemotron and Gretel keep their spans as the text of a Python list"""
    return ast.literal_eval(value) if isinstance(value, str) else list(value)


def nemotron(row):
    text = row["text"]
    spans = listed(row["spans"])
    if any(text[s["start"] : s["end"]] != str(s["text"]) for s in spans):
        return None
    return text, [(s["start"], s["end"], s["label"]) for s in spans]


def gretel(row):
    """Its values are listed without their places. A common word that comes more than once is not marked at all."""
    text, spans = row["text"], []
    for e in listed(row["entities"]):
        value = e["entity"].strip()
        places = list(re.finditer(r"(?<!\w)" + re.escape(value) + r"(?!\w)", text)) if len(value) > 1 else []
        unclear = len(places) > 1 and value.lower() in WORD_NAMES
        spans += [(m.start(), m.end(), IGNORE if unclear else e["types"][0]) for m in places]
    return text, spans


def kiji(row):
    """Its English rows. In some of them every apostrophe has become a 9 (I9m); outside the marked values it is put back."""
    if row["language"] != "English":
        return None
    text, spans = row["text"], [(int(s["start"]), int(s["end"]), s["label"]) for s in row["privacy_mask"]]
    lost = [m.start() for m in re.finditer(r"(?<=[A-Za-z])9(?=(?:s|t|m|re|ll|ve|d)\b)", text)]
    for i in lost:
        if not any(s <= i < e for s, e, _ in spans):
            text = text[:i] + "'" + text[i + 1 :]
    return text, spans


def tweets(source):
    """The tweets of a CoNLL file, put together again from their words"""
    for block in re.split(r"\n\s*\n", source.replace("\r\n", "\n")):
        words = [line.split("\t") for line in block.split("\n") if "\t" in line]
        text, spans, glued = "", [], True
        for word, label in ((html.unescape(w[0].strip()), w[-1].strip()) for w in words):
            if not word:
                continue
            # No space before a comma or 's, nor after an opening bracket
            joined = glued or re.match(r"^(?:[,.!?:;)\]}%…]+|['’](?:s|m|re|ll|d|ve|t)|n['’]t)$", word, re.I)
            start = len(text) + (0 if joined else 1)
            text += ("" if joined else " ") + word
            if label != "O":
                kind = label.split("-")[-1]
                if label.startswith("I") and spans and spans[-1][2] == kind:
                    spans[-1] = (spans[-1][0], len(text), kind)
                else:
                    spans.append((start, len(text), kind))
            glued = word in "([{#@$£" and len(word) == 1
        if len(text) > 15:
            handles = [(m.start(), m.end(), "user_name") for m in re.finditer(r"(?<![\w.])@\w{2,}", text)]
            yield text, handles + [s for s in spans if not any(s[0] < e and b < s[1] for b, e, _ in handles)]


def posts(source):
    """The posts and comments of WNUT-17, whose words are cut further: isn ' t, you ' ve"""
    source = re.sub(r"^['’]\tO\n(s|m|re|ll|d|ve|t)\tO$", r"'\1\tO", source.replace("\r\n", "\n"), flags=re.M | re.I)
    # The names of films, songs and products are no kind of Hahoe
    return tweets(re.sub(r"[BI]-(?:creative-work|product)$", "O", source, flags=re.M))


READ = {"nemotron": nemotron, "gretel": gretel, "kiji": kiji}


def rows(name, part):
    path = DATA / f"{name}-{part}.jsonl"
    if not path.exists():
        raise SystemExit(f"Run python train/en/public.py first, to make {path}")
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f]


def write(name, part, documents):
    seen, kinds, n = set(), Counter(), 0
    with open(DATA / f"{name}-{part}.jsonl", "w", encoding="utf-8", newline="\n") as f:
        for i, doc in documents:
            # Broken characters, and the same text again
            if doc is None or re.search(r"[\x00-\x08\x0b-\x1f�]", doc[0].replace("\r\n", "\n")) or doc[0] in seen:
                continue
            seen.add(doc[0])
            spans = tidy(*doc)
            kinds.update(k for _, _, k in spans)
            n += 1
            f.write(json.dumps({"id": f"{name}-{i}", "text": doc[0], "spans": spans}, ensure_ascii=False) + "\n")
    print(f"{name} {part}: {n} documents, {dict(kinds.most_common())}")


def main():
    import pandas as pd

    for (name, part), (repo, revision, file, sha) in FILES.items():
        path = DATA / f"{name}-{part}.parquet"
        if not path.exists():
            raise SystemExit(f"Get {HUB.format(repo, revision, file)} and save it as {path}")
        if hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            raise SystemExit(f"{path} is not {file} of {repo} at {revision[:7]}")
        docs = [(i, READ[name](row)) for i, row in enumerate(pd.read_parquet(path).to_dict("records"))]
        if name == "nemotron":
            write(name, "valid", docs[::NEMOTRON_VALID])
            docs = [d for d in docs if d[0] % NEMOTRON_VALID]
        write(name, part, docs)
    for part, files in TWEET_FILES.items():
        docs = []
        for file in files:
            path = DATA / "tweets" / Path(file).name
            if not path.exists():
                raise SystemExit(f"Get {HUB.format(*TWEETS, file)} and save it as {path}")
            docs += tweets(path.read_text(encoding="utf-8"))
        write("tweets", part, enumerate(docs))

    docs = []
    for file, sha in WNUT_FILES.items():
        path = DATA / "wnut17" / file
        if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != sha:
            raise SystemExit("Get https://raw.githubusercontent.com/{}/{}/{} and save it as {}".format(*WNUT, file, path))
        docs += posts(path.read_text(encoding="utf-8"))
    path = DATA / "oasst1" / OASST[2]
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != OASST[3]:
        raise SystemExit(f"Get {HUB.format(*OASST[:3])} and save it as {path}")
    messages = pd.read_json(path, lines=True)
    messages = messages[(messages.lang == "en") & ~messages.deleted.astype(bool)].text
    for name, texts, one_in in (("wnut", docs, WNUT_VALID), ("oasst", [(text.strip(), []) for text in messages if len(text.strip()) > 1], OASST_VALID)):
        write(name, "valid", list(enumerate(texts))[::one_in])
        write(name, "train", [(i, text) for i, text in enumerate(texts) if i % one_in])


if __name__ == "__main__":
    main()
