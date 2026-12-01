"""Polite collectors for public product pages.

Only open pages are read (no logins, no bypassing protections), robots.txt
crawl-delay is respected and every request identifies us with our own
user agent.
"""
import gzip
import html as htmlmod
import json
import re
import time
from dataclasses import dataclass, field
from typing import Callable, Iterator

import httpx

from ..config import USER_AGENT
from ..normalize import find_brand, guess_brand, parse_price, valid_ean, fold, _ALIASES


@dataclass
class Item:
    url: str
    title: str
    price: float | None
    old_price: float | None = None
    ean: str | None = None
    brand: str = ""
    in_stock: bool = True
    image: str = ""
    ref: str = ""  # shop's own product/variant id (for handing a basket over)


class Fetcher:
    def __init__(self, delay: float = 1.5):
        self.delay = delay
        self._last = 0.0
        self.client = httpx.Client(
            headers={"User-Agent": USER_AGENT, "Accept-Language": "sr,en;q=0.8"},
            timeout=30, follow_redirects=True,
        )
        self.errors = 0

    def get(self, url: str) -> str | None:
        for attempt in range(3):
            wait = self._last + self.delay - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            try:
                r = self.client.get(url)
            except httpx.HTTPError:
                time.sleep(3 * (attempt + 1))
                continue
            if r.status_code == 200:
                data = r.content
                if data[:2] == b"\x1f\x8b":
                    data = gzip.decompress(data)
                return data.decode(r.encoding or "utf-8", "replace")
            if r.status_code in (404, 410):
                return None
            if r.status_code in (403, 429, 503):
                time.sleep(10 * (attempt + 1))
                continue
            time.sleep(2)
        self.errors += 1
        return None

    def json(self, url: str):
        t = self.get(url)
        if t is None:
            return None
        try:
            return json.loads(t)
        except ValueError:
            return None


def robots_rules(f: Fetcher, base: str) -> list[str]:
    """Disallow patterns for user-agent * (wildcards supported); [] when robots.txt is absent."""
    txt = f.get(base.rstrip("/") + "/robots.txt") or ""
    rules: list[str] = []
    active = False
    for line in txt.splitlines():
        line = line.split("#", 1)[0].strip()
        if ":" not in line:
            continue
        k, v = (x.strip() for x in line.split(":", 1))
        k = k.lower()
        if k == "user-agent":
            active = v == "*" or "dermocenabot" in v.lower()
        elif k == "disallow" and active and v:
            rules.append(v)
    return rules


def robots_allows(rules: list[str], url: str) -> bool:
    path = re.sub(r"^https?://[^/]+", "", url) or "/"
    for r in rules:
        rx = "^" + re.escape(r).replace(r"\*", ".*")
        if rx.endswith(r"\$"):
            rx = rx[:-2] + "$"
        if re.match(rx, path):
            return False
    return True


def sitemap_urls(f: Fetcher, url: str, depth: int = 0) -> list[str]:
    x = f.get(url)
    if not x:
        return []
    locs = [htmlmod.unescape(u.strip()) for u in re.findall(r"<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)", x)]
    if "<sitemapindex" in x and depth < 2:
        out: list[str] = []
        for loc in locs:
            if re.search(r"image|post-|page-|categor|tag|brand|manufacturer|blog|information", loc, re.I) and "product" not in loc:
                continue
            out.extend(sitemap_urls(f, loc, depth + 1))
        return out
    return locs


_BRAND_URL = re.compile(
    "|".join(sorted({re.escape(a.replace(" ", "-")) for a, _ in _ALIASES} | {re.escape(a.replace(" ", "")) for a, _ in _ALIASES}, key=len, reverse=True))
)


def brand_in_url(u: str) -> bool:
    path = re.sub(r"^https?://[^/]+", "", u)
    slug = "-" + re.sub(r"[^a-z0-9]+", "-", fold(path)) + "-"
    return any(f"-{a.replace(' ', '-')}-" in slug for a, _ in _ALIASES)


def ld_products(page: str) -> list[dict]:
    out = []
    for m in re.finditer(r"<script[^>]*ld\+json[^>]*>(.*?)</script>", page, re.S | re.I):
        raw = m.group(1).strip()
        try:
            data = json.loads(raw)
        except ValueError:
            try:
                data = json.loads(re.sub(r"[\x00-\x1f]", " ", raw))
            except ValueError:
                continue
        _walk(data, out)
    return out


def _walk(o, acc):
    if isinstance(o, dict):
        t = o.get("@type")
        if t == "Product" or (isinstance(t, list) and "Product" in t):
            acc.append(o)
        for v in o.values():
            _walk(v, acc)
    elif isinstance(o, list):
        for v in o:
            _walk(v, acc)


