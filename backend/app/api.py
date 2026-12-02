import re
from datetime import date, datetime, timedelta

from fastapi import Body, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, PlainTextResponse, RedirectResponse
from sqlalchemy import String, and_, func, or_, select, update

from . import crossshop
from .config import ADMIN_TOKEN, SITE_URL
from .db import session
from .models import Click, PricePoint, Product, Store
from .normalize import CATEGORY_LABELS, COLOR_LABELS, LETTERS, NO_SIZE_CATS, SHOE_CATS

app = FastAPI(title="Snizz", docs_url=None, redoc_url=None)


def _stores(s) -> dict[int, Store]:
    return {x.id: x for x in s.scalars(select(Store))}


def _size_filter(letter: str, shoe: str, waist: str):
    """Only items that exist in the visitor's size. Kinds without a set size are not filtered."""
    letter = letter.upper() if letter and letter.upper() in LETTERS else ""
    if not (letter or shoe or waist):
        return None
    L = Product.size_tokens.like(f"% L:{letter} %") if letter else None
    ONE = Product.size_tokens.like("% ONE %")
    parts = []
    # shoes
    if shoe:
        try:
            v = float(shoe.replace(",", "."))
            toks = [f"% S:{v:g} %"]
            if v == int(v):
                toks.append(f"% S:{v + 0.5:g} %")  # 40 and 40⅔/40.5 fit the same foot
            parts.append(and_(Product.category.in_(SHOE_CATS), or_(*[Product.size_tokens.like(t) for t in toks])))
        except ValueError:
            pass
    else:
        parts.append(Product.category.in_(SHOE_CATS))
    # jeans
    jeans = []
    if waist:
        jeans.append(Product.size_tokens.like(f"% W:{waist} %"))
    if letter:
        jeans.append(L)
    parts.append(and_(Product.category == "farmerke", or_(*jeans, ONE)) if jeans else Product.category == "farmerke")
    # everything else
    other = ~Product.category.in_(SHOE_CATS | NO_SIZE_CATS | {"farmerke"})
    parts.append(and_(other, or_(L, ONE)) if letter else other)
    parts.append(Product.category.in_(NO_SIZE_CATS))
    return or_(*parts)


def _my_tokens(letter: str, shoe: str, waist: str) -> list[str]:
    t = []
    if letter and letter.upper() in LETTERS:
        t.append(f"L:{letter.upper()}")
    if shoe:
        try:
            v = float(shoe.replace(",", "."))
            t.append(f"S:{v:g}")
        except ValueError:
            pass
    if waist:
        t.append(f"W:{waist}")
    return t


CONTAIN = {"buzz", "sportvision"}  # product photos on white: show whole, never crop


def _img(u: str) -> str:
    """Larger copy of shop thumbnails (NBShop lists 350 px, 800 px exist)."""
    return (u or "").replace("/thumbs_350/", "/thumbs_800/").replace("_350_350px", "_800_800px")


def _thumb(u: str) -> str:
    """small copy for quick previews (outfit reel): ~10-25 KB instead of 100+"""
    u = u or ""
    if "static.zara.net" in u:
        return re.sub(r"([?&])w=\d+", r"\1w=240", u) if "w=" in u else u + ("&" if "?" in u else "?") + "w=240"
    if "/media/catalog/product/cache/" in u:
        return re.sub(r"/cache/\d+/", "/cache/350/", u)
    return u.replace("/thumbs_800/", "/thumbs_350/").replace("_800_800px", "_350_350px")


FIT_CATS = {"patike", "cizme", "sandale", "cipele", "torbe", "aksesoari"}


def _card(p: Product, st: Store, mine: list[str]) -> dict:
    now = datetime.utcnow()
    low_mine = bool(mine) and any(f" {t} " in (p.low_tokens or "") for t in mine)
    return {
        "id": p.id,
        "t": p.title,
        "b": p.brand,
        "s": st.slug,
        "p": round(p.price),
        "o": round(p.old_price) if p.old_price else None,
        "d": p.discount,
        "i": _img(p.image),
        "i2": _img(p.image2),
        # square shop photos: products alone (shoes, bags) are shown whole, clothes on a model fill the card
        "fit": st.slug in CONTAIN and p.category in FIT_CATS,
        "sq": st.slug in CONTAIN,
        "h": p.honest,
        "c": p.category,
        "g": p.gender,
        "low": low_mine,
        "fresh": bool(p.sale_since and p.sale_since > now - timedelta(hours=48)),
        "hit": bool(p.hit),
        "col": p.color,
        "xn": p.xn or 0,
        "xs": crossshop.other_shops(p.model, p.store_id) if p.xn else [],
        "sz": [[x["l"], x["q"]] for x in (p.sizes or []) if x.get("l")][:14],
    }


@app.get("/api/meta")
def meta():
    with session() as s:
        stores = _stores(s)
        counts = dict(s.execute(select(Product.store_id, func.count()).where(Product.active, Product.on_sale, Product.dup.is_not(True), Product.category != "", Product.category != "nemoda")
                                .group_by(Product.store_id)).all())
        total = s.scalar(select(func.count()).select_from(Product).where(Product.active)) or 0
        sale = sum(counts.values())
        last = s.scalar(select(func.max(Store.last_run)))
        cats = dict(s.execute(select(Product.category, func.count()).where(Product.active, Product.on_sale, Product.dup.is_not(True))
                              .group_by(Product.category)).all())
        best = s.scalar(select(func.max(Product.discount)).where(Product.active, Product.on_sale)) or 0
        return {
            "stores": [{"slug": x.slug, "name": x.name, "url": x.url, "color": x.color, "sale": counts.get(x.id, 0),
                        "ok": x.last_ok} for x in stores.values() if x.enabled],
            "cats": [{"k": k, "l": CATEGORY_LABELS[k], "n": cats.get(k, 0)} for k in CATEGORY_LABELS],
            "colors": [{"k": k, "l": v} for k, v in COLOR_LABELS.items()],
            "total": total,
            "sale": sale,
            "best": best,
            "updated": last.isoformat() + "Z" if last else None,
        }


