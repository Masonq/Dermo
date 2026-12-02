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
        out.append(P(id=i, title="T%d" % i, brand="B%d" % (i % 5), category=cat, color="crna", store_id=1, trends="", price=3000, q=0.8,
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


def test_one_card_per_model_and_swiped_models_gone():
    items = _items()
    for p in items[:6]:
        p.title = "Air Force 1"
        p.brand = "Nike"
    out = personal.rank(items, _t(), {}, 20, "x")
    assert sum(p.title == "Air Force 1" for p in out) == 1
    t = _t(swiped={10}, swiped_titles={("nike", "air force 1")})
    out = personal.rank(items, t, {}, 20, "x", swipe=True)
    assert not any(p.title == "Air Force 1" or p.id == 10 for p in out)
