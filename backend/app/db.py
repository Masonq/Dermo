from contextlib import contextmanager

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import DATABASE_URL

_kw = {"pool_pre_ping": True}
if DATABASE_URL.startswith("sqlite"):
    _kw["connect_args"] = {"check_same_thread": False, "timeout": 60}
engine = create_engine(DATABASE_URL, **_kw)
SessionLocal = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


@contextmanager
def session():
    s = SessionLocal()
    try:
        yield s
        s.commit()
    except Exception:
        s.rollback()
        raise
    finally:
        s.close()


def init_db():
    from . import models  # noqa: F401

    Base.metadata.create_all(engine)
