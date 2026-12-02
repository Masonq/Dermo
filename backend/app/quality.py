"""How good a deal is — so the feed shows the best offers first, not everything a shop marked down.

What deal sites and curated sale feeds weigh, in one number (≈0…2):
- the real discount: the cut from the price the item actually had (a "fake" discount is out),
- money actually saved: −50 % on 299 RSD socks is not a catch, −30 % on a 15 000 RSD jacket is,
- the brand people look for,
- the season: a winter jacket now beats swimwear,
- fresh discounts and items people open and save,
- no low-value filler: multipacks, socks, basic underwear, small accessories.
"""
import math
import re
from datetime import datetime, timedelta

from sqlalchemy import select, update

from .models import Product
from .normalize import fold

TOP_BRANDS = {
    "nike", "jordan", "adidas", "adidas originals", "new balance", "puma", "converse", "vans", "asics", "reebok", "salomon",
    "hoka", "on", "the north face", "columbia", "timberland", "dr. martens", "dr martens", "ugg", "birkenstock", "levi's",
    "levis", "tommy hilfiger", "tommy jeans", "calvin klein", "calvin klein jeans", "lacoste", "guess", "carhartt", "champion",
    "fila", "ellesse", "under armour", "napapijri", "helly hansen", "veja", "crocs", "skechers", "kappa", "umbro", "diesel",
    "boss", "hugo", "armani exchange", "ralph lauren", "polo ralph lauren", "michael kors", "mango", "massimo dutti", "zara",
}
MID_BRANDS = {"reserved", "mohito", "house", "cropp", "pull&bear", "bershka", "stradivarius", "h&m"}
LOW_BRANDS = {"sinsay"}

FILLER = re.compile(r"\b\d+\s?(pack|pak|kom|para)\b|pakovanj|komplet od \d|\d+-pack|set od \d|carap|stopalic|nazuvic|"
                    r"bokser|gacic|tange|brazilk|hipster|hulahop|gumic|snala|privez|maramic|\bsal\b|kapa\b")
LOW_CATS = {"donji_ves": 0.45, "aksesoari": 0.25, "kupaci": 0.15}
CURATED_MIN = 0.9
HOT_MIN = 1.3  # "Hitovi": the hottest deals (sought-after brand + big real discount + season)  # the curated feed shows deals at least this good


def season_now() -> str:
    m = datetime.utcnow().month
    return "zima" if m in (12, 1, 2) else "prolece" if m in (3, 4, 5) else "leto" if m in (6, 7, 8) else "jesen"


def score(p: Product, season: str | None = None) -> float:
    from .styling import SEASONS

    if p.honest == "fake" or not p.on_sale:
        return -1.0
    se = SEASONS[season or season_now()]
    t = fold(p.title)
    old = p.old_price or p.price
    # the real cut: against the lowest price of the last 30 days when we know it
    ref = max(x for x in (p.low_30, p.shop_low_30, None) if x) if (p.low_30 or p.shop_low_30) else old
    real = max(0.0, 1 - p.price / ref) if ref else 0.0
    disc = min((p.discount or 0) / 100, real if (p.low_30 or p.shop_low_30) else 1)
    q = disc * 2.0  # the discount itself is the heart of a deal: −50 % ≈ 1 point
    saved = max(0.0, old - p.price)
    q += min(1.0, max(0.0, (math.log10(saved + 1) - 2) / 2)) * 0.6  # 100 RSD saved = nothing, 10 000 RSD = full points
    if (p.discount or 0) < 20:
        q -= 0.35  # a few percent off is not a deal
    b = (p.brand or "").strip().lower()
    q += 0.3 if b in TOP_BRANDS else 0.0 if b in MID_BRANDS else -0.15 if b in LOW_BRANDS else 0.05
    q -= LOW_CATS.get(p.category, 0)
    if FILLER.search(t):
        q -= 0.45
    # season
    if p.category in se["skip"] or re.search(se["skip_rx"], t):
        q -= 0.55
    elif re.search(se["prefer"], t):
        q += 0.15
    if p.honest == "real":
        q += 0.15
    if p.hit:
        q += 0.25
    if p.sale_since and p.sale_since > datetime.utcnow() - timedelta(hours=48):
        q += 0.12
    if len(p.images or []) >= 2:
        q += 0.04
    if p.price < 600:
        q -= 0.2  # tiny things rarely make the day
    return round(q, 3)


def compute_all(s) -> int:
    season = season_now()
    n = 0
    rows = s.scalars(select(Product).where(Product.active)).all()
    for p in rows:
        v = score(p, season)
        if p.q != v:
            p.q = v
            n += 1
    s.commit()
    s.execute(update(Product).where(Product.active.is_(False), Product.q.is_not(None)).values(q=None))
    s.commit()
    return n
