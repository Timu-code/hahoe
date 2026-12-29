"""Tables, records, logs, mails, chats and lists of people with made-up values, in the many forms programs and people write them.

fields.txt has such texts too, each in one fixed form. Here the columns, their heads, their order and the form are drawn
anew every time. Half of the columns hold numbers and words that are nobody's.
"""

import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent)]

import own  # noqa: E402
import traps  # noqa: E402
import values as v  # noqa: E402
from common import IGNORE  # noqa: E402

ROLES = v.split("""CEO|HR|Manager|Sales|Nurse|Teacher|Driver|Chair|Treasurer|Secretary|Intern|Engineer|Site lead|Reception|Accounts|Legal|Volunteer|Coach|Parent|Guest|Night shift|Team lead|Finance|Marketing|IT|Support|Cook|Cleaner
Owner|Tenant|Landlord|Witness|Trainee|Editor|Producer|Designer|QA|Ops|Head of Year|Paramedic|Plumber|Bass|Drums|Goalkeeper|Captain|Substitute|bride|groom|plus one|vegan|late|absent|remote""")
STATUS = v.split("paid|unpaid|pending|shipped|delivered|open|closed|approved|rejected|active|inactive|yes|no|overdue|refunded|on hold|in progress|done|cancelled|new|verified|waiting|no show|returned|OK|failed|draft")
ITEMS = v.split("""Office chair|USB-C cable|Annual plan|Haircut|Oil change|Large pizza|Yoga class|Router|Winter coat|Garden hose|Dental check-up|Piano lesson|Laptop stand|Consulting|Deposit|Late fee|Room rent|Boiler service|Birthday cake
Bike repair|Swimming, group B|Tyre rotation|Blue paint, 5 l|Travel mug|Phone case|Photo print A4|Paper towels|Coffee beans 1 kg|Lost card|Wrong size|Broken screen|Refund|Address change|Password reset|Noise complaint|Follow-up call""")
NOTES = v.split("""call before noon|left voicemail|prefers email|gate is locked|has a dog|second reminder|see attachment|new since May|allergic to nuts|will call back|may be late|first visit|bill to the office|needs a ramp|key under the mat|do not call|leave with neighbour
no reply yet|moved in March|asked for a discount|grace period ends Friday|hope to finish soon|mark as urgent|art supplies|faith group room|rose garden side|summer only|double booked|waits for the part|speaks Spanish|wants a receipt""")
SAID = v.split("""ok|thanks!|will do|on it|can you check this?|running late, 10 min|who has the key|the bill came, it's huge|hope so|mark it as done please|brb|lol|same here|I'm in the office till 4|did anyone feed the cat|pls send the file again|it may rain
that works for me|no idea|let's do Tuesday|the printer is dead again|good morning everyone|can we move the call to 3?|I'll bring snacks|new version is up|sounds good|where are you|just landed|parking is free after 6|who's in tomorrow?|I can't open the link
found it, thanks|the meeting is in room 4|don't forget the form|happy birthday!!|price went up again, 14.50 now|sorry, wrong chat|the art show is on Friday|I'll chase it up|grace period ends next week|there's a hole in the fence|got it|which one, the red or the blue?
I may have left the oven on|not sure, let me ask|bring cash|lunch?|the wifi is down|voted for option 2|what time does it start|seen 3 times already, still broken|please read the notes before the call|coffee's ready|give me a sec|we're out of milk|yes and no""")
# {first} and {name} are somebody of the chat, or a new person
NAMING = v.split("""@{first} can you take this one?|thanks {first}!|ask {first}, not me|{first} said no|is {name} coming too?|tell {first} I'm outside|{first} and I are at the door|call {first} on {phone}|my new number is {phone}|send it to {email}|I gave {first}'s key back
{first}?? are you there|happy birthday {first}!!|who is {name}|{first} left at 5|I'm at {address}, come over|the code is {pin}|wifi: {password}|{first} will pay me back on Friday|cc {name} please|pick up {first} from school|{first}'s mom called|{name} from the bank rang
yes {first} I heard you|not {first}, the other one|{first} is on leave, {first2} covers""")
REQUESTS = v.split("""Turn this into a table.|Sort this by date.|Who hasn't paid yet?|Make this a CSV.|Is anything missing?|Find the duplicates.|Write a reminder for everyone who is overdue.|Why does this fail?|Summarize this in three lines.|Clean this up please.
What does this log mean?|Turn it into JSON.|Add a total.|make it alphabetical|which rows look wrong|Write a polite reply.|Can you format this for Excel?|Count them by status.|what happened here|Convert the dates to day/month/year.|Write a query that finds these.
Draft a letter to {name}.|Remind {first} about the deposit.|why is {first} on here twice|Take {name} off the list.|Write {first} a short thank-you note.|Which of these belong to {first}?|Can you check the row of {name}?""")
# Lists whose words are names too, and are nobody here
THINGS = {head: v.split(words) for head, words in {
    "Shopping list|Groceries|To buy|Ingredients": "eggs|oat milk|basil|rosemary|sage|ginger|olive oil|cherry tomatoes|brown sugar|rice|colby jack|granny smith apples|graham crackers|paprika|bay leaves|chuck roast|frank's hot sauce|bread|butter|mint",
    "Plants|For the garden|Seeds|Flowers to order": "Rosemary|Basil|Iris|Lily|Daisy|Heather|Holly|Jasmine|Violet|Fern|Ivy|Poppy|Olive|Rose|Myrtle|Veronica|Erica|Dahlia|Marigold|Hyacinth|Black-eyed Susan|Sweet William|Bishop's weed|Clary sage",
    "Paint names|Colours|Colors|Nail polish": "Sage Green|Dawn|Misty Rose|Olive|Hazel|Amber|Slate|Ivy League|Jade|Ruby|Robin Egg|Coral|Ash Grey|Scarlet|Sienna|Ebony|Pearl|Navy|Clay|Autumn|Kelly Green|Payne's Grey",
    "Our stack|Tools|Installed packages|Services|Repos": "Jenkins|Grafana|Kafka|Redis|Ruby|Julia|Rust|Swift|Elixir|Perl|Ada|Pascal|Gatsby|Django|Celery|Vault|Consul|Terraform|Travis|Selenium|Cassandra|Elm|Nim|Hugo|Jasper|Watson|Alexa|Siri",
    "Cocktails|Drinks menu|Menu|Specials": "Tom Collins|Bloody Mary|Margarita|Shirley Temple|Bellini|Rob Roy|Moscow Mule|Mai Tai|Arnold Palmer|Caesar salad|Eggs Benedict|Beef Wellington|Fish of the day|Reuben|Pasta Alfredo|Earl Grey|Soup",
    "Apples|Potatoes|Cheeses|Tasting": "Gala|Granny Smith|Fuji|Pink Lady|Jonagold|McIntosh|Honeycrisp|Braeburn|King Edward|Maris Piper|Charlotte|Russet|Brie|Colby|Monterey Jack|Gouda|Stilton|Cheddar",
    "Fonts|Typefaces to try": "Georgia|Helvetica|Garamond|Verdana|Roboto|Inter|Courier New|Baskerville|Gill Sans|Franklin Gothic|Lato|Bodoni|Caslon|Raleway|Nunito|Merriweather",
    "Topics|Keywords|Tags|Chapters|Words for the poem": "hope|grace|faith|joy|will|mercy|patience|chance|summer|dawn|spring|honor|charity|justice|art|rich|bill|mark|frank|earnest|miles|stormy|sunny|young|love",
    "Moons|For the quiz|Constellations": "Titan|Rhea|Miranda|Ariel|Oberon|Dione|Luna|Phoebe|Europa|Callisto|Andromeda|Leo|Orion|Cassiopeia|Vega|Mercury|Mars|Venus",
    "Dog breeds|Breeds": "Labrador|Beagle|Boxer|Jack Russell|Saint Bernard|King Charles spaniel|Great Dane|Collie|Pointer|Whippet|Doberman|Husky",
    "Months|Quarter plan|Deadlines": "January|April|May|June|August|March: budget|May: hiring|June: launch|August: holidays|October|early May|mid June",
    "Rooms|Meeting rooms|Tables": "Darwin|Curie|Newton|Turing|Lovelace|Tesla|Rosa Parks|Mandela|Einstein|Galileo|Room 2|Big room|Kitchen|Library",
}.items()}


