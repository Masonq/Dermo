"""Turns every shop's own wording into one vocabulary: gender, category, sizes."""
import re
import unicodedata

# ---------- text ----------

def fold(s: str) -> str:
    """lowercase latin without diacritics; Serbian cyrillic is transliterated."""
    s = (s or "").lower()
    cyr = "абвгдђежзијклљмнњопрстћуфхцчџш"
    lat = ["a", "b", "v", "g", "d", "dj", "e", "z", "z", "i", "j", "k", "l", "lj", "m", "n", "nj", "o", "p", "r", "s", "t", "c", "u", "f", "h", "c", "c", "dz", "s"]
    s = "".join(lat[cyr.index(ch)] if ch in cyr else ch for ch in s)
    s = s.replace("đ", "dj")
    s = unicodedata.normalize("NFKD", s)
    return "".join(ch for ch in s if not unicodedata.combining(ch))


def parse_price(v) -> float | None:
    """'19.499,00' / '6 599' / 459000 (cents) handled by callers; returns RSD."""
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v) if v > 0 else None
    s = re.sub(r"[^\d,\.]", "", str(v))
    if not s:
        return None
    if "," in s and "." in s:
        s = s.replace(".", "").replace(",", ".") if s.rfind(",") > s.rfind(".") else s.replace(",", "")
    elif "," in s:
        head, _, tail = s.rpartition(",")
        s = head.replace(",", "") + ("." + tail if len(tail) <= 2 else tail)
    elif s.count(".") >= 1:
        head, _, tail = s.rpartition(".")
        s = s.replace(".", "") if len(tail) == 3 else head.replace(".", "") + "." + tail
    try:
        p = float(s)
    except ValueError:
        return None
    return p if p > 0 else None


# ---------- gender ----------

def gender_of(*texts: str) -> str:
    t = " ".join(fold(x) for x in texts if x)
    if re.search(r"\b(unisex|uniseks)\b", t):
        return "u"
    w = re.search(r"\b(zen\w*|woman|women|she|dame|za zene|devojk\w*)\b", t)
    m = re.search(r"\b(mus\w*|man|men|he|gospod\w*|za muskarce|decac\w*)\b", t)
    if w and not m:
        return "w"
    if m and not w:
        return "m"
    return ""


# ---------- category ----------
# order matters: first match wins (more specific words first)
CATEGORIES: list[tuple[str, str, str]] = [
    # key, label (sr), regex on folded title + shop category path
    ("patike", "Patike", r"patik|sneaker|tenisic|trainers?\b|running shoe"),
    ("cizme", "Čizme", r"cizm|gleznjac|\bboots?\b|bootie|cokul"),
    ("sandale", "Sandale i papuče", r"sandal|papuc|japank|natikac|slide|mule|klomp"),
    ("cipele", "Cipele", r"cipel|mokasin|baletank|balerin|loafer|stikl|salonk|espadril|obuca|shoes?\b|derby|oksford"),
    ("jakne", "Jakne i kaputi", r"jakn|kaput|krzno|mantil|parka|pufer|puffer|prsluk|vetrovk|bunda|trenc|outerwear|anorak|\bcoats?\b|jacket|poncho|pelerin|shacket"),
    ("farmerke", "Farmerke", r"farmerk|dzins|jeans|denim pantal|teksas"),
    ("trenerke", "Trenerke i sport", r"trenerk|helank|tajic|legging|jogger|dzoger|sportsk\w* (gornj|donj)|active|trenirk|za trening|biciklist"),
    ("haljine", "Haljine", r"haljin|dress|kombinezon|halijn"),
    ("suknje", "Suknje", r"suknj|skirt|skort"),
    ("sortsevi", "Šortsevi", r"sorts|bermud|shorts?\b|\bsorc"),
    ("pantalone", "Pantalone", r"pantalon|trousers|chino|kargo|cargo|hlac|kulot"),
    ("duksevi", "Duksevi", r"duks|hoodie|sweatshirt|dukseric|snuddie|snoodie"),
    ("dzemperi", "Džemperi", r"dzemper|kardigan|pulover|rolk|pletenin|knit|sweater|vuna|kasmir|turtleneck|dolcevit"),
    ("kosulje", "Košulje i bluze", r"kosulj|bluz|shirt\b|shirts-blouses|tunik|blouse"),
    ("donji_ves", "Donji veš i pidžame", r"donji ves|spavacic|kucni ogrtac|bademantil|carap|bokser|gacic|grudnjak|pidzam|homewear|underwear|socks|carape|brushalter|\bbrus\b|\bbrass\b|bralette|grudnja|\btang[ei]\b|brazilk|brazilsk|hipster|hulahop|tights|\bstring\b|podvezic|nazuvic|stopalic|pyjama|pyzam|korzet|corset|brassiere|ogrtac|\bkimono"),
    ("sakoi", "Sakoi i odela", r"\bsako|blejzer|blazer|\bodel[oa]\b|\bodela\b|\bsuits?\b|zaket"),
    ("majice", "Majice i topovi", r"majic|longsleeve|korset|t-shirt|top\b|topovi|bodi\b|body\b|polo|potkosulj|tees?\b|long.?sleeve|bodij"),
    ("kupaci", "Kupaći", r"kupac|bikini|swim"),
    ("torbe", "Torbe i rančevi", r"torb|ranac|ranc|novcanik|bag\b|bags|backpack|ruksak"),
    ("aksesoari", "Aksesoari", r"kais|kapa\b|kape|sal\b|salovi|rukavic|naocar|nakit|ogrlic|ogrilic|bandan|mindjus|narukvic|kacket|sesir|accessor|aksesoar|modni dodaci|marama|scarf|beanie|\bcaps?\b|\bhats?\b|belt\b|gloves|skijask|goggles|leptir.?masn|kravat|privez|\bprsten|sat\b|satovi|watch|beretk|grejac|grijac|balaklav|snood|rajf|traka za kosu|gumica za kosu|privesak|pojas\b|remen|\bbros|wallet|card holder|mittens|muffler|kapuljac|kaszket|maramic|neseser|kozmeticka|dodaci"),
]
CATEGORY_LABELS = {k: lbl for k, lbl, _ in CATEGORIES}

