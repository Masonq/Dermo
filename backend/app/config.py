import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{ROOT / 'ulov.db'}")
SITE_URL = os.getenv("SITE_URL", "http://localhost:5173").rstrip("/")
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "")
REPORTS = ROOT / "reports"
# a regular browser identity: several shops answer bots with an empty page
USER_AGENT = os.getenv(
    "USER_AGENT",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
)