def firm(r, names):
    """A company, half of them not named after a person"""
    if r.random() < 0.5:
        return own.company(r, names)
    a, b = v.pick(r, v.WORDS).capitalize(), v.pick(r, v.WORDS)
    return v.pick(r, [f"{a}{b}", f"{a} {b.capitalize()}", a]) + " " + v.pick(r, v.split("Ltd|Inc.|LLC|Labs|Logistics|Dental|Bakery|Studio|Group|Partners|School|Clinic|Pharmacy|Insurance|Bank|College|Hotel|Foods|GmbH|Media"))


def person(r, names):
    """A name as it stands in a table"""
    (first, last), k = names.pair(r), r.random()
    if k < 0.12:
        return f"{last}, {first}"
    if k < 0.18:
        return f"{first[0]}. {last}"
    if k < 0.24:
        return f"{first} {last[0]}" + v.pick(r, ["", "."])
    if k < 0.28:
        return f"{last.upper()} {first}"
    return first if k < 0.4 else names.full(r)


def one_line(make):
    return lambda r, n: make(r, n).replace("\n", ", ")


only = lambda make: lambda r, n: make(r)
any_of = lambda items: lambda r, n: v.pick(r, items)
# Heads of a column, the kind of its values, how to make one, and how often the column comes
COLUMNS = [
    ("Name|Full name|Customer|Client|Contact|Employee|Patient|Attendee|Student|Tenant|Member|Guest|Owner|Assigned to|Assignee|Reported by|Requested by|Manager|Driver|Teacher|Volunteer|Applicant|Cardholder|Account holder|Recipient|Ship to|Sold to|Signed by|Approved by|Caller|Next of kin|Emergency contact|Passenger|Candidate|Player|Speaker|Buyer|Seller|Witness|Parent|Doctor|Sender|Who|Customer name|Contact person|Legal name", "NAME", person, 9),
    ("First name|First|Given name|Forename|Preferred name|Nickname", "NAME", lambda r, n: n.first(r), 2),
    ("Last name|Last|Surname|Family name", "NAME", lambda r, n: n.last(r), 2),
    ("Email|E-mail|Email address|Mail|Contact email|Work email|Login email", "EMAIL", v.email, 4),
    ("Phone|Phone number|Mobile|Cell|Tel|Telephone|Contact number|Home phone|WhatsApp|Daytime phone|Fax|Tel.|Phone no.|Direct line", "PHONE", only(v.phone), 5),
    ("DOB|Date of birth|Birth date|Birthday|Born|D.O.B.|Birthdate", "BIRTHDATE", only(v.birthdate), 2),
    ("Address|Street address|Home address|Shipping address|Mailing address|Billing address|Delivery address|Residence|Deliver to|Property", "ADDRESS", one_line(v.address), 3),
    ("ZIP|Zip code|Postcode|Postal code|ZIP Code", "ZIPCODE", only(v.zipcode), 1),
    ("Customer ID|Customer no.|Employee ID|Emp #|Staff no|Member ID|Member no.|Student ID|Patient ID|MRN|Client no|Badge|Policy no.|Policy number|Loyalty no|User no|Employee number|Membership|Student no.|Payroll no|Customer number|Case worker ID", "GENERIC_ID", only(v.generic_id), 5),
    ("SSN|Social security number|Social Security No.|SS#", "NATIONAL_ID", only(v.ssn), 1),
    ("National ID|ID number|ID no.|Tax file number|National insurance|Health number|ID card", "NATIONAL_ID", only(v.national_id), 1),
    ("Passport|Passport no.|Passport number|Passport #|Travel document", "PASSPORT", only(v.passport), 1),
    ("Driver's license|DL|DL number|License no.|Driving licence|Licence no", "DRIVER_LICENSE", only(v.driver_license), 1),
    ("Card|Card number|Card no.|Credit card|Visa|Mastercard|Debit card|Card on file", "CARD_NUMBER", only(v.card), 1),
    ("Expiry|Exp|Exp. date|Expires|Valid thru|Expiration", "CARD_EXPIRY", only(v.expiry), 1),
    ("CVV|CVC|CVV2|Security code|CSC|Check|Check code|CVN", "CVC", only(v.cvc), 1),
    ("Account number|Account no.|Acct|Acct no|Bank account|IBAN|Account #|Pay to", "ACCOUNT_NUMBER", only(v.account), 2),
    ("Username|User|Login|User name|Handle|Screen name|Account name|User ID|Instagram|Discord", "USER_ID", v.username, 2),
    ("By|Operator|Owner|Changed by|Created by|Updated by|Closed by|Merged by|Actor|Author|On call|Uploader|Posted by|Last edited by", "USER_ID", v.username, 1),
    ("Password|Pass|PW|Temp password|Passcode|Secret|Wi-Fi password|Initial password", "SECRET", only(v.password), 1),
    ("PIN|Door code|Gate code|Alarm code|Locker code|Access code|Key safe|Lockbox|Entry code|Shed code|Temporary code|Combination|Lift code|Back gate", "SECRET", only(v.pin), 1),
    ("API key|Token|Access token|Secret key|Auth token|Client secret", "SECRET", only(v.key), 1),
    ("IP|IP address|Client IP|Source IP|Last IP|Remote addr", "IP_ADDRESS", only(v.ip), 1),
    ("LinkedIn|Profile|Website|Portfolio|GitHub|Link", "URL", v.url, 1),
    ("Plate|License plate|Registration|Reg no.|Vehicle reg|Plate no.|Car", "VEHICLE_NUMBER", only(v.plate), 1),
    ("VIN|Chassis no.|Vehicle ID", "VEHICLE_NUMBER", only(v.vin), 1),
    ("Blood type|Blood group|Blood", "ATTRIBUTE", any_of(v.BLOOD), 1),
    ("Religion|Faith|Religious affiliation", "ATTRIBUTE", any_of(v.RELIGIONS), 1),
    ("Order|Order no.|Order #|Order ID|Invoice|Invoice no.|Ticket|Ticket #|Case|Booking|PO number|Reference|Quote|Job no|RMA|Ref|Transaction|Request ID", None, only(v.order), 5),
    ("Tracking|Tracking no.|AWB|Parcel no|Tracking number", None, only(v.tracking), 1),
    ("SKU|Part no.|Serial|Serial no.|Model|Asset tag|Batch|Lot|Item no.|Meter no", None, only(v.part), 2),
    ("Date|Start date|Due|Due date|Joined|Hired|Created|Last visit|Appointment|Check-in|Renewal|Sent|Signed|Paid on|Admitted|Expires on|Last login|Moved in", "DATE", only(v.date), 4),
    ("City|Town|Location|Branch|Office|Site|Destination|From|To|Hometown", "PLACE", any_of(own.CITIES), 2),
    ("Company|Employer|Organisation|Organization|Supplier|Vendor|School|Insurer|Client company|Bank", "ORGANIZATION", firm, 2),
    ("Amount|Total|Balance|Price|Paid|Fee|Salary|Net|Deposit|Rent", None, only(v.amount), 4),
    ("Qty|Quantity|Units|Count|Nights|Hours|Score|Points|No.|#", None, lambda r, n: str(r.randint(1, 120)), 3),
    ("Status|State|Result|Stage|Attending|Paid?", None, any_of(STATUS), 4),
    ("Item|Product|Description|Subject|Service|Reason|Issue", None, any_of(ITEMS), 3),
    ("Notes|Note|Comment|Remarks|Details", None, any_of(NOTES), 3),
    ("Time|Slot|Arrival|Start|Pickup", None, lambda r, n: f"{r.randint(0, 23):02d}:{v.pick(r, ['00', '15', '30', '45'])}", 2),
    ("Department|Team|Dept|Group|Role|Title|Position|Job title", None, any_of(ROLES), 3),
    ("Age", IGNORE, lambda r, n: str(r.randint(1, 97)), 1),
    ("Gender|Sex", None, any_of(v.split("F|M|female|male|X|f|m")), 1),
    ("Room|Seat|Table|Bay|Desk|Locker|Unit", None, lambda r, n: v.pick(r, ["", "", "A", "B-"]) + str(r.randint(1, 420)), 1),
]
COLUMNS = [(v.split(heads), kind, make, often) for heads, kind, make, often in COLUMNS]


