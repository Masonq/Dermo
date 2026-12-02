"""Outfit builder: style rules + colour harmony, with an optional AI stylist on top.

A look = slots (outer?, top, bottom, shoes) or (outer?, dress, shoes).
Rules pick candidates that belong to a style; the composer scores combinations by
style fit, colour harmony, discount and how well they use the budget. With an
OpenRouter key the AI stylist looks at the candidate photos and composes the looks.
"""
import json
import random
import re
from datetime import datetime

from .normalize import fold

NEUTRAL = {"crna", "bela", "siva", "bez", "braon", "teget"}
CLASH = [{"crvena", "roze"}, {"crvena", "zelena"}, {"narandzasta", "roze"}, {"ljubicasta", "zuta"},
         {"narandzasta", "crvena"}, {"zelena", "roze"}, {"plava", "zelena"}, {"ljubicasta", "narandzasta"}]
COLOR_SR = {"crna": "crno", "bela": "belo", "siva": "sivo", "bez": "bež", "braon": "braon", "teget": "teget",
            "plava": "plavo", "zelena": "zeleno", "crvena": "crveno", "roze": "roze", "ljubicasta": "ljubičasto",
            "zuta": "žuto", "narandzasta": "narandžasto"}

# slot -> categories, regex the title should match (None = any), regex it must not match
STYLES: list[dict] = [
    {"k": "street", "n": "Streetwear", "d": "Oversize, cargo, patike", "g": "",
     "slots": {
         "top": (["duksevi", "majice"], r"oversize|over|print|grafik|logo|boxy|hood|kapulj|duks|sweat|reli|wash", r"kosulj|polo|bluz|korset"),
         "bottom": (["farmerke", "pantalone", "trenerke"], r"baggy|wide|siro|cargo|kargo|jogger|parasut|loose|relaxed|skater|trenerk", r"na crtu|odel|lanen|chino"),
         "shoes": (["patike"], None, None),
         "outer": (["jakne"], r"pufer|puffer|bomber|vetrovk|windbreak|varsity|teksas|denim|kapulj|perj", r"kaput|mantil|sako|blejzer|odel"),
     }, "colors": None, "accent": True},
    {"k": "oldmoney", "n": "Old money", "d": "Vuna, kašmir, bež i teget", "g": "",
     "slots": {
         "top": (["dzemperi", "kosulje", "majice"], r"vun|kasmir|merino|pletenin|kardigan|polo|oksford|lan|rolk|kabl|cable", r"print|grafik|logo|oversize|crop"),
         "bottom": (["pantalone", "farmerke", "suknje"], r"na crtu|chino|lanen|straight|ravn|plisir|vun|midi", r"cargo|kargo|baggy|ripped|cepan|poderot|trenerk"),
         "shoes": (["cipele", "cizme"], r"mokasin|loafer|kozn|chelsea|derby|oksford|suede|brus|baletank|cizm", r"sandal|japank|platnen"),
         "outer": (["jakne", "sakoi"], r"kaput|blejzer|sako|vun|mantil|trenc|kasmir|prsluk", r"pufer|puffer|vetrovk|sportsk"),
     }, "colors": {"bez", "braon", "teget", "bela", "siva", "crna", "zelena"}, "accent": False},
    {"k": "minimal", "n": "Minimal", "d": "Crno, belo, sivo — čisto", "g": "",
     "slots": {
         "top": (["majice", "dzemperi", "kosulje", "duksevi"], r"basic|bazic|osnovn|jednobojn|pamuk|regular|slim|rolk|okrugl", r"print|grafik|logo|sljok|leopard|cvet"),
         "bottom": (["pantalone", "farmerke", "suknje"], None, r"ripped|cepan|poderot|cvet|print|sljok"),
         "shoes": (["patike", "cipele", "cizme"], r"bel|crn|kozn|minimal|jednobojn|chelsea|loafer|mokasin|court|club", r"sandal|japank"),
         "outer": (["jakne", "sakoi"], r"kaput|mantil|blejzer|bomber|jakna", r"print|leopard"),
     }, "colors": {"crna", "bela", "siva", "bez", "teget"}, "accent": False},
    {"k": "sporty", "n": "Sporty", "d": "Trenerke i patike za ceo dan", "g": "",
     "slots": {
         "top": (["duksevi", "majice", "trenerke"], r"sport|trening|active|dry|duks|zip|logo|nike|adidas|puma|reebok", None),
         "bottom": (["trenerke", "pantalone", "sortsevi"], r"trenerk|jogger|helank|tajic|sport|active|donji deo", r"na crtu|odel"),
         "shoes": (["patike"], None, None),
         "outer": (["jakne"], r"vetrovk|windbreak|pufer|sport|zip|kapulj|softshell", r"kaput|sako|mantil"),
     }, "colors": None, "accent": True},
    {"k": "smart", "n": "Smart casual", "d": "Za posao i izlazak", "g": "",
     "slots": {
         "top": (["kosulje", "dzemperi", "majice"], r"kosulj|polo|dzemper|pletenin|bluz|rolk|oksford", r"print|grafik|duks|crop"),
         "bottom": (["pantalone", "farmerke", "suknje"], r"chino|na crtu|straight|ravn|slim|tailored|midi|plisir", r"cargo|kargo|trenerk|ripped|cepan|poderot|baggy"),
         "shoes": (["cipele", "cizme", "patike"], r"kozn|chelsea|loafer|mokasin|derby|bel|court|club|stikl|salonk", r"sandal|japank|running|trail"),
         "outer": (["sakoi", "jakne"], r"sako|blejzer|kaput|mantil|trenc|bomber", r"pufer|vetrovk|sport"),
     }, "colors": None, "accent": True},
    {"k": "gorpcore", "n": "Gorpcore", "d": "Outdoor stil za grad", "g": "",
     "slots": {
         "top": (["duksevi", "dzemperi", "majice"], r"fleece|polar|zip|outdoor|thermal|termo|duks|half", None),
         "bottom": (["pantalone", "trenerke"], r"cargo|kargo|outdoor|trek|hiking|softshell|parasut|jogger", r"na crtu|odel"),
         "shoes": (["patike", "cizme"], r"trail|trek|gore|gtx|salomon|hoka|merrell|terrex|outdoor|hiking|cizm", None),
         "outer": (["jakne"], r"gore|gtx|softshell|vetrovk|windbreak|pufer|perj|polar|fleece|anorak|kapulj", r"kaput|sako|mantil"),
     }, "colors": None, "accent": True},
    {"k": "y2k", "n": "Y2K", "d": "Low rise, baby tee, sjaj", "g": "w",
     "slots": {
         "top": (["majice", "kosulje"], r"crop|kratk|baby|korset|top|sljok|sjaj|saten|print|leptir|cirkon", None),
         "bottom": (["farmerke", "suknje", "pantalone"], r"low|nisk|baggy|wide|siro|mini|flare|cargo|kargo", None),
         "shoes": (["patike", "cizme", "cipele"], r"platform|chunky|retro|cizm|masivn|samba|gazelle", None),
         "outer": (["jakne"], r"bomber|teksas|denim|krzn|kozn|kratk|crop", None),
     }, "colors": None, "accent": True},
    {"k": "ballet", "n": "Balletcore", "d": "Baletanke, mašne, pastel", "g": "w",
     "slots": {
         "top": (["kosulje", "dzemperi", "majice"], r"kardigan|cipk|masn|bluz|pletenin|wrap|pastel|nezn|tul", r"oversize|grafik|logo"),
         "bottom": (["suknje", "pantalone"], r"midi|plisir|tul|saten|wide|siro|lan", r"cargo|kargo"),
         "dress": (["haljine"], r"midi|saten|cipk|masn|tul|pastel|nezn", None),
         "shoes": (["cipele", "sandale"], r"baletank|balerin|mary|masn|ravn", None),
         "outer": (["jakne", "dzemperi"], r"kardigan|kratk|bolero|vun", None),
     }, "colors": {"bela", "roze", "bez", "crna", "siva", "ljubicasta"}, "accent": False},
]
BY_KEY = {s["k"]: s for s in STYLES}
SLOT_LABEL = {"outer": "Jakna", "top": "Gornji deo", "bottom": "Donji deo", "dress": "Haljina", "shoes": "Obuća"}
SLOT_ORDER = ["outer", "top", "dress", "bottom", "shoes"]


