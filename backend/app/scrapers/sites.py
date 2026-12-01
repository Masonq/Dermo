"""Shops we read: online pharmacies and drugstores with open catalogues.
Big chains that block automated visitors (Benu, Dr.Max, Lilly, Srbotrade) are
not scraped — they are invited to send a product feed."""
import re

from .base import Site, opencart_old, opencart_stock, first_del_after, merchantpro_old


def _markfarm_ok(u: str) -> bool:
    return "/product/" in u


def _jasmin_ok(u: str) -> bool:
    # Magento: products are one level deep ("/name.html"); deeper paths are category pages
    path = re.sub(r"^https?://[^/]+", "", u)
    return path.endswith(".html") and path.count("/") == 1


SITES: list[Site] = [
    Site("jankovic", "Apoteka Janković", "https://www.apotekajankovic.rs", "html",
         sitemaps=["https://www.apotekajankovic.rs/sitemap.xml"],
         old_price=opencart_old, stock=opencart_stock, delay=1.5,
         delivery_fee=350, free_from=5000, pay="card,cod"),
    Site("onlinea", "Apoteka Onlinea", "https://www.apoteka-online.rs", "woo", delay=1.0, cart="woo",
         delivery_fee=399, free_from=6000),
    Site("alba", "Apoteka Alba", "https://shop.apotekaalba.rs", "woo", delay=1.0, cart="woo",
         free_from=3500, pay="cod"),
    Site("milica", "Apoteka Milica", "https://www.apotekamilica.rs", "woo", delay=1.0, cart="woo",
         pay="card", pickup=True),
    Site("zdravkoteka", "Zdravkoteka", "https://zdravkoteka.rs", "woo", delay=1.0, cart="woo",
         delivery_fee=450, free_from=6000, pay="card,cod", pickup=True),
    Site("apolo", "Apoteka Apolo", "https://apoteka-apolo.rs", "woo", delay=1.0, cart="woo",
         delivery_fee=399, free_from=7000, pay="card,cod"),
    Site("beograd", "Apoteka Beograd", "https://shop.apotekabeograd.co.rs", "woo", delay=1.0, cart="woo",
         free_from=3500, pickup=True),
    Site("imed", "iMed", "https://imed.rs", "shopify", delay=1.5, cart="shopify",
         delivery_fee=300, free_from=3000, pay="card,cod"),
    Site("eapoteka", "e-Apoteka", "https://www.e-apoteka.rs", "html",
         sitemaps=["https://www.e-apoteka.rs/product-sitemap.xml"], delay=1.5,
         pay="card,cod"),
    Site("flos", "Apoteka Flos", "https://www.apotekaflos.rs", "html",
         sitemaps=["https://www.apotekaflos.rs/sitemap.xml"],
         old_price=opencart_old, stock=opencart_stock, delay=1.5,
         delivery_fee=300, free_from=3000, pay="card,cod"),
    Site("webapoteka", "Webapoteka", "https://www.webapoteka.rs", "html",
         sitemaps=["https://www.webapoteka.rs/index.php?route=extension/feed/google_sitemap"],
         old_price=opencart_old, stock=opencart_stock, delay=1.5,
         delivery_fee=350, pay="card,cod"),
    Site("jasmin", "Jasmin", "https://www.jasmin.rs", "html",
         sitemaps=["https://jasmin.rs/sitemap.xml"], url_ok=_jasmin_ok, delay=1.5,
         free_from=3000, pay="card"),
    Site("adonis", "Adonis apoteka", "https://www.adonisapoteka.rs", "html",
         sitemaps=["https://www.adonisapoteka.rs/sitemap.xml"],
         old_price=opencart_old, stock=opencart_stock, delay=1.5,
         delivery_fee=350, free_from=6000, pay="card,cod"),
    Site("esensa", "Esensa apoteka", "https://www.esensaapoteka.rs", "html",
         sitemaps=["https://www.esensaapoteka.rs/sitemap-index.xml"],
         old_price=opencart_old, stock=opencart_stock, delay=1.5,
         free_from=4500, pay="card,cod"),
    Site("nis", "Apoteka Niš", "https://www.apotekanis.co.rs", "html",
         sitemaps=["https://www.apotekanis.co.rs/sitemap.xml"],
         old_price=opencart_old, stock=opencart_stock, delay=1.5,
         free_from=5000, pay="card"),
    Site("markfarm", "Markfarm", "https://www.markfarm.rs", "html",
         sitemaps=["https://www.markfarm.rs/xmls/sitemap.xml"], url_ok=_markfarm_ok,
         old_price=first_del_after("page-old-price"), delay=1.5,
         delivery_fee=300, free_from=6000, pay="card,cod", pickup=True),
    Site("zelena", "Zelena apoteka", "https://prodaja.zelena-apoteka.com", "html",
         sitemaps=["https://prodaja.zelena-apoteka.com/sitemap_products.xml"],
         old_price=merchantpro_old, delay=5.0,
         free_from=10000),  # robots.txt: Crawl-delay 5
]

# not reachable from every network — tried, skipped quietly if closed
OPTIONAL: list[Site] = [
    Site("nobel", "Nobel apoteka", "https://nobelapoteka.rs", "html",
         sitemaps=["https://nobelapoteka.rs/sitemap.xml", "https://nobelapoteka.rs/pub/sitemap.xml"], delay=2.0),
    Site("krsenkovic", "Apoteka Kršenković", "https://www.krsenkovic.rs", "html",
         sitemaps=["https://www.krsenkovic.rs/sitemap.xml"], delay=2.0),
]

BY_SLUG = {s.slug: s for s in SITES + OPTIONAL}
