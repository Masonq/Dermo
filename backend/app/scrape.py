"""python -m app.scrape full [slug ...] | match | alerts"""
import json
import sys
import threading
import time
import traceback
from datetime import date, datetime

from sqlalchemy import select

from .config import REPORTS
from .db import init_db, session
from .matcher import rebuild
from .models import Offer, PricePoint, Store
from .normalize import make_key, parse_size, promo_info
from .scrapers.sites import SITES, OPTIONAL, BY_SLUG


def ensure_stores():
    with session() as s:
        for site in SITES + OPTIONAL:
            st = s.scalar(select(Store).where(Store.slug == site.slug))
            if not st:
                st = Store(slug=site.slug, name=site.name, url=site.url,
                           delivery_fee=site.delivery_fee, free_from=site.free_from)
                s.add(st)
            else:
                st.name, st.url = site.name, site.url
                # fill delivery terms from the shop's published rules unless the admin already set them
                if st.delivery_fee is None:
                    st.delivery_fee = site.delivery_fee
                if st.free_from is None:
                    st.free_from = site.free_from


def save_items(slug: str, items, report: dict):
    today = date.today()
    n = 0
    batch = []

    def flush():
        nonlocal batch
        if not batch:
            return
        with session() as s:
            st = s.scalar(select(Store).where(Store.slug == slug))
            for it in batch:
                o = s.scalar(select(Offer).where(Offer.url == it.url))
                size, _ = parse_size(it.title)
                promo, units = promo_info(it.title)
                if not o:
                    o = Offer(store_id=st.id, url=it.url, title=it.title)
                    s.add(o)
                o.title = it.title[:300]
                o.brand = it.brand[:60]
                o.ref = (it.ref or o.ref or None) and (it.ref or o.ref)[:40]
                o.ean = it.ean or o.ean
                o.size = size
                o.key = make_key(it.title, it.brand, size)[:300]
                o.image = (it.image or o.image or "")[:500]
                o.price = it.price
                o.old_price = it.old_price
                o.promo, o.units = promo, units
                o.in_stock = it.in_stock
                o.last_seen = datetime.utcnow()
                s.flush()
                pp = s.scalar(select(PricePoint).where(PricePoint.offer_id == o.id, PricePoint.day == today))
                if pp:
                    pp.price = min(pp.price, it.price)
                else:
                    s.add(PricePoint(offer_id=o.id, day=today, price=it.price))
        batch = []

    for it in items:
        if not it.price or it.price < 50:
            continue  # free samples and gifts
        batch.append(it)
        n += 1
        if len(batch) >= 25:
            flush()
    flush()
    report[slug] = {**report.get(slug, {}), "items": n}
    return n


_match_lock = threading.Lock()


def run_site(slug: str, report: dict):
    site = BY_SLUG[slug]
    t = time.time()
    try:
        n = save_items(slug, site.collect(), report)
        ok = n
        report[slug].update({"ok": True, "sec": round(time.time() - t), "errors": getattr(site, "errors", 0)})
    except Exception as e:  # one broken shop must not stop the others
        ok = 0
        report[slug] = {"ok": False, "error": repr(e)[:300], "trace": traceback.format_exc()[-800:]}
    with session() as s:
        st = s.scalar(select(Store).where(Store.slug == slug))
        st.last_run = datetime.utcnow()
        if ok:
            st.last_ok = ok
    # each finished shop shows up on the site right away, without waiting for the slowest one
    if ok:
        with _match_lock:
            try:
                with session() as s:
                    rebuild(s)
            except Exception as e:
                report[slug]["match_error"] = repr(e)[:200]


def full(slugs: list[str] | None = None):
    init_db()
    ensure_stores()
    slugs = slugs or [s.slug for s in SITES + OPTIONAL]
    report: dict = {"started": datetime.utcnow().isoformat()}
    REPORTS.mkdir(exist_ok=True)
    # written at start so the admin can show "collection in progress"
    (REPORTS / "scrape-full.json").write_text(json.dumps(report))
    threads = [threading.Thread(target=run_site, args=(sl, report)) for sl in slugs]
    for th in threads:
        th.start()
    for th in threads:
        th.join()
    with session() as s:
        report["match"] = rebuild(s)
    try:
        from .branches import load as load_branches
        report["branches"] = load_branches()
    except Exception as e:  # map data is optional
        report["branches"] = repr(e)[:200]
    try:
        from .logos import run as fetch_logos
        report["logos"] = fetch_logos()
    except Exception as e:  # logos are cosmetic, never fail the crawl
        report["logos"] = repr(e)[:200]
    report["finished"] = datetime.utcnow().isoformat()
    REPORTS.mkdir(exist_ok=True)
    (REPORTS / "scrape-full.json").write_text(json.dumps(report, ensure_ascii=False, indent=1))
    print(json.dumps({k: v for k, v in report.items()}, ensure_ascii=False)[:3000])


def match_only():
    init_db()
    with session() as s:
        print(rebuild(s))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "full"
    if cmd == "full":
        full(sys.argv[2:] or None)
    elif cmd == "branches":
        from .branches import load as load_branches
        print(load_branches(force=True))
    elif cmd == "logos":
        from .logos import run as fetch_logos
        print(fetch_logos())
    elif cmd == "match":
        match_only()
