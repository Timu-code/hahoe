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
    # Ages and school years: the original model calls these QUANTITY nine times in ten (--audit)
    "QT_AGE": "QUANTITY",
    "QT_GRADE": "QUANTITY",
    "LC_PLACE": "PLACE",
    "LCP_COUNTRY": "PLACE",
}
# No clear model type, so the tokens are left out of the loss and the model is taught neither way.
# Nicknames are often common words (거북), the very thing the model wrongly masks as names; the
# original model splits heights and weights between ATTRIBUTE and QUANTITY (--audit).
AMBIGUOUS = {"PS_NICKNAME", "QT_LENGTH", "QT_WEIGHT", "CV_SEX"}
# Nine in ten KDPII dates are birthdates (497 of 554 in train), so a model taught them as BIRTHDATE
# takes any date for one (발급일자는 2014년 10월 16일). The rules find birthdates by the words
# around them (55 of 57 in KDPII valid), so the model is taught neither way here.
AMBIGUOUS.add("DT_BIRTH")
# Majors are not masked by default (refine.ts makes them MAJOR), so they are left out too. Taught as
# ATTRIBUTE, the model spread that to words near them (예체능, 과학, 스페인어).
AMBIGUOUS.add("FD_MAJOR")
# Hahoe's ADDRESS is a place with a number; KDPII addresses without one are regions (부산, 캐나다)
ADDRESS = "LC_ADDRESS"
# KDPII numbers often carry a bank, card company or region. Only the number is the value, and the
# rest is taught as not personal data: left out of the loss, it became an entity of its own (부산).
NUMBER_TYPES = {"PHONE", "CARD_NUMBER", "ACCOUNT_NUMBER", "RRN", "ALIEN_ID", "PASSPORT", "DRIVER_LICENSE", "VEHICLE_NUMBER", "IP_ADDRESS"}
# KDPII labels a surname before a title (박 팀장, 신과장) as a name about half the time (97 to 85 in
# train). Where it does not, the surname is left out of the loss rather than taught as not a name.
SURNAME_TITLE = re.compile(
    r"(?<![가-힣])([김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예경봉사부])"
    r"\s?(?:대리|과장|차장|부장|팀장|실장|사원|주임|사장|이사|상무|전무|본부장|소장|원장|교수|선생|기사|간호사|씨)"
)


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
            digits = [i for i in range(start, end) if sent[i].isdigit()]
            if digits:
                start, end = digits[0], digits[-1] + 1
        entity += 1
        for i in range(start, end):
            chars[i] = IGNORE if t == IGNORE else (t, entity)
    for m in SURNAME_TITLE.finditer(sent):
        if chars[m.start(1)] is None:
            chars[m.start(1)] = IGNORE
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