def columns(r, least, most, need=("NAME",)):
    """So many different columns, one of them with a name nine times in ten"""
    chosen = [r.choice([c for c in COLUMNS if c[1] in need])] if r.random() < 0.9 else []
    size = r.randint(least, most)
    while len(chosen) < size:
        c = r.choices(COLUMNS, [c[3] for c in COLUMNS])[0]
        if c not in chosen:
            chosen.append(c)
    r.shuffle(chosen)
    # A first and a last name stand next to each other
    first, last = COLUMNS[1], COLUMNS[2]
    if first in chosen and last in chosen:
        chosen.remove(last)
        chosen.insert(chosen.index(first) + r.randint(0, 1), last)
    return chosen


def coded(r, head, style):
    """A head as a program writes it: customer_name, customerName, CUSTOMER_NAME"""
    words = re.findall(r"[A-Za-z0-9]+", head.replace("#", " no ").replace("'", "")) or ["n"]
    low = [w.lower() for w in words]
    return {"snake": "_".join(low), "camel": low[0] + "".join(w.capitalize() for w in low[1:]), "upper": "_".join(low).upper(), "kebab": "-".join(low), "pascal": "".join(w.capitalize() for w in low)}[style]


def cells(r, names, chosen, rows):
    """The rows: a list of (text, kind). Now and then a cell is empty."""
    empty = v.pick(r, ["", "-", "n/a", "N/A", "unknown", "TBC"])
    out = []
    for _ in range(rows):
        row = []
        for _, kind, make, _ in chosen:
            row.append((empty, None) if r.random() < 0.06 else (make(r, names), kind))
        out.append(row)
    return out