def _where(s, g="", cat="", store="", brand="", color="", pmin=0, pmax=0, disc=0, honest=0, q="",
           letter="", shoe="", waist="", shelf="", trend="", hit=0, curated=False):
    stores = _stores(s)
    by_slug = {x.slug: x.id for x in stores.values()}
    w = [Product.active, Product.on_sale, Product.dup.is_not(True), Product.hidden.is_not(True), Product.xdup.is_not(True), Product.category != "", Product.category != "nemoda"]
    if trend:
        w.append(Product.trends.like(f"% {trend} %"))
    if hit:
        # what people actually want: the shop's own bestsellers + what several people open and save on Ulov
        from . import personal

        pop = personal.popular_ids(s, people=2)
        w.append(or_(Product.hit.is_(True), Product.id.in_(pop)) if pop else Product.hit.is_(True))
    if curated:  # the personal feed: only real catches, not everything a shop marked down
        from .quality import CURATED_MIN

        w.append(Product.q >= CURATED_MIN)
    if g in ("w", "m"):
        w.append(Product.gender.in_([g, "u", ""]))
    if cat:
        w.append(Product.category.in_(cat.split(",")))
    if store:
        w.append(Product.store_id.in_([by_slug[x] for x in store.split(",") if x in by_slug]))
    if brand:
        w.append(func.lower(Product.brand).in_([b.lower() for b in brand.split(",")]))
    if color:
        w.append(Product.color.in_(color.split(",")))
    if pmin:
        w.append(Product.price >= pmin)
    if pmax:
        w.append(Product.price <= pmax)
    if disc:
        w.append(Product.discount >= disc)
    if honest:
        w.append(Product.honest != "fake")
    if q.strip():
        from . import search

        w.extend(search.conditions(q, Product, CATEGORY_LABELS))
    sf = _size_filter(letter, shoe, waist)
    if sf is not None:
        w.append(sf)
    mine = _my_tokens(letter, shoe, waist)
    if shelf == "last":
        if mine:
            w.append(or_(*[Product.low_tokens.like(f"% {t} %") for t in mine]))
        else:
            w.append(Product.low_stock)
    return w, mine, stores


@app.get("/api/feed")
def feed(
    request: Request,
    g: str = "",
    cat: str = "",
    store: str = "",
    brand: str = "",
    color: str = "",
    pmin: int = 0,
    pmax: int = 0,
    disc: int = 0,
    sort: str = "top",
    letter: str = "",
    shoe: str = "",
    waist: str = "",
    shelf: str = "",
    honest: int = 0,
    q: str = "",
    trend: str = "",
    hit: int = 0,
    v: str = "",
    page: int = Query(1, ge=1, le=200),
    per: int = Query(24, ge=6, le=60),
):
    with session() as s:
        w, mine, stores = _where(s, g, cat, store, brand, color, pmin, pmax, disc, honest, q, letter, shoe, waist, shelf,
                                 trend, hit)
        from . import personal

        nope = personal.rejected(s, (v or (request.cookies.get("uv") if request else "") or "")[:24])
        if nope:
            w.append(Product.id.not_in(nope))  # swiped left = not interested, anywhere
        order = {
            "top": ([Product.hit.desc(), Product.q.desc().nullslast(), Product.id.desc()] if hit else
                    [Product.q.desc().nullslast(), Product.discount.desc(), Product.id.desc()]),
            "disc": [Product.discount.desc(), Product.id.desc()],
            "cheap": [Product.price.asc()],
            # newest day first; within a day mixed (a shop's batch must not come as 10 backpacks in a row)
            "new": [func.date(Product.sale_since).desc().nullslast(), func.md5(func.cast(Product.id, String))],
            "exp": [Product.price.desc()],
        }.get(sort, [Product.discount.desc()])
        total = s.scalar(select(func.count()).select_from(Product).where(*w)) or 0
        rows = s.scalars(select(Product).where(*w).order_by(*order).offset((page - 1) * per).limit(per)).all()
        return {"total": total, "page": page, "items": [_card(p, stores[p.store_id], mine) for p in rows]}


@app.get("/api/cats")
def cats(g: str = "", store: str = "", brand: str = "", color: str = "", pmin: int = 0, pmax: int = 0,
         disc: int = 0, honest: int = 0, q: str = "", letter: str = "", shoe: str = "", waist: str = "", shelf: str = "",
         trend: str = "", hit: int = 0):
    """Category tiles: how many items each category has for this visitor and a cover photo (its best deal)."""
    with session() as s:
        w, _, _ = _where(s, g, "", store, brand, color, pmin, pmax, disc, honest, q, letter, shoe, waist, shelf, trend, hit)
        counts = dict(s.execute(select(Product.category, func.count()).where(*w).group_by(Product.category)).all())
        covers: dict[str, str] = {}
        if engine_is_pg():
            rows = s.execute(select(Product.category, Product.image, Store.slug).join(Store, Store.id == Product.store_id)
                             .where(*w, Product.image != "")
                             .distinct(Product.category).order_by(Product.category, Product.discount.desc(), Product.id)).all()
            covers = {c: (_img(i), sl in CONTAIN) for c, i, sl in rows}
        else:
            for c in counts:
                row = s.execute(select(Product.image, Store.slug).join(Store, Store.id == Product.store_id)
                                .where(*w, Product.category == c, Product.image != "").order_by(Product.discount.desc()).limit(1)).first()
                covers[c] = (_img(row[0]), row[1] in CONTAIN) if row else ("", False)
        total = sum(counts.values())
        best = s.scalar(select(Product.image).where(*w, Product.image != "").order_by(Product.discount.desc()).limit(1))
        return {
            "total": total,
            "cover": best or "",
            "cats": [{"k": k, "l": CATEGORY_LABELS[k], "n": counts[k], "i": covers.get(k, ("", False))[0],
                      "f": covers.get(k, ("", False))[1]}
                     for k in CATEGORY_LABELS if counts.get(k)],
        }


def engine_is_pg() -> bool:
    from .db import engine

    return engine.dialect.name == "postgresql"


@app.get("/api/brands")
def brands(g: str = ""):
    with session() as s:
        w = [Product.active, Product.on_sale, Product.dup.is_not(True), Product.brand != ""]
        if g in ("w", "m"):
            w.append(Product.gender.in_([g, "u", ""]))
        rows = s.execute(select(Product.brand, func.count()).where(*w).group_by(Product.brand)
                         .order_by(func.count().desc()).limit(60)).all()
        return [{"b": b, "n": n} for b, n in rows]


@app.get("/api/items")
def items(ids: str = "", letter: str = "", shoe: str = "", waist: str = ""):
    """Favourites: current state of saved items (also the ones no longer on sale)."""
    try:
        idl = [int(x) for x in ids.split(",") if x.strip()][:200]
    except ValueError:
        raise HTTPException(400)
    mine = _my_tokens(letter, shoe, waist)
    with session() as s:
        stores = _stores(s)
        rows = s.scalars(select(Product).where(Product.id.in_(idl))).all()
        out = []
        for p in rows:
            c = _card(p, stores[p.store_id], mine)
            c["active"] = p.active
            c["sale"] = p.on_sale
            out.append(c)
        return out


@app.get("/api/stock/{pid}")
def in_store(pid: int, size: str = ""):
    """Which physical shops have it in this size (asked live from the shop, cached 20 min)."""
    from . import stock

    with session() as s:
        p = s.get(Product, pid)
        if not p:
            raise HTTPException(404)
        st = s.get(Store, p.store_id)
        slug, url, ext = st.slug, p.url, p.ext_id
    return stock.check(slug, url, ext, size[:12])


