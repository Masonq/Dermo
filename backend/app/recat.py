"""Re-check items without a category against the current rules (run on every deploy).

Items the admin categorised by hand (cat_lock) are never touched."""
from sqlalchemy import select

from .db import session
from .models import Product
from .normalize import category_of


def main() -> None:
    fixed = 0
    with session() as s:
        for p in s.scalars(select(Product).where(Product.category.in_(["", "nemoda"]), Product.cat_lock.is_not(True))):
            c = category_of(p.title)
            if c and c != p.category:
                p.category = c
                fixed += 1
        s.commit()
    print(f"recategorised: {fixed}")


if __name__ == "__main__":
    main()
