"""Made-up values of each kind of personal data, in the many ways people write them.

Check digits are right where a number has them, so a value looks as real to the rules as to the model.
Every function takes a random.Random, so the same seed gives the same data.
"""

import re
import string
import unicodedata

DIGITS, UPPER, LOWER = string.digits, string.ascii_uppercase, string.ascii_lowercase
LETTERS, HEX = string.ascii_letters + DIGITS, DIGITS + "abcdef"
MONTHS = "January February March April May June July August September October November December".split()


def split(text):
    return text.replace("\n", "|").split("|")


# City, state and the first three digits of its ZIP codes
US = [s.rsplit(" ", 2) for s in split("""Boise ID 837|Knoxville TN 379|Albany NY 122|Tacoma WA 984|Asheville NC 288|Dayton OH 454|El Paso TX 799|Fresno CA 937|Duluth MN 558|Portland ME 041|Portland OR 972|Tulsa OK 741
Mobile AL 366|Lansing MI 489|Omaha NE 681|Reno NV 895|Salem OR 973|Santa Fe NM 875|Provo UT 846|Topeka KS 666|Trenton NJ 086|Tampa FL 336|Baton Rouge LA 708|Chicago IL 606|Brooklyn NY 112|Queens NY 113|Seattle WA 981
Austin TX 787|Denver CO 802|Phoenix AZ 850|Atlanta GA 303|Boston MA 021|Philadelphia PA 191|San Diego CA 921|San Jose CA 951|Los Angeles CA 900|Madison WI 537|Burlington VT 054|Anchorage AK 995|Honolulu HI 968|Fargo ND 581
Sioux Falls SD 571|Billings MT 591|Cheyenne WY 820|Little Rock AR 722|Jackson MS 392|Charleston SC 294|Richmond VA 232|Annapolis MD 214|Wilmington DE 198|Providence RI 029|Hartford CT 061|Manchester NH 031|Louisville KY 402
Indianapolis IN 462|Des Moines IA 503|St. Louis MO 631|Charleston WV 253""")]
# City and the first letters of its postcodes
UK = [s.rsplit(" ", 1) for s in split("""Leeds LS|Bristol BS|Cardiff CF|Glasgow G|Edinburgh EH|Belfast BT|Norwich NR|York YO|Exeter EX|Bath BA|Derby DE|Hull HU|Oxford OX|Cambridge CB|Brighton BN|Reading RG|Coventry CV|Swansea SA|Dundee DD
Leicester LE|London SE|London N|London E|London SW|Manchester M|Birmingham B|Sheffield S|Liverpool L""")]
CANADA = [s.rsplit(" ", 2) for s in split("Ottawa ON K|Toronto ON M|Halifax NS B|Winnipeg MB R|Calgary AB T|Vancouver BC V|Regina SK S|Moncton NB E|Hamilton ON L|Montreal QC H")]
AUSTRALIA = [s.rsplit(" ", 2) for s in split("Newtown NSW 2|Fitzroy VIC 3|Paddington QLD 4|Norwood SA 5|Fremantle WA 6|Hobart TAS 7|Parramatta NSW 2|Geelong VIC 3")]
ELSEWHERE = split("Dublin 8, D08 ^~^~|Cork T12 ^~^~|Bengaluru 5600~~|Pune 4110~~|Mumbai 4000~~|Singapore ~~~~~~|Auckland 10~~|Hamilton 32~~|Cape Town 80~~|Nairobi 00~00|Lagos 1002~~|1010 Vienna|10115 Berlin|75011 Paris|Quezon City 11~~")
STREETS = split("""Main|Oak|Maple|Pine|Cedar|Elm|Birch|Walnut|Chestnut|Willow|Spruce|Magnolia|Sycamore|Juniper|Hawthorn|Laurel|Park|Lake|River|Hill|Spring|Mill|Church|School|Station|Bridge|Market|High|King|Queen|Prince|Union|Liberty|Franklin
Jefferson|Lincoln|Madison|Monroe|Jackson|Grant|Highland|Valley|Meadow|Orchard|Garden|Harbor|Ocean|Bay|Shore|Forest|Ridge|Prairie|Canyon|Desert Willow|Old Mill|Cedar Hollow|Stony Brook|Fox Run|Quail Ridge|Eagle Point|Copper Creek
Sunset|Sunrise|Lakeview|Riverside|Hillcrest|Fairview|Pleasant|Broad|Front|Water|Canal|Railroad|Industrial|Commerce|College|University|Cherry|Peach Tree|Plum|Apple Blossom|Rose|Violet|Ivy|Fern|Heather|Rosemary|Primrose|Foxglove""")
SUFFIXES = split("Street|St|St.|Avenue|Ave|Ave.|Road|Rd|Rd.|Drive|Dr|Dr.|Lane|Ln|Court|Ct|Place|Pl|Boulevard|Blvd|Way|Terrace|Circle|Parkway|Pkwy|Trail|Loop|Square|Close|Crescent|Grove|Row|Mews|Walk|Alley|Highway|Pike")
UNITS = ["Apt {n}", "Apt. {n}{A}", "apt {n}", "Unit {n}", "Unit {A}", "#{n}", "Suite {n}00", "Ste {n}10", "Floor {n}", "Room {n}", "Bldg {A}, Apt {n}", "Lot {n}"]