@app.post("/api/stock/plan")
def stock_plan(body: dict = Body(...)):
    """Favourites → which physical shops (grouped by place) have them in the visitor's sizes."""
    from . import stock

    try:
        ids = [int(x) for x in (body.get("ids") or [])][:60]
    except (TypeError, ValueError):
        raise HTTPException(400)
    mine = set(_my_tokens(str(body.get("letter", "")), str(body.get("shoe", "")), str(body.get("waist", ""))))
    rows = []
    with session() as s:
        stores = _stores(s)
        for p in s.scalars(select(Product).where(Product.id.in_(ids))):
            if not p.active:
                continue
            size = next((x["l"] for x in (p.sizes or []) if mine & set(x.get("t") or [])), "")
            if not size and p.category not in NO_SIZE_CATS:
                size = str(body.get("shoe") if p.category in SHOE_CATS else body.get("waist") if p.category == "farmerke" and body.get("waist") else body.get("letter") or "")
            st = stores[p.store_id]
            rows.append((p.id, st.slug, st.name, p.url, p.ext_id, size))
    return stock.plan(rows)


@app.get("/api/item/{pid}")
def item(pid: int, letter: str = "", shoe: str = "", waist: str = ""):
    with session() as s:
        p = s.get(Product, pid)
        if not p:
            raise HTTPException(404)
        st = s.get(Store, p.store_id)
        c = _card(p, st, _my_tokens(letter, shoe, waist))
        hist = s.execute(select(PricePoint.day, PricePoint.price).where(PricePoint.product_id == pid)
                         .order_by(PricePoint.day)).all()
        c.update({
            "store": {"slug": st.slug, "name": st.name, "color": st.color},
            "low30": round(p.low_30) if p.low_30 else None,
            "shop_low30": round(p.shop_low_30) if p.shop_low_30 else None,
            "since": p.sale_since.isoformat() + "Z" if p.sale_since else None,
            "first": p.first_seen.isoformat() + "Z",
            "hist": [[d.isoformat(), round(v)] for d, v in hist[-90:]],
            "imgs": _photos(p),
            "active": p.active,
            "sale": p.on_sale,
            "kind": "shoe" if p.category in SHOE_CATS else "none" if p.category in NO_SIZE_CATS else "jeans" if p.category == "farmerke" else "letter",
            "sizes": p.sizes or [],
            "known": p.sizes_known,
        })
        # the same model in other shops
        c["others"] = []
        if p.model:
            for o in s.scalars(select(Product).where(Product.model == p.model, Product.id != p.id, Product.active,
                                                     Product.store_id != p.store_id).order_by(Product.price)).all():
                ost = s.get(Store, o.store_id)
                c["others"].append({"id": o.id, "s": ost.slug, "sn": ost.name, "p": round(o.price),
                                    "o": round(o.old_price) if o.old_price else None, "d": o.discount, "sale": o.on_sale})
        # similar: same category & gender, on sale, cheapest first
        sim = s.scalars(select(Product).where(Product.active, Product.on_sale, Product.dup.is_not(True), Product.xdup.is_not(True), Product.category == p.category,
                                              Product.gender == p.gender, Product.id != p.id)
                        .order_by(Product.discount.desc()).limit(12)).all()
        stores = _stores(s)
        c["similar"] = [_card(x, stores[x.store_id], []) for x in sim]
        return c


def _photos(p: Product) -> list[str]:
    out = list(p.images or [])
    if not out:
        out = [_img(x) for x in (p.image, p.image2) if x]
    return out[:12]


@app.get("/go/{pid}")
def go(pid: int, v: str = ""):
    with session() as s:
        p = s.get(Product, pid)
        if not p:
            raise HTTPException(404)
        s.add(Click(product_id=pid))
        s.add(Event(kind="click", product_id=pid, visitor=v[:24]))
        url = p.url
    return RedirectResponse(url, status_code=302)


@app.get("/robots.txt", response_class=PlainTextResponse)
def robots():
    return f"User-agent: *\nAllow: /\nDisallow: /go/\nSitemap: {SITE_URL}/sitemap.xml\n"


@app.get("/sitemap.xml")
def sitemap():
    from fastapi import Response

    urls = [f"{SITE_URL}/", f"{SITE_URL}/zene", f"{SITE_URL}/muskarci"]
    with session() as s:
        ids = s.scalars(select(Product.id).where(Product.active, Product.on_sale).order_by(Product.discount.desc()).limit(5000)).all()
    urls += [f"{SITE_URL}/p/{i}" for i in ids]
    body = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + "".join(
        f"<url><loc>{u}</loc><lastmod>{date.today().isoformat()}</lastmod></url>" for u in urls) + "</urlset>"
    return Response(body, media_type="application/xml")


# ====================================================================== youth feed

from fastapi.responses import FileResponse  # noqa: E402

from .models import Event, Message, Rule  # noqa: E402
from .trends import TRENDS  # noqa: E402


@app.get("/api/trends")
def trends(g: str = "", letter: str = "", shoe: str = "", waist: str = ""):
    """Story circles: every trend with how many sale items it has in your size and a few photos."""
    out = []
    with session() as s:
        for t in TRENDS:
            if t["g"] and g and t["g"] != g:
                continue
            w, _, _ = _where(s, g, letter=letter, shoe=shoe, waist=waist, trend=t["k"])
            n = s.scalar(select(func.count()).select_from(Product).where(*w)) or 0
            if n < 3:
                continue
            imgs = s.scalars(select(Product.image).where(*w, Product.image != "")
                             .order_by(Product.hit.desc(), Product.discount.desc()).limit(4)).all()
            out.append({"k": t["k"], "n": t["n"], "d": t["d"], "c": n, "i": list(imgs)})
    return out


@app.get("/api/pulse")
def pulse(g: str = "", letter: str = "", shoe: str = "", waist: str = ""):
    """Live numbers and the drop of the day for the feed header."""
    now = datetime.utcnow()
    with session() as s:
        w, mine, stores = _where(s, g, letter=letter, shoe=shoe, waist=waist)
        # new today = was in the shop at full price before and went on sale in the last 24 h
        new = s.scalar(select(func.count()).select_from(Product).where(
            *w, Product.sale_since > now - timedelta(hours=24), Product.first_seen < Product.sale_since - timedelta(hours=2))) or 0
        hits = s.scalar(select(func.count()).select_from(Product).where(*w, Product.hit.is_(True))) or 0
        drop = s.scalar(select(Product).where(*w, Product.sale_since > now - timedelta(hours=48), Product.image != "")
                        .order_by((Product.old_price - Product.price).desc()).limit(1))
        if not drop:
            drop = s.scalar(select(Product).where(*w, Product.image != "").order_by(Product.discount.desc(), Product.id).limit(1))
        return {"new": new, "hits": hits, "drop": _card(drop, stores[drop.store_id], mine) if drop else None}