def _offer(p: dict) -> dict:
    o = p.get("offers") or {}
    if isinstance(o, list):
        o = o[0] if o else {}
    if o.get("@type") == "AggregateOffer":
        o = {**o, "price": o.get("lowPrice") or o.get("price")}
    if not o.get("price") and isinstance(o.get("priceSpecification"), (list, dict)):
        ps = o["priceSpecification"]
        ps = ps if isinstance(ps, list) else [ps]
        o = {**o, "price": min((parse_price(x.get("price")) or 9e12) for x in ps)}
    return o


# medicines are not compared: categories that say so are skipped
MEDICINE = re.compile(r"\blek(?:ovi|ova)?\b|bez recepta|\botc\b|na recept", re.I)


def item_from_ld(url: str, page: str, guess: bool = False) -> Item | None:
    prods = ld_products(page)
    if not prods:
        return None
    # the richest Product block (some shops emit two)
    p = max(prods, key=lambda x: (bool(_offer(x).get("price")), len(json.dumps(x))))
    o = _offer(p)
    price = parse_price(o.get("price"))
    title = htmlmod.unescape(str(p.get("name") or "")).strip()
    if not title or not price:
        return None
    brand = p.get("brand")
    if isinstance(brand, dict):
        brand = brand.get("name")
    if MEDICINE.search(fold(htmlmod.unescape(str(p.get("category") or "")))):
        return None
    ld_brand = str(brand or "")
    brand = find_brand(title) or (guess_brand(title, ld_brand) if guess else find_brand(ld_brand, url))
    ean = None
    for k in ("gtin13", "gtin", "gtin12", "ean", "sku", "mpn"):
        ean = valid_ean(p.get(k)) or valid_ean(o.get(k))
        if ean:
            break
    avail = str(o.get("availability") or "")
    in_stock = not re.search(r"OutOfStock|Discontinued|SoldOut", avail, re.I)
    img = p.get("image") or ""
    if isinstance(img, list):
        img = img[0] if img else ""
    if isinstance(img, dict):
        img = img.get("url") or ""
    img = str(img)
    if img and not img.startswith("http"):
        base = re.match(r"https?://[^/]+", url).group(0)
        img = base + "/" + img.lstrip("/")
    return Item(url=url, title=title, price=price, ean=ean, brand=brand, in_stock=in_stock, image=img)


