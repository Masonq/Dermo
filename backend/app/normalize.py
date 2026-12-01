"""Turning messy shop titles into comparable products.

Two offers are the same product when they share a barcode (EAN) or, failing
that, the same brand + same set of meaningful words + same size.
"""
import re
import unicodedata

# canonical brand -> aliases as they appear in shop titles / urls (already transliterated, lower case)
BRANDS: dict[str, list[str]] = {
    "La Roche-Posay": ["la roche posay", "laroche posay", "la roche", "laroche", "lrp", "la-roche-posay"],
    "Vichy": ["vichy"],
    "CeraVe": ["cerave"],
    "Bioderma": ["bioderma"],
    "Eucerin": ["eucerin"],
    "Avène": ["avene", "eau thermale avene"],
    "Uriage": ["uriage"],
    "SVR": ["svr"],
    "Nuxe": ["nuxe"],
    "Ducray": ["ducray"],
    "A-Derma": ["a derma", "aderma"],
    "Klorane": ["klorane"],
    "Noreva": ["noreva"],
    "Filorga": ["filorga"],
    "ISDIN": ["isdin"],
    "Sesderma": ["sesderma"],
    "Heliocare": ["heliocare"],
    "Mustela": ["mustela"],
    "Cetaphil": ["cetaphil"],
    "Apivita": ["apivita"],
    "Korres": ["korres"],
    "Caudalie": ["caudalie"],
    "Lierac": ["lierac"],
    "Phyto": ["phyto"],
    "René Furterer": ["rene furterer", "furterer"],
    "Institut Esthederm": ["esthederm", "institut esthederm"],
    "Embryolisse": ["embryolisse"],
    "Sebamed": ["sebamed", "seba med"],
    "Neutrogena": ["neutrogena"],
    "Rilastil": ["rilastil"],
    "Topicrem": ["topicrem"],
    "Lavera": ["lavera"],
    "Nivea": ["nivea"],
    "Garnier": ["garnier"],
    "L'Oréal Paris": ["loreal paris", "l oreal paris", "loreal"],
    "The Ordinary": ["the ordinary"],
    "COSRX": ["cosrx"],
    "Beauty of Joseon": ["beauty of joseon"],
    "SKIN1004": ["skin1004", "skin 1004"],
    "Medicube": ["medicube"],
    "Anua": ["anua"],
    "Round Lab": ["round lab"],
    "Isntree": ["isntree"],
    "Purito": ["purito"],
    "Some By Mi": ["some by mi", "somebymi"],
    "Torriden": ["torriden"],
    "Axis-Y": ["axis y", "axisy"],
    "Dr.Jart+": ["dr jart", "drjart"],
    "Babe": ["babe laboratorios", "babe"],
    "Bepanthen": ["bepanthen"],
    "Physiogel": ["physiogel"],
    "Kérastase": ["kerastase"],
    "Biotherm": ["biotherm"],
}

KOREAN = {"COSRX", "Beauty of Joseon", "SKIN1004", "Medicube", "Anua", "Round Lab", "Isntree",
          "Purito", "Some By Mi", "Torriden", "Axis-Y", "Dr.Jart+"}

# ordered longest-first so "la roche posay" wins over "la roche"
_ALIASES = sorted(((a, b) for b, al in BRANDS.items() for a in al), key=lambda x: -len(x[0]))

# words that carry no identity (shop noise, generic packaging words)
STOP = {
    "za", "i", "sa", "od", "na", "u", "s", "the", "and", "with", "de", "la", "le", "a",
    "rsd", "din", "novo", "new", "akcija", "popust", "online", "kupi", "cena", "apoteka",
    "tuba", "boca", "bocica", "pakovanje", "kom", "komad", "komada", "pcs", "x",
    "dermokozmetika", "kozmetika", "proizvod", "original", "originalni", "dermo",
}

