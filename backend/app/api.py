import re
from collections import defaultdict
from datetime import date, datetime, timedelta

from fastapi import FastAPI, HTTPException, Query, Request, Header
from fastapi.responses import RedirectResponse, PlainTextResponse, Response
from pydantic import BaseModel
from sqlalchemy import select, func, or_, and_, desc

from .config import SITE_URL, ADMIN_TOKEN
from .db import session, init_db
from .models import Product, Offer, Store, PricePoint, Event, PairSkip, Branch
import json as _json
from .config import REPORTS, LOGOS
from .scrapers.sites import BY_SLUG
from .normalize import fold, valid_ean, CATEGORIES, strip_shop

app = FastAPI(title="Dermo API", docs_url=None, redoc_url=None)
# display order of category tiles
CATS = ["lice", "sunce", "ciscenje", "telo", "kosa", "bebe", "suplementi", "sminka", "zubi", "zdravlje", "korea", "ostalo"]
FRESH_DAYS = 3


@app.on_event("startup")
def _startup():
    init_db()


def fresh_cut():
    return datetime.utcnow() - timedelta(days=FRESH_DAYS)


def card(p: Product) -> dict:
    return {
        "slug": p.slug, "brand": p.brand, "name": p.name, "size": p.size,
        "image": p.image, "min": p.min_price, "max": p.max_price, "stores": p.n_offers,
        "discount": p.best_discount, "low30": p.low30, "category": p.category,
    }


def visible():
    return and_(Product.n_offers > 0, Product.min_price.is_not(None))


@app.get("/api/meta")
def meta():
    with session() as s:
        stores = s.scalars(select(Store).where(Store.active.is_(True)).order_by(Store.name)).all()
        brands = s.execute(
            select(Product.brand, func.count()).where(visible()).group_by(Product.brand).order_by(desc(func.count()))
        ).all()
        cats = dict(s.execute(select(Product.category, func.count()).where(visible()).group_by(Product.category)).all())
        total = s.scalar(select(func.count()).select_from(Product).where(visible()))
        multi = s.scalar(select(func.count()).select_from(Product).where(visible(), Product.n_offers > 1))
        offers = s.scalar(select(func.count()).select_from(Offer).where(Offer.last_seen >= fresh_cut()))
        updated = s.scalar(select(func.max(Store.last_run)))
        return {
            "stores": [{"slug": x.slug, "name": x.name, "url": x.url, "delivery": x.delivery_fee,
                        "free_from": x.free_from, "items": x.last_ok, **store_terms(x)} for x in stores if x.last_ok],
            "brands": [{"name": b, "count": c} for b, c in brands],
            "categories": [{"slug": c, "count": cats.get(c, 0)} for c in CATS if cats.get(c)],
            "total": total, "compared": multi, "offers": offers,
            "updated": updated.isoformat() + "Z" if updated else None,
        }


SORTS = {
    "popular": [desc(Product.n_offers), desc(Product.best_discount), Product.min_price],
    "cheap": [Product.min_price],
    "expensive": [desc(Product.min_price)],
    "discount": [desc(Product.best_discount), desc(Product.n_offers)],
    "spread": [desc((Product.max_price - Product.min_price) / Product.max_price), desc(Product.n_offers)],
}