def fill(r, names, b, template, given=None):
    """Add a sentence with slots to the text"""
    text, labels = own.slots(r, names, template, given)
    n = b.n + 1
    b.text += text
    b.labels += [c if c is None or c == IGNORE else (c[0], (n, c[1])) for c in labels]
    b.n = n


def delimited(r, names, b):
    sep = v.pick(r, [",", ",", ",", ";", "\t", "|", ", ", " | "])
    chosen = columns(r, 2, 7)
    style = v.pick(r, [None, None, "snake", "snake", "camel", "upper"])
    quoted = sep.strip() in (",", ";") and r.random() < 0.25
    if r.random() < 0.9:
        b.add(sep.join(coded(r, v.pick(r, c[0]), style) if style else v.pick(r, c[0]) for c in chosen) + "\n")
    for row in cells(r, names, chosen, r.randint(1, 9)):
        for i, (text, kind) in enumerate(row):
            b.add(sep if i else "")
            quote = '"' if quoted or sep.strip() and sep.strip() in text else ""
            b.add(quote)
            b.add(text, kind)
            b.add(quote)
        b.add("\n")


def markdown(r, names, b):
    chosen = columns(r, 2, 6)
    b.add("| " + " | ".join(v.pick(r, c[0]) for c in chosen) + " |\n|" + "|".join([v.pick(r, ["---", ":---", "-----"])] * len(chosen)) + "|\n")
    for row in cells(r, names, chosen, r.randint(1, 8)):
        for text, kind in row:
            b.add("| ")
            b.add(text, kind)
            b.add(" ")
        b.add("|\n")


def aligned(r, names, b):
    """A table set with spaces, as a terminal or a query prints it"""
    chosen = columns(r, 2, 5)
    rows, bar = cells(r, names, chosen, r.randint(1, 8)), v.pick(r, ["   ", "  ", " | "])
    heads = [coded(r, v.pick(r, c[0]), "snake") if bar == " | " else v.pick(r, c[0]) for c in chosen]
    wide = [max(len(h), *(len(row[i][0]) for row in rows)) for i, h in enumerate(heads)]
    b.add(bar.join(h.ljust(w) for h, w in zip(heads, wide)).rstrip() + "\n")
    if bar == " | " or r.random() < 0.3:
        b.add(("-+-" if bar == " | " else bar).join("-" * w for w in wide) + "\n")
    for row in rows:
        for i, ((text, kind), w) in enumerate(zip(row, wide)):
            b.add(bar if i else "")
            b.add(text, kind)
            b.add(" " * (w - len(text)) if i < len(row) - 1 else "")
        b.add("\n")


def record(r, names, b):
    """One person or thing, a line for each value, or the value under its head"""
    chosen = columns(r, 3, 9)
    colon = v.pick(r, [": ", ": ", ": ", ": ", ":", " - ", " = ", ":\t", "\t", ":\n", "\n", " : ", " .... "])
    mark = v.pick(r, ["", "", "", "", "- ", "* ", "• "]) if "\n" not in colon else ""
    bold = v.pick(r, ["", "", "", "**"]) if colon == ": " else ""
    change = v.pick(r, [str, str, str, str.lower, str.upper])
    if r.random() < 0.3:
        b.add(v.pick(r, v.split("Customer record|NEW CLIENT|Registration form|Patient intake|Booking details|Your details|Contact sheet|Incident report|Application|Delivery note|Order summary|Lease details|Emergency card")) + "\n")
    for _ in range(v.pick(r, [1, 1, 1, 2, 3])):
        for (heads, _, _, _), (text, kind) in zip(chosen, cells(r, names, chosen, 1)[0]):
            b.add(f"{mark}{bold}{change(v.pick(r, heads))}{colon.rstrip() if not text else colon if not bold else ':' + bold + ' '}")
            b.add(text, kind)
            b.add("\n")
        b.add("\n")
    b.text, b.labels = b.text.rstrip("\n"), b.labels[: len(b.text.rstrip("\n"))]