# What stands before a name and is not a part of it
TITLES = "mrs?|ms|miss|mx|dr|prof|professor|judge|officer|nurse|coach|sir|madam|captain|sergeant|rev|reverend"

WORDS = """velvet otter noodle tofu lark pumpkin maple pixel cactus comet biscuit panda raven ember willow mango thunder marble ghost waffle turnip orbit canyon lemon sparrow cobalt pepper anchor puddle whisker tundra bagel magnet lantern
dragon koala ninja sunset coffee banana turtle rocket shadow silver purple crimson lucky happy sleepy tiny mighty quiet salty spicy frozen golden hidden wild lazy clever dizzy grumpy""".split()
RELIGIONS = split("""Muslim|Catholic|Jewish|Hindu|Buddhist|Sikh|Mormon|Jehovah's Witness|Protestant|Baptist|Methodist|Lutheran|Quaker|Greek Orthodox|Russian Orthodox|Presbyterian|Anglican|Pentecostal|Evangelical|Jain|Zoroastrian|Bahá'í|Sunni|Shia
Seventh-day Adventist|Orthodox Jewish|Coptic|atheist|agnostic|Wiccan|Taoist|Shinto|Roman Catholic|Latter-day Saint|Unitarian|Rastafarian|Amish|Mennonite""")
BLOOD = split("O+|O-|A+|A-|B+|B-|AB+|AB-|O positive|O negative|A positive|A negative|B positive|AB negative|O pos|A neg|type O|type AB|Type A|B neg|O Rh-negative|O−|A−|AB−|O+ve|B-ve|A Rh+")

# Short names and nicknames, as people use them in chats
NICKNAMES = """abby abe adi ajay aki al alex allie ama andy angie anu archie art ash barb bas bea becca ben bert beth bets bex billie bo bobby bri cal cam cass cat chaz chip chris chuck cleo connie cy dan danny deb dee dev dex dima dom don dora
dot dottie dre drew ed eddie edie ell ellie em emmy eva fern finn flo fran frankie fred gabe gail gene geo gia gigi gil gina ginny greg gus gwen hal hana hank harry hattie hiro ike ira issy ivy izzy jackie jai jake jamie jan jeb jed jem jen
jenny jess jim jimmy jin joey jojo josh jules jun kai kat kate kavi kay ken kiki kim kit kofi kris kwame kyle lana lena leo les lex lexi lia lili lin ling liv liz lola lolo lou luca lulu luna lupe mads mae mag mandy manny manu marge matt max
meg mei mel mia mick mike millie milo mimi min mo moe molly nate ned nell nick nico nik nina noor nora olga ollie oz paco pam pat patty paz pedro peg penny pete petra phil pia pip polly quinn rae raf raj ravi ray reg rick rina rita rob robbie
roger ron rory rosie roxy roy rudy ruth sal sam sami sasha seb shay sid sofi sol stan steph steve stu sue suki sunny suze tad tam tania tara tasha ted tess theo tia tim tina toby tom toni trey tris troy tunde ty uma val van vera vi vic vlad
walt wei wes xander yaz yuki yuri zac zara zeke zoe zuri""".split()


def pick(r, items):
    return items[r.randrange(len(items))]


def digits(r, n, first=DIGITS):
    return pick(r, first) + "".join(pick(r, DIGITS) for _ in range(n - 1))


def token(r, n, chars=LETTERS):
    return "".join(pick(r, chars) for _ in range(n))


