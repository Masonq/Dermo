from datetime import datetime
from types import SimpleNamespace as P

from app import quality


def _p(**kw):
    d = dict(title="Majica", brand="Reserved", category="majice", price=1000, old_price=2000, discount=50, honest="new",
             on_sale=True, low_30=None, shop_low_30=None, hit=False, sale_since=None, images=["a", "b"])
    d.update(kw)
    return P(**d)


def test_real_deal_beats_filler():
    jacket = _p(title="Pufer jakna", brand="The North Face", category="jakne", price=12000, old_price=24000)
    socks = _p(title="Čarape 5 pack", category="donji_ves", price=399, old_price=799)
    assert quality.score(jacket, "zima") > quality.CURATED_MIN > quality.score(socks, "zima")


def test_fake_and_tiny_discounts_drop():
    assert quality.score(_p(honest="fake"), "zima") < 0
    assert quality.score(_p(discount=7, price=1860), "zima") < quality.CURATED_MIN


def test_out_of_season_drops():
    assert quality.score(_p(title="Kupaći bikini", category="kupaci"), "zima") < quality.score(_p(), "zima")
