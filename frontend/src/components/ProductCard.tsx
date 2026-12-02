import { prefetchItem } from "../prefetch";
import {
  IconHeart,
  IconHeartFilled,
  IconRosetteDiscountCheckFilled,
} from "@tabler/icons-react";
import { memo, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate } from "react-router-dom";
import QuickView from "./QuickView";
import { focus, rsdShort, type Card } from "../api";
import { useMeta } from "../App";
import { toggleFav, useFavs } from "../state";
import { ev, learn, watchSeen } from "../track";
import { setLastOpened } from "../nav";

export function StoreTag({
  slug,
  brand = "",
}: {
  slug: string;
  brand?: string;
}) {
  const meta = useMeta();
  const st = meta?.stores.find((s) => s.slug === slug);
  if (st && brand && st.name.toLowerCase() === brand.toLowerCase()) return null;
  return (
    <span className="store" style={{ ["--c" as string]: st?.color ?? "#111" }}>
      {st?.name ?? slug}
    </span>
  );
}

export function FavButton({
  id,
  price,
  big = false,
  card,
}: {
  id: number;
  price: number;
  big?: boolean;
  card?: Card;
}) {
  const favs = useFavs();
  const on = favs.some((f) => f.id === id);
  const [pop, setPop] = useState(0);
  return (
    <button
      className={"fav" + (on ? " on" : "") + (big ? " big" : "")}
      aria-label={on ? "Ukloni iz omiljenih" : "Sačuvaj u omiljene"}
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const added = toggleFav(id, price);
        if (added) {
          ev("fav", id);
          if (card) learn(card, true);
        } else ev("unfav", id);
        setPop((x) => x + 1);
      }}
    >
      <span key={pop} className={pop ? "pop" : ""}>
        {on ? (
          <IconHeartFilled size={big ? 22 : 18} />
        ) : (
          <IconHeart size={big ? 22 : 18} stroke={2} />
        )}
      </span>
    </button>
  );
}

const RATIOS = ["3 / 4", "3 / 4", "2 / 3", "4 / 5", "3 / 4", "2 / 3"];