@app.post("/api/ev")
def event(body: dict = Body(...)):
    kind = str(body.get("k", ""))[:10]
    if kind not in ("visit", "view", "dwell", "fav", "unfav", "click", "like", "skip", "unskip", "share"):
        return {"ok": False}
    pid = body.get("id")
    src = None
    if kind == "visit":
        # where the visit came from: utm source/medium/campaign, the site that linked here, or direct
        src = re.sub(r"[^a-z0-9._/\-]", "", str(body.get("src", "")).lower())[:60] or "direct"
    with session() as s:
        s.add(Event(kind=kind, product_id=int(pid) if isinstance(pid, int) else None, visitor=str(body.get("v", ""))[:24], src=src))
    return {"ok": True}


_SENT: dict = {}


@app.post("/api/contact")
def contact(body: dict = Body(...)):
    """Message from the contact page (shows up in the admin)."""
    import time as _t

    from .models import Message

    text = str(body.get("text", "")).strip()
    if len(text) < 3:
        raise HTTPException(400, "Napiši poruku")
    v = str(body.get("v", ""))[:24]
    now = _t.time()
    recent = [t for t in _SENT.get(v, []) if now - t < 3600]
    if len(recent) >= 5:
        raise HTTPException(429, "Previše poruka — pokušaj kasnije")
    _SENT[v] = recent + [now]
    with session() as s:
        s.add(Message(name=str(body.get("name", "")).strip()[:80], contact=str(body.get("contact", "")).strip()[:120],
                      text=text[:4000], visitor=v))
        s.commit()
    return {"ok": True}


@app.post("/api/foryou")
def foryou(request: Request, body: dict = Body(...)):
    """Personal feed: ranked by what this visitor actually does on the site (see personal.py)."""
    from . import personal

    g = str(body.get("g", ""))
    per = max(6, min(40, int(body.get("per", 24))))
    ex = [int(x) for x in (body.get("ex") or [])[:600] if isinstance(x, int)]
    visitor = str(body.get("v") or request.cookies.get("uv") or "")[:24]
    f = {k: str(body.get(k) or "") for k in ("cat", "store", "brand", "color", "q", "trend")}
    num = {k: int(body.get(k) or 0) for k in ("pmin", "pmax", "disc", "honest", "hit")}
    with session() as s:
        # curated unless the person is looking for something specific (search, category, shop, brand)
        curated = not any(f[k] for k in ("cat", "store", "brand", "q"))
        w, mine, stores = _where(s, g, letter=str(body.get("letter", "")), shoe=str(body.get("shoe", "")),
                                 waist=str(body.get("waist", "")), curated=curated, **f, **num)
        if ex:
            w.append(Product.id.not_in(ex))
        pool = s.scalars(select(Product).where(*w).order_by(Product.q.desc().nullslast(), Product.id.desc()).limit(2500)).all()
        t = personal.taste(s, visitor)
        pop = personal.popularity(s)
        swipe = bool(body.get("swipe"))
        if swipe and ex:  # other colours of cards already in the deck
            have = {personal.title_key(b, ti) for b, ti in s.execute(select(Product.brand, Product.title).where(Product.id.in_(ex[-60:])))}
            pool = [p for p in pool if personal.title_key(p.brand, p.title) not in have]
        out = personal.rank(pool, t, pop, per, seed=f"{visitor}:{date.today()}:{len(ex)}", swipe=swipe)
        return {"items": [_card(p, stores[p.store_id], mine) for p in out], "total": -1}


@app.post("/api/evs")
def events_batch(body: dict = Body(...)):
    """Batched signals from the feed (cards seen on screen)."""
    kind = str(body.get("k", ""))
    if kind not in ("seen",):
        return {"ok": False}
    v = str(body.get("v", ""))[:24]
    ids = [int(x) for x in (body.get("ids") or [])[:200] if isinstance(x, int)]
    if not v or not ids:
        return {"ok": True}
    with session() as s:
        s.add_all([Event(kind=kind, product_id=i, visitor=v) for i in ids])
    return {"ok": True}


# ---------------------------------------------------------------- outfit builder

from . import styling  # noqa: E402
from .models import LookCache, Setting  # noqa: E402


def _setting(s, key: str, default: str = "") -> str:
    row = s.get(Setting, key)
    return row.value if row and row.value else default


# sport gear and underwear never go into a street look
NOT_FOR_LOOKS = (r"kopack|futsal|indoor|turf|\b(ic|tf|fg|sg|ag|mg|in)\b|kompresi|compression|base ?layer|termo ves|"
                 r"\bdres\b|jersey|golmansk|kupac|ronjen|biciklist|helank|tajic|sprinter|tenisk\w* za tenis|"
                 r"donji ves|bokser|carap|pidzam|kucn")
WINTER_SHOE = r"cizm|gleznj|chelsea|\bboots?\b|zimsk|postavljen|krzn|vodootporn|waterproof|gore.?tex|gtx|high.?top|visoke? (patik|sar)|\bmid\b|vibram|trek|planinar"


def _belongs_elsewhere(p, style: dict, slot: str) -> bool:
    for other in styling.STYLES:
        if other["k"] == style["k"]:
            continue
        rule = other["slots"].get(slot)
        if rule and styling.match(p, rule) >= 2:
            return True
    return False


def _pools(s, style: dict, w: list, budget: float, season: str) -> dict[str, list]:
    from .normalize import fold

    se = styling.SEASONS[season]
    pools = {}
    _pools.scanned = 0
    for slot, rule in style["slots"].items():
        cats = [c for c in dict.fromkeys(rule[0] + se["add"].get(slot, [])) if c not in se["skip"]]
        if not cats or (slot == "outer" and se["outer"] <= 0):
            continue
        rule = (cats, rule[1], rule[2])
        rows = s.scalars(select(Product).where(*w, Product.category.in_(cats), Product.image != "", Product.price <= budget * 0.7)
                         .order_by(Product.discount.desc()).limit(500)).all()
        _pools.scanned += len(rows)
        cand = []
        for p in rows:
            t = fold(p.title)
            if re.search(se["skip_rx"], t):
                continue
            f = styling.match(p, rule)
            if f <= 0:
                continue
            if f < 2 and _belongs_elsewhere(p, style, slot):
                continue  # a generic piece here, a signature piece of another style: show it there
            warm = bool(re.search(se["prefer"], t)) and not (season == "zima" and re.search(r"prsluk|\bvest\b|kosulja-jakn|overshirt", t))
            if warm:
                f *= 1.5  # made for this season
            cand.append((p, f * (1 + p.discount / 250), warm))
        cand = [c for c in cand if not re.search(NOT_FOR_LOOKS, fold(c[0].title))]
        if style["k"] in ("street", "sporty", "gorpcore") and slot == "shoes":  # no heels with a hoodie
            cand = [c for c in cand if not re.search(r"stikl|potpetic|salonk|stiletto|elegantn", fold(c[0].title))]
        cand.sort(key=lambda x: -x[1])
        # winter: jacket and top must really be warm when there is enough to choose from
        if season == "zima" and slot == "outer":  # a denim jacket or a trench is not a winter jacket
            cand = [c for c in cand if c[2] or not re.search(r"teksas|denim|trenc|vetrovk|lagan|kosulj|bomber|sako|blejzer", fold(c[0].title))]
        if season == "zima" and slot == "shoes":  # winter: boots, high-tops, lined or waterproof shoes
            cand = [(p, f, bool(re.search(WINTER_SHOE, fold(p.title)) or p.category == "cizme")) for p, f, _ in cand]
        if season == "zima" and slot in ("outer", "top", "shoes") and sum(1 for c in cand if c[2]) >= (5 if slot == "top" else 2):
            cand = [c for c in cand if c[2]]
        cand = [(p, f) for p, f, _ in cand]
        # when the style has real matches, generic pieces stay out
        strong = [c for c in cand if c[1] >= 1.8]
        pools[slot] = (strong if len(strong) >= 3 else cand)[:40]
    return pools