# seasons: what is too warm / too light, what fits especially well, how often a jacket goes on top
SEASONS: dict[str, dict] = {
    "zima": {"n": "Zima", "skip": {"sortsevi", "sandale", "kupaci"},
             "skip_rx": r"bez rukava|kratk\w* rukav|lanen|\blan\b|sorts|bermud|japank|mrezast|providn|tank top|crop",
             "prefer": r"pufer|puffer|perj|kaput|mantil|bunda|zimsk|vun|kasmir|krzn|parka|shearling|pletenin|rolk|dolcevit|duks|flis|fleece|termo|cizm|gleznj|chelsea|postavljen|topl",
             "outer": 1.0, "add": {"shoes": ["cizme"]}},
    "jesen": {"n": "Jesen", "skip": {"sortsevi", "sandale", "kupaci"},
              "skip_rx": r"bez rukava|lanen|\blan\b|japank|bermud|mrezast",
              "prefer": r"kozn|bomber|teksas|denim|trenc|mantil|sako|blejzer|vetrovk|prsluk|kardigan|pletenin|kord|samt|velvet|flanel|karo|cizm|chelsea|gleznj|braon|bordo|maslin|kamel",
              "outer": 0.75, "add": {}},
    "prolece": {"n": "Proleće", "skip": {"kupaci"},
                "skip_rx": r"pufer|puffer|perj|bunda|zimsk|krzn|termo|postavljen|shearling|parka|flis|fleece",
                "prefer": r"trenc|teksas|denim|bomber|vetrovk|sako|blejzer|kardigan|kosulj|pamuk|lagan|pastel|cvet|baletank|loafer|mokasin|patik",
                "outer": 0.45, "add": {}},
    "leto": {"n": "Leto", "skip": {"jakne", "sakoi", "dzemperi", "duksevi", "cizme"},
             "skip_rx": r"pufer|puffer|perj|vun|kasmir|kaput|zimsk|termo|rolk|dolcevit|pletenin|dug\w* rukav|flis|fleece|krzn|kord|samt",
             "prefer": r"lan|lanen|kratk|bez rukava|majic|top|sorts|bermud|sandal|espadril|japank|pamuk|lagan|saten|cvet|bel",
             "outer": 0.0, "add": {"bottom": ["sortsevi", "suknje"], "shoes": ["sandale", "patike"], "top": ["majice", "kosulje"]}},
}


