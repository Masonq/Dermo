"""Collect prices from every shop, keep one price point a day and decide if a discount is real.

python -m app.scrape full            all shops
python -m app.scrape shop zara       one shop
"""
import json
import sys
import time
import traceback
from itertools import islice
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta

from sqlalchemy import func, select, update, delete

from .config import REPORTS
from .db import init_db, session
from .models import PricePoint, Product, Rule, Store
from .normalize import category_of, color_of, fold, size_kind, size_tokens
from .trends import trends_of
from .scrapers import shops
from .scrapers.base import Fetcher, Item, RunStats

STORES = [
    # slug, name, url, brand colour
    ("zara", "Zara", "https://www.zara.com/rs/sr/", "#000000"),
    ("reserved", "Reserved", "https://www.reserved.com/rs/sr/", "#1d1d1b"),
    ("mohito", "Mohito", "https://www.mohito.com/rs/sr/", "#c8a27a"),
    ("sinsay", "Sinsay", "https://www.sinsay.com/rs/sr/", "#e6007e"),
    ("cropp", "Cropp", "https://www.cropp.com/rs/sr/", "#e30613"),
    ("house", "House", "https://www.housebrand.com/rs/sr/", "#2b2b2b"),
    ("buzz", "Buzz", "https://www.buzzsneakers.rs/", "#ff5a00"),
    ("sportvision", "Sport Vision", "https://www.sportvision.rs/", "#0047bb"),
]


def ensure_stores():
    with session() as s:
        have = {x.slug: x for x in s.scalars(select(Store))}
        for slug, name, url, color in STORES:
            st = have.get(slug)
            if not st:
                s.add(Store(slug=slug, name=name, url=url, color=color))
            else:
                st.name, st.url, st.color = name, url, color


def _items(slug: str, f: Fetcher, stats: RunStats, sizes_for):
    if slug == "zara":
        return shops.zara(f, stats, sizes_for)
    lpp = {"reserved": ("reserved.com", "Reserved", False), "mohito": ("mohito.com", "Mohito", True),
           "sinsay": ("sinsay.com", "Sinsay", False), "cropp": ("cropp.com", "Cropp", False),
           "house": ("housebrand.com", "House", False)}
    if slug in lpp:
        d, b, w = lpp[slug]
        return shops.lpp(f, stats, d, b, women_only=w)
    if slug == "buzz":
        return shops.nbshop(f, stats, "https://www.buzzsneakers.rs", "Buzz", sizes_for)
    if slug == "sportvision":
        return shops.nbshop(f, stats, "https://www.sportvision.rs", "Sport Vision", sizes_for)
    raise ValueError(slug)


# ------------------------------------------------------------------ discount truth

def judge(price: float, shop_old: float | None, history: list[tuple[date, float]], today: date,
          shop_low_30: float | None, sale_since: date | None) -> tuple[float | None, str, float | None]:
    """-> (reference old price, honesty, lowest price in the last 30 days).

    history: our own daily prices before today (oldest first).
    honesty: real  — we (or the shop's own 30-day record) saw the higher price before the sale
             fake  — the "old" price never really existed or the price was already this low
             new   — not enough history yet
    """
    recent = [p for d, p in history if d >= today - timedelta(days=30)]
    low_30 = min(recent) if recent else None
    hist_max = max(recent) if recent else None
    ref = shop_old
    if not ref and hist_max and hist_max >= price * 1.05:
        ref = hist_max  # the shop did not announce it, but the price went down
    if not ref:
        return None, "new", low_30
    start = sale_since or today
    before = [p for d, p in history if start - timedelta(days=30) <= d < start]
    covered = history and (start - history[0][0]).days >= 14
    if covered and before:
        top = max(before)
        if shop_old and top < shop_old * 0.9 and min(before) <= price * 1.02:
            return ref, "fake", low_30
        if price <= top * 0.95:
            return ref, "real", low_30
        return ref, "fake", low_30
    if shop_low_30:
        return ref, ("real" if shop_low_30 >= price * 1.05 else "fake"), low_30
    return ref, "new", low_30


def _sizes(it: Item, category: str, gender: str):
    if it.sizes is None:
        return None
    out = []
    for label, q in it.sizes:
        toks = size_tokens(label, category, gender)
        out.append({"l": label, "t": toks, "q": q})
    return out


