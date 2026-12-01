import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / ".env")

DATABASE_URL = os.getenv("DATABASE_URL", f"sqlite:///{ROOT / 'dermo.db'}")
SITE_URL = os.getenv("SITE_URL", "http://localhost:5173").rstrip("/")
BOT_TOKEN = os.getenv("BOT_TOKEN", "")
BOT_USERNAME = os.getenv("BOT_USERNAME", "").lstrip("@")
ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "")
REPORTS = ROOT / "reports"
USER_AGENT = (
    "Mozilla/5.0 (compatible; DermoCenaBot/1.0; price comparison; +"
    + SITE_URL
    + ")"
)
