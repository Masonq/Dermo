"""Pharmacy branches from OpenStreetMap (Overpass API, data © OpenStreetMap contributors, ODbL).
Loaded at most once a week; each branch is linked to one of our shops when it is the same chain."""
import json
import re
import time
from datetime import datetime

import httpx
from sqlalchemy import select

from .config import REPORTS, USER_AGENT
from .db import init_db, session
from .models import Branch
from .normalize import fold

OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter"]
QUERY = """[out:json][timeout:120];
area["ISO3166-1"="RS"][admin_level=2]->.rs;
(nwr["amenity"="pharmacy"](area.rs);
 nwr["shop"~"^(chemist|cosmetics|perfumery)$"](area.rs););
out center tags;"""

# which OSM names belong to which of our shops (folded, Cyrillic transliterated)
CHAINS = {
    "jankovic": r"\bjankovic\b",
    "adonis": r"\badonis\b",
    "esensa": r"\besensa\b",
    "zelena": r"\bzelena apoteka\b",
    "beograd": r"\b(apoteka|au|apotekarska ustanova) beograd\b",
    "nis": r"\b(apoteka|au|apotekarska ustanova) nis\b",
    "milica": r"\bapoteka milica\b|\bmilica apoteka\b",
    "flos": r"\bflos\b",
    "apolo": r"\bapolo\b",
    "markfarm": r"\bmark ?farm\b",
    "zdravkoteka": r"\bzdravkoteka\b",
    "alba": r"\b(apoteka|au) alba\b",
    "jasmin": r"\bjasmin\b",
}
STALE_DAYS = 7


def _chain(tags: dict) -> str | None:
    text = fold(" ".join(tags.get(k, "") for k in ("brand", "name", "operator", "name:sr-Latn", "name:sr")))
    text = re.sub(r"[^a-z0-9]+", " ", text)
    for slug, rx in CHAINS.items():
        if re.search(rx, text):
            return slug
    return None


def _addr(t: dict) -> tuple[str, str]:
    street = " ".join(x for x in (t.get("addr:street", ""), t.get("addr:housenumber", "")) if x)
    return street, t.get("addr:city", "") or t.get("addr:place", "")


def load(force: bool = False) -> dict:
    REPORTS.mkdir(exist_ok=True)
    mark = REPORTS / "branches.json"
    if not force and mark.exists():
        try:
            last = datetime.fromisoformat(json.loads(mark.read_text())["at"])
            if (datetime.utcnow() - last).days < STALE_DAYS:
                return {"skipped": "fresh"}
        except (ValueError, KeyError):
            pass
    data = None
    for url in OVERPASS:
        try:
            r = httpx.post(url, data={"data": QUERY}, headers={"User-Agent": USER_AGENT}, timeout=180)
            if r.status_code == 200:
                data = r.json()
                break
        except (httpx.HTTPError, ValueError):
            time.sleep(5)
    if not data:
        return {"error": "overpass unavailable"}
    init_db()
    n, linked = 0, 0
    with session() as s:
        have = {b.osm_id: b for b in s.scalars(select(Branch)).all()}
        seen = set()
        for e in data.get("elements", []):
            t = e.get("tags") or {}
            lat = e.get("lat") or (e.get("center") or {}).get("lat")
            lon = e.get("lon") or (e.get("center") or {}).get("lon")
            if lat is None or lon is None:
                continue
            oid = f"{e['type'][0]}{e['id']}"
            seen.add(oid)
            b = have.get(oid) or Branch(osm_id=oid, lat=lat, lon=lon)
            if oid not in have:
                s.add(b)
            street, city = _addr(t)
            b.name = (t.get("name:sr-Latn") or t.get("name") or t.get("brand") or "Apoteka")[:160]
            b.addr, b.city = street[:200], city[:80]
            b.hours = (t.get("opening_hours") or "")[:200]
            b.kind = "pharmacy" if t.get("amenity") == "pharmacy" else "drugstore"
            b.lat, b.lon = lat, lon
            b.store_slug = _chain(t)
            n += 1
            linked += bool(b.store_slug)
        for oid, b in have.items():
            if oid not in seen:
                s.delete(b)
    res = {"at": datetime.utcnow().isoformat(), "branches": n, "linked": linked}
    mark.write_text(json.dumps(res))
    return res


if __name__ == "__main__":
    import sys
    print(load(force="force" in sys.argv))