def save(store: Store, items, stats: RunStats) -> int:
    """Network and database never overlap: items are fetched in small batches outside any
    transaction, then each batch is written in one short transaction (deploys can alter tables)."""
    today = date.today()
    now = datetime.utcnow()
    n = 0
    with session() as s:
        rules = [(fold(r.pattern), r.category, r.gender) for r in s.scalars(select(Rule))]
        before = s.scalar(select(func.count()).select_from(Product).where(Product.store_id == store.id, Product.active)) or 0
    src = iter(items)
    while True:
        chunk = list(islice(src, 60))  # fetching happens here, no transaction is open
        if not chunk:
            break
        with session() as s:
            ids = [it.ext_id for it in chunk]
            existing = {p.ext_id: p for p in s.scalars(select(Product).where(Product.store_id == store.id, Product.ext_id.in_(ids)))}
            for it in chunk:
                stats.items += 1
                if not it.title or not it.price or it.price < 50:
                    continue
                n += _save_one(s, store, it, existing, rules, today, now)
    with session() as s:
        # whatever we did not see in a complete run is gone from the shop
        if n >= max(20, 0.5 * before):
            s.execute(update(Product).where(Product.store_id == store.id, Product.last_seen < now - timedelta(minutes=1))
                      .values(active=False))
        s.commit()
        mark_duplicates(s, store.id)
    return n


def _save_one(s, store, it: Item, existing: dict, rules, today, now) -> int:
    cat = category_of(it.title, it.path)
    hide_rule = False
    folded = fold(it.title)
    for pat, rcat, rg in rules:
        if pat and pat in folded:
            if rcat == "hide":
                hide_rule = True
            else:
                cat = rcat
                if rg:
                    it.gender = rg
            break
    p = existing.get(it.ext_id)
    if not p:
        p = Product(store_id=store.id, ext_id=it.ext_id, url=it.url, title=it.title, price=it.price, first_seen=now)
        s.add(p)
        s.flush()
        existing[it.ext_id] = p
    p.url, p.title, p.brand = it.url[:500], it.title[:300], it.brand[:80]
    if not p.cat_lock:
        p.gender, p.category = it.gender or p.gender, cat
    if hide_rule:
        p.hidden = True
    p.color = color_of(it.color, it.title)
    p.hit = it.hit
    tr = trends_of(it.title, p.category, p.gender)
    p.trends = (" " + " ".join(tr) + " ") if tr else ""
    p.image, p.image2 = (it.image or p.image)[:500], (it.image2 or "")[:500]
    if it.images:
        p.images = it.images[:12]
    p.shop_low_30 = it.shop_low_30
    p.last_seen, p.active = now, True
    sizes = _sizes(it, p.category, p.gender)
    if sizes is not None:
        p.sizes = sizes
        p.sizes_known = bool(sizes)
    elif size_kind(p.category) == "none":
        p.sizes, p.sizes_known = [{"l": "", "t": ["ONE"], "q": 2}], True
    avail = [t for x in (p.sizes or []) if x["q"] > 0 for t in x["t"]]
    low = [t for x in (p.sizes or []) if x["q"] == 1 for t in x["t"]]
    p.size_tokens = (" " + " ".join(sorted(set(avail))) + " ") if avail else ""
    p.low_tokens = (" " + " ".join(sorted(set(low))) + " ") if low else ""
    p.low_stock = bool(low)

    hist = [(pp.day, pp.price) for pp in s.scalars(
        select(PricePoint).where(PricePoint.product_id == p.id, PricePoint.day < today,
                                 PricePoint.day >= today - timedelta(days=75)).order_by(PricePoint.day))]
    was_on_sale = p.on_sale
    ref, honest, low_30 = judge(it.price, it.old_price, hist, today, it.shop_low_30,
                                p.sale_since.date() if p.sale_since else None)
    p.price = it.price
    p.old_price = ref
    p.discount = int(round((ref - it.price) / ref * 100)) if ref else 0
    p.on_sale = p.discount >= 5
    if p.on_sale and not was_on_sale:
        p.sale_since = now
    if not p.on_sale:
        p.sale_since = None
    if not p.honest_lock:
        p.honest = honest if p.on_sale else "new"
    p.low_30 = low_30
    pp = s.scalar(select(PricePoint).where(PricePoint.product_id == p.id, PricePoint.day == today))
    if pp:
        pp.price, pp.old_price = it.price, it.old_price
    else:
        s.add(PricePoint(product_id=p.id, day=today, price=it.price, old_price=it.old_price))
    return 1


