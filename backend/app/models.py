from datetime import date, datetime

from sqlalchemy import (
    BigInteger, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text,
    UniqueConstraint, Index,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def now():
    return datetime.utcnow()


class Store(Base):
    __tablename__ = "stores"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(80))
    url: Mapped[str] = mapped_column(String(200))
    delivery_fee: Mapped[float | None] = mapped_column(Float, nullable=True)
    free_from: Mapped[float | None] = mapped_column(Float, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_run: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_ok: Mapped[int] = mapped_column(Integer, default=0)


class Product(Base):
    """One real product (same item, same size) across all stores."""
    __tablename__ = "products"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    slug: Mapped[str] = mapped_column(String(200), unique=True)
    brand: Mapped[str] = mapped_column(String(60), index=True)
    name: Mapped[str] = mapped_column(String(300))
    size: Mapped[str] = mapped_column(String(40), default="")
    size_ml: Mapped[float | None] = mapped_column(Float, nullable=True)
    ean: Mapped[str | None] = mapped_column(String(20), nullable=True, index=True)
    key: Mapped[str] = mapped_column(String(300), index=True)
    image: Mapped[str] = mapped_column(String(500), default="")
    category: Mapped[str] = mapped_column(String(40), default="", index=True)
    search: Mapped[str] = mapped_column(Text, default="")
    # denormalised for fast listing
    min_price: Mapped[float | None] = mapped_column(Float, nullable=True, index=True)
    max_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    n_offers: Mapped[int] = mapped_column(Integer, default=0, index=True)
    best_discount: Mapped[float] = mapped_column(Float, default=0, index=True)
    low30: Mapped[float | None] = mapped_column(Float, nullable=True)
    created: Mapped[datetime] = mapped_column(DateTime, default=now)
    offers: Mapped[list["Offer"]] = relationship(back_populates="product")


class Offer(Base):
    """A product page in one store."""
    __tablename__ = "offers"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    store_id: Mapped[int] = mapped_column(ForeignKey("stores.id"), index=True)
    product_id: Mapped[int | None] = mapped_column(ForeignKey("products.id"), nullable=True, index=True)
    url: Mapped[str] = mapped_column(String(500), unique=True)
    title: Mapped[str] = mapped_column(String(300))
    brand: Mapped[str] = mapped_column(String(60), default="")
    ean: Mapped[str | None] = mapped_column(String(20), nullable=True, index=True)
    key: Mapped[str] = mapped_column(String(300), default="", index=True)
    size: Mapped[str] = mapped_column(String(40), default="")
    image: Mapped[str] = mapped_column(String(500), default="")
    price: Mapped[float | None] = mapped_column(Float, nullable=True)
    old_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    units: Mapped[int] = mapped_column(Integer, default=1)  # "1+1" => 2 pieces for the price
    promo: Mapped[str] = mapped_column(String(80), default="")
    in_stock: Mapped[bool] = mapped_column(Boolean, default=True)
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)  # match fixed by admin
    ref: Mapped[str | None] = mapped_column(String(40), nullable=True)  # shop's product/variant id (basket hand-over)
    first_seen: Mapped[datetime] = mapped_column(DateTime, default=now)
    last_seen: Mapped[datetime] = mapped_column(DateTime, default=now, index=True)
    store: Mapped[Store] = relationship()
    product: Mapped[Product | None] = relationship(back_populates="offers")


class PricePoint(Base):
    __tablename__ = "price_points"
    __table_args__ = (UniqueConstraint("offer_id", "day"),)
    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True)
    offer_id: Mapped[int] = mapped_column(ForeignKey("offers.id"), index=True)
    day: Mapped[date] = mapped_column(Date)
    price: Mapped[float] = mapped_column(Float)


class Event(Base):
    """Anonymous counters: searches, clicks to stores (for future store deals)."""
    __tablename__ = "events"
    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(20), index=True)
    ref: Mapped[str] = mapped_column(String(200), default="")
    store_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    at: Mapped[datetime] = mapped_column(DateTime, default=now, index=True)


class PairSkip(Base):
    """Two products the admin marked as different — never suggested again."""
    __tablename__ = "pair_skips"
    __table_args__ = (UniqueConstraint("a", "b"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    a: Mapped[int] = mapped_column(Integer)
    b: Mapped[int] = mapped_column(Integer)


Index("ix_offers_product_price", Offer.product_id, Offer.price)


class Branch(Base):
    """A physical pharmacy / drugstore from OpenStreetMap (ODbL), linked to our shop when it is the same chain."""
    __tablename__ = "branches"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    osm_id: Mapped[str] = mapped_column(String(30), unique=True)
    store_slug: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(160), default="")
    addr: Mapped[str] = mapped_column(String(200), default="")
    city: Mapped[str] = mapped_column(String(80), default="")
    hours: Mapped[str] = mapped_column(String(200), default="")
    kind: Mapped[str] = mapped_column(String(20), default="pharmacy")
    lat: Mapped[float] = mapped_column(Float, index=True)
    lon: Mapped[float] = mapped_column(Float, index=True)
