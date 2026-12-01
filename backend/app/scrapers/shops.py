"""One collector per shop platform.

zara    — Zara Serbia JSON catalogue (+ sizes for discounted items)
lpp     — Reserved, Mohito, Sinsay, Cropp, House (product data embedded in category pages)
nbshop  — Buzz, Sport Vision (listing data attributes + sizes on product pages)
"""
import gzip
import html as htmlmod
import json
import re
from typing import Callable, Iterator

from ..normalize import fold, parse_price
from .base import Fetcher, Item, RunStats, crawl_delay

_dec = json.JSONDecoder()


# ---------------------------------------------------------------- Zara
ZARA = "https://www.zara.com/rs/sr"
_ZARA_SKIP = re.compile(
    r"giftcard|radnje|preuzmi|odrzivost|karijer|info|zara home|travel mode|editorial|editorijal|lookbook|"
    r"divider|beauty|parfem|kozmetik|campaign|video|the guides|about|pop ups|prodavnic",
    re.I,
)
_HIT = re.compile(r"best ?sell|najpopular|najprodav|najcesce|top ?sell")
_ZARA_ALL = re.compile(r"(pregledajte|prikazi|pogledaj|pogledajte|vidi) sve|view all|see all")
_ZARA_Q = {"in_stock": 2, "low_on_stock": 1, "out_of_stock": 0, "coming_soon": 0, "back_soon": 0}


def _zara_leaves(cats, path=""):
    for c in cats:
        name = c.get("name") or ""
        p = f"{path}/{name}" if path else name
        if _ZARA_SKIP.search(name):
            continue
        subs = c.get("subcategories") or []
        alls = [x for x in subs if _ZARA_ALL.search(fold(x.get("name") or ""))]
        if alls:  # "view all" covers its siblings
            subs = alls[:1]
        if subs:
            yield from _zara_leaves(subs, p)
        elif c.get("layout") == "products-category-view":
            yield c["id"], p


def zara(f: Fetcher, stats: RunStats, sizes_for: Callable[[Item], bool]) -> Iterator[Item]:
    d = f.json(f"{ZARA}/categories?ajax=true")
    if not d:
        raise RuntimeError("zara: categories unavailable")
    leaves = []
    for top in d.get("categories", []):
        g = {"ŽENE": "w", "MUŠKARCI": "m"}.get((top.get("name") or "").upper())
        if g:
            leaves += [(cid, p, g) for cid, p in _zara_leaves(top.get("subcategories") or [], top["name"])]
    is_hit = lambda path: bool(_HIT.search(fold(path)))  # noqa: E731
    leaves.sort(key=lambda x: 0 if is_hit(x[1]) else 1)  # bestsellers first: their items get the Hit label
    seen: set[str] = set()
    for cid, path, gender in leaves:
        hit = is_hit(path)
        data = f.json(f"{ZARA}/category/{cid}/products?ajax=true")
        stats.pages += 1
        if not data:
            continue
        for grp in data.get("productGroups", []):
            for el in grp.get("elements", []):
                for p in el.get("commercialComponents", []) or []:
                    it = _zara_item(p, path, gender)
                    if not it or it.ext_id in seen:
                        continue
                    seen.add(it.ext_id)
                    it.hit = hit
                    if sizes_for(it):
                        it.sizes = _zara_sizes(f, it)
                    yield it


def _zara_urls(c, width: int) -> list[str]:
    return [x["url"].replace("{width}", str(width)) for x in (c.get("xmedia") or [])
            if x.get("url") and x.get("type") == "image"]


def _zara_img(c) -> tuple[str, str]:
    urls = _zara_urls(c, 750)
    return (urls[0] if urls else "", urls[1] if len(urls) > 1 else "")