def fill(r, pattern):
    """The pattern with a digit for each ~ and a capital letter for each ^"""
    return "".join(pick(r, DIGITS) if c == "~" else pick(r, UPPER) if c == "^" else c for c in pattern)


def one(r, patterns):
    return fill(r, pick(r, split(patterns)))


def grouped(r, number, sizes, seps):
    parts, i = [], 0
    for size in sizes:
        parts.append(number[i : i + size])
        i += size
    return pick(r, seps).join(parts)


# Letters that are no letter with an accent
OTHER_LETTERS = str.maketrans({"ł": "l", "ø": "o", "đ": "d", "ð": "d", "þ": "th", "ß": "ss", "æ": "ae", "œ": "oe", "ı": "i"})


def letters(name):
    """A name as it stands in an email address or a user name: small letters only"""
    return re.sub(r"[^a-z]", "", unicodedata.normalize("NFD", name.lower().translate(OTHER_LETTERS)))


def plain(name):
    return letters(name) or "sam"


# --- check digits


def luhn(number):
    total = sum(int(c) if i % 2 else sum(divmod(2 * int(c), 10)) for i, c in enumerate(reversed(number)))
    return number + str(-total % 10)


def verhoeff(number):
    """The check digit of an Aadhaar number"""
    turn = [1, 5, 7, 6, 2, 8, 3, 0, 9, 4]
    check = 0
    for i, c in enumerate(reversed(number)):
        d = int(c)
        for _ in range((i + 1) % 8):
            d = turn[d]
        check = dihedral(check, d)
    return number + next(str(d) for d in range(10) if dihedral(check, d) == 0)


def dihedral(a, b):
    """The product of two digits in the group of the turns and flips of a pentagon"""
    if a < 5:
        return (a + b) % 5 if b < 5 else 5 + (a + b) % 5
    return 5 + (a - b) % 5 if b < 5 else (a - b) % 5


# --- kinds of personal data


class Names:
    """First and last names to choose from: each as often as the public data has it, and two in five out of names.txt, whose groups
    are (first names, last names, whether the last name often comes first)"""

    def __init__(self, first, last, world=()):
        self.common, self.world = (first, last, False), world

    def group(self, r):
        """First and last names that go together"""
        return pick(r, self.world) if self.world and r.random() < 0.4 else self.common

    def first(self, r):
        return pick(r, self.group(r)[0])

    def last(self, r):
        return pick(r, self.group(r)[1])

    def pair(self, r):
        first, last, _ = self.group(r)
        return pick(r, first), pick(r, last)

    def nick(self, r):
        return pick(r, NICKNAMES)

    def full(self, r):
        firsts, lasts, turned = self.group(r)
        first, last, k = pick(r, firsts), pick(r, lasts), r.random()
        if turned and r.random() < 0.5:
            return f"{last} {first}"
        if k < 0.06:
            return f"{first} {pick(r, UPPER)}. {last}"
        if k < 0.1:
            return f"{first} {pick(r, firsts)} {last}"
        if k < 0.13:
            return f"{first} {last}-{pick(r, lasts)}"
        if k < 0.15:
            return f"{first} {last} {pick(r, lasts)}"
        if k < 0.17 and last[0].isupper():
            return f"{first} {pick(r, ['de la ', 'van ', 'von ', 'de ', 'al-'])}{last}"
        return f"{first} {last}"


def phone(r):
    if r.random() < 0.6:
        n = pick(r, split("({}) {}-{}|({}) {}-{}|{}-{}-{}|{}-{}-{}|{}.{}.{}|{} {} {}|+1 {} {} {}|+1 ({}) {}-{}|+1-{}-{}-{}|1-{}-{}-{}|{}{}{}|+1{}{}{}")).format(digits(r, 3, "23456789"), digits(r, 3, "23456789"), digits(r, 4))
        return n + pick(r, [" x{}", " ext. {}", " ext {}"]).format(digits(r, r.randint(2, 4), "123456789")) if r.random() < 0.06 else n
    return one(r, """~~~-~~~~|~~~ ~~~~|07~~~ ~~~~~~|07~~~ ~~~ ~~~|+44 7~~~ ~~~~~~|+44 (0)20 7~~~ ~~~~|020 7~~~ ~~~~|0161 ~~~ ~~~~|+44 1632 960 ~~~|0141 ~~~ ~~~~|04~~ ~~~ ~~~|+61 4~~ ~~~ ~~~|(02) 9~~~ ~~~~|(03) 9~~~ ~~~~
08~ ~~~ ~~~~|+353 8~ ~~~ ~~~~|+91 9~~~~ ~~~~~|9~~~~~~~~~|+91-9~~~~~~~~~|02~ ~~~ ~~~~|+64 2~ ~~~ ~~~~|+65 9~~~ ~~~~|+27 82 ~~~ ~~~~|+234 80~ ~~~ ~~~~|+63 917 ~~~ ~~~~|+49 15~ ~~~~~~~~|+33 6 ~~ ~~ ~~ ~~|+52 55 ~~~~ ~~~~|+971 5~ ~~~ ~~~~
+81 90-~~~~-~~~~|+254 7~~ ~~~~~~""")