def season_now() -> str:
    m = datetime.utcnow().month
    return "zima" if m in (12, 1, 2) else "prolece" if m in (3, 4, 5) else "leto" if m in (6, 7, 8) else "jesen"


# how dressed-up a piece is: 0 sport, 1 casual, 2 smart, 3 formal — a look stays within one step
_SPORT = re.compile(r"trenerk|jogger|helank|tajic|sportsk|trening|running|\bdry|softshell|fleece|polar|trail|\bgym")
_SMART = re.compile(r"kosulj|polo|kardigan|chino|na crtu|straight|loafer|mokasin|chelsea|derby|kozn|vun|kasmir|merino|trenc|mantil|kaput|rolk|dolcevit")
_FORMAL = re.compile(r"\bsako|blejzer|blazer|\bodel|salonk|stikl|oksford|na crtu.*vun|smoking")
_WIDE = re.compile(r"baggy|wide|\bsirok|loose|oversize|over size|relaxed|barrel|parasut|balon|boxy|\bflare")


def formality(p) -> int:
    t = fold(p.title)
    if _FORMAL.search(t):
        return 3
    if _SMART.search(t):
        return 2
    if _SPORT.search(t) or p.category == "trenerke":
        return 0
    return 1


def is_wide(p) -> bool:
    return bool(_WIDE.search(fold(p.title)))


PATTERN = re.compile(r"print|grafik|leopard|zebra|cvet|karo|prug|tufn|kamuflaz|camo|sljok|cirkon|dezen|motiv")


def styles_for(g: str) -> list[dict]:
    return [s for s in STYLES if not s["g"] or not g or s["g"] == g]


def match(p, slot_rule) -> float:
    cats, inc, exc = slot_rule
    if p.category not in cats:
        return -1
    t = fold(p.title)
    if exc and re.search(exc, t):
        return -1
    score = 1.0
    if inc:
        score = 2.0 if re.search(inc, t) else 0.6
    return score


