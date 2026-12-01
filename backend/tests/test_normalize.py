from app.normalize import parse_price, parse_size, promo_info, valid_ean, find_brand, make_key, clean_title
from app.matcher import strip_brand


def test_price():
    assert parse_price("2.600,40 RSD") == 2600.4
    assert parse_price("2,899.00") == 2899.0
    assert parse_price("1.785,00") == 1785.0
    assert parse_price("953") == 953.0
    assert parse_price(2600.40000000000009) == 2600.4
    assert parse_price("rsd 5,900.00") == 5900.0
    assert parse_price("0") is None


def test_size():
    assert parse_size("Effaclar Duo+M 40ml") == ("40 ml", 40.0)
    assert parse_size("Atoderm krema 500 ML")[1] == 500
    assert parse_size("Hydrabio micelarna voda 500+250ml")[1] == 750
    assert parse_size("Krema 1 l") == ("1 l", 1000.0)
    assert parse_size("Baby mast 30 grama")[0] == "30 g"


def test_promo():
    assert promo_info("Fortinn Gel Cold 100ml 1+1 gratis") == ("1+1", 2)
    assert promo_info("Effaclar Duo+M 40ml")[1] == 1
    assert promo_info("Mustela Stelatopia Promo set")[0] in ("promo", "set")


def test_ean():
    assert valid_ean("3337875863377") == "3337875863377"
    assert valid_ean("3337875863378") is None
    assert valid_ean("BRCD00042") is None


def test_brand():
    assert find_brand("LA ROCHE-POSAY Effaclar Duo") == "La Roche-Posay"
    assert find_brand("LRP Termalna voda") == "La Roche-Posay"
    assert find_brand("Avène Cicalfate") == "Avène"
    assert find_brand("Neki krem") == ""


def test_same_key_different_shops():
    a = make_key("Bioderma Atoderm krema za ruke 50ml", "Bioderma", "50 ml")
    b = make_key("BIODERMA ATODERM Krema za ruke 50ml", "Bioderma", "50 ml")
    assert a == b
    c = make_key("EUCERIN DERMOPURE serum, 40ml | Adonis apoteka", "Eucerin", "40 ml")
    d = make_key("Eucerin Dermopure serum 40ml 66862", "Eucerin", "40 ml")
    assert c == d


def test_titles():
    assert clean_title("EUCERIN DERMOPURE serum, 40ml | Adonis apoteka") == "Eucerin Dermopure serum, 40ml"
    assert strip_brand("LRP Anthelios mleko", "La Roche-Posay") == "Anthelios mleko"
