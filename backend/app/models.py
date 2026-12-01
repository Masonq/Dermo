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
    dup: Mapped[bool] = mapped_column(Boolean, default=False)  # same item in another colour, shown once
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