def structured(r, names, b):
    """JSON, YAML, XML or the values of an INSERT"""
    chosen = columns(r, 2, 7)
    form = v.pick(r, ["json", "json", "json", "yaml", "yaml", "xml", "sql"])
    style = v.pick(r, ["snake", "snake", "camel", "kebab"] if form in ("yaml", "xml") else ["snake", "snake", "camel"])
    keys = [coded(r, v.pick(r, c[0]), style) for c in chosen]
    rows = cells(r, names, chosen, r.randint(1, 4))
    if form == "sql":
        b.add(f"INSERT INTO {v.pick(r, v.split('customers|users|patients|orders|contacts|members|staff'))} ({', '.join(keys)}) VALUES\n")
        for n, row in enumerate(rows):
            for i, (text, kind) in enumerate(row):
                b.add(("  ('" if not i else "', '"))
                b.add(text.replace("'", "''"), kind)
            b.add("')" + (",\n" if n < len(rows) - 1 else ";"))
        return
    outer = v.pick(r, v.split("customers|users|patients|orders|contacts|members|results|data"))
    tight, listed = r.random() < 0.3, len(rows) > 1 or r.random() < 0.4
    if form == "json":
        b.add("[" if listed else "")
        for n, row in enumerate(rows if listed else rows[:1]):
            b.add(("," if n else "") + ("" if tight else "\n  " if listed else "") + "{")
            for i, (key, (text, kind)) in enumerate(zip(keys, row)):
                b.add(("," if i else "") + ("" if tight else "\n    " if listed else "\n  ") + json.dumps(key) + (":" if tight else ": "))
                bare = kind is None and text.isdigit()
                b.add("" if bare else '"')
                b.add(text.replace('"', "'"), kind)
                b.add("" if bare else '"')
            b.add("}" if tight else "\n  }" if listed else "\n}")
        b.add(("" if tight else "\n") + "]" if listed else "")
    elif form == "yaml":
        b.add(outer + ":\n")
        for row in rows:
            for i, (key, (text, kind)) in enumerate(zip(keys, row)):
                quote = v.pick(r, ["", "", '"'])
                b.add(("  - " if not i else "    ") + key + ": " + quote)
                b.add(text, kind)
                b.add(quote + "\n")
    else:
        for row in rows:
            b.add(f"<{outer[:-1]}>\n")
            for key, (text, kind) in zip(keys, row):
                b.add(f"  <{key}>")
                b.add(text, kind)
                b.add(f"</{key}>\n")
            b.add(f"</{outer[:-1]}>\n")


def log(r, names, b):
    """Lines of a server log"""
    y, m, d, form = r.randint(2024, 2027), r.randint(1, 12), r.randint(1, 28), r.randrange(4)
    who = [(v.username(r, names), v.email(r, names), v.ip(r, short=True), v.generic_id(r)) for _ in range(3)]
    for _ in range(r.randint(2, 7)):
        clock = f"{r.randint(0, 23):02d}:{r.randint(0, 59):02d}:{r.randint(0, 59):02d}"
        user, mail, ip, number = v.pick(r, who)
        stamp = [f"{y}-{m:02d}-{d:02d}T{clock}Z ", f"{v.MONTHS[m - 1][:3]} {d:2d} {clock} {v.pick(r, v.WORDS)}-{r.randint(1, 9)} ", f"[{y}-{m:02d}-{d:02d} {clock},{r.randint(100, 999)}] ", f"{y}/{m:02d}/{d:02d} {clock} "][form]
        line = v.pick(r, [
            "INFO login ok user={user} ip={ip}", "sshd[{pid}]: Failed password for {user} from {ip} port {port} ssh2", "WARN payment declined customer_id={number} order={order}", "ERROR could not send mail to {mail}: 550 mailbox unavailable",
            "INFO order {order} created by {user}", "DEBUG cache miss key=session:{hex} ttl=300", "INFO user {user} changed email to {mail}", "WARN rate limit hit from {ip}, 42 requests in 10s", "ERROR request {hex} timed out after 30000ms", "INFO job {pid} finished in 4.2s",
            'nginx: {ip} - {user} "GET /orders/{pid} HTTP/1.1" 200 512', "sudo: {user} : TTY=pts/0 ; COMMAND=/usr/bin/apt update", "INFO GET /api/reports/{pid} 404 12ms", "INFO GET /api/users/{number} 200 12ms", "INFO profile updated for {mail} (id {number})", "ERROR login failed for {mail} from {ip}",
            "INFO export finished owner={user} rows=412", "INFO ticket {order} closed by={user}", "audit: actor={user} action=delete target=report/{pid}", 'INFO override set operator="{user}" shift=night', "INFO deploy {hex} approved_by={user}", "WARN lock on /orders/{pid} held by {user} for 90s",
        ])  # fmt: skip
        b.add(stamp)
        fill(r, names, b, line, {"user": (user, "USER_ID"), "ip": (ip, "IP_ADDRESS"), "mail": (mail, "EMAIL"), "number": (number, "GENERIC_ID"), "pid": (str(r.randint(200, 99999)), None), "port": (v.port(r), None), "hex": (v.token(r, 12, v.HEX), None), "order": (v.order(r), None)})
        b.add("\n")


def address_of(r, names, full):
    """A mail address made of the name, as at work"""
    first, last = v.plain(full.split()[0]), v.plain(full.split()[-1])
    return v.pick(r, [f"{first}.{last}", f"{first}", f"{first[0]}{last}", f"{first}_{last}", f"{first[0]}.{last}"]) + "@" + v.pick(r, [f"{v.pick(r, v.WORDS)}{v.pick(r, v.WORDS)}.com", "example.com", "example.org", f"{v.pick(r, v.WORDS)}.co.uk", "gmail.com"])


def said(r, names, b, people):
    """What somebody writes in a chat or a mail, sometimes with a name in it"""
    if r.random() < 0.35:
        given = {"first": (v.pick(r, people).split()[0], "NAME"), "first2": (v.pick(r, people).split()[0], "NAME")} if r.random() < 0.6 else None
        fill(r, names, b, v.pick(r, NAMING), given)
    else:
        b.add(v.pick(r, SAID))


