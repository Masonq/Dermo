from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .db import Base


class Store(Base):
    __tablename__ = "stores"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    url: Mapped[str] = mapped_column(String(200))
    color: Mapped[str] = mapped_column(String(9), default="#111111")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    last_run: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_ok: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    last_count: Mapped[int] = mapped_column(Integer, default=0)
    last_error: Mapped[str] = mapped_column(Text, default="")


class Product(Base):
    __tablename__ = "products"
    __table_args__ = (
        UniqueConstraint("store_id", "ext_id"),
        Index("ix_products_feed", "active", "on_sale", "gender", "category"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    ext_id: Mapped[str] = mapped_column(String(80))
    url: Mapped[str] = mapped_column(String(500))
    title: Mapped[str] = mapped_column(String(300))
    brand: Mapped[str] = mapped_column(String(80), default="")
    gender: Mapped[str] = mapped_column(String(1), default="")  # w / m / u / ''
    category: Mapped[str] = mapped_column(String(20), default="", index=True)
    color: Mapped[str] = mapped_column(String(60), default="")
    image: Mapped[str] = mapped_column(String(500), default="")
    image2: Mapped[str] = mapped_column(String(500), default="")
    images: Mapped[list | None] = mapped_column(JSON, nullable=True)
    price: Mapped[float] = mapped_column(Float)
    old_price: Mapped[float | None] = mapped_column(Float, nullable=True)  # what the shop says it was
    discount: Mapped[int] = mapped_column(Integer, default=0, index=True)  # % off, 0 = not on sale
    on_sale: Mapped[bool] = mapped_column(Boolean, default=False)
    # sizes: [{"l": "M", "t": ["L:M"], "q": 2}]   q: 0 none, 1 last pieces, 2 available
    sizes: Mapped[list] = mapped_column(JSON, default=list)
    size_tokens: Mapped[str] = mapped_column(Text, default="")  # " L:M S:40 " for LIKE filtering
    sizes_known: Mapped[bool] = mapped_column(Boolean, default=False)
    low_tokens: Mapped[str] = mapped_column(Text, default="")  # sizes that are among the last pieces
    low_stock: Mapped[bool] = mapped_column(Boolean, default=False)  # some size is among the last pieces
    honest: Mapped[str] = mapped_column(String(8), default="new")  # real / fake / new
    low_30: Mapped[float | None] = mapped_column(Float, nullable=True)  # lowest price we saw in 30 days before
    shop_low_30: Mapped[float | None] = mapped_column(Float, nullable=True)  # what the shop reports (omnibus)
    sale_since: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    first_seen: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    last_seen: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    trends: Mapped[str] = mapped_column(Text, default="")  # " baggy leopard "
    hit: Mapped[bool] = mapped_column(Boolean, default=False)  # in the shop's own bestsellers
    hidden: Mapped[bool] = mapped_column(Boolean, default=False)  # hidden by the admin
    cat_lock: Mapped[bool] = mapped_column(Boolean, default=False)  # category/gender set by the admin
    honest_lock: Mapped[bool] = mapped_column(Boolean, default=False)  # honesty label set by the admin
    dup: Mapped[bool] = mapped_column(Boolean, default=False)  # same item in another colour, shown once
    model: Mapped[str | None] = mapped_column(String(40), default="")  # manufacturer style code (e.g. DZ2795-609)
    xdup: Mapped[bool] = mapped_column(Boolean, default=False)  # same model is cheaper in another shop: shown once
    xn: Mapped[int | None] = mapped_column(Integer, default=0)  # how many other shops have this model on sale
    q: Mapped[float | None] = mapped_column(Float, nullable=True, index=True)  # deal quality (quality.py)
    rank: Mapped[float] = mapped_column(Float, default=0)  # feed order for "popular"


class PricePoint(Base):
    __tablename__ = "prices"
    __table_args__ = (UniqueConstraint("product_id", "day"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date)
    price: Mapped[float] = mapped_column(Float)
    old_price: Mapped[float | None] = mapped_column(Float, nullable=True)


class Click(Base):
    __tablename__ = "clicks"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    product_id: Mapped[int] = mapped_column(Integer, index=True)
    at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)


class Event(Base):
    """visit / view / fav / click / swipe — anonymous visitor id kept in the browser."""
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    kind: Mapped[str] = mapped_column(String(10), index=True)
    product_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    visitor: Mapped[str] = mapped_column(String(24), default="", index=True)
    at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    src: Mapped[str | None] = mapped_column(String(60), nullable=True)  # where the visit came from (utm / referrer)


class Message(Base):
    """Sent from the contact page; read in the admin."""
    __tablename__ = "messages"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    name: Mapped[str] = mapped_column(String(80), default="")
    contact: Mapped[str] = mapped_column(String(120), default="")
    text: Mapped[str] = mapped_column(Text, default="")
    visitor: Mapped[str] = mapped_column(String(24), default="")
    read: Mapped[bool] = mapped_column(Boolean, default=False)


class Rule(Base):
    """Admin rule: titles containing `pattern` get `category` (or 'hide')."""
    __tablename__ = "rules"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    pattern: Mapped[str] = mapped_column(String(120))
    category: Mapped[str] = mapped_column(String(20))
    gender: Mapped[str] = mapped_column(String(1), default="")
    created: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Setting(Base):
    __tablename__ = "settings"
    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")


class LookCache(Base):
    """AI looks prepared for a day / style / size / budget."""
    __tablename__ = "look_cache"
    key: Mapped[str] = mapped_column(String(200), primary_key=True)
    data: Mapped[list] = mapped_column(JSON, default=list)
    created: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
