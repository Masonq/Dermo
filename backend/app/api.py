from datetime import date, datetime, timedelta

from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.responses import PlainTextResponse, RedirectResponse
from sqlalchemy import and_, func, or_, select

from .config import ADMIN_TOKEN, SITE_URL
from .db import session
from .models import Click, PricePoint, Product, Store
from .normalize import CATEGORY_LABELS, COLOR_LABELS, LETTERS, NO_SIZE_CATS, SHOE_CATS

app = FastAPI(title="Ulov", docs_url=None, redoc_url=None)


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
        "i": p.image,
        "i2": p.image2,
        "h": p.honest,
        "c": p.category,
        "g": p.gender,
        "low": low_mine,
        "fresh": bool(p.sale_since and p.sale_since > now - timedelta(hours=48)),
        "sz": [[x["l"], x["q"]] for x in (p.sizes or []) if x.get("l")][:14],
    }


@app.get("/api/meta")
def meta():
    with session() as s:
        stores = _stores(s)
        counts = dict(s.execute(select(Product.store_id, func.count()).where(Product.active, Product.on_sale, Product.dup.is_not(True), Product.category != "")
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
           letter="", shoe="", waist="", shelf=""):
    stores = _stores(s)
    by_slug = {x.slug: x.id for x in stores.values()}
    w = [Product.active, Product.on_sale, Product.dup.is_not(True), Product.category != ""]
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
        for word in q.strip().split()[:5]:
            like = f"%{word}%"
            w.append(or_(Product.title.ilike(like), Product.brand.ilike(like)))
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
    page: int = Query(1, ge=1, le=200),
    per: int = Query(24, ge=6, le=60),
):
    with session() as s:
        w, mine, stores = _where(s, g, cat, store, brand, color, pmin, pmax, disc, honest, q, letter, shoe, waist, shelf)
        order = {
            "top": [Product.discount.desc(), Product.id.desc()],
            "cheap": [Product.price.asc()],
            "new": [Product.sale_since.desc().nullslast(), Product.discount.desc()],
            "exp": [Product.price.desc()],
        }.get(sort, [Product.discount.desc()])
        total = s.scalar(select(func.count()).select_from(Product).where(*w)) or 0
        rows = s.scalars(select(Product).where(*w).order_by(*order).offset((page - 1) * per).limit(per)).all()
        return {"total": total, "page": page, "items": [_card(p, stores[p.store_id], mine) for p in rows]}


@app.get("/api/cats")
def cats(g: str = "", store: str = "", brand: str = "", color: str = "", pmin: int = 0, pmax: int = 0,
         disc: int = 0, honest: int = 0, q: str = "", letter: str = "", shoe: str = "", waist: str = "", shelf: str = ""):
    """Category tiles: how many items each category has for this visitor and a cover photo (its best deal)."""
    with session() as s:
        w, _, _ = _where(s, g, "", store, brand, color, pmin, pmax, disc, honest, q, letter, shoe, waist, shelf)
        counts = dict(s.execute(select(Product.category, func.count()).where(*w).group_by(Product.category)).all())
        covers: dict[str, str] = {}
        if engine_is_pg():
            rows = s.execute(select(Product.category, Product.image).where(*w, Product.image != "")
                             .distinct(Product.category).order_by(Product.category, Product.discount.desc(), Product.id)).all()
            covers = {c: i for c, i in rows}
        else:
            for c in counts:
                covers[c] = s.scalar(select(Product.image).where(*w, Product.category == c, Product.image != "")
                                     .order_by(Product.discount.desc()).limit(1)) or ""
        total = sum(counts.values())
        best = s.scalar(select(Product.image).where(*w, Product.image != "").order_by(Product.discount.desc()).limit(1))
        return {
            "total": total,
            "cover": best or "",
            "cats": [{"k": k, "l": CATEGORY_LABELS[k], "n": counts[k], "i": covers.get(k, "")}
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
        # similar: same category & gender, on sale, cheapest first
        sim = s.scalars(select(Product).where(Product.active, Product.on_sale, Product.dup.is_not(True), Product.category == p.category,
                                              Product.gender == p.gender, Product.id != p.id)
                        .order_by(Product.discount.desc()).limit(12)).all()
        stores = _stores(s)
        c["similar"] = [_card(x, stores[x.store_id], []) for x in sim]
        return c


def _photos(p: Product) -> list[str]:
    out = list(p.images or [])
    if not out:
        out = [x for x in (p.image, p.image2) if x]
    return out[:12]


@app.get("/go/{pid}")
def go(pid: int):
    with session() as s:
        p = s.get(Product, pid)
        if not p:
            raise HTTPException(404)
        s.add(Click(product_id=pid))
        url = p.url
    return RedirectResponse(url, status_code=302)


@app.get("/api/admin")
def admin(x_admin: str = Header("")):
    if not ADMIN_TOKEN or x_admin != ADMIN_TOKEN:
        raise HTTPException(403)
    with session() as s:
        out = []
        for st in s.scalars(select(Store)):
            act = s.scalar(select(func.count()).select_from(Product).where(Product.store_id == st.id, Product.active))
            sale = s.scalar(select(func.count()).select_from(Product).where(Product.store_id == st.id, Product.active, Product.on_sale))
            out.append({"slug": st.slug, "name": st.name, "active": act, "sale": sale,
                        "last_run": st.last_run.isoformat() if st.last_run else None, "ok": st.last_ok,
                        "count": st.last_count, "error": st.last_error})
        day = datetime.utcnow() - timedelta(days=1)
        clicks = s.scalar(select(func.count()).select_from(Click).where(Click.at > day))
        return {"stores": out, "clicks_24h": clicks}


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