def _reel(out: dict, pools: dict, rnd) -> dict:
    """candidates the 'stylist' flips through before landing on each piece"""
    reel = {}
    for it in out.get("items", []):
        pool = [p for p, _ in pools.get(it["slot"], []) if p.id != it["id"] and p.image]
        pick = rnd.sample(pool, min(6, len(pool))) if pool else []
        reel[it["slot"]] = [_thumb(_img(p.image)) for p in pick]
    out["reel"] = reel
    out["scanned"] = getattr(_pools, "scanned", 0)
    return out


def _look_out(style: dict, look: dict, stores, mine, name="", why="", ai=False) -> dict:
    items = [(sl, look[sl][0] if isinstance(look[sl], tuple) else look[sl]) for sl in styling.SLOT_ORDER if sl in look]
    # how well each piece fits the style and season (from the stylist score), shown as "match"
    fits = {sl: (look[sl][1] if isinstance(look[sl], tuple) else 1.0) for sl in look}
    match = {sl: int(min(99, max(80, round(80 + (f - 0.6) * 9)))) for sl, f in fits.items()}
    prods = [p for _, p in items]
    if not name:
        name, why = styling.look_name(style, prods)
    return {
        "style": style["k"], "name": name, "why": why, "ai": ai,
        "items": [{"slot": sl, "label": styling.SLOT_LABEL[sl], "m": match.get(sl, 0), **_card(p, stores[p.store_id], mine)}
                  for sl, p in items],
        "total": round(sum(p.price for p in prods)),
        "saved": round(sum((p.old_price or p.price) - p.price for p in prods)),
    }


@app.get("/api/styles")
def styles(g: str = "", letter: str = "", shoe: str = "", waist: str = ""):
    """Style cards for the outfit builder, with a cover photo that fits the style."""
    out = []
    with session() as s:
        w, _, stores = _where(s, g, letter=letter, shoe=shoe, waist=waist)
        used: set[int] = set()
        for st in styling.styles_for(g):
            cover = None
            # the most telling piece of the style (jacket/top first), never the same photo twice
            for slot in ("outer", "top", "dress", "bottom", "shoes"):
                rule = st["slots"].get(slot)
                if not rule:
                    continue
                rows = s.scalars(select(Product).where(*w, Product.category.in_(rule[0]), Product.image != "")
                                 .order_by(Product.discount.desc()).limit(200)).all()
                best = [p for p in rows if p.id not in used and styling.match(p, rule) >= 2]
                if best:
                    cover = best[0]
                    break
            if cover:
                used.add(cover.id)
            out.append({"k": st["k"], "n": st["n"], "d": st["d"], "i": _img(cover.image) if cover else "",
                        "f": bool(cover and stores[cover.store_id].slug in CONTAIN)})
    return out


@app.post("/api/look")
def look(body: dict = Body(...)):
    import random

    g = body.get("g") if body.get("g") in ("w", "m") else "w"
    style = styling.BY_KEY.get(str(body.get("style", ""))) or styling.styles_for(g)[0]
    budget = max(2000, min(60000, int(body.get("budget") or 8000)))
    seed = int(body.get("seed") or 0)
    letter, shoe, waist = str(body.get("letter", "")), str(body.get("shoe", "")), str(body.get("waist", ""))
    locked_ids = {k: int(v) for k, v in (body.get("locked") or {}).items() if k in styling.SLOT_LABEL and str(v).isdigit()}
    current = {k: int(v) for k, v in (body.get("current") or {}).items() if k in styling.SLOT_LABEL and str(v).isdigit()}
    swap = body.get("swap") if body.get("swap") in styling.SLOT_LABEL else None
    rnd = random.Random(seed * 7919 + budget)
    with session() as s:
        w, mine, stores = _where(s, g, letter=letter, shoe=shoe, waist=waist)
        season = body.get("season") if body.get("season") in styling.SEASONS else styling.season_now()
        pools = _pools(s, style, w, budget, season)
        outer_p = styling.SEASONS[season]["outer"]
        # pieces from the looks just shown step back, so every next look feels new
        recent = {int(x) for x in (body.get("recent") or [])[:60] if str(x).isdigit()}
        from . import personal

        nope = personal.rejected(s, str(body.get("v") or "")[:24])
        if nope:
            pools = {sl: [(p, f) for p, f in pool if p.id not in nope] for sl, pool in pools.items()}
        if recent:
            pools = {sl: [(p, f * (0.15 if p.id in recent else 1)) for p, f in pool] for sl, pool in pools.items()}

        def prod(i):
            p = s.get(Product, i)
            return (p, 1.0) if p and p.active and p.on_sale else None

        # replace one piece, keep the rest
        if swap and current:
            keep = {k: prod(v) for k, v in current.items() if k != swap}
            keep = {k: v for k, v in keep.items() if v}
            rest = budget - sum(v[0].price for v in keep.values())
            others = [p.color for p, _ in keep.values()]
            cands = [(p, f) for p, f in pools.get(swap, []) if p.id != current.get(swap) and p.price <= rest]
            if not cands:
                return {"error": "Nema druge stvari koja se uklapa u budžet."}
            ranked = sorted(cands, key=lambda x: -(x[1] + styling.harmony(others + [x[0].color], style) * 1.5))
            # list of alternatives for one piece (the "zameni" sheet)
            if body.get("alts"):
                n = max(1, min(16, int(body.get("alts") or 8)))
                return {"alts": [{"slot": swap, "label": styling.SLOT_LABEL[swap], **_card(p, stores[p.store_id], mine)} for p, _ in ranked[:n]]}
            scored = ranked[:6]
            keep[swap] = rnd.choice(scored)
            return _look_out(style, keep, stores, mine)

        locked = {k: v for k, v in ((k, prod(i)) for k, i in locked_ids.items()) if v}
        want_dress = "dress" in style["slots"] and g == "w" and not ({"top", "bottom"} & set(locked)) and (
            "dress" in locked or rnd.random() < 0.35)

        # AI stylist: a few looks per day / style / size / budget, prepared once and reused
        key = _setting(s, "openrouter_key")
        if key and not locked:
            ck = styling.today_key(g, style["k"] + ":" + season, budget, letter, shoe, waist)
            cache = s.get(LookCache, ck)
            if cache is None:
                try:
                    looks = styling.ai_looks(key, _setting(s, "ai_model", "google/gemini-2.5-flash"), style, g, budget, pools, season=season)
                    s.merge(LookCache(key=ck, data=looks))
                except Exception as e:  # noqa: BLE001  (a failed call is not cached: next request tries again)
                    print("ai stylist failed:", e, flush=True)
                    looks = []
            else:
                looks = cache.data or []
            if looks and seed < len(looks) * 2:
                lk = looks[seed % len(looks)]
                items = {sl: prod(pid) for sl, pid in lk["items"].items()}
                if all(items.values()):
                    return _reel(_look_out(style, items, stores, mine, lk.get("name", ""), lk.get("why", ""), ai=True), pools, rnd)

        best = styling.compose(pools, style, budget, rnd, locked, outer_p, want_dress)
        if not best and want_dress:
            best = styling.compose(pools, style, budget, rnd, locked, outer_p, False)
        if not best and outer_p >= 1:  # not enough winter jackets in this budget: still give a look
            best = styling.compose(pools, style, budget, rnd, locked, 0.99, want_dress)
        if not best:
            return {"error": "Za ovaj stil i budžet trenutno nema dovoljno stvari u tvojoj veličini."}
        out = _look_out(style, best, stores, mine)
        if outer_p >= 1 and "outer" not in best:
            out["why"] = "Zimska jakna ne staje u ovaj budžet — izaberi veći budžet za ceo zimski look."
        return _reel(out, pools, rnd)


