"""Polite collectors for public catalogue pages: open pages only, robots.txt
crawl-delay respected, a few seconds between requests, no logins."""
import gzip
import json
import time
from dataclasses import dataclass, field

import httpx

from ..config import USER_AGENT


@dataclass
class Item:
    ext_id: str
    url: str
    title: str
    price: float
    old_price: float | None = None
    brand: str = ""
    gender: str = ""
    category: str = ""
    path: str = ""  # shop category path, helps to classify
    color: str = ""
    image: str = ""
    image2: str = ""
    images: list | None = None  # all photos, large
    # raw sizes: [(label, q)] q: 0 sold out, 1 last pieces, 2 available; None = unknown
    sizes: list | None = None
    shop_low_30: float | None = None
    rank: float = 0
    hit: bool = False  # listed in the shop's own bestsellers


@dataclass
class RunStats:
    pages: int = 0
    items: int = 0
    errors: int = 0
    notes: list = field(default_factory=list)


class Fetcher:
    def __init__(self, delay: float = 2.0):
        self.delay = delay
        self._last = 0.0
        self.client = httpx.Client(
            headers={
                "User-Agent": USER_AGENT,
                "Accept-Language": "sr-RS,sr;q=0.9,en;q=0.7",
                "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
            },
            timeout=45,
            follow_redirects=True,
            http2=False,
        )
        self.errors = 0
        self.requests = 0

    def get(self, url: str, accept_json: bool = False) -> str | None:
        for attempt in range(3):
            wait = self._last + self.delay - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            self.requests += 1
            try:
                r = self.client.get(url, headers={"Accept": "application/json"} if accept_json else None)
            except httpx.HTTPError:
                time.sleep(4 * (attempt + 1))
                continue
            if r.status_code == 200:
                data = r.content
                if data[:2] == b"\x1f\x8b":
                    data = gzip.decompress(data)
                return data.decode(r.encoding or "utf-8", "replace")
            if r.status_code in (404, 410):
                return None
            if r.status_code in (403, 429, 503):
                time.sleep(15 * (attempt + 1))
                continue
            time.sleep(3)
        self.errors += 1
        return None

    def json(self, url: str):
        t = self.get(url, accept_json=True)
        if t is None:
            return None
        try:
            return json.loads(t)
        except ValueError:
            return None


def crawl_delay(f: Fetcher, base: str, default: float) -> float:
    t = f.get(base.rstrip("/") + "/robots.txt")
    if not t:
        return default
    on = False
    for line in t.splitlines():
        k, _, v = line.partition(":")
        k, v = k.strip().lower(), v.strip()
        if k == "user-agent":
            on = v == "*"
        elif on and k == "crawl-delay":
            try:
                return max(default, float(v))
            except ValueError:
                pass
    return default