# spelling variants -> one form
SYN = {
    "krem": "krema", "kreme": "krema", "cream": "krema", "creme": "krema",
    "serum": "serum", "seruma": "serum",
    "gela": "gel", "zel": "gel",
    "losion": "losion", "lotion": "losion", "mleko": "mleko", "milk": "mleko", "lait": "mleko",
    "voda": "voda", "water": "voda", "eau": "voda", "micelarna": "micelarna", "micellar": "micelarna",
    "balzam": "balzam", "baume": "balzam", "balm": "balzam", "balsam": "balzam",
    "fluid": "fluid", "fluide": "fluid",
    "sampon": "sampon", "shampoo": "sampon", "shampoing": "sampon",
    "dnevna": "dnevna", "day": "dnevna", "jour": "dnevna",
    "nocna": "nocna", "night": "nocna", "nuit": "nocna",
    "lice": "lice", "lica": "lice", "face": "lice", "visage": "lice",
    "telo": "telo", "tela": "telo", "body": "telo", "corps": "telo",
    "oci": "oci", "ociju": "oci", "eye": "oci", "eyes": "oci", "yeux": "oci",
    "ruke": "ruke", "hand": "ruke", "hands": "ruke", "mains": "ruke",
    "usne": "usne", "lips": "usne", "levres": "usne", "lip": "usne",
    "suvu": "suva", "suva": "suva", "dry": "suva",
    "masnu": "masna", "masna": "masna", "oily": "masna",
    "osetljivu": "osetljiva", "osetljiva": "osetljiva", "sensitive": "osetljiva",
    "kozu": "koza", "koze": "koza", "koza": "koza", "skin": "koza", "peau": "koza",
    "hidratantna": "hidratantna", "hidratantni": "hidratantna", "hidratantno": "hidratantna",
    "moisturizing": "hidratantna", "hydrating": "hidratantna",
    "cicaplast": "cicaplast", "lipikar": "lipikar", "effaclar": "effaclar", "anthelios": "anthelios",
    "toleriane": "toleriane", "hyalu": "hyalu", "mineral": "mineral", "minerals": "mineral",
    "sensibio": "sensibio", "atoderm": "atoderm", "sebium": "sebium", "hydrabio": "hydrabio",
    "photoderm": "photoderm", "dercos": "dercos", "liftactiv": "liftactiv", "normaderm": "normaderm",
    "capital": "capital", "soleil": "soleil",
}

_TR = str.maketrans({"đ": "dj", "Đ": "dj", "ß": "ss"})


def fold(s: str) -> str:
    """Lowercase, Latin, no diacritics; Serbian Cyrillic is transliterated."""
    s = cyr2lat(s or "").translate(_TR)
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c))
    return s.lower()


_CYR = dict(zip(
    "абвгдђежзијклљмнњопрстћуфхцчџшАБВГДЂЕЖЗИЈКЛЉМНЊОПРСТЋУФХЦЧЏШ",
    ["a", "b", "v", "g", "d", "dj", "e", "z", "z", "i", "j", "k", "l", "lj", "m", "n", "nj", "o", "p", "r", "s", "t",
     "c", "u", "f", "h", "c", "c", "dz", "s"] * 2,
))


def cyr2lat(s: str) -> str:
    return "".join(_CYR.get(c, c) for c in s)


def find_brand(*texts: str) -> str:
    for t in texts:
        f = " " + re.sub(r"[^a-z0-9]+", " ", fold(t)) + " "
        for alias, brand in _ALIASES:
            if f" {alias} " in f:
                return brand
    return ""


_SIZE = re.compile(
    r"(?<![\w.])(\d+(?:[.,]\d+)?)\s*(ml|mL|l|g|gr|gram|grama|kg|kom|komada|kesica|ampula|ampule|caps|kapsula|tableta|patch(?:es)?|flastera)\b",
    re.I,
)


def parse_size(title: str) -> tuple[str, float | None]:
    """'Effaclar Duo+M 40ml' -> ('40 ml', 40.0). Sums '500+250ml' style bundles."""
    t = fold(title)
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:ml)?\s*\+\s*(\d+(?:[.,]\d+)?)\s*(ml|g)\b", t)
    if m:
        a, b = float(m.group(1).replace(",", ".")), float(m.group(2).replace(",", "."))
        return f"{a:g}+{b:g} {m.group(3)}", a + b
    found = _SIZE.findall(t)
    if not found:
        return "", None
    num, unit = found[-1]
    v = float(num.replace(",", "."))
    unit = unit.lower()
    if unit in ("gr", "gram", "grama"):
        unit = "g"
    if unit == "l":
        return f"{v:g} l", v * 1000
    if unit == "kg":
        return f"{v:g} kg", v * 1000
    if unit in ("ml", "g"):
        return f"{v:g} {unit}", v
    return f"{v:g} {unit}", None


_PROMO = re.compile(r"\b(1\s*\+\s*1|2\s*\+\s*1|gratis|poklon|promo|set|duo pak|paket|\d+\s*\+\s*\d+\s*(?:ml|g)|refill)\b", re.I)


def promo_info(title: str) -> tuple[str, int]:
    """Returns (promo label, units for the price). '1+1 gratis' => 2 units."""
    t = fold(title)
    m = re.search(r"\b(\d)\s*\+\s*(\d)\b(?!\s*(?:ml|g)\b)", t)
    if m and int(m.group(1)) <= 3 and int(m.group(2)) <= 3:
        return f"{m.group(1)}+{m.group(2)}", int(m.group(1)) + int(m.group(2))
    for w in ("gratis", "poklon", "promo", "set", "paket"):
        if re.search(rf"\b{w}\b", t):
            return w, 1
    return "", 1


def tokens(title: str, brand: str) -> list[str]:
    t = fold(strip_shop(title))
    t = _SIZE.sub(" ", t)
    t = re.sub(r"spf\s*(\d+)\s*\+?", r" spf\1 ", t)
    t = re.sub(r"[^a-z0-9+]+", " ", t)
    btoks = set()
    for alias, b in _ALIASES:
        if b == brand:
            btoks.update(alias.split())
    out = []
    for w in t.split():
        w = w.strip("+") if w not in ("+",) else w
        if not w or w in STOP or w in btoks or w.isdigit() and len(w) > 4:
            continue
        out.append(SYN.get(w, w))
    return out


