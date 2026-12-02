"""Search the way people type on a phone: without č/ć/š/ž/đ, in Cyrillic, with brand names spelled
by ear ("najk", "dzordan"), in any case form ("čizma" finds "čizme")."""
import re

from sqlalchemy import func, or_

LAT = str.maketrans({"č": "c", "ć": "c", "š": "s", "ž": "z"})
CYR = {
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "ђ": "dj", "е": "e", "ж": "z", "з": "z", "и": "i", "ј": "j",
    "к": "k", "л": "l", "љ": "lj", "м": "m", "н": "n", "њ": "nj", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t",
    "ћ": "c", "у": "u", "ф": "f", "х": "h", "ц": "c", "ч": "c", "џ": "dz", "ш": "s",
}

# brands written the way they sound
ALIASES = {
    "najk": "nike", "najki": "nike", "najke": "nike", "nik": "nike",
    "adidaz": "adidas", "addidas": "adidas", "adiddas": "adidas",
    "dzordan": "jordan", "djordan": "jordan", "zordan": "jordan",
    "njubalans": "new balance", "nju": "new", "balans": "balance", "nb": "new balance",
    "konvers": "converse", "konverse": "converse", "vens": "vans", "pjuma": "puma",
    "tomi": "tommy", "hilfiger": "hilfiger", "kalvin": "calvin", "klajn": "klein", "levajs": "levi", "levis": "levi",
    "lakost": "lacoste", "ralf": "ralph", "loren": "lauren", "timberlend": "timberland", "timbe": "timberland",
    "salomon": "salomon", "asiks": "asics", "aziks": "asics", "rebok": "reebok", "fila": "fila",
    "zara": "zara", "hm": "h&m", "rizerved": "reserved", "sinsej": "sinsay", "krop": "cropp",
    "patika": "patik", "duks": "duks", "trenerka": "trenerk", "jaknu": "jakn",
}


def fold(s: str) -> str:
    s = (s or "").lower().replace("đ", "dj")
    s = "".join(CYR.get(ch, ch) for ch in s)
    return s.translate(LAT)


def _stem(w: str) -> str:
    # "čizma", "čizme", "čizmu" → "cizm"; short words stay whole
    if len(w) >= 5 and w[-1] in "aeiou":
        return w[:-1]
    return w


def words(q: str) -> list[str]:
    out = []
    for w in re.findall(r"[\w&]+", fold(q))[:6]:
        w = ALIASES.get(w, w)
        out.extend(_stem(x) for x in w.split())
    return [w for w in out if w][:6]


def _folded(col):
    return func.replace(func.translate(func.lower(col), "čćšž", "ccsz"), "đ", "dj")


def conditions(q: str, Product, labels: dict[str, str]) -> list:
    """Every word must match the title, the brand, or the name of the category."""
    conds = []
    folded_labels = {k: fold(v) for k, v in labels.items()}
    for w in words(q):
        cats = [k for k, lab in folded_labels.items() if w in lab or lab.startswith(w)]
        opts = [_folded(Product.title).like(f"%{w}%"), _folded(Product.brand).like(f"%{w}%")]
        if cats:
            opts.append(Product.category.in_(cats))
        conds.append(or_(*opts))
    return conds