@app.get("/api/share/{pid}.png")
def share_image(pid: int):
    """Instagram story card (1080x1920) for an item."""
    from .share import story_png

    with session() as s:
        p = s.get(Product, pid)
        if not p:
            raise HTTPException(404)
        st = s.get(Store, p.store_id)
        path = story_png(p, st, SITE_URL)
    return FileResponse(path, media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})


@app.get("/api/og/{pid}.jpg")
def og_image(pid: int):
    """Picture for link previews (Viber, Telegram, Facebook, iMessage)."""
    from .share import og_jpg

    with session() as s:
        p = s.get(Product, pid)
        if not p:
            raise HTTPException(404)
        st = s.get(Store, p.store_id)
        path = og_jpg(p, st)
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=3600"})


def _page_with_meta(title: str, desc: str, image: str, url: str) -> HTMLResponse:
    """The site's index.html with the item's own preview tags (link previews don't run JavaScript)."""
    import html as _h

    from .config import ROOT

    try:
        page = (ROOT / "frontend" / "dist" / "index.html").read_text()
    except OSError:
        raise HTTPException(404)
    page = re.sub(r'\s*<meta property="og:[^>]*>', "", page)
    page = re.sub(r'\s*<meta name="twitter:[^>]*>', "", page)
    page = re.sub(r"<title>.*?</title>", "", page, flags=re.S)
    e = _h.escape
    tags = (f'<title>{e(title)}</title>\n'
            f'    <meta property="og:type" content="product" />\n'
            f'    <meta property="og:site_name" content="Snizz" />\n'
            f'    <meta property="og:title" content="{e(title)}" />\n'
            f'    <meta property="og:description" content="{e(desc)}" />\n'
            f'    <meta property="og:image" content="{e(image)}" />\n'
            f'    <meta property="og:image:width" content="1200" />\n'
            f'    <meta property="og:image:height" content="630" />\n'
            f'    <meta property="og:url" content="{e(url)}" />\n'
            f'    <meta name="twitter:card" content="summary_large_image" />\n  </head>')
    page = page.replace("</head>", tags, 1)
    return HTMLResponse(page, headers={"Cache-Control": "no-cache, no-store, must-revalidate"})


@app.get("/")
def home_page(request: Request):
    base = SITE_URL if SITE_URL.startswith("https") else f"{request.url.scheme}://{request.headers.get('host', '')}"
    return _page_with_meta("Snizz — svi popusti u tvojoj veličini",
                           "Odeća i obuća na popustu iz Zare, Reserved, Buzz, Sport Vision i drugih — samo ono što ima u tvojoj veličini.",
                           f"{base}/og.png", f"{base}/")


@app.get("/p/{pid}")
def product_page(pid: int, request: Request):
    """/p/123 opened from a shared link: the normal app, with the item's photo, price and discount in the preview."""
    base = SITE_URL if SITE_URL.startswith("https") else f"{request.url.scheme}://{request.headers.get('host', '')}"
    with session() as s:
        p = s.get(Product, pid)
        if not p:
            return _page_with_meta("Snizz — svi popusti u tvojoj veličini", "Odeća i obuća na popustu iz svih prodavnica u Srbiji.",
                                   f"{base}/og.png", f"{base}/p/{pid}")
        st = s.get(Store, p.store_id)
        price = f"{round(p.price):,}".replace(",", ".")
        title = (f"−{p.discount}% " if p.discount and p.on_sale else "") + f"{p.brand + ' ' if p.brand else ''}{p.title} — {price} RSD"
        old = f"umesto {round(p.old_price):,} RSD".replace(",", ".") if p.old_price and p.on_sale else ""
        desc = " · ".join(x for x in [old, f"u prodavnici {st.name}", "Snizz — svi popusti u tvojoj veličini"] if x)
        return _page_with_meta(title, desc, f"{base}/api/og/{pid}.jpg?v={round(p.price)}", f"{base}/p/{pid}")


# ====================================================================== admin

import shutil  # noqa: E402
import subprocess  # noqa: E402
import sys  # noqa: E402
from pathlib import Path  # noqa: E402


def _admin(tok: str):
    if not ADMIN_TOKEN or tok != ADMIN_TOKEN:
        raise HTTPException(403, "Pogrešna lozinka")


def _systemctl(*args) -> str:
    try:
        return subprocess.run(["systemctl", *args], capture_output=True, text=True, timeout=5).stdout.strip()
    except Exception:  # noqa: BLE001
        return ""


_OWN: dict = {"at": 0.0, "ids": []}


def owner_ids(s) -> list[str]:
    """Visitor ids of the site owner's own browsers: never counted in stats or popularity."""
    import time as _t

    if _t.time() - _OWN["at"] > 60:
        _OWN.update(at=_t.time(), ids=[x for x in _setting(s, "owner_visitors").split(",") if x])
    return _OWN["ids"]


