"""Price-drop notifications through the Telegram bot."""
import httpx
from sqlalchemy import select

from .config import BOT_TOKEN, SITE_URL
from .db import session
from .models import Alert, Product

TXT = {
    "sr": "Pojeftinilo: {name}\nSada od {price} RSD (bilo {old} RSD)\n{url}",
    "ru": "Подешевело: {name}\nТеперь от {price} RSD (было {old} RSD)\n{url}",
    "en": "Price drop: {name}\nNow from {price} RSD (was {old} RSD)\n{url}",
}


def fmt(x: float) -> str:
    return f"{x:,.0f}".replace(",", ".")


def tg_send(chat_id: int, text: str) -> bool:
    if not BOT_TOKEN:
        return False
    try:
        r = httpx.post(f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage",
                       json={"chat_id": chat_id, "text": text, "disable_web_page_preview": False}, timeout=20)
        return r.status_code == 200
    except httpx.HTTPError:
        return False


def send_alerts() -> dict:
    sent = 0
    with session() as s:
        for a in s.scalars(select(Alert).where(Alert.active.is_(True))).all():
            p: Product = a.product
            if not p or not p.min_price:
                continue
            ref = a.target or a.last_price
            if ref and p.min_price < ref - 0.5:
                text = TXT.get(a.lang, TXT["sr"]).format(
                    name=f"{p.brand} {p.name} {p.size}".strip(), price=fmt(p.min_price),
                    old=fmt(ref), url=f"{SITE_URL}/p/{p.slug}")
                if tg_send(a.chat_id, text):
                    sent += 1
                    a.last_price = p.min_price
                    if a.target:
                        a.active = False
            elif not a.target and (not a.last_price or p.min_price > a.last_price):
                a.last_price = p.min_price  # remember the new level, notify on the next drop
    return {"sent": sent}