def make_key(title: str, brand: str, size: str) -> str:
    toks = sorted(set(tokens(title, brand)))
    return "|".join([fold(brand), " ".join(toks), size])


def strip_shop(title: str) -> str:
    t = re.sub(r"\s*[|–]\s*(?:adonis|apoteka|online)[^|]*$", "", title or "", flags=re.I)
    t = re.sub(r"\s-\s*\d{3,}\s*$", "", t)
    t = re.sub(r"\s+\d{5,}\s*$", "", t)
    # "Effaclar H krema 40ml 7797": a shop code right after the size
    t = re.sub(r"(\d\s*(?:ml|g|gr|l|kom)\b)\s+\d{3,4}\s*$", r"\1", t, flags=re.I)
    return t.strip(" -|")


def clean_title(title: str) -> str:
    t = strip_shop(title)
    t = re.sub(r"\s+", " ", t)
    if t.isupper() or sum(c.isupper() for c in t) > len(t) * 0.6:
        return smart_title(t)
    # shops shout brand/line names in capitals: "EUCERIN DERMOPURE serum" -> "Eucerin Dermopure serum"
    keep = {"SPF", "UV", "AP+", "B5", "B3", "H2O", "AR", "AI", "AHA", "BHA", "PHA", "SVR", "LRP", "PP", "XL", "MAX", "DS", "UVA", "UVB", "AOX"}
    out = []
    for w in t.split():
        core = re.sub(r"[^A-Za-zČĆŠŽĐčćšžđ0-9+]", "", w)
        if core.isupper() and len(core) > 2 and core not in keep and not re.search(r"\d", core):
            w = w[:1] + w[1:].lower()
        out.append(w)
    return " ".join(out)


def smart_title(t: str) -> str:
    keep = {"spf", "ml", "uv", "ap+", "b5", "b3", "h2o", "ar", "ai", "aha", "bha", "pha", "svr", "lrp", "pp", "xl", "ds", "uva", "uvb"}
    out = []
    for w in t.split():
        lw = w.lower()
        if lw in keep:
            out.append(w.upper() if lw not in ("ml",) else "ml")
        elif re.fullmatch(r"\d+(ml|g|gr)", lw):
            out.append(lw)
        else:
            out.append(w[:1].upper() + w[1:].lower())
    return " ".join(out)


def slugify(s: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", fold(s)).strip("-")
    return s[:150]


CATEGORIES = [
    ("sunce", ["spf", "anthelios", "photoderm", "capital soleil", "sun", "suncanje", "solaire", "heliocare", "ideal soleil"]),
    ("kosa", ["sampon", "kosa", "kose", "dercos", "regenerator", "hair", "kerium", "anaphase", "vlasiste"]),
    ("bebe", ["bebe", "baby", "beba", "deca", "dete", "decija", "mustela", "pelene"]),
    ("telo", ["telo", "tela", "body", "lipikar", "atoderm", "xemose", "tusiranje", "dezodorans", "deodorant", "ruke", "noge", "stopala"]),
    ("ciscenje", ["micelarna", "ciscenje", "gel za ciscenje", "pena", "tonik", "piling", "skidanje"]),
    ("lice", ["krema", "serum", "fluid", "lice", "oci", "maska", "booster", "nega", "usne", "balzam"]),
]


def guess_category(title: str) -> str:
    t = fold(title)
    for cat, words in CATEGORIES:
        if any(re.search(rf"\b{re.escape(w)}", t) for w in words):
            return cat
    return "ostalo"


def parse_price(v) -> float | None:
    """'2.600,40 RSD' / '2,899.00' / 2600.4 -> 2600.4"""
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return round(float(v), 2) if v > 0 else None
    s = re.sub(r"[^\d.,]", "", str(v))
    if not s:
        return None
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        head, _, tail = s.rpartition(",")
        s = s.replace(",", "") if len(tail) == 3 else head.replace(",", "") + "." + tail
    elif s.count(".") == 1 and len(s.split(".")[1]) == 3:
        s = s.replace(".", "")
    elif s.count(".") > 1:
        s = s.replace(".", "")
    try:
        x = round(float(s), 2)
        return x if x > 0 else None
    except ValueError:
        return None


def valid_ean(e) -> str | None:
    e = re.sub(r"\D", "", str(e or ""))
    cands = [e]
    if len(e) == 14:
        cands = [e[1:], e[:13]]
    for c in cands:
        if len(c) in (8, 12, 13) and _check(c):
            return c.zfill(13) if len(c) == 12 else c
    return None


def _check(e: str) -> bool:
    digits = [int(c) for c in e]
    check = digits.pop()
    s = sum(d * (3 if i % 2 == 0 else 1) for i, d in enumerate(reversed(digits)))
    return (10 - s % 10) % 10 == check