@app.get("/api/search")
def search(q: str = "", brand: str = "", cat: str = "", sort: str = "popular",
           multi: bool = False, sale: bool = False, pmin: float | None = None, pmax: float | None = None,
           page: int = Query(1, ge=1, le=200), per: int = Query(24, le=60)):
    with session() as s:
        cond = [visible()]
        words = [w for w in re.split(r"\s+", fold(q).strip()) if w]
        code = valid_ean(q.strip()) if re.fullmatch(r"\s*\d{8,14}\s*", q or "") else None
        if code:
            cond.append(Product.ean == code)
        else:
            for w in words[:8]:
                cond.append(Product.search.contains(w))
        brands = [b for b in brand.split("|") if b]
        if brands:
            cond.append(Product.brand.in_(brands))
        if cat:
            cond.append(Product.category == cat)
        if pmin:
            cond.append(Product.min_price >= pmin)
        if pmax:
            cond.append(Product.min_price <= pmax)
        if multi:
            cond.append(Product.n_offers > 1)
        if sale:
            cond.append(Product.best_discount > 0)
        if sort == "spread":
            cond.append(Product.n_offers > 1)
        total = s.scalar(select(func.count()).select_from(Product).where(*cond))
        if q.strip() and page == 1:
            s.add(Event(kind="search" if total else "search0", ref=fold(q.strip())[:120]))
        rows = s.scalars(select(Product).where(*cond).order_by(*SORTS.get(sort, SORTS["popular"]), Product.id)
                         .offset((page - 1) * per).limit(per)).all()
        out = {"total": total, "page": page, "items": [card(p) for p in rows]}
        if page == 1 and total:
            # the three "tabs" above results, like flight search: cheapest / biggest saving / best compared
            def top(order, *extra):
                p = s.scalar(select(Product).where(*cond, *extra).order_by(*order).limit(1))
                return card(p) if p else None
            out["best"] = {
                "cheap": top([Product.min_price]),
                "discount": top([desc(Product.best_discount)], Product.best_discount > 0),
                "popular": top(SORTS["popular"]),
            }
            lo, hi = s.execute(select(func.min(Product.min_price), func.max(Product.min_price)).where(*cond)).one()
            out["range"] = [lo, hi]
        return out


@app.get("/api/suggest")
def suggest(q: str = ""):
    words = [w for w in re.split(r"\s+", fold(q).strip()) if w]
    if not words:
        return {"items": [], "brands": []}
    with session() as s:
        cond = [visible()] + [Product.search.contains(w) for w in words[:6]]
        rows = s.scalars(select(Product).where(*cond).order_by(desc(Product.n_offers), Product.min_price).limit(7)).all()
        brands = s.execute(select(Product.brand).where(visible(), func.lower(Product.brand).contains(words[0])).distinct().limit(3)).scalars().all()
        return {"items": [card(p) for p in rows], "brands": brands}


def offer_row(o: Offer) -> dict:
    st = o.store
    unit = o.price / max(o.units, 1)
    total = o.price
    delivery = None
    if st.delivery_fee is not None:
        delivery = 0 if (st.free_from and o.price >= st.free_from) else st.delivery_fee
        total = o.price + delivery
    return {
        "id": o.id, "store": st.name, "store_slug": st.slug, "title": strip_shop(o.title), "price": o.price,
        "old": o.old_price, "unit": round(unit, 2), "units": o.units, "promo": o.promo,
        "in_stock": o.in_stock, "delivery": delivery, "free_from": st.free_from, "total": round(total, 2),
        "discount": round(1 - o.price / o.old_price, 3) if o.old_price else 0,
        "seen": o.last_seen.isoformat() + "Z", "go": f"/api/go/{o.id}", **store_terms(st),
    }


@app.get("/api/products/{slug}")
def product(slug: str):
    with session() as s:
        p = s.scalar(select(Product).where(Product.slug == slug))
        if not p:
            raise HTTPException(404)
        offs = [o for o in p.offers if o.price and o.last_seen >= fresh_cut()]
        offs.sort(key=lambda o: (not o.in_stock, o.price / max(o.units, 1)))
        # history: cheapest price per day across shops, last 90 days
        ids = [o.id for o in p.offers]
        hist = []
        if ids:
            since = date.today() - timedelta(days=90)
            rows = s.execute(select(PricePoint.day, func.min(PricePoint.price)).where(
                PricePoint.offer_id.in_(ids), PricePoint.day >= since).group_by(PricePoint.day).order_by(PricePoint.day)).all()
            hist = [{"d": d.isoformat(), "p": v} for d, v in rows]
        similar = s.scalars(select(Product).where(visible(), Product.brand == p.brand, Product.id != p.id,
                                                  Product.category == p.category)
                            .order_by(desc(Product.n_offers), desc(Product.best_discount)).limit(8)).all()
        sizes = []
        line = " ".join(p.key.split("|")[1].split()[:3]) if p.key else ""
        if line:
            sizes = s.scalars(select(Product).where(visible(), Product.brand == p.brand, Product.id != p.id,
                                                    Product.key.contains(line)).limit(6)).all()
        return {
            **card(p), "ean": p.ean, "offers": [offer_row(o) for o in offs], "history": hist,
            "similar": [card(x) for x in similar], "sizes": [card(x) for x in sizes if x.size != p.size],
        }