def mark_duplicates(s, store_id: int):
    """Shops list every colour as its own product: show one card per model and price."""
    # the copy that stays is the best one: on sale, biggest discount, most sizes known
    rows = s.execute(select(Product.id, Product.title, Product.price, Product.dup, Product.gender, Product.model)
                     .where(Product.store_id == store_id, Product.active, Product.hidden.is_(False))
                     .order_by(Product.on_sale.desc(), Product.discount.desc(), Product.sizes_known.desc(),
                               Product.id)).all()
    seen: set = set()
    dups, firsts = [], []
    for pid, title, price, dup, gender, model in rows:
        name = " ".join(title.lower().split())
        # branded goods (shop gives a style code): "Patike Air Force 1 '07" in ten colourways = one card,
        # the best deal of them; shops with generic names ("Pamučna majica") only merge same name + same price
        if model:
            k = (name, gender or "")
        else:
            k = (name, round(price), gender or "")
        if k in seen:
            if not dup:
                dups.append(pid)
        else:
            seen.add(k)
            if dup:
                firsts.append(pid)
    for ids, v in ((dups, True), (firsts, False)):
        for i in range(0, len(ids), 500):
            s.execute(update(Product).where(Product.id.in_(ids[i:i + 500])).values(dup=v))
    s.commit()


def run_store(slug: str) -> dict:
    ensure_stores()
    with session() as s:
        store = s.scalar(select(Store).where(Store.slug == slug))
        known = {p.ext_id: p.price for p in s.scalars(select(Product).where(Product.store_id == store.id, Product.active))}
        sizes_seen = {p.ext_id for p in s.scalars(select(Product).where(Product.store_id == store.id, Product.sizes_known))}
    f = Fetcher(delay=2.0)
    stats = RunStats()

    def sizes_for(it: Item) -> bool:
        if it.old_price:
            return True
        prev = known.get(it.ext_id)
        return bool(prev and it.price <= prev * 0.95) or (it.ext_id in sizes_seen and prev and it.price < prev)

    t0 = time.time()
    err = ""
    n = 0
    try:
        n = save(store, _items(slug, f, stats, sizes_for), stats)
    except Exception as e:  # noqa: BLE001
        err = f"{type(e).__name__}: {e}"
        traceback.print_exc()
    with session() as s:
        st = s.get(Store, store.id)
        st.last_run, st.last_ok, st.last_count, st.last_error = datetime.utcnow(), not err and n > 0, n, err[:1000]
        on_sale = s.query(Product).filter(Product.store_id == store.id, Product.active, Product.on_sale).count()
    rep = {"store": slug, "saved": n, "on_sale": on_sale, "pages": stats.pages, "requests": f.requests,
           "http_errors": f.errors, "error": err, "minutes": round((time.time() - t0) / 60, 1)}
    print(json.dumps(rep, ensure_ascii=False), flush=True)
    return rep


def main():
    init_db()
    ensure_stores()
    REPORTS.mkdir(exist_ok=True)
    mode = sys.argv[1] if len(sys.argv) > 1 else "full"
    if mode == "full":
        with session() as s:
            off = {x.slug for x in s.scalars(select(Store).where(Store.enabled.is_(False)))}
        slugs = [x[0] for x in STORES if x[0] not in off]
    else:
        slugs = sys.argv[2:]
    # different shops are different servers: collect them side by side
    with ThreadPoolExecutor(max_workers=4 if len(slugs) > 1 else 1) as ex:
        reps = list(ex.map(run_store, slugs))
    name = "scrape-full.json" if mode == "full" else f"scrape-{'-'.join(slugs)}.json"
    (REPORTS / name).write_text(json.dumps({"at": datetime.utcnow().isoformat(), "stores": reps}, ensure_ascii=False, indent=1))
    from . import crossshop

    from . import quality

    with session() as s:
        crossshop.mark(s)
        quality.compute_all(s)
        # privacy promise: anonymous usage data is kept 12 months at most
        from .models import Event

        s.execute(delete(Event).where(Event.at < datetime.utcnow() - timedelta(days=365)))
        s.commit()


if __name__ == "__main__":
    main()