def harmony(colors: list[str], style: dict) -> float:
    """1.0 = calm palette; penalties for two accents and clashing pairs."""
    known = [c for c in colors if c]
    accents = {c for c in known if c not in NEUTRAL}
    s = 1.0
    if len(accents) > 1:
        s -= 0.35 * (len(accents) - 1)
    if accents and not style.get("accent", True):
        s -= 0.25
    pal = style.get("colors")
    if pal:
        s -= 0.15 * sum(1 for c in known if c not in pal)
    for pair in CLASH:
        if pair <= set(known):
            s -= 0.5
    if len(known) >= 2 and len(set(known)) == 1 and known[0] not in ("crna", "bela", "teget", "bez"):
        s -= 0.1  # head-to-toe one colour only works for neutrals
    s -= 0.05 * (len(colors) - len(known))
    return s


def look_name(style: dict, items: list) -> tuple[str, str]:
    """Rule-based title and one line why it works (used without AI)."""
    cols = [p.color for p in items if p.color]
    base = [c for c in cols if c in NEUTRAL]
    acc = [c for c in cols if c not in NEUTRAL]
    order = sorted(set(base), key=lambda c: -base.count(c))[:2]
    parts = [COLOR_SR[c] for c in order]
    if acc:
        parts.append(COLOR_SR[acc[0]])
    name = (" + ".join(parts).capitalize() if parts else style["n"]) + f" · {style['n']}"
    if acc:
        why = f"Neutralna baza i jedan akcenat ({COLOR_SR[acc[0]]}) — deluje smišljeno, ne šareno."
    elif len(set(base)) <= 1 and base:
        why = "Tonski look u jednoj boji — izdužuje siluetu i uvek izgleda skupo."
    else:
        why = "Samo neutralne boje: sve se slaže sa svim, lako se kombinuje dalje."
    return name, why


def compose(pools: dict[str, list], style: dict, budget: float, rnd: random.Random, locked: dict, outer_p: float,
            want_dress: bool, tries: int = 1200) -> list | None:
    """Best scoring look under budget, built the way stylists do it: pick a hero piece that defines
    the style, then add pieces that match it in colour (3-colour rule, one accent on a small piece),
    in formality (no gym sneakers with a blazer) and in silhouette (oversize top + slim bottom or vice versa).
    pools: slot -> [(product, fit)]."""
    best, best_s = None, -9e9
    slots_basic = ["dress", "shoes"] if want_dress else ["top", "bottom", "shoes"]
    volume_ok = style["k"] in ("street", "y2k", "gorpcore")  # these styles wear big on big on purpose
    for _ in range(tries):
        look = {}
        ok = True
        for sl in slots_basic:
            if sl in locked:
                look[sl] = locked[sl]
                continue
            pool = pools.get(sl) or []
            if not pool:
                ok = False
                break
            # prefer good style fit: sample from the top of a fit-weighted list
            look[sl] = rnd.choices(pool, weights=[f * f for _, f in pool], k=1)[0]
        if not ok:
            continue
        outer_pool = pools.get("outer") or []
        if "outer" in locked:
            look["outer"] = locked["outer"]
        elif outer_pool and rnd.random() < outer_p:
            look["outer"] = rnd.choices(outer_pool, weights=[f * f for _, f in outer_pool], k=1)[0]
        items = [look[s][0] for s in SLOT_ORDER if s in look]
        if len({p.id for p in items}) < len(items):
            continue
        total = sum(p.price for p in items)
        if total > budget:
            if "outer" in look and "outer" not in locked and total - look["outer"][0].price <= budget:
                del look["outer"]
                items = [look[s][0] for s in SLOT_ORDER if s in look]
                total = sum(p.price for p in items)
            else:
                continue
        if outer_p >= 1 and outer_pool and "outer" not in look:
            continue  # winter: a look without a jacket is not a look
        # formality: everything within one step (smart shoes with a hoodie or gym sneakers with a blazer = no)
        fm = [formality(p) for p in items]
        if max(fm) - min(fm) > 2:
            continue
        fit = sum(f for _, f in look.values()) / len(look)
        # hero piece: the look is about one clearly on-style piece
        hero = max(f for _, f in look.values())
        h = harmony([p.color for p in items], style)
        loud = sum(1 for p in items if PATTERN.search(fold(p.title)))
        if loud > 1:
            h -= 0.6 * (loud - 1)  # one statement piece per look
        cols = {p.color for p in items if p.color}
        if len(cols) > 3:
            h -= 0.4  # three-colour rule
        # 60/30/10: an accent colour belongs on a small piece (shoes, top under a jacket), not on the big ones
        for sl in ("outer", "bottom", "dress"):
            if sl in look and look[sl][0].color and look[sl][0].color not in NEUTRAL and len(cols) > 2:
                h -= 0.25
        if max(fm) - min(fm) == 2:
            h -= 0.7
        # silhouette: volume on top or at the bottom, rarely both
        if not volume_ok and "top" in look and "bottom" in look and is_wide(look["top"][0]) and is_wide(look["bottom"][0]):
            h -= 0.5
        saved = sum((p.old_price or p.price) - p.price for p in items)
        use = total / budget
        s = fit * 2.0 + hero * 0.6 + h * 3.0 + min(saved / max(budget, 1), 1) * 1.0 + (0.6 if use > 0.55 else 0) + len(look) * 0.15
        s += rnd.random() * 0.5
        if s > best_s:
            best, best_s = look, s
    return best