@app.post("/api/admin/me")
def admin_me(body: dict = Body(...), x_admin: str = Header("")):
    """The admin opened the site in this browser: its visitor id is the owner's from now on."""
    _admin(x_admin)
    v = str(body.get("v", ""))[:24]
    if not re.fullmatch(r"[a-z0-9]{6,24}", v):
        raise HTTPException(400)
    with session() as s:
        ids = [x for x in _setting(s, "owner_visitors").split(",") if x]
        if v not in ids:
            ids = (ids + [v])[-50:]
            row = s.get(Setting, "owner_visitors")
            if row:
                row.value = ",".join(ids)
            else:
                s.add(Setting(key="owner_visitors", value=",".join(ids)))
            s.commit()
        _OWN["at"] = 0
    return {"ok": True}


@app.get("/api/admin/overview")
def admin_overview(x_admin: str = Header("")):
    _admin(x_admin)
    now = datetime.utcnow()
    from .config import REPORTS

    with session() as s:
        stores = []
        last_rep = {}
        try:
            import json as _j

            for r in _j.loads((REPORTS / "scrape-full.json").read_text()).get("stores", []):
                last_rep[r["store"]] = r
        except Exception:  # noqa: BLE001
            pass
        for st in s.scalars(select(Store).order_by(Store.id)):
            act = s.scalar(select(func.count()).select_from(Product).where(Product.store_id == st.id, Product.active)) or 0
            sale = s.scalar(select(func.count()).select_from(Product).where(Product.store_id == st.id, Product.active,
                                                                             Product.on_sale, Product.dup.is_not(True))) or 0
            nocat = s.scalar(select(func.count()).select_from(Product).where(Product.store_id == st.id, Product.active,
                                                                              Product.category == "")) or 0
            stores.append({"slug": st.slug, "name": st.name, "color": st.color, "enabled": st.enabled, "active": act,
                           "sale": sale, "nocat": nocat, "last_run": st.last_run.isoformat() + "Z" if st.last_run else None,
                           "ok": st.last_ok, "error": st.last_error, "minutes": (last_rep.get(st.slug) or {}).get("minutes")})

        mine = owner_ids(s)
        notme = Event.visitor.not_in(mine) if mine else Event.id > 0  # the owner's own browsing doesn't count

        def ev(kind, days):
            q = select(func.count(func.distinct(Event.visitor)) if kind == "visitors" else func.count()).select_from(Event)
            q = q.where(Event.at > now - timedelta(days=days), notme)
            if kind != "visitors":
                q = q.where(Event.kind == kind)
            return s.scalar(q) or 0

        stats = {k: {d: ev(k, d) for d in (1, 7, 30)} for k in ("visitors", "view", "click", "fav", "share")}
        wk = now - timedelta(days=7)
        top_stores = s.execute(select(Store.name, func.count()).select_from(Event).join(Product, Product.id == Event.product_id)
                               .join(Store, Store.id == Product.store_id).where(Event.kind == "click", Event.at > wk, notme)
                               .group_by(Store.name).order_by(func.count().desc())).all()
        top_items = s.execute(select(Product.id, Product.title, Product.brand, Product.image, func.count()).select_from(Event)
                              .join(Product, Product.id == Event.product_id).where(Event.kind.in_(["click", "view", "fav"]), Event.at > wk, notme)
                              .group_by(Product.id, Product.title, Product.brand, Product.image)
                              .order_by(func.count().desc()).limit(10)).all()
        # where visitors came from (first visit of the day carries the source)
        def sources(days):
            from sqlalchemy import literal_column

            col = func.coalesce(Event.src, literal_column("'direct'"))
            rows = s.execute(select(col, func.count(func.distinct(Event.visitor)))
                             .where(Event.kind == "visit", Event.at > now - timedelta(days=days), notme)
                             .group_by(col).order_by(func.count(func.distinct(Event.visitor)).desc())
                             .limit(15)).all()
            return [{"s": k, "n": n} for k, n in rows]

        src = {"7": sources(7), "30": sources(30)}
        unread = s.scalar(select(func.count()).select_from(Message).where(Message.read.is_(False))) or 0
        days = []
        for d in range(13, -1, -1):
            a = (now - timedelta(days=d)).replace(hour=0, minute=0, second=0, microsecond=0)
            b = a + timedelta(days=1)
            days.append({"d": a.date().isoformat(),
                         "v": s.scalar(select(func.count(func.distinct(Event.visitor))).where(Event.at >= a, Event.at < b, notme)) or 0,
                         "c": s.scalar(select(func.count()).select_from(Event).where(Event.kind == "click", Event.at >= a, Event.at < b, notme)) or 0})
    du = shutil.disk_usage("/")
    nxt = _systemctl("show", "ulov-scrape.timer", "-p", "NextElapseUSecRealtime", "--value")
    running = _systemctl("is-active", "ulov-scrape.service") in ("active", "activating")
    err_lines = []
    try:
        log = subprocess.run(["journalctl", "-u", "ulov-api", "-u", "ulov-scrape", "-p", "err", "-n", "15", "--no-pager", "-o", "short-iso"],
                             capture_output=True, text=True, timeout=5).stdout
        err_lines = [x for x in log.splitlines() if x.strip() and not x.startswith("--")][-15:]
    except Exception:  # noqa: BLE001
        pass
    return {
        "stores": stores,
        "owners": len(mine),
        "sources": src,
        "unread": unread,
        "stats": stats,
        "days": days,
        "top_stores": [{"n": n, "c": c} for n, c in top_stores],
        "top_items": [{"id": i, "t": t, "b": b, "i": im, "c": c} for i, t, b, im, c in top_items],
        "health": {"disk_free_gb": round(du.free / 1e9, 1), "disk_total_gb": round(du.total / 1e9, 1), "next_run": nxt,
                   "running": running, "errors": err_lines},
    }


@app.post("/api/admin/store/{slug}")
def admin_store(slug: str, body: dict = Body(...), x_admin: str = Header("")):
    _admin(x_admin)
    with session() as s:
        st = s.scalar(select(Store).where(Store.slug == slug))
        if not st:
            raise HTTPException(404)
        if "enabled" in body:
            st.enabled = bool(body["enabled"])
            if not st.enabled:  # hide its items right away
                s.execute(update(Product).where(Product.store_id == st.id).values(active=False))
    return {"ok": True}