@app.get("/api/ean/{code}")
def by_ean(code: str):
    e = valid_ean(code)
    with session() as s:
        p = s.scalar(select(Product).where(Product.ean == (e or code), visible()))
        if not p:
            # barcode known on an offer of a product without own EAN
            o = s.scalar(select(Offer).where(Offer.ean == (e or code), Offer.product_id.is_not(None)))
            p = o.product if o else None
        s.add(Event(kind="scan", ref=code[:40]))
        return {"slug": p.slug if p else None}


@app.get("/api/deals")
def deals(cat: str = "", brand: str = "", limit: int = Query(24, le=60), page: int = 1):
    with session() as s:
        cond = [visible(), Product.best_discount >= 0.1]
        if cat:
            cond.append(Product.category == cat)
        if brand:
            cond.append(Product.brand == brand)
        rows = s.scalars(select(Product).where(*cond).order_by(desc(Product.best_discount), desc(Product.n_offers))
                         .offset((page - 1) * limit).limit(limit)).all()
        return {"items": [card(p) for p in rows]}


@app.get("/api/home")
def home():
    with session() as s:
        def q(order, *extra, n=12):
            return [card(p) for p in s.scalars(select(Product).where(visible(), *extra).order_by(*order).limit(n)).all()]
        spread = (Product.max_price - Product.min_price) / Product.max_price
        return {
            "deals": q([desc(Product.best_discount)], Product.best_discount >= 0.15, Product.n_offers > 1),
            "spread": q([desc(spread)], Product.n_offers > 2, Product.max_price - Product.min_price > 300),
            "popular": q([desc(Product.n_offers), desc(Product.best_discount)]),
        }


class BasketIn(BaseModel):
    items: list[dict]  # [{"slug": "...", "qty": 1}]


