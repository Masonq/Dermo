"""Shops we read. Big chains that block automated visitors (Benu, Dr.Max,
Lilly, Srbotrade) are not scraped — they are invited to send a product feed."""
import re

from .base import Site, brand_in_url, opencart_old, opencart_stock, first_del_after, merchantpro_old


def _jankovic_ok(u: str) -> bool:
    return brand_in_url(u)


def _markfarm_ok(u: str) -> bool:
    return "/product/" in u and brand_in_url(u)


def _alba_ok(u: str) -> bool:
    return brand_in_url(u)


SITES: list[Site] = [
    Site("jankovic", "Apoteka Janković", "https://www.apotekajankovic.rs", "html",
         sitemaps=["https://www.apotekajankovic.rs/sitemap.xml"], url_ok=_jankovic_ok,
         old_price=opencart_old, stock=opencart_stock, delay=1.5),
    Site("onlinea", "Apoteka Onlinea", "https://www.apoteka-online.rs", "woo", delay=1.0),
    Site("alba", "Apoteka Alba", "https://shop.apotekaalba.rs", "woo", delay=1.0),
    Site("adonis", "Adonis apoteka", "https://www.adonisapoteka.rs", "html",
         sitemaps=["https://www.adonisapoteka.rs/sitemap.xml"],
         old_price=opencart_old, stock=opencart_stock, delay=1.5),
    Site("esensa", "Esensa apoteka", "https://www.esensaapoteka.rs", "html",
         sitemaps=["https://www.esensaapoteka.rs/sitemap-index.xml"],
         old_price=opencart_old, stock=opencart_stock, delay=1.5),
    Site("nis", "Apoteka Niš", "https://www.apotekanis.co.rs", "html",
         sitemaps=["https://www.apotekanis.co.rs/sitemap.xml"],
         old_price=opencart_old, stock=opencart_stock, delay=1.5),
    Site("markfarm", "Markfarm", "https://www.markfarm.rs", "html",
         sitemaps=["https://www.markfarm.rs/xmls/sitemap.xml"], url_ok=_markfarm_ok,
         old_price=first_del_after("page-old-price"), delay=1.5),
    Site("zelena", "Zelena apoteka", "https://prodaja.zelena-apoteka.com", "html",
         sitemaps=["https://prodaja.zelena-apoteka.com/sitemap_products.xml"],
         old_price=merchantpro_old, delay=5.0),  # robots.txt: Crawl-delay 5
]

# not reachable from every network — tried, skipped quietly if closed
OPTIONAL: list[Site] = [
    Site("nobel", "Nobel apoteka", "https://nobelapoteka.rs", "html",
         sitemaps=["https://nobelapoteka.rs/sitemap.xml", "https://nobelapoteka.rs/pub/sitemap.xml"], delay=2.0),
    Site("krsenkovic", "Apoteka Kršenković", "https://www.krsenkovic.rs", "html",
         sitemaps=["https://www.krsenkovic.rs/sitemap.xml"], delay=2.0),
]

BY_SLUG = {s.slug: s for s in SITES + OPTIONAL}