@app.post("/api/admin/run")
def admin_run(body: dict = Body(...), x_admin: str = Header("")):
    _admin(x_admin)
    slug = body.get("store")
    backend = Path(__file__).resolve().parents[1]
    if slug:
        subprocess.Popen([sys.executable, "-m", "app.scrape", "shop", str(slug)], cwd=backend, start_new_session=True,
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    else:
        if _systemctl("is-active", "ulov-scrape.service") in ("active", "activating"):
            return {"ok": False, "msg": "Sakupljanje već radi"}
        subprocess.Popen(["systemctl", "start", "--no-block", "ulov-scrape.service"], start_new_session=True)
    return {"ok": True}


def _admin_row(p: Product, st: Store) -> dict:
    return {"id": p.id, "t": p.title, "b": p.brand, "s": st.slug, "sn": st.name, "i": p.image, "p": round(p.price),
            "o": round(p.old_price) if p.old_price else None, "d": p.discount, "c": p.category, "g": p.gender,
            "h": p.honest, "hl": p.honest_lock, "hid": p.hidden, "lock": p.cat_lock, "sale": p.on_sale, "hit": p.hit,
            "url": p.url}


@app.get("/api/admin/messages")
def admin_messages(x_admin: str = Header("")):
    _admin(x_admin)
    from .models import Message

    with session() as s:
        rows = s.scalars(select(Message).order_by(Message.at.desc()).limit(200)).all()
        return [{"id": m.id, "at": m.at.isoformat() + "Z", "name": m.name, "contact": m.contact, "text": m.text,
                 "read": m.read, "v": m.visitor} for m in rows]


@app.post("/api/admin/messages/{mid}")
def admin_message(mid: int, body: dict = Body(...), x_admin: str = Header("")):
    _admin(x_admin)
    from .models import Message

    with session() as s:
        m = s.get(Message, mid)
        if not m:
            raise HTTPException(404)
        if body.get("delete"):
            s.delete(m)
        else:
            m.read = bool(body.get("read", True))
        s.commit()
    return {"ok": True}


@app.get("/api/admin/products")
def admin_products(q: str = "", cat: str = "", store: str = "", hidden: int = 0, page: int = 1, x_admin: str = Header("")):
    _admin(x_admin)
    with session() as s:
        stores = _stores(s)
        by_slug = {x.slug: x.id for x in stores.values()}
        w = [Product.active]
        if cat == "__none":
            w.append(Product.category == "")
        elif cat:
            w.append(Product.category == cat)
        if store in by_slug:
            w.append(Product.store_id == by_slug[store])
        if hidden:
            w.append(Product.hidden.is_(True))
        for word in q.strip().split()[:5]:
            w.append(or_(Product.title.ilike(f"%{word}%"), Product.brand.ilike(f"%{word}%"), Product.ext_id == word))
        total = s.scalar(select(func.count()).select_from(Product).where(*w)) or 0
        rows = s.scalars(select(Product).where(*w).order_by(Product.on_sale.desc(), Product.discount.desc(), Product.id)
                         .offset((max(1, page) - 1) * 40).limit(40)).all()
        return {"total": total, "items": [_admin_row(p, stores[p.store_id]) for p in rows],
                "cats": [{"k": k, "l": v} for k, v in CATEGORY_LABELS.items()]}


@app.post("/api/admin/product/{pid}")
def admin_product(pid: int, body: dict = Body(...), x_admin: str = Header("")):
    _admin(x_admin)
    from .trends import trends_of

    with session() as s:
        p = s.get(Product, pid)
        if not p:
            raise HTTPException(404)
        if "hidden" in body:
            p.hidden = bool(body["hidden"])
        if body.get("category") in CATEGORY_LABELS:
            p.category, p.cat_lock = body["category"], True
        if body.get("gender") in ("w", "m", "u"):
            p.gender, p.cat_lock = body["gender"], True
        if body.get("honest") in ("real", "fake", "new"):
            p.honest, p.honest_lock = body["honest"], True
        elif body.get("honest") == "auto":
            p.honest_lock = False
        tr = trends_of(p.title, p.category, p.gender)
        p.trends = (" " + " ".join(tr) + " ") if tr else ""
        st = s.get(Store, p.store_id)
        return _admin_row(p, st)


@app.get("/api/admin/rules")
def admin_rules(x_admin: str = Header("")):
    _admin(x_admin)
    with session() as s:
        return [{"id": r.id, "p": r.pattern, "c": r.category, "g": r.gender} for r in s.scalars(select(Rule).order_by(Rule.id.desc()))]


@app.post("/api/admin/rule")
def admin_rule(body: dict = Body(...), x_admin: str = Header("")):
    """Remember: titles with this text -> category (or hide). Applies to existing items at once."""
    _admin(x_admin)
    from .normalize import fold
    from .trends import trends_of

    pat = fold(str(body.get("pattern", ""))).strip()
    cat = str(body.get("category", ""))
    g = str(body.get("gender", "")) if body.get("gender") in ("w", "m", "u") else ""
    if len(pat) < 3 or (cat not in CATEGORY_LABELS and cat != "hide"):
        raise HTTPException(400, "Unesi bar 3 slova i kategoriju")
    n = 0
    with session() as s:
        s.add(Rule(pattern=pat, category=cat, gender=g))
        for p in s.scalars(select(Product).where(Product.active, Product.cat_lock.is_not(True))):
            if pat in fold(p.title):
                if cat == "hide":
                    p.hidden = True
                else:
                    p.category = cat
                    if g:
                        p.gender = g
                    tr = trends_of(p.title, p.category, p.gender)
                    p.trends = (" " + " ".join(tr) + " ") if tr else ""
                n += 1
    return {"ok": True, "applied": n}


@app.delete("/api/admin/rule/{rid}")
def admin_rule_delete(rid: int, x_admin: str = Header("")):
    _admin(x_admin)
    with session() as s:
        r = s.get(Rule, rid)
        if r:
            s.delete(r)
    return {"ok": True}


@app.get("/api/admin/settings")
def admin_settings(x_admin: str = Header("")):
    _admin(x_admin)
    with session() as s:
        k = _setting(s, "openrouter_key")
        return {"has_key": bool(k), "key_tail": k[-4:] if k else "", "model": _setting(s, "ai_model", "google/gemini-2.5-flash")}


@app.post("/api/admin/settings")
def admin_settings_save(body: dict = Body(...), x_admin: str = Header("")):
    _admin(x_admin)
    with session() as s:
        for k in ("openrouter_key", "ai_model"):
            if k in body:
                v = str(body[k]).strip()
                row = s.get(Setting, k)
                if row:
                    row.value = v
                else:
                    s.add(Setting(key=k, value=v))
        s.execute(LookCache.__table__.delete())  # new key or model: prepare looks again
    return {"ok": True}


@app.post("/api/admin/ai-test")
def admin_ai_test(x_admin: str = Header("")):
    _admin(x_admin)
    import httpx

    with session() as s:
        key, model = _setting(s, "openrouter_key"), _setting(s, "ai_model", "google/gemini-2.5-flash")
    if not key:
        return {"ok": False, "msg": "Ključ nije unet"}
    try:
        r = httpx.post("https://openrouter.ai/api/v1/chat/completions", timeout=30,
                       headers={"Authorization": f"Bearer {key}"},
                       json={"model": model, "messages": [{"role": "user", "content": "Reci samo: radi"}], "max_tokens": 5})
        if r.status_code != 200:
            return {"ok": False, "msg": f"OpenRouter: {r.status_code} {r.text[:160]}"}
        return {"ok": True, "msg": "Stilista radi: " + r.json()["choices"][0]["message"]["content"][:40]}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "msg": str(e)[:160]}
