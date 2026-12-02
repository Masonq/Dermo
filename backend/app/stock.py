"""Which physical shop of the chain has the item in your size — asked live from the shop's own
"check availability in stores" feature (the same data their site shows).

Sport Vision, Buzz  (NBShop):  POST /pronadjiusv | /pronadjiubuzz
Reserved, Cropp, Mohito, Sinsay, House (LPP):  POST /ajx/stores/check/
Zara: not supported yet (no public store-stock endpoint for Serbia).
"""
import html as _html
import json
import re
import time

import httpx

from .config import USER_AGENT

NB_URL = {"sportvision": "https://www.sportvision.rs/pronadjiusv", "buzz": "https://www.buzzsneakers.rs/pronadjiubuzz"}
LPP = {"reserved", "cropp", "mohito", "sinsay", "house"}
SUPPORTED = set(NB_URL) | LPP

_CACHE: dict = {}  # key -> (time, value)
TTL = 20 * 60
_PAGE: dict = {}  # product url -> parsed product page bits (stable)


def _client() -> httpx.Client:
    return httpx.Client(headers={"User-Agent": USER_AGENT, "Accept-Language": "sr-RS,sr;q=0.9"},
                        timeout=15, follow_redirects=True)


def _cached(key, fn):
    hit = _CACHE.get(key)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    val = fn()
    if val is not None:
        _CACHE[key] = (time.time(), val)
        if len(_CACHE) > 3000:
            for k in sorted(_CACHE, key=lambda k: _CACHE[k][0])[:1000]:
                _CACHE.pop(k, None)
    return val


def _txt(s: str) -> str:
    return re.sub(r"\s+", " ", _html.unescape(re.sub(r"<[^>]+>", " ", s))).strip()


def norm_size(s: str) -> str:
    s = (s or "").strip().upper().replace(",", ".")
    return re.sub(r"\.0$", "", s)


# ------------------------------------------------------------------ NBShop (Sport Vision, Buzz)
def _nb_sizes(c: httpx.Client, slug: str, url: str) -> dict | None:
    """{size label: (product id, code, combination id)} for one product."""
    p = _PAGE.get(url)
    if p is None:
        r = c.get(url)
        if r.status_code != 200:
            return None
        pid = re.search(r'id="product_id" value="(\d+)"', r.text)
        code = re.search(r"pronadji\w*', '([^']+)'", r.text)
        if not (pid and code):
            return None
        p = _PAGE[url] = {"pid": pid.group(1), "code": code.group(1)}
    r = c.post(NB_URL[slug], data={"task": "searchproductsapcar", "returnType": "json", "tabview": "yes",
                                    "search": p["code"], "ajax": "yes"})
    info = (r.json() or {}).get("info") or ""
    out = {}
    for m in re.finditer(r'<li id="size_s_([^"]+)"[^>]*?checkSizeAvailabilityInSapCar\([^,]+,\s*(\d+),\s*\'([^\']+)\',\s*(\d+)', info, re.S):
        out[norm_size(m.group(1))] = (m.group(2), m.group(3), m.group(4))
    return out


def _nb_stores(c: httpx.Client, slug: str, pid: str, code: str, comb: str) -> list[dict]:
    r = c.post(NB_URL[slug], data={"task": "checksizeavailabilityinsapcar", "returnType": "json", "tabview": "yes",
                                    "productId": pid, "productCode": code, "id": comb, "ajax": "yes"})
    info = (r.json() or {}).get("info") or ""
    stores = []
    for block in re.split(r'(?=<div class="panel panel-top store-content)', info)[1:]:
        head = re.search(r'class="panel-toggle[^"]*"[^>]*>(.*?)</a>', block, re.S)
        if not head:
            continue
        parts = [x.strip() for x in _txt(head.group(1)).split(" - ")]
        name, city, addr = (parts + ["", "", ""])[:3] if len(parts) >= 3 else (parts[0], "", " - ".join(parts[1:]))
        lat = re.search(r'data-lat="([\d.]+)"', block)
        lng = re.search(r'data-lng="([\d.]+)"', block)
        hours = re.search(r"Radno vreme\s*(.*?)</div>", block, re.S)
        stores.append({
            "name": name, "city": city, "addr": addr,
            "lat": float(lat.group(1)) if lat else None, "lng": float(lng.group(1)) if lng else None,
            "hours": " · ".join(x for x in (_txt(p) for p in re.findall(r"<p>(.*?)</p>", hours.group(1), re.S)) if x) if hours else "",
            "few": False,
        })
    return stores


