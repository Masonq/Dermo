"""Groups offers from different shops into products.

Rules (in this order):
1. same barcode (EAN)                      -> same product
2. same brand + same word set + same size  -> same product
3. offers pinned by the admin keep their product
Bundles ("1+1", "promo set") never merge with single items because their
word set and size differ.
"""
from collections import defaultdict

from sqlalchemy import select, func

from .models import Offer, Product, PricePoint
from .normalize import clean_title, guess_category, slugify, fold, KOREAN
from datetime import date, timedelta


class DSU:
    def __init__(self):
        self.p = {}

    def find(self, x):
        self.p.setdefault(x, x)
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.p[rb] = ra


def rebuild(s) -> dict:
    from .normalize import make_key, parse_size, promo_info, find_brand
    offers = s.scalars(select(Offer)).all()
    # normalisation rules improve over time: recompute keys from the stored titles
    for o in offers:
        if o.price is not None and o.price < 50:
            o.price = None  # free samples / gifts ("0,01 RSD") are not real prices
        o.brand = (find_brand(o.title) or o.brand or "")[:60]  # the brand list grows over time
        o.size = parse_size(o.title)[0]
        o.promo, o.units = promo_info(o.title)
        o.key = make_key(o.title, o.brand, o.size)[:300]
    dsu = DSU()
    by_ean = defaultdict(list)
    by_key = defaultdict(list)
    for o in offers:
        dsu.find(o.id)
        if o.ean:
            by_ean[o.ean].append(o.id)
        if o.key and o.key.split("|")[1]:
            by_key[o.key].append(o.id)
    for ids in list(by_ean.values()) + list(by_key.values()):
        for x in ids[1:]:
            dsu.union(ids[0], x)
    stats_fuzzy = fuzzy_join(offers, dsu)
    # a group must not contain two different barcodes: split by EAN if so
    groups = defaultdict(list)
    for o in offers:
        if o.pinned and o.product_id:
            continue
        groups[dsu.find(o.id)].append(o)
    final = []
    for g in groups.values():
        eans = {o.ean for o in g if o.ean}
        if len(eans) <= 1:
            final.append(g)
            continue
        sub = defaultdict(list)
        rest = []
        for o in g:
            (sub[o.ean] if o.ean else rest).append(o)
        parts = list(sub.values())
        # offers without barcode go with the barcode group sharing their exact key
        for o in rest:
            tgt = next((p for p in parts if any(x.key == o.key for x in p)), None)
            (tgt if tgt is not None else parts[0]).append(o)
        final.extend(parts)

    # reuse existing products: the one most offers already point to
    existing = {p.id: p for p in s.scalars(select(Product)).all()}
    used = set()
    stats = {"products": 0, "multi": 0, "fuzzy": stats_fuzzy}
    for g in final:
        votes = defaultdict(int)
        for o in g:
            if o.product_id and o.product_id not in used:
                votes[o.product_id] += 1
        pid = max(votes, key=votes.get) if votes else None
        prod = existing.get(pid) if pid else None
        rep = _representative(g)
        if prod is None:
            prod = Product(slug=_unique_slug(s, rep), brand=rep.brand, name="", key=rep.key)
            s.add(prod)
            s.flush()
        used.add(prod.id)
        _fill(prod, g, rep)
        for o in g:
            o.product_id = prod.id
        stats["products"] += 1
        stats["multi"] += len({o.store_id for o in g}) > 1
    s.flush()
    # products that lost all offers
    for p in existing.values():
        if p.id not in used and not any(o.product_id == p.id for o in offers):
            p.n_offers = 0
            p.min_price = None
    refresh_prices(s)
    return stats


import math
import re as _re

_NUMTOK = _re.compile(r"^(?:\d+[a-z]*|spf\d+|[a-z]\d+)$")
# words that make a different product even when everything else matches
_VARIANT = {"refill", "promo", "set", "paket", "gratis", "poklon", "mini", "travel", "tonirana", "tonirani", "tinted",
            "light", "medium", "dark", "nocna", "dnevna", "oci", "usne", "ruke", "telo", "bebe", "baby", "men", "muskarce", "zene"}
# product types: missing in one title is fine, two different types are not
_TYPE = {"spray", "sprej", "gel", "krema", "serum", "fluid", "mleko", "balzam", "ulje", "pena", "sampon", "maska", "losion",
         "voda", "stik", "puder", "tonik", "piling", "emulzija"}


