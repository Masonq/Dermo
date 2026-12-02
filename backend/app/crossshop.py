"""The same item sold by several shops (Buzz and Sport Vision share manufacturer codes).

The feed shows it once — in the shop where it is cheapest — and the product page lists
the other shops with their prices."""
import re
from collections import defaultdict

from sqlalchemy import or_, select, update

from .models import Product

CODE_RE = re.compile(r"slike[-_]proizvoda/media/[^/]+/([A-Za-z0-9][A-Za-z0-9.\-]{3,38})/")


def model_code(image: str | None) -> str:
    m = CODE_RE.search(image or "")
    return m.group(1).upper() if m else ""


def mark(s) -> int:
    # fill codes for items that don't have one yet
    rows = s.execute(select(Product.id, Product.image).where(or_(Product.model.is_(None), Product.model == ""),
                                                             Product.image.like("%proizvoda/media/%"))).all()
    for pid, img in rows:
        code = model_code(img)
        if code:
            s.execute(update(Product).where(Product.id == pid).values(model=code))
    s.commit()
    groups = defaultdict(list)
    for pid, code, price, store in s.execute(select(Product.id, Product.model, Product.price, Product.store_id)
                                             .where(Product.active, Product.on_sale, Product.model.is_not(None), Product.model != "")):
        groups[code].append((price, pid, store))
    dups, keep = set(), {}
    for items in groups.values():
        if len({st for _, _, st in items}) < 2:
            continue
        items.sort()
        first = items[0][1]
        keep[first] = len({st for _, _, st in items}) - 1
        dups.update(pid for _, pid, _ in items[1:])
    s.execute(update(Product).where(Product.xdup.is_(True)).values(xdup=False))
    s.execute(update(Product).where(Product.xn > 0).values(xn=0))
    ids = sorted(dups)
    for i in range(0, len(ids), 500):
        s.execute(update(Product).where(Product.id.in_(ids[i:i + 500])).values(xdup=True))
    for pid, n in keep.items():
        s.execute(update(Product).where(Product.id == pid).values(xn=n))
    s.commit()
    return len(dups)


_OTHERS: dict = {"at": 0.0, "data": {}}


def other_shops(model: str | None, store_id: int) -> list[str]:
    """Names of the other shops that sell this model on sale (cached 10 min)."""
    if not model:
        return []
    import time

    from .db import session
    from .models import Store

    if time.time() - _OTHERS["at"] > 600:
        data: dict = defaultdict(list)
        with session() as s:
            names = dict(s.execute(select(Store.id, Store.name)).all())
            for code, st, price in s.execute(
                select(Product.model, Product.store_id, Product.price)
                .where(Product.active, Product.on_sale, Product.model.is_not(None), Product.model != "")
                .order_by(Product.price)
            ):
                data[code].append((st, names.get(st, "")))
        _OTHERS.update(at=time.time(), data=data)
    seen, out = {store_id}, []
    for st, name in _OTHERS["data"].get(model, []):
        if st not in seen and name:
            seen.add(st)
            out.append(name)
    return out