@dataclass
class Site:
    slug: str
    name: str
    url: str
    kind: str  # "woo" (public WooCommerce Store API), "shopify" (public products.json) or "html" (sitemap + product pages)
    sitemaps: list[str] = field(default_factory=list)
    url_ok: Callable[[str], bool] = lambda u: True  # which sitemap URLs are product pages
    old_price: Callable[[str], float | None] = lambda page: None
    stock: Callable[[str], bool | None] = lambda page: None
    delay: float = 1.5
    delivery_fee: float | None = None
    free_from: float | None = None
    pay: str = ""  # published payment options: "card", "cod" (cash on delivery), comma separated
    pickup: bool = False  # order online, pick up in a branch
    everything: bool = True  # whole catalogue (minus medicines), not only the known-brand list
    cart: str | None = None  # how a basket can be handed over: "woo" (?add-to-cart=ID) or "shopify" (/cart/ID:QTY)

    def collect(self, limit: int | None = None) -> Iterator[Item]:
        f = Fetcher(self.delay)
        if self.kind == "woo":
            yield from self._woo(f, limit)
        elif self.kind == "shopify":
            yield from self._shopify(f, limit)
        else:
            yield from self._html(f, limit)
        self.errors = f.errors

    def _woo(self, f: Fetcher, limit):
        n = 0
        for page in range(1, 400):
            data = f.json(f"{self.url}/wp-json/wc/store/v1/products?per_page=100&page={page}")
            if not data:
                break
            for x in data:
                title = htmlmod.unescape(x.get("name") or "")
                url = x.get("permalink") or ""
                brands = " ".join(htmlmod.unescape(b.get("name", "")) for b in x.get("brands", []) or [])
                cats = " ".join(htmlmod.unescape(c.get("name", "")) for c in x.get("categories", []) or [])
                if MEDICINE.search(fold(cats)):
                    continue
                brand = find_brand(title) or (guess_brand(title, brands) if self.everything else find_brand(brands, url))
                if not brand:
                    continue
                pr = x.get("prices") or {}
                div = 10 ** int(pr.get("currency_minor_unit") or 0)
                price = parse_price(int(pr["price"]) / div) if pr.get("price") else None
                reg = parse_price(int(pr["regular_price"]) / div) if pr.get("regular_price") else None
                if not price:
                    continue
                imgs = x.get("images") or []
                yield Item(
                    url=url, title=title, price=price,
                    old_price=reg if reg and reg > price * 1.005 else None,
                    ean=valid_ean(x.get("sku")), brand=brand, ref=str(x.get("id") or ""),
                    in_stock=bool(x.get("is_in_stock", True)),
                    image=imgs[0].get("src", "") if imgs else "",
                )
                n += 1
                if limit and n >= limit:
                    return
            if len(data) < 100:
                break

    def _shopify(self, f: Fetcher, limit):
        n = 0
        for page in range(1, 200):
            data = f.json(f"{self.url}/products.json?limit=250&page={page}")
            prods = (data or {}).get("products") or []
            if not prods:
                break
            for x in prods:
                title = htmlmod.unescape(x.get("title") or "")
                if MEDICINE.search(fold((x.get("product_type") or "") + " " + " ".join(x.get("tags") or []))):
                    continue
                vendor = x.get("vendor") or ""
                brand = find_brand(title) or (guess_brand(title, vendor) if self.everything else find_brand(vendor))
                if not brand:
                    continue
                imgs = x.get("images") or []
                variants = x.get("variants") or []
                for v in variants[:6]:
                    price = parse_price(v.get("price"))
                    if not price:
                        continue
                    cmp = parse_price(v.get("compare_at_price"))
                    vt = v.get("title") or ""
                    full = title if not vt or vt.lower() in ("default title", "default") else f"{title} {vt}"
                    yield Item(
                        url=f"{self.url}/products/{x.get('handle')}" + (f"?variant={v.get('id')}" if len(variants) > 1 else ""),
                        title=full, price=price, old_price=cmp if cmp and cmp > price * 1.005 else None,
                        ean=valid_ean(v.get("barcode")) or valid_ean(v.get("sku")), brand=brand,
                        in_stock=bool(v.get("available", True)),
                        image=imgs[0].get("src", "") if imgs else "", ref=str(v.get("id") or ""),
                    )
                    n += 1
                    if limit and n >= limit:
                        return
            if len(prods) < 250:
                break

    def _html(self, f: Fetcher, limit):
        urls: list[str] = []
        for sm in self.sitemaps:
            urls.extend(sitemap_urls(f, sm))
        rules = robots_rules(f, self.url)
        seen = set()
        todo = []
        for u in urls:
            if u in seen or not robots_allows(rules, u) or not self.url_ok(u) or not (self.everything or brand_in_url(u)):
                continue
            seen.add(u)
            todo.append(u)
        if limit:
            todo = todo[:limit]
        for u in todo:
            page = f.get(u)
            if not page:
                continue
            it = item_from_ld(u, page, guess=self.everything)
            if not it or not it.brand:
                continue
            old = self.old_price(page)
            if old and old > it.price * 1.005:
                it.old_price = old
            st = self.stock(page)
            if st is not None:
                it.in_stock = st
            yield it


# ---------- per-platform helpers ----------

def _num(s: str | None) -> float | None:
    return parse_price(re.sub(r"<[^>]+>", " ", s)) if s else None


def opencart_old(page: str) -> float | None:
    """Journal theme: <div class="product-price-new">X</div><div class="product-price-old">Y</div>"""
    m = re.search(r'class="product-price-group".{0,600}?class="product-price-old"[^>]*>(.*?)</div>', page, re.S)
    return _num(m.group(1)) if m else None


def opencart_stock(page: str) -> bool | None:
    m = re.search(r'class="product-stock ([a-z-]+)"', page)
    if not m:
        return None
    return m.group(1) in ("in-stock", "instock")


def first_del_after(marker: str, span: int = 1500) -> Callable[[str], float | None]:
    def fn(page: str) -> float | None:
        i = page.find(marker)
        if i < 0:
            return None
        m = re.search(r"<del[^>]*>(.*?)</del>", page[i: i + span], re.S)
        return _num(m.group(1)) if m else None
    return fn


def merchantpro_old(page: str) -> float | None:
    m = re.search(r'product-summary__info--price-(?:old|initial)[^"]*"[^>]*>(.*?)</span>\s*</span>', page, re.S)
    if m:
        return _num(m.group(1))
    i = page.find("product-summary__info--price-gross-row")
    if i >= 0:
        m = re.search(r"<(?:del|s)\b[^>]*>(.*?)</(?:del|s)>", page[i: i + 1500], re.S)
        if m:
            return _num(m.group(1))
    return None