def fuzzy_join(offers: list[Offer], dsu: DSU) -> int:
    """Second pass: same brand + same size, very similar names, never two pages of one shop."""
    clusters: dict[int, list[Offer]] = defaultdict(list)
    for o in offers:
        if o.pinned:
            continue
        clusters[dsu.find(o.id)].append(o)
    info = {}
    buckets = defaultdict(list)
    for root, g in clusters.items():
        size = g[0].key.split("|")[2] if g[0].key.count("|") == 2 else ""
        brand = g[0].brand
        if not size or not brand:
            continue
        toks = set()
        for o in g:
            toks |= set(o.key.split("|")[1].split())
        info[root] = {
            "toks": toks, "stores": {o.store_id for o in g}, "eans": {o.ean for o in g if o.ean},
            "units": {o.units for o in g}, "promo": {bool(o.promo) for o in g},
        }
        buckets[(brand, size)].append(root)
    merged = 0
    for (brand, size), roots in buckets.items():
        if len(roots) < 2:
            continue
        df = defaultdict(int)
        for r in roots:
            for tk in info[r]["toks"]:
                df[tk] += 1
        n = len(roots)
        w = {tk: math.log(1 + n / c) + 0.2 for tk, c in df.items()}
        cand = []
        for i, a in enumerate(roots):
            A = info[a]
            for b in roots[i + 1:]:
                B = info[b]
                if A["stores"] & B["stores"]:
                    continue
                if A["eans"] and B["eans"] and not (A["eans"] & B["eans"]):
                    continue
                if A["units"] != B["units"] or A["promo"] != B["promo"]:
                    continue
                ta, tb = A["toks"], B["toks"]
                na, nb = {x for x in ta if _NUMTOK.match(x)}, {x for x in tb if _NUMTOK.match(x)}
                if na and nb and na != nb:
                    continue  # shade / spf / number differs
                if (ta ^ tb) & _VARIANT:
                    continue  # refill vs full size, tinted vs clear, night vs day...
                tya, tyb = ta & _TYPE, tb & _TYPE
                if tya and tyb and not (tya & tyb):
                    continue  # one is a gel, the other a cream
                inter = ta & tb
                if len(inter) < 2:
                    continue
                wi = sum(w[x] for x in inter)
                cont = wi / min(sum(w[x] for x in ta), sum(w[x] for x in tb))
                jac = wi / sum(w[x] for x in ta | tb)
                score = 0.6 * cont + 0.4 * jac
                if score >= 0.72:
                    cand.append((score, a, b))
        cand.sort(reverse=True)
        best_for = defaultdict(float)
        for sc, a, b in cand:
            best_for[a] = max(best_for[a], sc)
            best_for[b] = max(best_for[b], sc)
        for sc, a, b in cand:
            # ambiguous: another candidate nearly as good for either side
            if sc < best_for[a] - 0.001 or sc < best_for[b] - 0.001:
                continue
            ra, rb = dsu.find(a), dsu.find(b)
            if ra == rb:
                continue
            A, B = info.get(ra) or info[a], info.get(rb) or info[b]
            if A["stores"] & B["stores"]:
                continue
            dsu.union(ra, rb)
            root = dsu.find(ra)
            info[root] = {"toks": A["toks"] | B["toks"], "stores": A["stores"] | B["stores"],
                          "eans": A["eans"] | B["eans"], "units": A["units"], "promo": A["promo"]}
            merged += 1
    return merged


def strip_brand(title: str, brand: str) -> str:
    from .normalize import BRANDS
    name = title
    for a in sorted([brand, brand.replace("-", " ")] + BRANDS.get(brand, []), key=len, reverse=True):
        f = fold(name)
        if a and (f.startswith(fold(a) + " ") or f.startswith(fold(a) + ",") or f.startswith(fold(a).replace(" ", "-") + " ")):
            name = name[len(a):].strip(" -,")
            break
    return name or title


def _representative(g: list[Offer]) -> Offer:
    # nicest title: mixed case, has size, not too long
    def score(o: Offer):
        t = o.title
        t = clean_title(t)
        return (not t.isupper() and sum(c.isupper() for c in t) < len(t) * 0.5, bool(o.size), -abs(len(t) - 48) if len(t) > 48 else 0, len(t) <= 90)
    return max(g, key=score)


def _unique_slug(s, rep: Offer) -> str:
    base = slugify(f"{rep.brand} {strip_brand(clean_title(rep.title), rep.brand)}") or "proizvod"
    slug, i = base, 2
    while s.scalar(select(func.count()).select_from(Product).where(Product.slug == slug)):
        slug = f"{base}-{i}"
        i += 1
    return slug


def _fill(prod: Product, g: list[Offer], rep: Offer):
    from .normalize import parse_size
    title = clean_title(rep.title)
    brand = rep.brand or prod.brand
    # drop brand from the displayed name, the card shows it separately
    name = strip_brand(title, brand)
    prod.brand = brand
    prod.name = name[:1].upper() + name[1:] if name else title
    prod.size, prod.size_ml = parse_size(rep.title)
    prod.ean = next((o.ean for o in g if o.ean), None)
    prod.key = rep.key
    imgs = [o.image for o in g if o.image]
    prod.image = rep.image or (imgs[0] if imgs else "")
    cat = guess_category(" ".join(o.title for o in g[:3]))
    prod.category = "korea" if brand in KOREAN and cat in ("lice", "ostalo", "ciscenje") else cat
    prod.search = fold(" ".join({brand, title} | {o.title for o in g} | ({prod.ean} if prod.ean else set())))


def refresh_prices(s):
    since = date.today() - timedelta(days=30)
    for p in s.scalars(select(Product)).all():
        offs = [o for o in p.offers if o.price and o.in_stock and o.last_seen.date() >= date.today() - timedelta(days=3)]
        allp = [o for o in p.offers if o.price and o.last_seen.date() >= date.today() - timedelta(days=3)]
        use = offs or allp
        if not use:
            p.n_offers, p.min_price, p.max_price, p.best_discount = 0, None, None, 0
            continue
        unit = [o.price / max(o.units, 1) for o in use]
        p.min_price = min(unit)
        p.max_price = max(unit)
        p.n_offers = len({o.store_id for o in allp})
        disc = [1 - o.price / o.old_price for o in use if o.old_price and o.old_price > o.price]
        p.best_discount = round(max(disc), 3) if disc else 0
        ids = [o.id for o in p.offers]
        low = s.scalar(select(func.min(PricePoint.price)).where(PricePoint.offer_id.in_(ids), PricePoint.day >= since)) if ids else None
        p.low30 = low