# Who speaks in a chat without being named
SPEAKERS = v.split("""Me|You|me|Support|Agent|Customer|Host|Caller|dispatch|Dispatcher|driver|rider|nurse|Doctor|Patient|Teacher|Admin|admin|system|Bot|Reception|office|Front desk|Interviewer|Candidate|Speaker 1|Speaker 2|mum|Mom|dad|Gran|boss|Landlord|Tenant
Neighbour|Seller|Buyer|Coach|Moderator|User|Assistant|Q|A|HR|IT|Kitchen|Guard|Chair|Secretary|Judge|Narrator|Operator|Pharmacist|Staff|Guest|Client|Shop|Clerk|Tutor|student|chat|note""")


def chat(r, names, b):
    """A chat copied out of an app, or typed as one"""
    form, k = r.randrange(18), r.random()
    make = (lambda: v.username(r, names)) if k < 0.12 else (lambda: person(r, names)) if k < 0.24 else (lambda: names.full(r)) if form in (3, 4, 5) or k < 0.45 else (lambda: names.first(r))
    people = [(make(), "USER_ID" if k < 0.12 else "NAME") for _ in range(r.randint(2, 4))]
    if r.random() < 0.3:
        for i in range(r.choice([1, 1, 1, 2, len(people)])):
            people[i] = (v.pick(r, SPEAKERS), None)
    known = [name for name, kind in people if kind == "NAME"] or [names.first(r)]
    h, minute = r.randint(7, 21), r.randint(0, 40)
    y, m, d = r.randint(24, 27), r.randint(1, 12), r.randint(1, 28)
    for _ in range(r.randint(3, 9)):
        who, kind = v.pick(r, people)
        minute += r.randint(0, 6)
        clock = f"{h:02d}:{minute % 60:02d}"
        half = f"{(h - 1) % 12 + 1}:{minute % 60:02d} {'AM' if h < 12 else 'PM'}"
        before, after = [
            ("", ": "), (f"[{clock}] ", ": "), ("", f" ({clock}): "), ("", f"  {half}\n"), ("", f"\n{half}\n"), (f"{m}/{d}/{y}, {half} - ", ": "), (f"[{d:02d}/{m:02d}/{y}, {clock}:{r.randint(10, 59)}] ", ": "), ("", " — Today at " + half + "\n"), (f"{clock} ", " | "),
            ("", f" {clock}: "), (f"{clock} ", ": "), (f"{clock} - ", ": "), (f"[{clock}] <", "> "), ("<", "> "), ("**", ":** "), ("", "\n"), (f"({clock}) ", ": "), ("- ", ": "),
        ][form]  # fmt: skip
        b.add(before)
        b.add(who, kind)
        b.add(after)
        said(r, names, b, known)
        b.add("\n" if form not in (3, 4, 7, 15) else "\n\n")


BREAKS = v.split("lunch|closed|empty|break|vacant|courier|staff meeting|fire drill|no show|set up|walk-in|hold|news|tidy up|tea|school run|bell test|delivery, two boxes|boiler man|bank|cleaning|questions|day off|bus leaves|doors open|kick-off|nothing booked")


def schedule(r, names, b):
    """Who comes at what time: a round, a rota, an appointment book, a visitors' log"""
    if r.random() < 0.6:
        b.add(v.pick(r, v.split("Appointments|Rota|Delivery round|Visitors|Tuesday|Duty log|Bookings for Saturday|Programme|Lessons this week|Route|Sign-in sheet|Night shift|Clinic list|Today|Timetable")) + v.pick(r, ["\n", ":\n", "\n\n"]))
    form, gap, days = r.randrange(6), v.pick(r, [" ", " ", " – ", " - ", " — ", ": ", "    ", "\t", " | ", ", "]), r.random() < 0.2
    minutes = r.randint(6, 12) * 60 + 5 * r.randrange(12)
    for _ in range(r.randint(3, 9)):
        h, m = divmod(minutes, 60)
        h %= 24
        clock = [f"{h:02d}:{m:02d}", f"{h:02d}:{m:02d}", f"{h}.{m:02d}", f"{h:02d}{m:02d}", f"{(h - 1) % 12 + 1}:{m:02d}{'am' if h < 12 else 'pm'}", f"{(h - 1) % 12 + 1}"][form]
        minutes += r.choice([5, 7, 10, 15, 20, 30, 45, 60])
        b.add((v.pick(r, v.split("Mon|Tue|Wed|Thu|Fri|Sat|Sun")) + " " if days else "") + clock + gap)
        k = r.random()
        if k < 0.25:
            b.add(v.pick(r, BREAKS if r.random() < 0.7 else ITEMS))
        elif k < 0.32:
            b.add(firm(r, names), "ORGANIZATION")
        else:
            b.add(v.pick(r, ["", "", "", "", "Mr ", "Mrs ", "Ms ", "Dr "]))
            b.add(names.last(r) if b.text[-3:] in ("Mr ", "rs ", "Ms ", "Dr ") else person(r, names), "NAME")
            k = r.random()
            if k < 0.6:
                b.add(gap if gap.strip() == "" and len(gap.expandtabs(4)) > 1 else v.pick(r, [", ", ", ", " ", " (", " - "]))
                open_bracket = b.text.endswith("(")
                if k < 0.15:
                    b.add(v.phone(r), "PHONE")
                elif k < 0.3:
                    b.add(v.address(r, names).replace("\n", ", "), "ADDRESS")
                else:
                    b.add(v.pick(r, ITEMS if r.random() < 0.6 else NOTES).lower())
                b.add(")" if open_bracket else "")
        b.add("\n")