function ProductCard({
  c,
  i = 0,
  savedPrice,
  varied = false,
  noStore = false,
}: {
  c: Card;
  i?: number;
  savedPrice?: number;
  varied?: boolean;
  noStore?: boolean; // shop is already named above (favourites grouped by shop)
}) {
  const [loaded, setLoaded] = useState(false);
  const [burst, setBurst] = useState(0);
  const [quick, setQuick] = useState(false);
  const nav = useNavigate();
  const self = useRef<HTMLAnchorElement>(null);
  useEffect(() => watchSeen(self.current, c.id), [c.id]);
  const gest = useRef({
    t: 0 as ReturnType<typeof setTimeout> | 0,
    long: false,
    x: 0,
    y: 0,
    touch: false,
    last: 0,
    go: 0 as ReturnType<typeof setTimeout> | 0,
  });
  const gone = c.active === false || c.sale === false;
  const cheaper = savedPrice && c.p < savedPrice;
  const to = `/p/${c.id}`;
  const hov = useRef<ReturnType<typeof setTimeout>>(undefined);
  const clearLong = () => {
    if (gest.current.t) clearTimeout(gest.current.t);
    gest.current.t = 0;
    self.current?.classList.remove("pressing");
  };
  return (
    <>
      <Link
        ref={self}
        to={to}
        className={"card" + (gone ? " gone" : "")}
        style={{
          ["--i" as string]: Math.min(i, 12),
          ["--ar" as string]: varied ? RATIOS[c.id % RATIOS.length] : "3 / 4",
        }}
        onContextMenu={(e) => e.preventDefault()}
        onMouseEnter={() => {
          // desktop: a moment of hovering = likely click
          hov.current = setTimeout(() => prefetchItem(c.id), 90);
        }}
        onMouseLeave={() => clearTimeout(hov.current)}
        draggable={false}
        onPointerDown={(e) => {
          prefetchItem(c.id);
          const g = gest.current;
          g.touch = e.pointerType !== "mouse";
          g.long = false;
          g.x = e.clientX;
          g.y = e.clientY;
          if (!g.touch) return;
          clearLong();
          // the card sinks a little while you hold it, like an app icon
          const el = self.current;
          setTimeout(() => g.t && el?.classList.add("pressing"), 120);
          g.t = setTimeout(() => {
            g.t = 0;
            el?.classList.remove("pressing");
            g.long = true;
            navigator.vibrate?.(12);
            setQuick(true);
          }, 450);
        }}
        onPointerMove={(e) => {
          const g = gest.current;
          if (g.t && Math.hypot(e.clientX - g.x, e.clientY - g.y) > 10)
            clearLong();
        }}
        onPointerUp={clearLong}
        onPointerCancel={clearLong}
        onClick={(e) => {
          const g = gest.current;
          if (g.long) {
            e.preventDefault();
            g.long = false;
            return;
          }
          if ((e.target as HTMLElement).closest(".fav")) return;
          setLastOpened(c.id);
          if (!g.touch) return;
          // touch: wait a moment to tell a single tap (open) from a double tap (like)
          e.preventDefault();
          const now = Date.now();
          if (now - g.last < 300) {
            if (g.go) clearTimeout(g.go);
            g.go = 0;
            g.last = 0;
            const added = toggleFav(c.id, c.p, true);
            if (added) {
              ev("fav", c.id);
              learn(c, true);
            }
            setBurst((b) => b + 1);
            return;
          }
          g.last = now;
          g.go = setTimeout(() => nav(to), 260);
        }}
      >
        <div
          className={"ph" + (loaded ? " ok" : "") + (c.fit ? " contain" : "")}
        >
          {c.i && (
            <img
              src={c.i}
              alt={c.t}
              style={focus(c)}
              loading="lazy"
              decoding="async"
              onLoad={() => setLoaded(true)}
            />
          )}
          {c.i2 && (
            <img
              className="alt"
              src={c.i2}
              alt=""
              style={focus(c)}
              loading="lazy"
              decoding="async"
            />
          )}
          {c.d > 0 && !gone && <span className="badge">−{c.d}%</span>}
          {c.h === "real" && !gone && (
            <span
              className="honest"
              title="Proverili smo: cena je zaista bila viša"
            >
              <IconRosetteDiscountCheckFilled size={15} /> Pravi popust
            </span>
          )}
          {c.low && !gone && <span className="last">Poslednji komadi</span>}
          {c.hit && !gone && <span className="hitb">Hit</span>}
          <FavButton id={c.id} price={c.p} card={c} />
          {burst > 0 && (
            <span key={burst} className="burst" aria-hidden="true">
              <IconHeartFilled size={64} />
            </span>
          )}
        </div>
        <div className="meta">
          <div className="row1">
            <span className="brand-n">{c.b}</span>
            <span className="st-wrap">
              {!noStore && <StoreTag slug={c.s} brand={c.b} />}
            </span>
          </div>
          <div className="title">{c.t}</div>
          <div className="prices">
            <b className={c.o && !gone ? "sale" : ""}>{rsdShort(c.p)}</b>
            {c.o && !gone && <s>{rsdShort(c.o)}</s>}
            <span className="cur">RSD</span>
          </div>
          {!!c.xs?.length && (
            <div className="also" title="Ista stvar, ovde je najjeftinija">
              Ima i u: {c.xs.join(", ")}
            </div>
          )}
          {cheaper && (
            <div className="drop">
              Pojeftinilo za {rsdShort(savedPrice - c.p)} RSD
            </div>
          )}
          {gone && (
            <div className="drop muted">
              {c.active === false ? "Više nije u prodaji" : "Popust je završen"}
            </div>
          )}
        </div>
      </Link>
      {quick &&
        createPortal(
          <QuickView c={c} onClose={() => setQuick(false)} />,
          document.body,
        )}
    </>
  );
}

export default memo(ProductCard);

export function CardSkeleton({ n = 8 }: { n?: number }) {
  return (
    <>
      {Array.from({ length: n }).map((_, i) => (
        <div className="card sk" key={i}>
          <div className="ph" />
          <div className="meta">
            <div className="line w40" />
            <div className="line w80" />
            <div className="line w60" />
          </div>
        </div>
      ))}
    </>
  );
}