# ---------------------------------------------------------------- AI stylist

def ai_looks(key: str, model: str, style: dict, g: str, budget: float, pools: dict[str, list], n: int = 4, season: str = "") -> list[dict]:
    """Ask a vision model to compose `n` looks from the candidates. Returns [{'items': {slot: id}, 'name', 'why'}]."""
    import httpx

    content = [{"type": "text", "text": (
        f"Ti si modni stilista za mlade u Srbiji. Stil: {style['n']} ({style['d']}). "
        f"Pol: {'žene' if g == 'w' else 'muškarci'}. Godišnje doba: {SEASONS.get(season, {}).get('n', '')}. "
        f"Budžet za ceo look: {int(budget)} RSD. "
        "Od ponuđenih stvari (sve su na popustu) sastavi " + str(n) + " različita looka. "
        "Look = gornji deo + donji deo + obuća (ili haljina + obuća), jakna samo ako uklapa i staje u budžet. "
        "Pazi na boje (neutralna baza, najviše jedan akcenat), siluetu i da sve pripada istom stilu. "
        "Ne ponavljaj istu stvar u više lookova ako možeš. "
        "Odgovori SAMO JSON-om: {\"looks\":[{\"items\":{\"top\":ID,\"bottom\":ID,\"shoes\":ID,\"outer\":ID?,\"dress\":ID?},"
        "\"name\":\"kratko ime looka, do 5 reči\",\"why\":\"jedna rečenica zašto ovo ide zajedno, na srpskom, latinica\"}]}"
    )}]
    for slot in SLOT_ORDER:
        for p, _ in (pools.get(slot) or [])[:7]:
            content.append({"type": "text", "text": f"[{slot}] ID {p.id}: {p.brand} — {p.title}, {int(p.price)} RSD, boja: {p.color or '?'}"})
            if p.image:
                content.append({"type": "image_url", "image_url": {"url": p.image}})
    r = httpx.post("https://openrouter.ai/api/v1/chat/completions", timeout=45,
                   headers={"Authorization": f"Bearer {key}", "HTTP-Referer": "https://ulov.rs", "X-Title": "Ulov"},
                   json={"model": model, "messages": [{"role": "user", "content": content}],
                         "response_format": {"type": "json_object"}, "temperature": 0.7})
    r.raise_for_status()
    txt = r.json()["choices"][0]["message"]["content"]
    m = re.search(r"\{.*\}", txt, re.S)
    data = json.loads(m.group(0) if m else txt)
    ids = {slot: {p.id: p for p, _ in (pools.get(slot) or [])[:7]} for slot in SLOT_ORDER}
    out = []
    for lk in data.get("looks", [])[:n]:
        items = {}
        for slot, pid in (lk.get("items") or {}).items():
            try:
                pid = int(pid)
            except (TypeError, ValueError):
                continue
            if slot in ids and pid in ids[slot]:
                items[slot] = pid
        has_body = ("top" in items and "bottom" in items) or "dress" in items
        if not has_body or "shoes" not in items:
            continue
        total = sum(ids[s][i].price for s, i in items.items())
        if total > budget * 1.02:
            continue
        out.append({"items": items, "name": str(lk.get("name", ""))[:60], "why": str(lk.get("why", ""))[:200]})
    return out


def today_key(*parts) -> str:
    return datetime.utcnow().strftime("%Y-%m-%d") + "|" + "|".join(str(p) for p in parts)