def vcard(r, names, b):
    """Contacts as phones and mail programs export them"""
    for _ in range(r.choice([1, 1, 2, 3])):
        full = names.full(r)
        first, last = full.split()[0], full.split()[-1]
        b.add(f"BEGIN:VCARD\nVERSION:{v.pick(r, ['2.1', '3.0', '4.0'])}\nN:")
        b.add(last, "NAME")
        b.add(";")
        b.add(first, "NAME")
        b.add(";;;\nFN:")
        b.add(full, "NAME")
        for part in r.sample(["org", "title", "tel", "tel", "email", "adr", "bday", "url", "note"], r.randint(1, 6)):
            if part == "org":
                b.add("\nORG:")
                b.add(firm(r, names), "ORGANIZATION")
            elif part == "title":
                b.add("\nTITLE:" + v.pick(r, ROLES))
            elif part == "tel":
                b.add("\nTEL" + v.pick(r, [";TYPE=CELL:", ";CELL:", ";TYPE=WORK,VOICE:", ";type=HOME;type=VOICE:", ":", ";VALUE=uri;TYPE=home:tel:"]))
                b.add(v.phone(r), "PHONE")
            elif part == "email":
                b.add("\nEMAIL" + v.pick(r, [";TYPE=INTERNET:", ":", ";TYPE=work:", ";type=INTERNET;type=HOME:"]))
                b.add(address_of(r, names, full), "EMAIL")
            elif part == "adr":
                b.add("\nADR" + v.pick(r, [";TYPE=HOME:;;", ";HOME:;;", ";TYPE=WORK:;;", ":;;"]))
                b.add(v.address(r, names).replace("\n", ";").replace(", ", ";"), "ADDRESS")
            elif part == "bday":
                b.add("\nBDAY:")
                b.add(f"{r.randint(1940, 2012)}{v.pick(r, ['-', ''])}{r.randint(1, 12):02d}-{r.randint(1, 28):02d}".replace("-", "" if r.random() < 0.3 else "-"), "BIRTHDATE")
            elif part == "url":
                b.add("\nURL:")
                b.add(v.url(r, names), "URL")
            else:
                b.add("\nNOTE:" + v.pick(r, NOTES))
        b.add("\nEND:VCARD\n")


def mail(r, names, b):
    """A mail with its head, its signature, and sometimes the mail it answers"""
    a, c = names.full(r), names.full(r)
    when = v.date(r)

    def head(name, kind="NAME"):
        address = address_of(r, names, name)
        k = r.random()
        if k < 0.75:
            quote = v.pick(r, ["", "", '"'])
            b.add(quote)
            b.add(name, "NAME")
            b.add(quote + v.pick(r, [" <", " <", " [mailto:"]))
        b.add(address, "EMAIL")
        b.add("" if k >= 0.75 else ">" if b.text[-len(address) - 1] == "<" else "]")

    b.add("From: ")
    head(a)
    if r.random() < 0.6:
        b.add(v.pick(r, ["\nSent: ", "\nDate: "]))
        b.add(when, "DATE")
    b.add("\nTo: ")
    head(c)
    if r.random() < 0.3:
        b.add("\nCc: ")
        head(names.full(r))
    b.add("\nSubject: " + v.pick(r, ["Re: ", "", "FW: "]) + v.pick(r, ITEMS) + "\n\n" + v.pick(r, ["Hi ", "Dear ", "Hello ", "", "Hey "]))
    b.add(c.split()[0], "NAME")
    b.add(",\n\n")
    for _ in range(r.randint(1, 3)):
        said(r, names, b, [a, c])
        b.add(v.pick(r, [". ", ".\n", "\n"]))
    b.add("\n" + v.pick(r, ["Best,", "Thanks,", "Kind regards,", "Cheers,", "Regards", "Best regards,", "--", "Yours sincerely,"]) + "\n")
    signature(r, names, b, a)
    if r.random() < 0.35:
        b.add("\n\nOn " + v.pick(r, ["Tue, ", "", "Fri, "]))
        b.add(v.date(r), "DATE")
        b.add(f" at {r.randint(1, 12)}:{r.randint(10, 59)} {v.pick(r, ['AM', 'PM'])}, ")
        head(c)
        b.add(" wrote:\n> ")
        said(r, names, b, [a, c])


def signature(r, names, b, name=None):
    name = name or names.full(r)
    b.add(name if r.random() < 0.75 else name.split()[0], "NAME")
    lines = r.sample(["role", "firm", "phone", "email", "url", "address"], r.randint(0, 4))
    gap = v.pick(r, ["\n", "\n", " | "])
    for part in lines:
        b.add(gap)
        if part == "role":
            b.add(v.pick(r, ROLES))
        elif part == "firm":
            b.add(firm(r, names), "ORGANIZATION")
        elif part == "phone":
            b.add(v.pick(r, ["", "", "T: ", "Tel: ", "M ", "Phone: ", "o: "]))
            b.add(v.phone(r), "PHONE")
        elif part == "email":
            b.add(address_of(r, names, name), "EMAIL")
        elif part == "url":
            b.add(v.linkedin(r, names), "URL")
        else:
            b.add(v.address(r, names).replace("\n", ", "), "ADDRESS")