def _nb(slug: str, url: str, size: str) -> dict:
    with _client() as c:
        sizes = _nb_sizes(c, slug, url)
        if sizes is None:
            return {"ok": False}
        res = {"ok": True, "sizes": list(sizes), "size": "", "stores": []}
        key = norm_size(size)
        if not sizes:
            return res  # only sold online
        if key not in sizes:
            return res
        pid, code, comb = sizes[key]
        res["size"] = key
        res["stores"] = _nb_stores(c, slug, pid, code, comb)
        return res


# ------------------------------------------------------------------ LPP (Reserved, Cropp, Mohito, Sinsay, House)
def _json_array(s: str, i: int) -> list | None:
    depth = 0
    for j in range(i, min(len(s), i + 20000)):
        if s[j] == "[":
            depth += 1
        elif s[j] == "]":
            depth -= 1
            if depth == 0:
                try:
                    return json.loads(s[i:j + 1])
                except ValueError:
                    return None
    return None


def _lpp_sizes(c: httpx.Client, url: str, sku: str) -> dict | None:
    p = _PAGE.get(url)
    if p is None:
        r = c.get(url)
        if r.status_code != 200:
            return None
        t = r.text
        item = re.search(r'"item":(\d+),"name":"[^"]*","sku":"' + re.escape(sku) + '"', t) or re.search(r'-product-(\d+)-', t)
        if not item:
            return None
        sizes = {}
        for m in re.finditer(r'"sizes":\[\{"inTransitStock"', t):
            arr = _json_array(t, m.start() + len('"sizes":'))
            if arr and all(str(x.get("sku", "")).startswith(sku + "-") for x in arr):
                sizes = {norm_size(x.get("sizeName")): x.get("sizeId") for x in arr if x.get("sizeId")}
                break
        base = re.match(r"(https://[^/]+/[a-z]{2}/[a-z]{2}/)", url)
        p = _PAGE[url] = {"pid": item.group(1), "sizes": sizes, "base": base.group(1) if base else ""}
    return p


def _lpp(url: str, sku: str, size: str) -> dict:
    with _client() as c:
        p = _lpp_sizes(c, url, sku)
        if not p or not p["base"]:
            return {"ok": False}
        res = {"ok": True, "sizes": list(p["sizes"]), "size": "", "stores": []}
        key = norm_size(size)
        if key not in p["sizes"]:
            return res
        res["size"] = key
        r = c.post(p["base"] + "ajx/stores/check/", headers={"X-Requested-With": "XMLHttpRequest"},
                   files={"product[product_id]": (None, p["pid"]), "product[super_attribute][327]": (None, str(p["sizes"][key])),
                          "location": (None, "Beograd")})
        data = r.json() if r.status_code == 200 else {}
        for s in ((data.get("content") or {}).get("availability") or []):
            city = re.sub(r"^\d{5}\s*", "", s.get("city") or "").split("-")[0].strip()
            res["stores"].append({
                "name": (s.get("name") or "").title(), "city": city, "addr": s.get("street") or "",
                "lat": s.get("lat"), "lng": s.get("lng"), "hours": "",
                "phone": re.sub(r"^\D+", "", s.get("phone") or ""), "few": (s.get("avv") or 0) <= 1,
            })
        return res


def check(slug: str, url: str, ext_id: str, size: str) -> dict:
    if slug not in SUPPORTED:
        return {"ok": False, "unsupported": True}

    def go():
        try:
            return _nb(slug, url, size) if slug in NB_URL else _lpp(url, ext_id, size)
        except (httpx.HTTPError, ValueError):
            return None

    return _cached((slug, url, norm_size(size)), go) or {"ok": False}