def _zara_item(p, path, gender) -> Item | None:
    if p.get("type") != "Product" or not p.get("price"):
        return None
    colors = (p.get("detail") or {}).get("colors") or []
    c = colors[0] if colors else {}
    seo = p.get("seo") or {}
    if not seo.get("keyword"):
        return None
    price = (c.get("price") or p["price"]) / 100
    old = (c.get("oldPrice") or p.get("oldPrice") or 0) / 100 or None
    img, img2 = _zara_img(c)
    if not img:
        img, img2 = _zara_img(p)
    sec = (p.get("sectionName") or "").upper()
    g = {"WOMAN": "w", "MAN": "m"}.get(sec, gender)
    return Item(
        ext_id=str(p["id"]),
        url=f"{ZARA}/{seo['keyword']}-p{seo.get('seoProductId')}.html?v1={p['id']}",
        title=(p.get("name") or "").strip().capitalize(),
        price=price,
        old_price=old if old and old > price else None,
        brand="Zara",
        gender=g,
        path=f"{path} {p.get('familyName', '')} {p.get('subfamilyName', '')}",
        color=c.get("name") or "",
        image=img,
        image2=img2,
        images=_zara_urls(c, 1500) or _zara_urls(p, 1500) or None,
    )


def _zara_sizes(f: Fetcher, it: Item) -> list | None:
    d = f.json(it.url.replace(".html?v1=", ".html?ajax=true&v1="))
    if not d:
        return None
    colors = ((d.get("product") or {}).get("detail") or {}).get("colors") or []
    if not colors:
        return None
    out = []
    for s in colors[0].get("sizes") or []:
        out.append((s.get("name") or "", _ZARA_Q.get(s.get("availability"), 0)))
    imgs = _zara_urls(colors[0], 1500)
    if imgs:
        it.images = imgs
    return out


# ---------------------------------------------------------------- LPP (Reserved, Mohito, Sinsay, Cropp, House)
LPP_ROOTS = {
    "zene": "w", "ona": "w", "muskarci": "m", "muskarac": "m", "on": "m",
}
_LPP_SKIP = re.compile(
    r"novo|new|ideje|poklon|gift|uskoro|coming|product-care|trend|inspired|co-creation|"
    r"campaign|kolekcij|collection|licenc|stationery|hobby|premium-quality|the-icon|"
    r"modern-classics|for-mom|prom|party|samo-onlajn|editorial|homewear|zimski-autfiti",
)


def _lpp_categories(f: Fetcher, domain: str, women_only: bool) -> list[tuple[str, str]]:
    raw = f.get(f"https://static.{domain}/sitemaps/sitemap_rs_sr_categories_1.xml.gz")
    if not raw:
        return []
    paths = []
    for loc in re.findall(r"<loc>([^<]+)</loc>", raw):
        m = re.match(rf"https://www\.{re.escape(domain)}/rs/sr/(.+?)/?$", loc.strip())
        if not m:
            continue
        parts = m.group(1).split("/")
        if len(parts) != 2:
            continue
        root, slug = parts
        g = LPP_ROOTS.get(root)
        if not g and root in ("sale", "posebna-ponuda", "price-drops"):
            g = "w" if re.search(r"zen|her|nju", slug) else "m" if re.search(r"mus|him|njeg", slug) else ""
        if not g and women_only and root in ("odeca", "modni-dodaci", "sale"):
            g = "w"
        if not g or _LPP_SKIP.search(slug):
            continue
        paths.append((m.group(1), g))
    # sale sections first: they are what people come for
    # bestsellers first (Hit label), then sale sections: they are what people come for
    paths = sorted(set(paths), key=lambda x: (0 if _HIT.search(x[0]) else 1 if re.match(r"(sale|posebna|price-drops)", x[0]) else 2, x[0]))
    return paths


def _lpp_products(page: str) -> tuple[list, int]:
    i = page.find("products: [")
    if i < 0:
        return [], 0
    try:
        arr, _ = _dec.raw_decode(page[i + len("products: "):])
    except ValueError:
        return [], 0
    m = re.search(r"maxPage:\s*(\d+)", page)
    return arr, int(m.group(1)) if m else 1