# not clothes at all: perfume, stationery, furniture, home, cosmetics, toys — kept out of the feed
NOT_FASHION = "nemoda"
_NOT_FASHION_RE = re.compile(
    r"\bed[pt]\b|parfem|parfum|eau de|\d+ ?ml\b|fl\.? ?oz|mirisn|\bsvec[ae]\b|svecnjak|sveska|olovk|planer|rokovnik|"
    r"nalepnic|pecat|blok za|samolepljiv|\bstolic|hoklic|komod|\bcebe\b|jastu[kc]|posteljin|peskir|prekrivac|\bsolj|tanjir|"
    r"\bcas[ae]\b|\bvaz[ae]\b|ukras|krojack|kozmetik|krema za|losion|sampon|lak za nokt|ruz za usn|igrack|tepih|zaves|"
    r"\blamp[ae]\b|ram za sliku|knjig|kalendar|poklon kartic|gift card|difuzer|osvezivac|sapun|gel za tus|dezodoran|maskar|"
    r"puder|sminka|ogledal|organizator|\bvesalic|\bkorp[ae]\b|\bstalak|candle|notebook|\bpen\b|perfume|fragrance|"
    r"magnet|spajalic|flomaster|registrator|lepljiv\w* belesk|\btabl[ae]\b|\bpanel\b|\bpolic[ae]\b|\bsto\b|stocic|\bdesk\b|"
    r"stolnjak|jorgan|snezna kugla|hajlajter|rumenil|karmin|sjenil|senka za oci|shadow stick|gel za obrv|\bsashet|posudic|"
    r"vatic|bradavic|maska za (telefon|iphone)|phone case|cetka za kosu"
)
SHOE_CATS = {"patike", "cizme", "sandale", "cipele"}
NO_SIZE_CATS = {"torbe"}
_CAT_RE = [(k, re.compile(rx)) for k, _, rx in CATEGORIES]


def category_of(title: str, path: str = "") -> str:
    """title decides first (it is about the item itself), the shop's category path is the fallback."""
    if _NOT_FASHION_RE.search(fold(title)):
        return NOT_FASHION
    for text in (fold(title), fold(path)):
        for key, rx in _CAT_RE:
            if rx.search(text):
                return key
    return ""


# ---------- colour ----------
COLORS: list[tuple[str, str, str]] = [
    ("crna", "Crna", r"crn|black|antracit"),
    ("bela", "Bela", r"bel[aio]|white|ekru|krem|off.?white|mlecn"),
    ("siva", "Siva", r"siv|grey|gray|melanz|srebr|silver"),
    ("bez", "Bež", r"bez|beige|camel|kamel|pesak|sand|taupe|nude"),
    ("braon", "Braon", r"braon|smedj|brown|cokolad|cognac|konjak|kafen|tabak"),
    ("teget", "Teget", r"teget|navy|mornar"),
    ("plava", "Plava", r"plav|blue|indigo|denim|tirkiz|azur"),
    ("zelena", "Zelena", r"zelen|green|khaki|kaki|maslin|olive|menta|mint"),
    ("crvena", "Crvena", r"crven|red\b|bordo|burgund|vinsk|tresnj"),
    ("roze", "Roze", r"roze|pink|ruzicast|fuksij|losos|koral"),
    ("ljubicasta", "Ljubičasta", r"ljubicast|purple|lila|lavand|violet"),
    ("zuta", "Žuta", r"zut|yellow|senf|mustard|zlatn|gold"),
    ("narandzasta", "Narandžasta", r"narandz|orange|terakot"),
]
COLOR_LABELS = {k: lbl for k, lbl, _ in COLORS}
_COLOR_RE = [(k, re.compile(rx)) for k, _, rx in COLORS]