@app.post("/api/basket")
def basket(b: BasketIn):
    with session() as s:
        want = []
        for it in b.items[:30]:
            p = s.scalar(select(Product).where(Product.slug == str(it.get("slug"))))
            if p:
                want.append((p, max(1, min(int(it.get("qty") or 1), 20))))
        if not want:
            return {"items": [], "single": [], "split": None}
        stores = {st.id: st for st in s.scalars(select(Store)).all()}
        # price per (product, store): cheapest in-stock fresh offer
        table = defaultdict(dict)
        for p, qty in want:
            for o in p.offers:
                if o.price and o.in_stock and o.last_seen >= fresh_cut():
                    cur = table[p.id].get(o.store_id)
                    if not cur or o.price / o.units < cur.price / cur.units:
                        table[p.id][o.store_id] = o

        def delivery(st: Store, subtotal: float):
            if st.delivery_fee is None:
                return None
            return 0.0 if st.free_from and subtotal >= st.free_from else st.delivery_fee

        single = []
        for sid, st in stores.items():
            lines, sub, missing = [], 0.0, []
            for p, qty in want:
                o = table[p.id].get(sid)
                if not o:
                    missing.append(p.slug)
                    continue
                cost = o.price * qty if o.units == 1 else o.price * -(-qty // o.units)
                sub += cost
                lines.append({"slug": p.slug, "offer": o.id, "price": o.price, "qty": qty, "cost": round(cost, 2), "go": f"/api/go/{o.id}"})
            if not lines:
                continue
            d = delivery(st, sub)
            ho = _handover(st, [(table[p.id][sid], qty) for p, qty in want if sid in table[p.id]])
            single.append({"store": st.name, "store_slug": st.slug, "subtotal": round(sub, 2), "delivery": d,
                           "total": round(sub + (d or 0), 2), "missing": missing, "lines": lines,
                           "free_from": st.free_from, **store_terms(st),
                           "checkout": ("/api/checkout?items=" + ",".join(f"{l['offer']}:{l['qty']}" for l in lines)) if ho else None})
        single.sort(key=lambda x: (len(x["missing"]), x["total"]))
        # split: every item from its cheapest shop
        per_store = defaultdict(list)
        for p, qty in want:
            if not table[p.id]:
                continue
            o = min(table[p.id].values(), key=lambda o: o.price / o.units)
            cost = o.price * qty if o.units == 1 else o.price * -(-qty // o.units)
            per_store[o.store_id].append({"slug": p.slug, "offer": o.id, "price": o.price, "qty": qty, "cost": round(cost, 2), "go": f"/api/go/{o.id}"})
        split_groups, split_total = [], 0.0
        for sid, lines in per_store.items():
            st = stores[sid]
            sub = sum(l["cost"] for l in lines)
            d = delivery(st, sub)
            split_total += sub + (d or 0)
            ho = _handover(st, [(s.get(Offer, l["offer"]), l["qty"]) for l in lines])
            split_groups.append({"store": st.name, "store_slug": st.slug, "subtotal": round(sub, 2), "delivery": d, "lines": lines,
                                 **store_terms(st),
                                 "checkout": ("/api/checkout?items=" + ",".join(f"{l['offer']}:{l['qty']}" for l in lines)) if ho else None})
        return {
            "items": [card(p) | {"qty": q} for p, q in want],
            "single": single[:8],
            "split": {"total": round(split_total, 2), "groups": split_groups} if len(split_groups) > 1 else None,
        }


@app.get("/api/logo/{slug}")
def logo(slug: str):
    f = LOGOS / f"{re.sub(r'[^a-z0-9-]', '', slug)}.png"
    if not f.is_file():
        raise HTTPException(404)
    return Response(f.read_bytes(), media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


@app.get("/api/go/{offer_id}")
def go(offer_id: int):
    with session() as s:
        o = s.get(Offer, offer_id)
        if not o:
            raise HTTPException(404)
        s.add(Event(kind="click", ref=str(o.product_id or ""), store_id=o.store_id))
        sep = "&" if "?" in o.url else "?"
        return RedirectResponse(f"{o.url}{sep}utm_source=dermo&utm_medium=compare", status_code=302)


def _handover(st: Store, lines: list[tuple[Offer, int]]) -> str | None:
    """URL that opens the shop with these products already in its cart, when the shop allows it."""
    site = BY_SLUG.get(st.slug)
    if not site or not site.cart or not lines or any(not o.ref for o, _ in lines):
        return None
    if site.cart == "shopify":
        return f"{site.url}/cart/" + ",".join(f"{o.ref}:{q}" for o, q in lines)
    if site.cart == "woo" and len(lines) == 1:  # WooCommerce adds one product per link
        o, q = lines[0]
        return f"{site.url}/?add-to-cart={o.ref}&quantity={q}"
    return None


@app.get("/api/checkout")
def checkout(items: str):
    """items = 'offerId:qty,offerId:qty' from one shop -> redirect to that shop's filled cart."""
    with session() as s:
        lines = []
        for part in items.split(",")[:30]:
            oid, _, q = part.partition(":")
            o = s.get(Offer, int(oid)) if oid.isdigit() else None
            if o:
                lines.append((o, max(1, min(int(q) if q.isdigit() else 1, 20))))
        if not lines or len({o.store_id for o, _ in lines}) != 1:
            raise HTTPException(400)
        st = lines[0][0].store
        url = _handover(st, lines)
        if not url:
            raise HTTPException(404)
        s.add(Event(kind="cart", ref=str(len(lines)), store_id=st.id))
        sep = "&" if "?" in url else "?"
        return RedirectResponse(f"{url}{sep}utm_source=dermo&utm_medium=basket", status_code=302)


def _km(lat1, lon1, lat2, lon2) -> float:
    from math import radians, sin, cos, asin, sqrt
    a = sin(radians(lat2 - lat1) / 2) ** 2 + cos(radians(lat1)) * cos(radians(lat2)) * sin(radians(lon2 - lon1) / 2) ** 2
    return 6371 * 2 * asin(sqrt(a))


def _branch(b: Branch, lat: float, lon: float) -> dict:
    return {"name": b.name, "addr": b.addr, "city": b.city, "hours": b.hours, "store_slug": b.store_slug,
            "kind": b.kind, "lat": b.lat, "lon": b.lon, "km": round(_km(lat, lon, b.lat, b.lon), 2)}


@app.get("/api/near")
def near(lat: float, lon: float, stores: str = "", limit: int = Query(12, le=40)):
    """Nearest branch of each requested shop + the nearest pharmacies of any chain (OpenStreetMap)."""
    if not (40 < lat < 48 and 17 < lon < 24):
        return {"stores": {}, "any": [], "outside": True}
    with session() as s:
        out = {}
        for slug in [x for x in stores.split(",") if x][:30]:
            best = None
            for b in s.scalars(select(Branch).where(Branch.store_slug == slug)).all():
                d = _km(lat, lon, b.lat, b.lon)
                if best is None or d < best[0]:
                    best = (d, b)
            if best:
                out[slug] = _branch(best[1], lat, lon)
        box = 0.12  # ~10 km, widened if empty
        rows = []
        while not rows and box < 3:
            rows = s.scalars(select(Branch).where(Branch.kind == "pharmacy", Branch.lat.between(lat - box, lat + box),
                                                   Branch.lon.between(lon - box * 1.4, lon + box * 1.4))).all()
            box *= 3
        near_any = sorted((_branch(b, lat, lon) for b in rows), key=lambda x: x["km"])[:limit]
        return {"stores": out, "any": near_any}


def store_terms(st: Store) -> dict:
    site = BY_SLUG.get(st.slug)
    return {"pay": [x for x in (site.pay if site else "").split(",") if x], "pickup": bool(site and site.pickup),
            "cart": bool(site and site.cart)}


# ---------------- admin: fixing matches ----------------

def _admin(token: str | None):
    if not ADMIN_TOKEN or token != ADMIN_TOKEN:
        raise HTTPException(403)


@app.get("/api/admin/review")
def review(x_admin: str | None = Header(None), brand: str = "", q: str = ""):
    """Products sold by different shops whose names are close and size is the same —
    likely the same thing that automatic matching did not join."""
    _admin(x_admin)
    with session() as s:
        cond = [visible()]
        if brand:
            cond.append(Product.brand == brand)
        if q:
            cond += [Product.search.contains(w) for w in fold(q).split()]
        prods = s.scalars(select(Product).where(*cond)).all()
        skips = {(x.a, x.b) for x in s.scalars(select(PairSkip)).all()}
        stores_of = defaultdict(set)
        for pid, sid in s.execute(select(Offer.product_id, Offer.store_id).where(Offer.product_id.is_not(None))).all():
            stores_of[pid].add(sid)
        by = defaultdict(list)
        for p in prods:
            by[(p.brand, p.size)].append(p)
        out = []
        for (b, size), ps in by.items():
            if len(ps) < 2 or not size:
                continue
            for i, a in enumerate(ps):
                ta = set(a.key.split("|")[1].split())
                for c in ps[i + 1:]:
                    if (min(a.id, c.id), max(a.id, c.id)) in skips or stores_of[a.id] & stores_of[c.id]:
                        continue
                    tc = set(c.key.split("|")[1].split())
                    if not ta or not tc:
                        continue
                    j = len(ta & tc) / len(ta | tc)
                    if j >= 0.5 and not (a.ean and c.ean and a.ean != c.ean):
                        out.append({"score": round(j, 2), "a": _acard(a), "b": _acard(c)})
        out.sort(key=lambda x: -x["score"])
        return {"total": len(out), "pairs": out[:60]}


def _acard(p: Product) -> dict:
    return card(p) | {"id": p.id, "titles": [f"{o.store.name}: {o.title}" for o in p.offers[:4]]}


class MergeIn(BaseModel):
    keep: int
    drop: int


@app.post("/api/admin/merge")
def merge(m: MergeIn, x_admin: str | None = Header(None)):
    _admin(x_admin)
    from .matcher import refresh_prices
    with session() as s:
        keep, drop = s.get(Product, m.keep), s.get(Product, m.drop)
        if not keep or not drop:
            raise HTTPException(404)
        for o in list(drop.offers):
            o.product_id, o.pinned = keep.id, True
        for o in keep.offers:
            o.pinned = True
        drop.n_offers, drop.min_price = 0, None
        s.flush()
        refresh_prices(s)
        return {"ok": True}


@app.post("/api/admin/skip")
def skip(m: MergeIn, x_admin: str | None = Header(None)):
    _admin(x_admin)
    with session() as s:
        a, b = sorted((m.keep, m.drop))
        if not s.scalar(select(PairSkip).where(PairSkip.a == a, PairSkip.b == b)):
            s.add(PairSkip(a=a, b=b))
        return {"ok": True}


class StoreIn(BaseModel):
    slug: str
    delivery_fee: float | None = None
    free_from: float | None = None
    active: bool = True


@app.post("/api/admin/store")
def store_set(st: StoreIn, x_admin: str | None = Header(None)):
    _admin(x_admin)
    with session() as s:
        x = s.scalar(select(Store).where(Store.slug == st.slug))
        if not x:
            raise HTTPException(404)
        x.delivery_fee, x.free_from, x.active = st.delivery_fee, st.free_from, st.active
        return {"ok": True}


@app.get("/api/admin/overview")
def overview(x_admin: str | None = Header(None)):
    _admin(x_admin)
    with session() as s:
        week = datetime.utcnow() - timedelta(days=7)
        day = datetime.utcnow() - timedelta(days=1)

        def count(kind, since):
            return s.scalar(select(func.count()).select_from(Event).where(Event.kind == kind, Event.at >= since)) or 0

        fresh = fresh_cut()
        per_store = dict(s.execute(select(Offer.store_id, func.count()).where(Offer.last_seen >= fresh).group_by(Offer.store_id)).all())
        sale_store = dict(s.execute(select(Offer.store_id, func.count()).where(Offer.last_seen >= fresh, Offer.old_price.is_not(None)).group_by(Offer.store_id)).all())
        clicks = dict(s.execute(select(Event.store_id, func.count()).where(Event.kind == "click", Event.at >= week).group_by(Event.store_id)).all())
        report = {}
        try:
            report = _json.loads((REPORTS / "scrape-full.json").read_text())
        except (OSError, ValueError):
            pass
        stores = []
        for st in s.scalars(select(Store).order_by(Store.name)).all():
            r = report.get(st.slug) if isinstance(report.get(st.slug), dict) else {}
            stores.append({
                "slug": st.slug, "name": st.name, "url": st.url, "active": st.active,
                "delivery": st.delivery_fee, "free_from": st.free_from,
                "offers": per_store.get(st.id, 0), "on_sale": sale_store.get(st.id, 0),
                "last_run": st.last_run.isoformat() + "Z" if st.last_run else None,
                "ok": r.get("ok"), "error": r.get("error"), "seconds": r.get("sec"),
                "clicks": clicks.get(st.id, 0),
            })
        top = s.execute(select(Event.ref, func.count()).where(Event.kind == "search", Event.at >= week)
                        .group_by(Event.ref).order_by(desc(func.count())).limit(12)).all()
        miss = s.execute(select(Event.ref, func.count()).where(Event.kind == "search0", Event.at >= week)
                         .group_by(Event.ref).order_by(desc(func.count())).limit(12)).all()
        top_click_ids = s.execute(select(Event.ref, func.count()).where(Event.kind == "click", Event.at >= week, Event.ref != "")
                                  .group_by(Event.ref).order_by(desc(func.count())).limit(8)).all()
        top_products = []
        for ref, n in top_click_ids:
            p = s.get(Product, int(ref)) if ref.isdigit() else None
            if p:
                top_products.append(card(p) | {"clicks": n})
        return {
            "products": s.scalar(select(func.count()).select_from(Product).where(visible())),
            "compared": s.scalar(select(func.count()).select_from(Product).where(visible(), Product.n_offers > 1)),
            "on_sale": s.scalar(select(func.count()).select_from(Product).where(visible(), Product.best_discount > 0)),
            "offers": sum(per_store.values()),
            "clicks_day": count("click", day), "clicks_week": count("click", week),
            "searches_week": count("search", week) + count("search0", week), "scans_week": count("scan", week),
            "stores": stores, "top_searches": [{"q": a, "n": b} for a, b in top],
            "missed_searches": [{"q": a, "n": b} for a, b in miss], "top_products": top_products,
            "crawl": {"started": report.get("started"), "finished": report.get("finished")},
        }


# ---------------- SEO ----------------

@app.get("/robots.txt", response_class=PlainTextResponse)
def robots():
    return f"User-agent: *\nDisallow: /api/\nAllow: /api/go/\nSitemap: {SITE_URL}/sitemap.xml\n"


@app.get("/sitemap.xml")
def sitemap():
    with session() as s:
        slugs = s.scalars(select(Product.slug).where(visible()).order_by(desc(Product.n_offers)).limit(45000)).all()
    body = "".join(f"<url><loc>{SITE_URL}/p/{x}</loc></url>" for x in slugs)
    xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>{SITE_URL}/</loc></url>{body}</urlset>'
    return Response(xml, media_type="application/xml")