def lpp(f: Fetcher, stats: RunStats, domain: str, brand: str, women_only: bool = False) -> Iterator[Item]:
    f.delay = crawl_delay(f, f"https://www.{domain}", 10.0)
    cats = _lpp_categories(f, domain, women_only)
    if not cats:
        raise RuntimeError(f"{brand}: category list unavailable")
    seen: set[str] = set()
    for path, gender in cats:
        url = f"https://www.{domain}/rs/sr/{path}"
        page = f.get(url)
        stats.pages += 1
        if not page:
            continue
        arr, maxp = _lpp_products(page)
        if maxp > 1:  # page N already contains pages 1..N
            more = f.get(f"{url}?page={min(maxp, 15)}")
            stats.pages += 1
            if more:
                arr2, _ = _lpp_products(more)
                arr = arr2 or arr
        hit = bool(_HIT.search(path))
        for p in arr:
            it = _lpp_item(p, path, gender, brand)
            if it and it.ext_id not in seen:
                seen.add(it.ext_id)
                it.hit = hit
                yield it


def _lpp_item(p, path, gender, brand) -> Item | None:
    try:
        price = float(p.get("minQtyFinalPrice") or parse_price(p.get("final_price")) or 0)
        reg = float(p.get("minQtyRegularPrice") or parse_price(p.get("price")) or 0)
    except (TypeError, ValueError):
        return None
    if not price or not p.get("url"):
        return None
    sizes = []
    for s in p.get("sizes") or []:
        q = 0
        if s.get("stock"):
            q = 1 if (s.get("stockQuantity") or 0) <= 2 else 2
        sizes.append((str(s.get("sizeName") or s.get("key") or ""), q))
    photos = [x for x in (p.get("img") or []) if isinstance(x, str)]
    first = p.get("firstPhoto") or {}
    img = (first.get("url") if isinstance(first, dict) else "") or (photos[0] if photos else "")
    img2 = photos[1] if len(photos) > 1 else ""
    if not img:
        co = (p.get("colorOptions") or [{}])[0]
        img, img2 = co.get("previewPhoto") or "", co.get("backPhoto") or ""
    color = ""
    co = (p.get("colorOptions") or [{}])[0]
    if isinstance(co.get("color"), dict):
        color = co["color"].get("label") or co["color"].get("name") or ""
    gallery = []
    for g in (p.get("gallery") or p.get("photos") or []):
        sz = g.get("sizes") if isinstance(g, dict) else None
        if isinstance(sz, dict) and g.get("type", "photo") == "photo":
            u = sz.get("medium") or sz.get("original")
            if u and u not in gallery:
                gallery.append(u)
    hist = p.get("historyPrice") or 0
    return Item(
        ext_id=str(p.get("sku") or p.get("id")),
        url=p["url"],
        title=(p.get("name") or "").strip(),
        price=price,
        old_price=reg if reg > price else None,
        brand=brand,
        gender=gender,
        path=path,
        color=color,
        image=img,
        image2=img2,
        sizes=sizes or None,
        images=gallery or None,
        shop_low_30=float(hist) if hist else None,
    )


# ---------------------------------------------------------------- NBShop (Buzz, Sport Vision)
_ATTR = re.compile(r'data-([a-zA-Z-]+)="([^"]*)"')


def nbshop(f: Fetcher, stats: RunStats, base: str, brand_name: str, sizes_for: Callable[[Item], bool],
           max_pages: int = 80) -> Iterator[Item]:
    f.delay = crawl_delay(f, base, 2.0)
    hits: set[str] = set()
    for page_no in range(1, 6):  # the shop's own "most popular" list
        page = f.get(f"{base}/proizvodi/najpopularnije" + (f"/page-{page_no}" if page_no > 1 else ""))
        stats.pages += 1
        if not page:
            break
        ids = re.findall(r'data-productid="(\d+)"', page)
        if not ids:
            break
        hits.update(ids)
        if f'/page-{page_no + 1}"' not in page:
            break
    seen: set[str] = set()
    for root, gender in (("za-zene", "w"), ("za-muskarce", "m")):
        for page_no in range(1, max_pages + 1):
            url = f"{base}/proizvodi/{root}" + (f"/page-{page_no}" if page_no > 1 else "")
            page = f.get(url)
            stats.pages += 1
            if not page:
                break
            blocks = page.split("data-productposition=")[1:]
            if not blocks:
                break
            new = 0
            for b in blocks:
                it = _nb_item(b, gender, base)
                if not it or it.ext_id in seen:
                    continue
                seen.add(it.ext_id)
                it.hit = it.ext_id in hits
                new += 1
                if sizes_for(it):
                    it.sizes, imgs = _nb_page(f, it.url, base)
                    if imgs:
                        it.images = imgs
                yield it
            if not new or f'/page-{page_no + 1}"' not in page:
                break


