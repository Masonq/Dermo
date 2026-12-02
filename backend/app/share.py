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
    out = CACHE / f"s3-{p.id}-{round(p.price)}.png"  # s2: Snizz branding
    if out.exists():
        return out
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)

    # logo: the Snizz wordmark (rendered from the same vector as the site's logo)
    mark = Image.open(Path(__file__).parent / "assets" / "wordmark.png").convert("RGBA")
    mh = 62
    mark = mark.resize((round(mark.width * mh / mark.height), mh), Image.LANCZOS)
    img.paste(mark, (72, 80), mark)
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


# ---------------------------------------------------------------- link preview (Viber, Telegram, Facebook…)
OW, OH = 1200, 630
DARK = (11, 11, 13)


def og_jpg(p, store) -> Path:
    """1200x630 card shown when a link to an item is shared: photo, price, discount, logo."""
    CACHE.mkdir(parents=True, exist_ok=True)
    out = CACHE / f"og2-{p.id}-{round(p.price)}.jpg"
    if out.exists():
        return out
    img = Image.new("RGB", (OW, OH), DARK)
    d = ImageDraw.Draw(img)
    from .api import _img

    # photo on the left
    pw, ph_h = 520, OH - 60
    ph = _photo((p.images or [p.image])[0] if p.images else _img(p.image))
    card = Image.new("RGB", (pw, ph_h), (240, 239, 235))
    if ph and store.slug in ("buzz", "sportvision"):
        card = Image.new("RGB", (pw, ph_h), (255, 255, 255))
        ph.thumbnail((pw - 50, ph_h - 50), Image.LANCZOS)
        card.paste(ph, ((pw - ph.width) // 2, (ph_h - ph.height) // 2))
    elif ph:
        card = ImageOps.fit(ph, (pw, ph_h), Image.LANCZOS, centering=(0.5, 0.35))
    mask = Image.new("L", (pw, ph_h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, pw, ph_h), radius=36, fill=255)
    img.paste(card, (30, 30), mask)
    if p.discount:
        txt = f"−{p.discount}%"
        f = _font(64, 850)
        tw = d.textlength(txt, font=f)
        d.rounded_rectangle((54, 54, 54 + tw + 44, 54 + 90), radius=26, fill=SALE)
        d.text((54 + 22, 54 + 45), txt, font=f, fill=(255, 255, 255), anchor="lm")

    # text on the right
    x = 600
    mark = Image.open(Path(__file__).parent / "assets" / "wordmark_light.png").convert("RGBA")
    mh = 50
    mark = mark.resize((round(mark.width * mh / mark.height), mh), Image.LANCZOS)
    img.paste(mark, (x, 50), mark)
    y = 170
    d.text((x, y), _fit(d, (p.brand or store.name).upper(), _font(30, 760), OW - x - 40), font=_font(30, 760), fill=(160, 160, 168))
    y += 50
    tf = _font(46, 700)
    words, lines, cur = (p.title or "").split(), [], ""
    for wd in words:
        t = (cur + " " + wd).strip()
        if d.textlength(t, font=tf) > OW - x - 50 and cur:
            lines.append(cur)
            cur = wd
        else:
            cur = t
    lines.append(cur)
    if len(lines) > 2:
        lines = lines[:2]
        lines[1] = _fit(d, lines[1] + "…", tf, OW - x - 50)
    for ln in lines:
        d.text((x, y), ln, font=tf, fill=(255, 255, 255))
        y += 58
    y += 30
    pf = _font(84, 850)
    price = f"{_money(p.price)} RSD"
    d.text((x, y), price, font=pf, fill=LIME if p.old_price else (255, 255, 255))
    if p.old_price:
        of = _font(38, 600)
        old = f"{_money(p.old_price)} RSD"
        d.text((x, y + 104), old, font=of, fill=(140, 140, 148))
        ow = d.textlength(old, font=of)
        d.line((x - 2, y + 127, x + ow + 2, y + 127), fill=(140, 140, 148), width=3)
    d.text((x, OH - 70), f"u prodavnici {store.name}", font=_font(28, 600), fill=(140, 140, 148))

    tmp = out.with_suffix(".tmp")
    img.save(tmp, "JPEG", quality=86, optimize=True)
    tmp.rename(out)
    return out
