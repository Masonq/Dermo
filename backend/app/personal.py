"""Personal feed, the way big shops do it: no questions, only implicit signals.

Every visitor has an anonymous id (browser storage + cookie). We log what they do —
cards they scrolled past, items they opened, looked at for a while, saved, sent to the
shop — and turn that into a taste profile: brands, categories, colours, shops, trends
and the price level they actually go for. Recent actions count more than old ones.

The feed is then ranked as   quality of the deal  +  what's popular right now
                          +  how well it matches the taste  −  fatigue (seen, ignored)
with a little randomness and a few "discovery" slots so it never closes in on itself.
A brand-new visitor simply gets the best and most popular deals in their size; the
feed starts adapting from the first few taps.
"""
import math
import random
import time
from collections import defaultdict
from datetime import datetime, timedelta

from sqlalchemy import func, select

from .models import Event, Product

# how much each action says about taste
WEIGHT = {
    "seen": -0.06,  # scrolled past without opening
    "view": 1.0,  # opened the item
    "dwell": 1.5,  # stayed on it / browsed the photos
    "like": 2.0,  # swipe right
    "fav": 3.0,
    "share": 3.0,
    "click": 4.0,  # went to the shop — the strongest signal
    "skip": -1.2,  # swipe left
    "unfav": -1.5,
    "unskip": 0.0,  # undo of a left swipe
}
POSITIVE = ("view", "dwell", "like", "fav", "share", "click")
HALF_LIFE_DAYS = 10
HISTORY_DAYS = 45


def title_key(brand: str, title: str) -> tuple:
    """one model in different colours has the same name — treat it as one thing"""
    return ((brand or "").strip().lower(), (title or "").strip().lower())


def _decay(at: datetime, now: datetime) -> float:
    return 0.5 ** (max(0.0, (now - at).total_seconds()) / 86400 / HALF_LIFE_DAYS)


def taste(s, visitor: str) -> dict:
    """Taste profile of one visitor from their own events."""
    t = {"b": defaultdict(float), "c": defaultdict(float), "col": defaultdict(float), "st": defaultdict(float),
         "tr": defaultdict(float), "seen": defaultdict(int), "touched": set(), "bad": set(), "price": None, "pos": 0.0,
         "swiped": set(), "swiped_titles": set()}
    if not visitor:
        return t
    now = datetime.utcnow()
    rows = s.execute(
        select(Event.kind, Event.at, Event.product_id, Product.brand, Product.category, Product.color,
               Product.store_id, Product.trends, Product.price, Product.title)
        .join(Product, Product.id == Event.product_id)
        .where(Event.visitor == visitor, Event.at > now - timedelta(days=HISTORY_DAYS))
        .order_by(Event.at.desc())
        .limit(4000)
    ).all()
    lp_sum = lp_w = 0.0
    decided: set = set()
    for kind, at, pid, brand, cat, color, store_id, trends, price, title in rows:
        w = WEIGHT.get(kind)
        if w is None:
            continue
        if kind in ("like", "skip", "fav"):
            t["swiped"].add(pid)
            t["swiped_titles"].add(title_key(brand, title))
        if kind == "seen":
            t["seen"][pid] += 1
        else:
            t["touched"].add(pid)
        # the latest decision on an item counts: a left swipe that was undone is not a "no"
        if kind in ("skip", "unskip", "like", "fav") and pid not in decided:
            decided.add(pid)
            if kind == "skip":
                t["bad"].add(pid)
        w *= _decay(at, now)
        t["b"][(brand or "").lower()] += w
        t["c"][cat] += w * 0.9
        if color:
            t["col"][color] += w * 0.5
        t["st"][store_id] += w * 0.35
        for tr in (trends or "").split():
            t["tr"][tr] += w * 0.6
        if w > 0 and price:
            lp_sum += math.log(price) * w
            lp_w += w
            t["pos"] += w
    if lp_w >= 2:
        t["price"] = math.exp(lp_sum / lp_w)
    # squash raw sums into a bounded affinity: a few strong signals ≈ 1, never runs away
    for k in ("b", "c", "col", "st", "tr"):
        t[k] = {x: math.tanh(v / 3) for x, v in t[k].items()}
    return t


_POP: dict = {"at": 0.0, "data": {}}


def _not_owner(s) -> list:
    """The owner's own browsing never makes something 'popular'."""
    from .api import owner_ids

    mine = owner_ids(s)
    return [Event.visitor.not_in(mine)] if mine else []


def popular_ids(s, people: int = 2) -> list[int]:
    """Products several different people engaged with this week."""
    since = datetime.utcnow() - timedelta(days=7)
    rows = s.execute(
        select(Event.product_id)
        .where(Event.at > since, Event.kind.in_(POSITIVE), Event.product_id.is_not(None), *_not_owner(s))
        .group_by(Event.product_id)
        .having(func.count(func.distinct(Event.visitor)) >= people)
    ).all()
    return [r[0] for r in rows][:3000]


