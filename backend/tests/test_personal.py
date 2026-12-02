from types import SimpleNamespace as P

from app import personal


def _t(**kw):
    t = {"b": {}, "c": {}, "col": {}, "st": {}, "tr": {}, "seen": {}, "touched": set(), "bad": set(), "price": None, "pos": 0.0}
    t.update(kw)
    return t


def _items():
    out = []
    for i in range(40):
        cat = ["duksevi", "pantalone", "patike", "jakne"][i % 4]
        out.append(P(id=i, brand="B%d" % (i % 5), category=cat, color="crna", store_id=1, trends="", price=3000,
                     discount=30, hit=False, sale_since=None, honest="new"))
    return out


def test_taste_pushes_liked_category_up():
    t = _t(c={"patike": 1.0}, pos=6.0)
    out = personal.rank(_items(), t, {}, 8, "x")
    assert sum(p.category == "patike" for p in out[:4]) >= 2


def test_skipped_items_are_dropped_and_page_is_full():
    t = _t(bad={0, 1, 2})
    out = personal.rank(_items(), t, {}, 12, "x")
    assert len(out) == 12 and not {0, 1, 2} & {p.id for p in out}