def street(r, names):
    if r.random() < 0.12:
        nth = pick(r, split("1st|2nd|3rd|4th|5th|8th|12th|21st|42nd|103rd"))
        return pick(r, ["Broadway", f"{nth} {pick(r, SUFFIXES[:9])}", f"County Road {r.randint(2, 480)}", f"State Route {r.randint(2, 99)}", f"Highway {r.randint(2, 99)}", "Martin Luther King Jr. Blvd", f"Avenue {pick(r, UPPER)}", f"W {nth} St", f"N {nth} Ave"])
    return pick(r, ["", "", "", "", "N ", "S. ", "West ", "E "]) + (names.last(r) if r.random() < 0.25 else pick(r, STREETS)) + " " + pick(r, SUFFIXES)


def unit(r):
    return pick(r, UNITS).format(n=r.randint(1, 40), A=pick(r, "ABCDEFGH"))


def address(r, names):
    """A street address: the street alone, with its city, or whole; on one line or on several"""
    where, sep = r.random(), pick(r, [", ", ", ", ", ", "\n", " "])
    line = f"{r.randint(1, 400)} {street(r, names)}"
    if where < 0.62:
        city, state, zip3 = pick(r, US)
        code = zip3 + digits(r, 2) + ("-" + digits(r, 4) if r.random() < 0.1 else "")
        line = f"{r.randint(1, 9999) if r.random() < 0.8 else r.randint(10000, 29999)} {street(r, names)}"
        if r.random() < 0.25:
            line += pick(r, [", ", " "]) + unit(r)
        rest = pick(r, ["", "", city, f"{city}, {state}", f"{city}, {state} {code}", f"{city}, {state} {code}", f"{city} {state} {code}", f"{city}, {state}, {code}"])
        if r.random() < 0.03:
            line, rest = f"P.O. Box {r.randint(10, 9999)}", f"{city}, {state} {code}"
    elif where < 0.8:
        city, area = pick(r, UK)
        code = postcode(r, area)
        line = pick(r, ["", "", f"Flat {r.randint(1, 60)}, ", f"Flat {r.randint(1, 60)}{pick(r, 'ABCD')}, ", f"{r.randint(1, 60)}/{r.randint(1, 9)}, "]) + line
        rest = pick(r, ["", city, f"{city} {code}", f"{city}, {code}", f"{city}\n{code}"])
    elif where < 0.87:
        city, province, first = pick(r, CANADA)
        line += f", {unit(r)}" if r.random() < 0.3 else ""
        code = fill(r, f"{first}~^ ~^~")
        rest = pick(r, [f"{city}, {province}", f"{city}, {province} {code}", f"{city}, {province}, {code}", f"{city} {province} {code}"])
    elif where < 0.93:
        city, state, first = pick(r, AUSTRALIA)
        line = pick(r, ["", f"{r.randint(1, 40)}/", f"Unit {r.randint(1, 40)}, "]) + line
        rest = f"{city} {state} {first}{digits(r, 3)}"
    else:
        line = pick(r, ["", f"Flat {r.randint(1, 400)}, ", f"Blk {r.randint(1, 400)} "]) + line
        rest = fill(r, pick(r, ELSEWHERE))
    return line + sep + rest if rest else line


def postcode(r, area):
    return f"{area}{r.randint(1, 28)} " + fill(r, "~^^")


def zipcode(r, country=None):
    k = r.random()
    if country == "US" or country is None and k < 0.65:
        return pick(r, US)[2] + digits(r, 2) + ("-" + digits(r, 4) if k < 0.05 else "")
    return postcode(r, pick(r, UK)[1]) if country == "UK" or k < 0.85 else one(r, "^~^ ~^~|~~~~|5600~~|D0~ ^~^~|^~^~^~")


