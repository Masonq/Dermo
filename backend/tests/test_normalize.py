from datetime import date, timedelta

from app.normalize import category_of, color_of, parse_price, size_tokens
from app.scrape import judge


def test_prices():
    assert parse_price("19.499,00") == 19499
    assert parse_price("6 599") == 6599
    assert parse_price("2.299") == 2299
    assert parse_price("1,299.50") == 1299.5
    assert parse_price("") is None


def test_categories():
    assert category_of("Komplet dvodelne pidžame na tufne") == "donji_ves"
    assert category_of("Patike Air Max 90 Drift") == "patike"
    assert category_of("Pamučna košulja-jakna") == "jakne"
    assert category_of("Baggy farmerke") == "farmerke"
    assert category_of("Vunena jakna") == "jakne"
    assert category_of("Odelo od vune") == "sakoi"
    assert category_of("Nešto", "Proizvodi > Obuća > Patike") == "patike"


def test_colors():
    assert color_of("mornarsko") == "teget"
    assert color_of("Smeđa") == "braon"
    assert color_of("", "Crne patike") == "crna"


def test_sizes():
    assert size_tokens("M", "majice", "w") == ["L:M"]
    assert size_tokens("S/M", "majice", "w") == ["L:S", "L:M"]
    assert size_tokens("38", "haljine", "w") == ["L:M"]
    assert size_tokens("50", "pantalone", "m") == ["L:L"]
    assert size_tokens("40 2/3", "patike", "m") == ["S:40.5"]
    assert size_tokens("EU 42", "cipele", "w") == ["S:42"]
    assert size_tokens("30/32", "farmerke", "m") == ["W:30", "L:S"]
    assert size_tokens("W28", "farmerke", "w") == ["W:28", "L:M"]
    assert size_tokens("36", "farmerke", "w") == ["L:S"]
    assert size_tokens("ONE SIZE", "aksesoari", "w") == ["ONE"]


def test_judge():
    t = date(2026, 1, 20)
    flat = [(t - timedelta(days=d), 5000.0) for d in range(40, 0, -1)]
    # was 5000 for weeks, now 3000 with old price 5000 -> real
    assert judge(3000, 5000, flat, t, None, t)[1] == "real"
    # claims old 9000 but we only ever saw 3100 -> fake
    cheap = [(t - timedelta(days=d), 3100.0) for d in range(40, 0, -1)]
    assert judge(3000, 9000, cheap, t, None, t)[1] == "fake"
    # no history: trust the shop's own 30-day lowest price
    assert judge(3000, 5000, [], t, 4999, None)[1] == "real"
    assert judge(3000, 5000, [], t, 3000, None)[1] == "fake"
    assert judge(3000, 5000, [], t, None, None)[1] == "new"
    # silent price drop seen only by us
    ref, h, low = judge(3000, None, flat, t, None, t)
    assert ref == 5000 and h == "real" and low == 5000
