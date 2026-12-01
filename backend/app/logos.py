"""Download each pharmacy's own square icon (apple-touch-icon / large favicon / header logo)
and store it as a normalized 128x128 PNG in LOGOS/<slug>.png."""
import io
import re
from urllib.parse import urljoin

import httpx
from PIL import Image

from .config import LOGOS, USER_AGENT
from .scrapers.sites import SITES, OPTIONAL

SIZE = 128
# shop-platform default icons (MerchantPro etc.) are not the pharmacy's own logo
GENERIC = re.compile(r"cdnmp\.net/favicon", re.I)


def _candidates(html: str, base: str) -> list[tuple[int, str]]:
    out: list[tuple[int, str]] = []
    for tag in re.findall(r"<link\b[^>]*>", html, re.I):
        rel = re.search(r'rel=["\']([^"\']+)', tag, re.I)
        href = re.search(r'href=["\']([^"\']+)', tag, re.I)
        if not rel or not href:
            continue
        rel_v = rel.group(1).lower()
        if "icon" not in rel_v:
            continue
        m = re.search(r'sizes=["\'](\d+)x\d+', tag, re.I)
        size = int(m.group(1)) if m else (180 if "apple" in rel_v else 32)
        out.append((size + (5 if "apple" in rel_v else 0), urljoin(base, href.group(1))))
    m = re.search(r'<meta[^>]+(?:name|property)=["\']msapplication-TileImage["\'][^>]*content=["\']([^"\']+)', html, re.I)
    if m:
        out.append((144, urljoin(base, m.group(1))))
    out.append((16, urljoin(base, "/favicon.ico")))
    return sorted(out, reverse=True)


def _normalize(data: bytes) -> Image.Image | None:
    try:
        im = Image.open(io.BytesIO(data))
        im = im.convert("RGBA")
    except Exception:
        return None
    w, h = im.size
    if min(w, h) < 48:
        return None  # too small to look sharp
    # trim fully transparent borders, then fit into a square with a little padding
    bbox = im.getchannel("A").getbbox()
    if bbox == (0, 0, w, h):  # opaque image: trim a plain white/near-white background
        from PIL import ImageChops
        bg = Image.new("RGBA", im.size, im.getpixel((0, 0)))
        diff = ImageChops.difference(im, bg).convert("L").point(lambda v: 255 if v > 18 else 0)
        bbox = diff.getbbox()
        pad = 6
        if bbox:
            bbox = (max(bbox[0] - pad, 0), max(bbox[1] - pad, 0), min(bbox[2] + pad, w), min(bbox[3] + pad, h))
    if bbox:
        im = im.crop(bbox)
    w, h = im.size
    if max(w, h) / min(w, h) > 1.8:
        return None  # a wide wordmark won't read in a square tile
    side = max(w, h)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(im, ((side - w) // 2, (side - h) // 2))
    return canvas.resize((SIZE, SIZE), Image.LANCZOS)


def fetch_logo(slug: str, url: str, client: httpx.Client) -> str:
    try:
        r = client.get(url)
        html = r.text
    except httpx.HTTPError as e:
        return f"home error {e!r}"[:120]  # keep the previous logo if any
    for size, src in _candidates(html, str(r.url)):
        if GENERIC.search(src):
            continue
        try:
            img = client.get(src)
        except httpx.HTTPError:
            continue
        if img.status_code != 200 or "html" in img.headers.get("content-type", ""):
            continue
        im = _normalize(img.content)
        if im:
            LOGOS.mkdir(parents=True, exist_ok=True)
            im.save(LOGOS / f"{slug}.png", optimize=True)
            return f"ok {src}"
    (LOGOS / f"{slug}.png").unlink(missing_ok=True)
    return "no usable icon"


def run() -> dict:
    res = {}
    with httpx.Client(headers={"User-Agent": USER_AGENT}, timeout=20, follow_redirects=True) as c:
        for site in SITES + OPTIONAL:
            res[site.slug] = fetch_logo(site.slug, site.url, c)
    return res


if __name__ == "__main__":
    import json
    print(json.dumps(run(), ensure_ascii=False, indent=1))