def popularity(s) -> dict[int, float]:
    """0…1 per product: how many different people engaged with it this week (cached 5 min)."""
    if time.time() - _POP["at"] < 300:
        return _POP["data"]
    since = datetime.utcnow() - timedelta(days=7)
    rows = s.execute(
        select(Event.product_id, func.count(func.distinct(Event.visitor)))
        .where(Event.at > since, Event.kind.in_(POSITIVE), Event.product_id.is_not(None), *_not_owner(s))
        .group_by(Event.product_id)
    ).all()
    top = max((n for _, n in rows), default=0)
    data = {pid: math.log1p(n) / math.log1p(top) for pid, n in rows} if top else {}
    _POP.update(at=time.time(), data=data)
    return data


def score(p: Product, t: dict, pop: dict, now: datetime, rnd: random.Random) -> float:
    # the deal itself: quality score (real discount, money saved, brand, season, freshness — quality.py)
    sc = (p.q or 0) * 0.9
    sc += 0.45 * pop.get(p.id, 0)
    # the person
    sc += 1.3 * t["b"].get((p.brand or "").lower(), 0)
    sc += 1.1 * t["c"].get(p.category, 0)
    sc += 0.45 * t["col"].get(p.color, 0)
    sc += 0.35 * t["st"].get(p.store_id, 0)
    trs = [t["tr"].get(x, 0) for x in (p.trends or "").split()]
    if trs:
        sc += 0.6 * max(trs)
    if t["price"] and p.price:
        sc -= 0.45 * min(1.5, abs(math.log(p.price / t["price"])))
    # fatigue: scrolled past it again and again without opening
    n = t["seen"].get(p.id, 0)
    if n >= 2 and p.id not in t["touched"]:
        sc -= 0.35 * (n - 1)
    elif p.id in t["touched"]:
        sc -= 0.25  # already knows it — give room to new things
    # exploration noise, a bit stronger while we know little
    sc += rnd.random() * (0.45 if t["pos"] < 5 else 0.3)
    return sc


def rank(items: list[Product], t: dict, pop: dict, per: int, seed: str, swipe: bool = False) -> list[Product]:
    now = datetime.utcnow()
    rnd = random.Random(seed)
    pool = [p for p in items if p.id not in t["bad"]]
    if swipe:  # never show a card (or another colour of it) the person already decided on
        pool = [p for p in pool if p.id not in t["swiped"] and title_key(p.brand, p.title) not in t["swiped_titles"]]
    scored = sorted(pool, key=lambda p: -score(p, t, pop, now, rnd))
    # discovery: every 6th slot goes to a strong deal the person hasn't shown interest in yet
    discover = [p for p in sorted(pool, key=lambda p: -((p.q or 0) + 0.5 * pop.get(p.id, 0)))
                if t["c"].get(p.category, 0) <= 0.15 and p.id not in t["touched"]][:60]
    rnd.shuffle(discover)
    out, used, per_bc, per_c_run = [], set(), defaultdict(int), []

    titles: set = set()

    def ok(p):
        # variety: one card per model, same brand + category at most twice per page, never 4 of one category in a row
        if title_key(p.brand, p.title) in titles:
            return False
        if per_bc[(p.brand.lower(), p.category)] >= 2:
            return False
        return not (len(per_c_run) >= 3 and all(c == p.category for c in per_c_run[-3:]))

    def take(p):
        titles.add(title_key(p.brand, p.title))
        out.append(p)
        used.add(p.id)
        per_bc[(p.brand.lower(), p.category)] += 1
        per_c_run.append(p.category)

    for p in scored:
        if len(out) >= per:
            break
        if len(out) % 6 == 5 and t["pos"] >= 3:
            d = next((x for x in discover if x.id not in used and ok(x)), None)
            if d:
                take(d)
                if len(out) >= per:
                    break
        if p.id in used or not ok(p):
            continue
        take(p)
    for p in scored:  # fill up if the variety rules were too strict (still one card per model)
        if len(out) >= per:
            break
        if p.id not in used and title_key(p.brand, p.title) not in titles:
            take(p)
    return out


def rejected(s, visitor: str) -> set[int]:
    """Items the visitor swiped left (and did not undo): they never come back in the feed or looks."""
    if not visitor:
        return set()
    rows = s.execute(select(Event.product_id, Event.kind).where(
        Event.visitor == visitor, Event.kind.in_(("skip", "unskip", "like", "fav")), Event.product_id.is_not(None))
        .order_by(Event.at.desc()).limit(3000)).all()
    seen, out = set(), set()
    for pid, kind in rows:
        if pid in seen:
            continue
        seen.add(pid)
        if kind == "skip":
            out.add(pid)
    return out