def color_of(*texts: str) -> str:
    for text in texts:
        t = fold(text)
        if not t:
            continue
        for key, rx in _COLOR_RE:
            if rx.search(t):
                return key
    return ""


# ---------- sizes ----------
LETTERS = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"]
_LETTER_ALIASES = {"2XS": "XXS", "2XL": "XXL", "3XL": "XXXL", "XXXXL": "XXXL", "4XL": "XXXL"}
# EU numeric clothing sizes -> letters
_W_NUM = {32: "XXS", 34: "XS", 36: "S", 38: "M", 40: "L", 42: "XL", 44: "XXL", 46: "XXXL", 48: "XXXL"}
_M_NUM = {42: "XXS", 44: "XS", 46: "S", 48: "M", 50: "L", 52: "XL", 54: "XXL", 56: "XXXL", 58: "XXXL"}
# jeans waist (inches) -> letters (rough, only used when the user did not set a waist)
_WAIST_W = {23: "XXS", 24: "XS", 25: "XS", 26: "S", 27: "S", 28: "M", 29: "M", 30: "L", 31: "L", 32: "XL", 33: "XL", 34: "XXL"}
_WAIST_M = {27: "XS", 28: "XS", 29: "S", 30: "S", 31: "M", 32: "M", 33: "L", 34: "L", 36: "XL", 38: "XXL", 40: "XXXL"}
ONE_SIZE = re.compile(r"^(one ?size|os|uni|univerzaln\w*|jedna velicina|onesize|u|tu|0)$")


def _letter(tok: str) -> str | None:
    t = tok.upper().replace(" ", "")
    t = _LETTER_ALIASES.get(t, t)
    return t if t in LETTERS else None


def size_tokens(raw: str, category: str, gender: str) -> list[str]:
    """One shop size label -> comparable tokens.

    Tokens: 'L:M' (letter), 'S:40.5' (shoe EU), 'W:30' (jeans waist), 'ONE'.
    'S/M' -> both letters, 'EU 38 2/3' -> 38.5, '30/32' (W/L) -> waist 30.
    """
    s = fold(raw).strip()
    s = re.sub(r"^(eu|velicina|size|vel\.?)\s*", "", s)
    if not s:
        return []
    if ONE_SIZE.match(s):
        return ["ONE"]
    if category in SHOE_CATS:
        m = re.match(r"^(\d{2})(?:[\.,](\d))?\s*(1/3|2/3|1/2)?", s)
        if m:
            n = int(m.group(1))
            frac = 0.5 if (m.group(2) or m.group(3)) else 0.0
            if 15 <= n <= 50:
                v = n + frac
                return [f"S:{v:g}"]
        return []
    out: list[str] = []
    for part in re.split(r"[/\-]", s):
        part = part.strip()
        let = _letter(part)
        if let:
            out.append("L:" + let)
    if out:
        return sorted(set(out), key=lambda x: LETTERS.index(x[2:]))
    m = re.match(r"^(w?)\s*(\d{2})(\s*[/x]\s*l?\s*\d{2})?$", s)
    if m:
        n = int(m.group(2))
        waist = bool(m.group(1) or m.group(3))
        if category == "farmerke" or waist:
            # women's jeans are often sold in EU sizes (34, 36, 38...) — those are not waists
            eu_women = gender != "m" and not waist and n >= 32 and n % 2 == 0 and n in _W_NUM
            if not eu_women and 22 <= n <= 42:
                table = _WAIST_M if gender == "m" else _WAIST_W
                toks = [f"W:{n}"]
                if n in table:
                    toks.append("L:" + table[n])
                return toks
        table = _M_NUM if gender == "m" else _W_NUM
        if n in table:
            return ["L:" + table[n]]
    return []


def size_kind(category: str) -> str:
    if category in SHOE_CATS:
        return "shoe"
    if category in NO_SIZE_CATS:
        return "none"
    if category == "farmerke":
        return "jeans"
    return "letter"
