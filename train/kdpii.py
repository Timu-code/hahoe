"""KDPII (Zenodo record 10968609 v1, CC BY 4.0): Korean dialogues with personal data labelled by people.

Its labels are mapped onto the model's types. A label with no clear type is left out of the loss.
Only v1 is used: v2 merges the splits, so its training data holds the test sentences.
"""

import hashlib
import json
import re
import urllib.request
from collections import defaultdict

from common import EXTERNAL, IGNORE, pack

# MD5 of each split, as published on the Zenodo record (valid and test match eval/kdpii.ts)
SPLITS = {
    "train": "fa633403055e4e5918b92b2d11726434",
    "valid": "6f89923f873c840ca773d255d058150c",
}
SOURCE = "https://zenodo.org/api/records/10968609/files/{split}.json/content"

# KDPII label -> model type. Labels left out here are decided after --audit (see AMBIGUOUS).
TYPES = {
    "PS_NAME": "NAME",
    "PS_ID": "USER_ID",
    "TMI_EMAIL": "EMAIL",
    "TMI_SITE": "URL",
    "QT_PHONE": "PHONE",
    "QT_MOBILE": "PHONE",
    "QT_CARD_NUMBER": "CARD_NUMBER",
    "QT_ACCOUNT_NUMBER": "ACCOUNT_NUMBER",
    "QT_RESIDENT_NUMBER": "RRN",
    "QT_ALIEN_NUMBER": "ALIEN_ID",
    "QT_PASSPORT_NUMBER": "PASSPORT",
    "QT_DRIVER_NUMBER": "DRIVER_LICENSE",
    "QT_PLATE_NUMBER": "VEHICLE_NUMBER",
    "QT_IP": "IP_ADDRESS",
    "DT_BIRTH": "BIRTHDATE",
    "TM_BLOOD_TYPE": "ATTRIBUTE",
    "OGG_RELIGION": "ATTRIBUTE",
    "OG_DEPARTMENT": "DEPARTMENT",
    "CV_POSITION": "POSITION",
    "OG_WORKPLACE": "ORGANIZATION",
    "OGG_EDUCATION": "ORGANIZATION",
    "OGG_CLUB": "ORGANIZATION",
    "CV_MILITARY_CAMP": "ORGANIZATION",
    # Ages and school years: the current model calls these QUANTITY nine times in ten (--audit)
    "QT_AGE": "QUANTITY",
    "QT_GRADE": "QUANTITY",
    "LC_PLACE": "PLACE",
    "LCP_COUNTRY": "PLACE",
}
# No clear model type, so the tokens are left out of the loss and the model is taught neither way.
# Nicknames are often common words (거북), the very thing the model wrongly masks as names; the
# current model splits heights and weights between ATTRIBUTE and QUANTITY (--audit).
AMBIGUOUS = {"PS_NICKNAME", "QT_LENGTH", "QT_WEIGHT", "CV_SEX"}
# The model tags majors as ATTRIBUTE and refine.ts makes those ending so into MAJOR (off by default).
# Other majors (의대, 철학) would stay ATTRIBUTE and be masked by default, so they are left out.
MAJOR = re.compile(r"(?:과|학부|전공)$")
# Hahoe's ADDRESS is a place with a number; KDPII addresses without one are regions (부산, 캐나다)
ADDRESS = "LC_ADDRESS"
# KDPII numbers often carry a bank, card company or region; only the number is the value
NUMBER_TYPES = {"PHONE", "CARD_NUMBER", "ACCOUNT_NUMBER", "RRN", "ALIEN_ID", "PASSPORT", "DRIVER_LICENSE", "VEHICLE_NUMBER", "IP_ADDRESS"}


def load(split: str) -> list[dict]:
    path = EXTERNAL / f"kdpii-{split}.json"
    if not path.exists():
        print(f"Downloading {split}.json")
        # Zenodo refuses the default Python user agent
        req = urllib.request.Request(SOURCE.format(split=split), headers={"user-agent": "hahoe-eval"})
        EXTERNAL.mkdir(parents=True, exist_ok=True)
        path.write_bytes(urllib.request.urlopen(req).read())
    data = path.read_bytes()
    if hashlib.md5(data).hexdigest() != SPLITS[split]:
        raise SystemExit(f"{path} does not match the published MD5")
    return json.loads(data)


def spans(split: str):
    """(text, [(label, start, end)]) for each sentence, with KDPII's own labels, for --audit"""
    for s in load(split):
        yield s["sentence"], [(p["label"], p["begin"], p["end"]) for p in s["PII_set"] or []]


def model_type(label: str, form: str) -> str | None:
    if label == ADDRESS:
        return "ADDRESS" if re.search(r"\d", form) else "PLACE"
    if label == "FD_MAJOR":
        return "ATTRIBUTE" if MAJOR.search(form) else IGNORE
    if label in AMBIGUOUS:
        return IGNORE
    return TYPES.get(label)


def sentence_labels(s: dict, entity: int) -> tuple[list, int]:
    """Char labels of one sentence, numbering its entities on from entity"""
    sent = s["sentence"]
    chars: list = [None] * len(sent)
    for p in s["PII_set"] or []:
        t = model_type(p["label"], p["form"])
        if t is None:
            raise SystemExit(f"Unmapped KDPII label {p['label']}")
        start, end = p["begin"], p["end"]
        if t in NUMBER_TYPES:
            # Leave the bank or region around the number out of the loss
            digits = [i for i in range(start, end) if sent[i].isdigit()]
            if digits:
                for i in range(start, end):
                    chars[i] = IGNORE
                start, end = digits[0], digits[-1] + 1
        entity += 1
        for i in range(start, end):
            chars[i] = IGNORE if t == IGNORE else (t, entity)
    return chars, entity


def windows(split: str):
    """(dialogue id, text, char labels) windows of whole sentences, at most MAX_CHARS long"""
    dialogues = defaultdict(list)
    for s in load(split):
        dialogues[s["sent_idx"].split("_")[0]].append(s)
    entity = 0
    for doc, sents in dialogues.items():
        pieces = []
        for s in sents:
            chars, entity = sentence_labels(s, entity)
            pieces.append((s["sentence"], chars))
        for text, labels in pack(pieces):
            yield doc, text, labels
