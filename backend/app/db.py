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
    import time

    from sqlalchemy.exc import OperationalError

    from . import models  # noqa: F401

    Base.metadata.create_all(engine)
    import os

    tries = int(os.getenv("INIT_TRIES", "60"))
    for attempt in range(tries):  # a price collection may hold the table for a moment: retry, never block the site long
        try:
            _add_missing_columns()
            return
        except OperationalError as e:
            # only a busy table is worth waiting for; any other database problem must be visible at once
            if "lock" not in str(e).lower() or attempt == tries - 1:
                raise
            print("table is busy, waiting 5 s… held by:", _blockers(), flush=True)
            time.sleep(5)


def _add_missing_columns():
    """create_all never alters existing tables: add columns introduced later (no data loss).
    Never waits long for locks held by a running price collection."""
    from sqlalchemy import Boolean, inspect, text

    insp = inspect(engine)
    pg = engine.dialect.name == "postgresql"
    with engine.begin() as c:
        if pg:
            c.execute(text("SET LOCAL lock_timeout = '8s'"))
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            have = {col["name"] for col in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                default = ""
                if isinstance(col.type, Boolean):
                    default = " DEFAULT false"
                ine = " IF NOT EXISTS" if pg else ""
                c.execute(text(f"ALTER TABLE {table.name} ADD COLUMN{ine} {col.name} {col.type.compile(engine.dialect)}{default}"))


def _blockers() -> str:
    from sqlalchemy import text

    try:
        with engine.connect() as c:
            rows = c.execute(text(
                "select pid, state, left(query, 60) from pg_stat_activity "
                "where datname = current_database() and pid <> pg_backend_pid() and state <> 'idle'")).all()
        return "; ".join(f"{p} {s} {q!r}" for p, s, q in rows) or "nobody"
    except Exception as e:  # noqa: BLE001
        return str(e)[:80]
