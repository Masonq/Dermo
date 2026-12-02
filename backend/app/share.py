"""Instagram story card for an item: 1080x1920 PNG, cached per item and price."""
from io import BytesIO
from pathlib import Path

import httpx
from PIL import Image, ImageDraw, ImageFont, ImageOps

from .config import ROOT, USER_AGENT

FONT = Path(__file__).parent / "assets" / "Onest.ttf"
CACHE = ROOT / "data" / "share"
W, H = 1080, 1920
BG = (244, 243, 239)
INK = (15, 15, 16)
SALE = (255, 59, 31)
LIME = (217, 255, 63)
MUTED = (116, 115, 122)


def _font(size: int, weight: int = 700) -> ImageFont.FreeTypeFont:
    f = ImageFont.truetype(str(FONT), size)
    try:
        f.set_variation_by_axes([weight])
    except Exception:  # noqa: BLE001
        pass
    return f


def _money(v: float) -> str:
    return f"{round(v):,}".replace(",", ".")


def _fit(draw: ImageDraw.ImageDraw, text: str, font, width: int) -> str:
    if draw.textlength(text, font=font) <= width:
        return text
    while text and draw.textlength(text + "…", font=font) > width:
        text = text[:-1]
    return text.rstrip() + "…"


def _photo(url: str) -> Image.Image | None:
    if not url:
        return None
    try:
        r = httpx.get(url, headers={"User-Agent": USER_AGENT}, timeout=20, follow_redirects=True)
        r.raise_for_status()
        return Image.open(BytesIO(r.content)).convert("RGB")
    except Exception:  # noqa: BLE001
        return None


def story_png(p, store, site: str) -> Path:
    CACHE.mkdir(parents=True, exist_ok=True)
    out = CACHE / f"s2-{p.id}-{round(p.price)}.png"  # s2: Snizz branding
    if out.exists():
        return out
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # logo
    tag = Image.new("RGBA", (56, 56), (0, 0, 0, 0))
    td = ImageDraw.Draw(tag)
    td.polygon([(4, 10), (10, 4), (30, 4), (52, 26), (52, 32), (32, 52), (26, 52), (4, 30)], fill=SALE)
    td.ellipse((13, 13, 23, 23), fill=BG)
    tag = tag.rotate(8, resample=Image.BICUBIC)
    img.paste(tag, (70, 90), tag)
    d.text((140, 86), "snizz", font=_font(62, 820), fill=INK)
    d.text((W - 72, 104), "popusti u tvojoj veličini", font=_font(30, 560), fill=MUTED, anchor="ra")

    # photo card
    box = (72, 200, W - 72, 200 + 1150)
    bw, bh = box[2] - box[0], box[3] - box[1]
    from .api import _img

    ph = _photo((p.images or [p.image])[0] if p.images else _img(p.image))
    card = Image.new("RGB", (bw, bh), (236, 235, 230))
    if ph and store.slug in ("buzz", "sportvision"):  # product on white: whole photo, centred
        card = Image.new("RGB", (bw, bh), (255, 255, 255))
        ph.thumbnail((bw - 80, bh - 80), Image.LANCZOS)
        card.paste(ph, ((bw - ph.width) // 2, (bh - ph.height) // 2))
    elif ph:
        card = ImageOps.fit(ph, (bw, bh), Image.LANCZOS, centering=(0.5, 0.35))
    mask = Image.new("L", (bw, bh), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, bw, bh), radius=48, fill=255)
    img.paste(card, box[:2], mask)

    # discount badge
    if p.discount:
        txt = f"−{p.discount}%"
        f = _font(96, 850)
        tw = d.textlength(txt, font=f)
        d.rounded_rectangle((110, 238, 110 + tw + 64, 238 + 132), radius=34, fill=SALE)
        d.text((110 + 32, 238 + 66), txt, font=f, fill=(255, 255, 255), anchor="lm")
    if p.honest == "real":
        f = _font(34, 750)
        t = "✓ pravi popust"
        tw = d.textlength(t, font=f)
        d.rounded_rectangle((110, box[3] - 100, 110 + tw + 48, box[3] - 40), radius=30, fill=(255, 255, 255))
        d.text((110 + 24, box[3] - 70), t, font=f, fill=(14, 159, 91), anchor="lm")

    # text
    y = box[3] + 56
    d.text((72, y), _fit(d, (p.brand or store.name).upper(), _font(40, 760), W - 144), font=_font(40, 760), fill=INK)
    if (p.brand or "").lower() != store.name.lower():
        d.text((W - 72, y + 4), store.name, font=_font(34, 600), fill=MUTED, anchor="ra")
    y += 64
    d.text((72, y), _fit(d, p.title, _font(48, 600), W - 144), font=_font(48, 600), fill=(43, 43, 46))
    y += 92
    pf = _font(112, 850)
    price = f"{_money(p.price)} RSD"
    d.text((72, y), price, font=pf, fill=SALE if p.old_price else INK)
    if p.old_price:
        x = 72 + d.textlength(price, font=pf) + 28
        of = _font(50, 600)
        old = _money(p.old_price)
        d.text((x, y + 44), old, font=of, fill=MUTED)
        ow = d.textlength(old, font=of)
        d.line((x - 4, y + 74, x + ow + 4, y + 74), fill=MUTED, width=4)

    # footer pill
    host = site.replace("https://", "").replace("http://", "")
    ft = f"nađeno na {host}"
    ff = _font(34, 650)
    tw = d.textlength(ft, font=ff)
    d.rounded_rectangle(((W - tw) / 2 - 36, H - 150, (W + tw) / 2 + 36, H - 80), radius=35, fill=LIME)
    d.text((W / 2, H - 115), ft, font=ff, fill=INK, anchor="mm")

    tmp = out.with_suffix(".tmp")
    img.save(tmp, "PNG", optimize=True)
    tmp.rename(out)
    return out
