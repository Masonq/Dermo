"""Youth trends: each one is a rule over the catalogue and fills itself with sale items.

key, name, short line, gender ('' = both), categories ([] = any), title regex (folded), colour keys
"""
import re

from .normalize import fold

TRENDS: list[dict] = [
    {"k": "baggy", "n": "Baggy i široko", "d": "Široke nogavice, opušten kroj", "g": "",
     "cats": ["farmerke", "pantalone"], "rx": r"baggy|wide|siro|vrecast|loose|relaxed|barrel|balloon|skater"},
    {"k": "pufer", "n": "Pufer jakne", "d": "Topla zima bez kompromisa", "g": "",
     "cats": ["jakne"], "rx": r"pufer|puffer|perj|prosiven|punjen|down|quilt"},
    {"k": "leopard", "n": "Leopard", "d": "Animal print je svuda", "g": "",
     "cats": [], "rx": r"leopard|animal|zebr|tigar|tiger|zmij|snake|krokodil"},
    {"k": "retro", "n": "Retro patike", "d": "Samba, Gazelle, 550, Old Skool", "g": "",
     "cats": ["patike"], "rx": r"samba|gazelle|spezial|campus|550\b|574|old skool|cortez|blazer|dunk|air force|forum|club c|suede|court|retro|vintage|handball|onitsuka|mexico 66|sk8"},
    {"k": "cargo", "n": "Cargo", "d": "Džepovi su nazad", "g": "",
     "cats": ["pantalone", "sortsevi", "suknje", "farmerke"], "rx": r"kargo|cargo|dzepovim|utility|parasut|parachute"},
    {"k": "oldmoney", "n": "Old money", "d": "Kašmir, vuna, polo, mokasine", "g": "",
     "cats": ["dzemperi", "kosulje", "sakoi", "jakne", "cipele", "majice"], "rx": r"kasmir|cashmere|vuna|vunen|merino|polo|mokasin|loafer|tvid|tweed|kabl|cable|oksford|lanen|blejzer|kaput"},
    {"k": "y2k", "n": "Y2K", "d": "2000-te: low rise, sjaj, baby tee", "g": "w",
     "cats": [], "rx": r"low rise|nisk\w* struk|baby tee|kratk\w* majic|crop|sljoki|sjaj|metalik|mini sukn|leptir|butterfly|cirkon|strass|satenska|saten"},
    {"k": "gorpcore", "n": "Gorpcore", "d": "Planinarski stil za grad", "g": "",
     "cats": ["jakne", "patike", "cizme", "pantalone", "trenerke", "dzemperi"], "rx": r"gore-?tex|gtx|trail|trek|outdoor|polar|fleece|softshell|vetrovk|windbreaker|salomon|the north face|columbia|hoka|merrell|terrex|planinar|hiking"},
    {"k": "ballet", "n": "Balletcore", "d": "Baletanke, mašne, pastel", "g": "w",
     "cats": [], "rx": r"baletank|balerin|masn|bow\b|mary jane|tul|til\b|pastel|cipk|ruzicast|roze"},
    {"k": "kozne", "n": "Koža i biker", "d": "Kožne jakne i čizme", "g": "",
     "cats": ["jakne", "cizme", "pantalone", "suknje", "cipele"], "rx": r"koz[naeiu]|leather|biker|bajker|vestack\w* koz"},
    {"k": "sport", "n": "Athleisure", "d": "Trenerke, helanke, duksevi", "g": "",
     "cats": ["trenerke", "duksevi"], "rx": r"."},
    {"k": "party", "n": "Za izlazak", "d": "Šljokice, saten, crno", "g": "w",
     "cats": ["haljine", "suknje", "majice", "kosulje"], "rx": r"sljok|saten|sjaj|metalik|party|izlaz|cirkon|korset|draperi|mini"},
]

_RX = {t["k"]: re.compile(t["rx"]) for t in TRENDS}
BY_KEY = {t["k"]: t for t in TRENDS}


def trends_of(title: str, category: str, gender: str) -> list[str]:
    t = fold(title)
    out = []
    for tr in TRENDS:
        if tr["g"] and gender and gender != tr["g"]:
            continue
        if tr["cats"] and category not in tr["cats"]:
            continue
        if _RX[tr["k"]].search(t):
            out.append(tr["k"])
    return out