def day(r, first, last):
    """A date between two years, in one of the usual forms"""
    y, m, d = r.randint(first, last), r.randint(1, 12), r.randint(1, 28)
    month = MONTHS[m - 1]
    nth = f"{d}{'st' if d in (1, 21) else 'nd' if d in (2, 22) else 'rd' if d in (3, 23) else 'th'}"
    return pick(r, [
        f"{month} {d}, {y}", f"{month} {d}, {y}", f"{month[:3]} {d}, {y}", f"{d} {month} {y}", f"{d} {month[:3]} {y}", f"{m}/{d}/{y}", f"{m:02d}/{d:02d}/{y}", f"{m}/{d}/{y % 100:02d}", f"{d:02d}/{m:02d}/{y}", f"{y}-{m:02d}-{d:02d}",
        f"{y}-{m:02d}-{d:02d}", f"{d:02d}.{m:02d}.{y}", f"{month} {nth}, {y}", f"{nth} of {month} {y}", f"{nth} {month} {y}", f"{m:02d}-{d:02d}-{y}", f"{d:02d}-{month[:3]}-{y}", f"{month.lower()} {d} {y}",
    ])


def birthdate(r):
    return day(r, 1932, 2021)


def date(r):
    return day(r, 2019, 2028)


def ssn(r):
    area = r.randint(1, 899)
    return grouped(r, f"{area + (area == 666):03d}{r.randint(1, 99):02d}{r.randint(1, 9999):04d}", (3, 2, 4), ["-", "-", "-", " ", ""])


def nino(r):
    """A National Insurance number, UK"""
    return grouped(r, fill(r, pick(r, split("AB|CE|HK|JM|PX|SR|WL|YZ|NA|LS")) + "~~~~~~") + pick(r, "ABCD"), (2, 2, 2, 2, 1), [" ", ""])


def sin(r):
    """A Social Insurance Number, Canada"""
    return grouped(r, luhn(digits(r, 8, "1234567")), (3, 3, 3), [" ", "-", ""])


def aadhaar(r):
    return grouped(r, verhoeff(digits(r, 11, "23456789")), (4, 4, 4), [" ", " ", ""])


def nric(r):
    """An identity card number, Singapore"""
    letter, n = pick(r, "ST"), digits(r, 7)
    return letter + n + "JZIHGFEDCBA"[(sum(int(c) * w for c, w in zip(n, (2, 7, 6, 5, 4, 3, 2))) + 4 * (letter == "T")) % 11]


def nhs(r):
    """An NHS number, UK, with a check digit that is not 10"""
    check = 10
    while check == 10:
        n = digits(r, 9, "4567")
        check = 11 - sum(int(c) * w for c, w in zip(n, range(10, 1, -1))) % 11
    return grouped(r, n + str(check % 11), (3, 3, 4), [" ", ""])


def national_id(r):
    """A number a state gives a person: also a US taxpayer number, and those of India's tax office, Ireland, a US visa and Australia"""
    make = pick(r, [ssn, ssn, ssn, ssn, nino, sin, aadhaar, nric, nhs, None, None, None])
    return make(r) if make else one(r, "9~~-7~-~~~~|^^^P^~~~~^|~~~~~~~^|~~~~~~~^^|A~~~~~~~~~|A-~~~~~~~~~|~~~ ~~~ ~~~")


def passport(r):
    return one(r, "^~~~~~~~~|^~~~~~~~~|~~~~~~~~~|^^~~~~~~|^^~~~~~~~|^~~~~~~~")


def driver_license(r):
    return one(r, "^~~~~~~|^~~~~~~~|^~~~-~~~~-~~~~|^~~~~~~~~~~~~|~~~~~~~~|~~~~~~~~~|^^~~~~~~~^|^~~-~~-~~~~|^~~~ ~~~ ~~ ~~~ ~|^~~~~ ~~~~~ ~~~~~|~~ ~~~ ~~~|^^^^^~~~~~~^^~^^|WDL^^^~~~^~^")


def card(r):
    if r.random() < 0.15:
        return grouped(r, luhn(pick(r, ["34", "37"]) + digits(r, 12)), (4, 6, 5), [" ", " ", ""])
    start = pick(r, split("4|4|51|52|53|54|55|6011|65|2221|3528"))
    return grouped(r, luhn(start + digits(r, 15 - len(start))), (4, 4, 4, 4), [" ", " ", " ", "-", ""])