def _nb_item(block: str, gender: str, base: str) -> Item | None:
    head = block[: block.find("<div")]
    a = {k.lower(): htmlmod.unescape(v) for k, v in _ATTR.findall(head)}
    pid = a.get("productid")
    price = parse_price(a.get("productprice"))
    if not pid or not price:
        return None
    prev = parse_price(a.get("productprevprice"))
    m = re.search(r'<a href="([^"]+)"', block)
    if not m:
        return None
    imgs = re.findall(r"""(?:data-original-img|src)=["']([^"']*slike[-_]proizvoda[^"']*)["']""", block[:8000])
    imgs = list(dict.fromkeys(nb_big(i) for i in imgs))
    to_abs = lambda u: u if u.startswith("http") else base + u  # noqa: E731
    title = (a.get("productname") or "").strip()
    brand = (a.get("productbrand") or "").strip().title()
    t = re.sub(r"^" + re.escape(brand) + r"\s+", "", title, flags=re.I) if brand else title
    return Item(
        ext_id=pid,
        url=m.group(1),
        title=t,
        price=price,
        old_price=prev if prev and prev > price else None,
        brand=brand,
        gender=gender,
        path=a.get("productcatbread") or a.get("productcat") or "",
        image=to_abs(imgs[0]) if imgs else "",
        image2=to_abs(imgs[1]) if len(imgs) > 1 else "",
    )


def nb_big(u: str) -> str:
    """NBShop thumbnails: 350 px in listings, 800 px exist for every photo."""
    return u.replace("/thumbs_350/", "/thumbs_800/").replace("_350_350px", "_800_800px")


def _nb_page(f: Fetcher, url: str, base: str) -> tuple[list | None, list]:
    page = f.get(url)
    if not page:
        return None, []
    best: dict[str, tuple[int, str]] = {}  # photo -> (size, url): the largest copy of every photo
    order: list[str] = []
    for u, size in re.findall(r'(/files/thumbs/files/images/slike[-_]proizvoda/[^"\'\s]+/thumbs_(900|800)/[^"\'\s]+?\.(?:jpe?g|png)(?:\.webp)?)', page):
        key = re.sub(r"_(900|800)_\1px", "", u.rsplit("/", 1)[1])
        folder = u.split("/thumbs_")[0]
        k = folder + "/" + key
        if k not in best:
            order.append(k)
        if k not in best or int(size) > best[k][0]:
            best[k] = (int(size), base + u)
    imgs = [best[k][1] for k in order]
    if imgs:  # the page also shows other colours: keep this product's folder only
        folder = order[0].rsplit("/", 1)[0]
        imgs = [best[k][1] for k in order if k.startswith(folder + "/")]
    return _nb_sizes(page), imgs[:10]


def _nb_sizes(page: str) -> list | None:
    out = []
    seen = set()
    for m in re.finditer(r'<li\b((?:[^>"]|"[^"]*")*data-productsize-(?:[^>"]|"[^"]*")*)>(.*?)</li>', page, re.S):
        attrs, inner = m.group(1), m.group(2)
        eu = re.search(r'class="eur-size">\s*([^<]+?)\s*<', inner)
        label = eu.group(1) if eu else re.sub(r"<[^>]+>|\s+", " ", inner).strip()
        if not label or len(label) > 12 or label in seen:
            continue
        seen.add(label)
        cls = re.search(r'class="([^"]*)"', attrs)
        q = 2
        if cls and "disabled" in cls.group(1):
            q = 0
        elif re.search(r'indicator-color="(red|orange|yellow)"', attrs):
            q = 1
        out.append((label, q))
    return out or None