def people(r, names, b):
    """A list of people: who comes, who sits where, who is on duty"""
    b.add(v.pick(r, v.split("Attendees|Guest list|Present|On call|Group 3|Seating|Signed up so far|Coming|Team|Who's bringing what|Rota|Carpool|Invited|Class list|Players|Contacts|Birthday list|Speakers|People to thank|Still to call|Winners|cc")) + v.pick(r, [":\n", ":\n", "\n", ": "]))
    form, inline = r.randrange(10), b.text[-1] == " "
    short = r.random() < 0.45
    lower = r.random() < 0.2

    def one():
        name = names.first(r) if short else person(r, names)
        return name.lower() if lower else name

    size = r.randint(3, 12)
    days = v.split("Mon|Tue|Wed|Thu|Fri|Sat|Sun|Monday|Tuesday|Wednesday|Thursday|Friday|Week 1|Week 2|AM|PM|Lead|Backup|Notes by|Table 2|Car 1|Car 2")
    for i in range(size):
        if inline:
            b.add("" if not i else " and " if i == size - 1 and r.random() < 0.4 else ", ")
            b.add(one(), "NAME")
            if form == 1:
                b.add(f" ({v.pick(r, ROLES)})")
            continue
        b.add(["", "- ", f"{i + 1}. ", "* ", "", "• ", "[ ] ", f"{v.pick(r, days)}: ", f"{i + 1}) ", f"{v.pick(r, ITEMS)}{v.pick(r, [': ', ' - ', ' – '])}"][form])
        b.add(one(), "NAME")
        if r.random() < (0.5 if form in (7, 9) else 0.1):
            b.add(v.pick(r, ["/", "/", " / ", "+", " + ", ", ", " & ", " and "]))
            b.add(one(), "NAME")
        k = r.random()
        if k < 0.35:
            b.add(v.pick(r, [" ({})", ", {}", " - {}", ": {}", " – {}"]).format(v.pick(r, ROLES if r.random() < 0.6 else ITEMS)))
        elif k < 0.5:
            b.add(v.pick(r, [", ", " ", " - ", ": "]))
            b.add(v.phone(r), "PHONE")
        b.add("\n")


def things(r, names, b):
    """A list in the same forms that names nobody"""
    kind, words = None, []
    k = r.random()
    if k < 0.12:
        head, words, kind = "Places to see|Cities|Branches|Stops|Deliver to", r.sample(own.CITIES, 10), "PLACE"
    elif k < 0.24:
        head, words, kind = "Suppliers|Sponsors|Quotes from|Clients|Exhibitors", [firm(r, names) for _ in range(8)], "ORGANIZATION"
    elif k < 0.36:
        head, words = "To do|Agenda|Open items|Packing|Repairs|Returns", r.sample(ITEMS + NOTES, 12)
    else:
        head = v.pick(r, sorted(THINGS))
        words = THINGS[head]
    b.add(v.pick(r, v.split(head)) + v.pick(r, [":\n", "\n", ": ", ": "]))
    inline, mark = b.text[-1] == " ", v.pick(r, ["", "- ", "* ", "• ", "[ ] ", "{}. ", "{}) "])
    lower = r.random() < 0.25
    for i, word in enumerate(r.sample(words, min(len(words), r.randint(3, 10)))):
        b.add((", " if i else "") if inline else mark.format(i + 1))
        b.add(word.lower() if lower else word, kind)
        b.add("" if inline else v.pick(r, ["", "", "", f" x{r.randint(2, 9)}", f" - {v.amount(r)}", f" ({v.pick(r, STATUS)})"]) + "\n")


def settings(r, names, b):
    """A file with settings, some of them secret"""
    form = v.pick(r, ["env", "env", "yaml", "export", "ini"])
    lines = [("SMTP_USER", v.email(r, names), "EMAIL"), ("DB_USER", v.username(r, names), "USER_ID"), ("DB_PASSWORD", v.password(r), "SECRET"), ("API_KEY", v.key(r), "SECRET"), ("SECRET_KEY", v.token(r, 40), "SECRET"), ("DB_HOST", v.ip(r, short=True), "IP_ADDRESS"), ("DB_NAME", v.pick(r, v.WORDS) + "_prod", None), ("PORT", v.port(r), None), ("LOG_LEVEL", "debug", None), ("ADMIN_EMAIL", v.email(r, names), "EMAIL"), ("TIMEOUT", "30", None), ("REGION", v.pick(r, ["us-east-1", "eu-west-2", "ap-south-1"]), None), ("GITHUB_TOKEN", v.key(r, "git"), "SECRET"), ("WEBHOOK_SECRET", v.token(r, 24), "SECRET"), ("BUILD_ID", v.order(r), None), ("COMMIT", v.commit(r), None), ("VERSION", v.version(r), None)]
    for key, value, kind in r.sample(lines, r.randint(2, 7)):
        key = key.lower() if form in ("yaml", "ini") else key
        quote = v.pick(r, ["", "", '"', "'"]) if '"' not in value and "'" not in value else ""
        b.add(("export " if form == "export" else "") + key + {"env": "=", "export": "=", "yaml": ": ", "ini": " = "}[form] + quote)
        b.add(value, kind)
        b.add(quote + "\n")


FORMS = [(delimited, 5), (markdown, 3), (aligned, 3), (record, 8), (structured, 5), (log, 2), (chat, 10), (schedule, 4), (mail, 5), (people, 5), (vcard, 0.7), (things, 4), (settings, 1.5), (signature, 1)]


def table(r, names):
    """One of the forms, with its char labels, and often what the writer wants with it"""
    b = own.Builder()
    before = r.random() < 0.25
    if before:
        fill(r, names, b, v.pick(r, REQUESTS))
        b.add(v.pick(r, ["\n\n", "\n"]))
    r.choices([f for f, _ in FORMS], [often for _, often in FORMS])[0](r, names, b)
    if not before and r.random() < 0.6:
        fill(r, names, b, v.pick(r, ["\n\n", "\n"]) + v.pick(r, REQUESTS))
    text, labels = b.done()
    assert len(text) == len(labels)
    return text, labels