def expiry(r):
    m, y = r.randint(1, 12), r.randint(26, 34)
    return pick(r, [f"{m:02d}/{y}", f"{m:02d}/{y}", f"{m:02d}/{y}", f"{m}/{y}", f"{m:02d}/20{y}", f"{m:02d}-{y}", f"{m:02d} / {y}", f"{MONTHS[m - 1][:3]} 20{y}"])


def cvc(r):
    return digits(r, 4 if r.random() < 0.12 else 3)


def iban(r, country=None):
    forms = dict(f.split(" ") for f in split("GB ^^^^~~~~~~~~~~~~~~|DE ~~~~~~~~~~~~~~~~~~|FR ~~~~~~~~~~~~~~~~~~~~~~~|IE ^^^^~~~~~~~~~~~~~~|NL ^^^^~~~~~~~~~~|ES ~~~~~~~~~~~~~~~~~~~~|CH ~~~~~~~~~~~~~~~~~|PL ~~~~~~~~~~~~~~~~~~~~~~~~"))
    country = country or pick(r, sorted(forms))
    body = forms[country]
    body = fill(r, body)
    whole = f"{country}{98 - int(''.join(str(int(c, 36)) for c in body + country + '00')) % 97:02d}{body}"
    return whole if r.random() < 0.4 else " ".join(whole[i : i + 4] for i in range(0, len(whole), 4))


def account(r):
    return iban(r) if r.random() < 0.3 else one(r, "~~~~~~~~|~~~~~~~~~|~~~~~~~~~~|~~~~~~~~~~~~|~~~~ ~~~~ ~~|~~~-~~~~~~-~|~~~~-~~~~-~~~~|~~~ ~~~ ~~~|~~~~~~~|~~-~~~~-~~~~~~~-~~|~~~~~~~~~~~~~~~")


def password(r):
    a, b = pick(r, WORDS), pick(r, WORDS)
    return pick(r, [
        a.capitalize() + pick(r, "!@#$%&*?") + b.capitalize() + digits(r, r.randint(1, 4)), a.capitalize() + digits(r, r.randint(2, 4)) + pick(r, ["", "!", "$", "#", "!!"]), a + b + digits(r, r.randint(1, 3)), "-".join((a, b, pick(r, WORDS), pick(r, WORDS))),
        a + pick(r, ["_", ".", ""]) + digits(r, 4), token(r, r.randint(9, 16), LETTERS + "!@#$%^&*-_=+"), token(r, r.randint(9, 14), LETTERS + "!@#$%^&*"), a.replace("a", "4").replace("e", "3").replace("o", "0").capitalize() + pick(r, "@!$") + b + digits(r, 2), a + b + pick(r, WORDS),
    ])


def pin(r):
    if r.random() < 0.08:
        return pick(r, ["-".join(digits(r, 4)), "#" + digits(r, 4), digits(r, 4) + "#", f"C{digits(r, 4)}{pick(r, UPPER)}", digits(r, 2) + " " + digits(r, 2)])
    return digits(r, pick(r, [4, 4, 4, 4, 5, 6, 6]))


def key(r, service=None):
    """A key of a service, or of any"""
    keys = {
        "model": ["sk-" + token(r, 40), "sk-proj-" + token(r, 32)],
        "cloud": ["AKIA" + token(r, 16, UPPER + "234567")],
        "git": ["ghp_" + token(r, 36), token(r, 40, HEX)],
        "other": [token(r, 40), token(r, 32, HEX), token(r, 24), f"xoxb-{digits(r, 11)}-{token(r, 20)}", "AIza" + token(r, 35), "sk_live_" + token(r, 24), "whsec_" + token(r, 28), "npm_" + token(r, 36), "glpat-" + token(r, 20), f"eyJ{token(r, 16)}.{token(r, 24)}.{token(r, 20)}"],
    }
    return pick(r, keys[service] if service else [k for some in keys.values() for k in some])


def recovery_code(r):
    return pick(r, ["-".join(digits(r, 4) for _ in range(3)), "-".join(token(r, 5, UPPER + DIGITS) for _ in range(4)), token(r, 10, LOWER + DIGITS), f"{token(r, 5, HEX)}-{token(r, 5, HEX)}"])


