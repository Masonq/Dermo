"""Telegram bot: subscriptions to price drops. Run: python -m app.bot"""
import time

import httpx
from sqlalchemy import select

from .alerts import fmt
from .config import BOT_TOKEN, SITE_URL
from .db import init_db, session
from .models import Alert, Product

API = f"https://api.telegram.org/bot{BOT_TOKEN}"

T = {
    "hello": {
        "sr": "Zdravo! Ovde stižu obaveštenja kad proizvod pojeftini.\nOtvorite proizvod na sajtu i pritisnite „Obavesti me kad pojeftini”.\n{site}",
        "ru": "Привет! Сюда приходят уведомления, когда товар дешевеет.\nОткройте товар на сайте и нажмите «Сообщить, когда подешевеет».\n{site}",
        "en": "Hi! Price-drop alerts arrive here.\nOpen a product on the website and tap “Notify me when cheaper”.\n{site}",
    },
    "added": {
        "sr": "Pratim: {name}\nSada od {price} RSD. Javiću kad pojeftini.\nSve praćeno: /lista",
        "ru": "Слежу: {name}\nСейчас от {price} RSD. Напишу, когда подешевеет.\nВсе подписки: /lista",
        "en": "Watching: {name}\nNow from {price} RSD. I will message you when it gets cheaper.\nAll alerts: /lista",
    },
    "list": {"sr": "Pratite:", "ru": "Вы следите:", "en": "You are watching:"},
    "empty": {"sr": "Ne pratite ništa.", "ru": "Подписок нет.", "en": "No alerts yet."},
    "stopped": {"sr": "Isključeno.", "ru": "Отключено.", "en": "Stopped."},
    "nf": {"sr": "Proizvod nije pronađen.", "ru": "Товар не найден.", "en": "Product not found."},
}


def lang_of(user: dict) -> str:
    c = (user.get("language_code") or "").lower()
    if c.startswith(("ru", "uk", "be")):
        return "ru"
    if c.startswith(("sr", "hr", "bs", "me", "sh")):
        return "sr"
    return "en" if c else "sr"


def send(chat: int, text: str):
    httpx.post(f"{API}/sendMessage", json={"chat_id": chat, "text": text, "disable_web_page_preview": True}, timeout=20)


def handle(msg: dict):
    chat = msg["chat"]["id"]
    text = (msg.get("text") or "").strip()
    lang = lang_of(msg.get("from") or {})
    if text.startswith("/start a") and text[8:].isdigit():
        pid = int(text[8:])
        with session() as s:
            p = s.get(Product, pid)
            if not p:
                return send(chat, T["nf"][lang])
            a = s.scalar(select(Alert).where(Alert.chat_id == chat, Alert.product_id == pid))
            if not a:
                a = Alert(product_id=pid, chat_id=chat)
                s.add(a)
            a.active, a.lang, a.last_price = True, lang, p.min_price
            name = f"{p.brand} {p.name} {p.size}".strip()
            price = fmt(p.min_price) if p.min_price else "—"
        return send(chat, T["added"][lang].format(name=name, price=price))
    if text.startswith(("/lista", "/list")):
        with session() as s:
            rows = s.scalars(select(Alert).where(Alert.chat_id == chat, Alert.active.is_(True))).all()
            if not rows:
                return send(chat, T["empty"][lang])
            lines = [T["list"][lang]]
            for i, a in enumerate(rows, 1):
                p = a.product
                lines.append(f"{i}. {p.brand} {p.name} {p.size} — {fmt(p.min_price) if p.min_price else '—'} RSD  /stop{a.id}")
        return send(chat, "\n".join(lines))
    if text.startswith("/stop") and text[5:].isdigit():
        with session() as s:
            a = s.get(Alert, int(text[5:]))
            if a and a.chat_id == chat:
                a.active = False
        return send(chat, T["stopped"][lang])
    if text.startswith("/start") or text.startswith("/help"):
        return send(chat, T["hello"][lang].format(site=SITE_URL))


def main():
    if not BOT_TOKEN:
        print("BOT_TOKEN is empty — bot disabled")
        while True:
            time.sleep(3600)
    init_db()
    offset = 0
    while True:
        try:
            r = httpx.get(f"{API}/getUpdates", params={"offset": offset, "timeout": 50}, timeout=60).json()
            for u in r.get("result", []):
                offset = u["update_id"] + 1
                if "message" in u:
                    try:
                        handle(u["message"])
                    except Exception as e:  # never let one message kill the bot
                        print("handle error", e)
        except Exception as e:
            print("poll error", e)
            time.sleep(5)


if __name__ == "__main__":
    main()