def username(r, names):
    first, last, a, b, n = plain(names.first(r)), plain(names.last(r)), pick(r, WORDS), pick(r, WORDS), digits(r, r.randint(1, 4), "123456789")
    return pick(r, [f"{a}_{b}", f"{a}{b}", f"{a}.{b}", f"{a}{n}", f"{first}{n}", f"{first}.{last}", f"{first[0]}{last}", f"{first[0]}{last}{n}", f"{first}_{last}", f"{last}{first[0]}", f"x_{a}_x", f"{a}{b}{n}", f"{first}{a}", f"the_{a}_{b}", f"{first}-{last}", f"{a}-{b}", f"{first}.{last[0]}", f"{first}.{last[0]}", f"{first}_{last[0]}", f"{first[0]}.{last}", f"{first}{last[0]}"])


def handle(r, names):
    return "@" + username(r, names)


def discord(r, names):
    return username(r, names) + pick(r, ["", "#" + digits(r, 4)])


def generic_id(r):
    return one(r, """~~~~~|~~~~~~|~~~~~~~|~~~~~~~~|~~~~~~~~~|~~~~~~~~~~|E-~~~~~|EMP-~~~~|EMP~~~~~~|M~~~~~~~~|MRN-~~~~~~|MRN~~~~~~~|^^^-~~~~~~~|^^^~~~~~~~~~|^^~~~~~~|S~~~~~~~~|S-~~~~~~~|PT-~~~~~|P-~~~~-~~~|~~-~~~~~|~~~~-~~~~
~~~-~~~-~~~|~~~~~~-~~|^^^ ~~~~ ~~~~|^~~~~|^-~~~~~~~-^|20~~~~~~|CUST-~~~~~|POL-~~~~~~~~|HP-~~~~~~~|^~~~~~~~~~~""")


def plate(r):
    if r.random() < 0.2:  # India, Ireland and Ghana, which name the region
        return pick(r, [
            f"{pick(r, split('TN|KA|MH|DL|KL|AP|TS|GJ|UP|WB|HR|PB|RJ'))}{pick(r, [' ', '-', ''])}{digits(r, 2)} {token(r, 2, UPPER)} {digits(r, 4)}",
            f"{r.randint(5, 26):02d}{pick(r, ['1', '2'])}-{pick(r, split('D|C|G|L|WH|MO|SO|DL|KE|KY|WX|W'))}-{digits(r, r.randint(3, 5), '123456789')}",
            f"{pick(r, split('GR|GT|AS|GE|WR|ER'))} {digits(r, 4)}-{r.randint(9, 26):02d}",
        ])
    return one(r, "~^^^~~~|^^^-~~~~|^^^ ~~~~|^^^~~~~|^^^ ~~~|~~~-^^^|^^~~ ^^^|^^~~^^^|^^^-~~~|~^^~~~~|^^^^ ~~~|^^^ ~~^|^^-~~~-^^")


def vin(r):
    letters = "ABCDEFGHJKLMNPRSTUVWXYZ"
    value = {**{c: int(c) for c in DIGITS}, **dict(zip(letters, map(int, "12345678123457923456789")))}
    s = pick(r, split("1FT|1HG|JTD|5YJ|WVW|2T1|3VW|KMH|1C4|WBA")) + token(r, 5, letters + DIGITS) + "0" + pick(r, "HJKLMNPRSTVW") + pick(r, letters) + digits(r, 6)
    rest = sum(value[c] * w for c, w in zip(s, (8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2))) % 11
    return s[:8] + ("X" if rest == 10 else str(rest)) + s[9:]


def ip(r, short=False):
    """An IP address; `short`: IPv4, which is the only one that stands in a link or before a port as it is"""
    if not short and r.random() < 0.12:
        return pick(r, ["2001:db8:{}:{}::{}", f"fe80::{{}}:{token(r, 2, HEX)}ff:fe{token(r, 2, HEX)}:{{}}", "2a02:4d60:{}:{}::{}"]).format(*(token(r, 4, HEX) for _ in range(3)))
    a = pick(r, [10, 172, 192, 203, 198, 52, 34, 81, 145, 66, 24, 98])
    b = {172: r.randint(16, 31), 192: 168, 198: 51}.get(a, r.randint(0, 255))
    return f"{a}.{b}.{r.randint(0, 255)}.{r.randint(1, 254)}"


def email(r, names):
    first, last = plain(names.first(r)), plain(names.last(r))
    user = first + pick(r, [".", "_", "", "-"]) + last + pick(r, ["", "", "", digits(r, 2)]) if r.random() < 0.6 else username(r, names)
    return user + "@" + pick(r, split("example.com|example.org|example.net|gmail.com|outlook.com|yahoo.com|icloud.com|proton.me|hotmail.co.uk|mail.example.com|uni.example.edu|nhs.example.uk|live.ca|aol.com") + [f"{last}.com", f"{pick(r, WORDS)}{pick(r, WORDS)}.co"])


def linkedin(r, names):
    first, last = plain(names.first(r)), plain(names.last(r))
    return pick(r, ["", "https://", "https://www.", "www."]) + "linkedin.com/in/" + pick(r, [f"{first}-{last}", f"{first}-{last}-{token(r, 7, HEX)}", f"{first}{last}"])


def url(r, names):
    """A link that shows who somebody is"""
    first, last, user = plain(names.first(r)), plain(names.last(r)), username(r, names)
    return pick(r, ["", "", "https://", "https://www.", "www."]) + pick(r, [
        f"linkedin.com/in/{first}-{last}", f"linkedin.com/in/{first}-{last}-{token(r, 7, '0123456789abcdef')}", f"linkedin.com/in/{first}{last}", f"github.com/{user}", f"instagram.com/{user}", f"facebook.com/{first}.{last}.{digits(r, 2)}", f"x.com/{user}", f"tiktok.com/@{user}",
        f"{first}{last}.com", f"{first}-{last}.dev", f"behance.net/{user}", f"medium.com/@{user}", f"strava.com/athletes/{digits(r, 8)}", f"youtube.com/@{user}", f"twitch.tv/{user}", f"calendly.com/{first}-{last}/30min", f"soundcloud.com/{user}", f"{last}family.org/{first}",
    ])


# --- numbers and links that are not personal data


def order(r):
    return one(r, "~~~~~|~~~~~~|~~~-~~~~~~~-~~~~~~~|ORD-~~~~~|PO-~~~~|INV-20~~-~~~~|INV-~~~~~|#~~~~|#~~~~~|SO-~~~~~~|W-~~~~~~~~|~~~-~~~~~~|R~~~~~~~~~|TKT-~~~~~|CASE-~~~~~|RMA-~~~~")


def tracking(r):
    return one(r, "1Z~~~~~~~~~~~~~~~~|9400 ~~~~ ~~~~ ~~~~ ~~~~ ~~|~~~~ ~~~~ ~~~~|~~~~~~~~~~~~|^^~~~~~~~~~GB|JD~~~~~~~~~~~~~~~~|TBA~~~~~~~~~~~~")


def amount(r):
    return pick(r, [f"${r.randint(5, 9999):,}.{digits(r, 2)}", f"${r.randint(5, 990)}", f"£{r.randint(5, 900)}", f"€{r.randint(5, 900)}.{digits(r, 2)}", f"{r.randint(20, 4000)} dollars"])


def version(r):
    return pick(r, [f"{r.randint(1, 12)}.{r.randint(0, 30)}.{r.randint(0, 12)}", f"v{r.randint(1, 9)}.{r.randint(0, 20)}"])


def part(r):
    return one(r, "^^-~~~~|^^~-~~~~-^|~~~-~~~~-~~|^~~~~~|~~~~~~~~")


def commit(r):
    return token(r, pick(r, [7, 7, 8, 40]), HEX)


def uuid(r):
    return "-".join(token(r, n, HEX) for n in (8, 4, 4, 4, 12))


def isbn(r):
    return one(r, "978-~-~~-~~~~~~-~|978~~~~~~~~~~|~-~~~-~~~~~-~")


def port(r):
    return str(r.randint(1024, 65535))


def page(r):
    """A link that says nothing about a person"""
    a, b = pick(r, WORDS), pick(r, WORDS)
    return pick(r, ["https://", "https://www.", "www.", ""]) + pick(r, [f"{a}{b}.com", f"{a}{b}.com/pricing", f"docs.{a}.io/en/latest/install", f"{a}.org/help/{b}", f"example.com/{a}/{b}?page={r.randint(1, 9)}", f"github.com/{a}/{b}/issues/{r.randint(1, 4000)}", f"en.wikipedia.org/wiki/{a.capitalize()}", f"{a}-{b}.shop/cart", f"youtube.com/watch?v={token(r, 11)}"])
