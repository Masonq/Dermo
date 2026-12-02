import {
  IconAdjustmentsHorizontal,
  IconArrowsSort,
  IconFlame,
  IconRosetteDiscountCheck,
  IconSearch,
  IconTrendingUp,
  IconX,
} from "@tabler/icons-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  useLocation,
  useNavigationType,
  useSearchParams,
} from "react-router-dom";
import { saveData, snap } from "../nav";
import { api, type Card, type Trend } from "../api";
import { useMeta } from "../App";
import {
  DropOfDay,
  OutfitTeaser,
  Shelf,
  SwipeTeaser,
  TrendShelf,
} from "../components/Blocks";
import CatRail from "../components/CatRail";
import FilterSheet from "../components/FilterSheet";
import Masonry, { useCols } from "../components/Masonry";
import { CardSkeleton } from "../components/ProductCard";
import Stories from "../components/Stories";
import { favIds, setProfile, sizeParams, useProfile } from "../state";
import { nopeSet, resetSeen, visitor } from "../track";

export const FILTER_KEYS = [
  "cat",
  "store",
  "brand",
  "color",
  "pmin",
  "pmax",
  "disc",
  "honest",
  "sort",
  "q",
  "trend",
  "hit",
] as const;
const SORTS: [string, string][] = [
  ["top", "Najbolje ponude"],
  ["disc", "Najveći popust"],
  ["new", "Najnovije"],
  ["cheap", "Najjeftinije"],
  ["exp", "Najskuplje"],
];
const SEG = 12; // items between inserted blocks

export function useFeedQuery(shelf: string) {
  const [sp] = useSearchParams();
  const profile = useProfile();
  return useMemo(() => {
    const q = sizeParams(profile);
    if (profile) q.set("g", profile.g);
    for (const k of FILTER_KEYS) {
      const v = sp.get(k);
      if (v) q.set(k, v);
    }
    if (shelf) q.set("shelf", shelf);
    return q;
  }, [sp, profile, shelf]);
}

type Mode = "all" | "you" | "hit";

export default function Feed({ shelf }: { shelf: string }) {
  const meta = useMeta();
  const profile = useProfile();
  const [sp, setSp] = useSearchParams();
  const base = useFeedQuery(shelf);
  // the personal feed is the default; "Sve" is every deal by discount
  const mode: Mode = shelf
    ? "all"
    : sp.get("hit")
      ? "hit"
      : sp.get("sve") === "1" || sp.get("sort")
        ? "all"
        : "you";
  const key = base.toString() + "|" + mode;
  // coming back: take the list exactly as it was (same items, same order)
  const loc = useLocation();
  const navType = useNavigationType();
  type FeedSnap = {
    key: string;
    items: Card[];
    total: number | null;
    page: number;
    done: boolean;
  };
  const [restored] = useState(() => {
    const d = navType === "POP" ? snap<FeedSnap>(loc.key)?.data : undefined;
    return d && d.key === key && d.items.length ? d : null;
  });
  const [items, setItems] = useState<Card[]>(restored?.items ?? []);
  const [total, setTotal] = useState<number | null>(restored?.total ?? null);
  const [page, setPage] = useState(restored?.page ?? 1);
  const [loading, setLoading] = useState(!restored);
  const [done, setDone] = useState(restored?.done ?? false);
  const skipFirst = useRef(!!restored);
  useEffect(() => {
    if (!loading) saveData(loc.key, { key, items, total, page, done });
  }, [items, total, page, done, loading, key, loc.key]);
  const [sheet, setSheet] = useState(false);
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [showSearch, setShowSearch] = useState(false);
  const [pulse, setPulse] = useState<{
    new: number;
    hits: number;
    drop: Card | null;
  } | null>(null);
  const [lastShelf, setLastShelf] = useState<Card[]>([]);
  const [hits, setHits] = useState<Card[]>([]);
  const [trending, setTrending] = useState<Card[]>([]);
  const [trends, setTrends] = useState<Trend[]>([]);
  const sentinel = useRef<HTMLDivElement>(null);
  const req = useRef(0);
  const cols = useCols();

  const upd = useCallback(
    (k: string, v: string) => {
      const n = new URLSearchParams(sp);
      if (v) n.set(k, v);
      else n.delete(k);
      setSp(n, { replace: true });
    },
    [sp, setSp],
  );
  const setMode = (m: Mode) => {
    const n = new URLSearchParams(sp);
    n.delete("za");
    n.delete("hit");
    n.delete("sve");
    n.delete("sort");
    if (m === "all") n.set("sve", "1");
    if (m === "hit") n.set("hit", "1");
    setSp(n, { replace: true });
  };

  const load = useCallback(
    (pageNo: number, have: Card[]) => {
      if (mode === "you") {
        const body: Record<string, unknown> = {
          v: visitor,
          ex: [...have.map((c) => c.id), ...favIds()].slice(-580),
          per: 24,
        };
        base.forEach((val, k) => {
          if (k !== "sort" && k !== "page" && k !== "shelf") body[k] = val;
        });
        return api.foryou(body).then((r) => ({ items: r.items, total: -1 }));
      }
      const qq = new URLSearchParams(base);
      qq.set("page", String(pageNo));
      return api.feed(qq);
    },
    [base, mode],
  );

  useEffect(() => {
    if (skipFirst.current) {
      skipFirst.current = false;
      return;
    }
    const id = ++req.current;
    resetSeen();
    setLoading(true);
    setDone(false);
    setPage(1);
    load(1, [])
      .then((r) => {
        if (id !== req.current) return;
        const saved = favIds();
        setItems(r.items.filter((c) => !saved.has(c.id)));
        setTotal(r.total);
        setDone(
          r.total >= 0 ? r.items.length >= r.total : r.items.length === 0,
        );
      })
      .catch(() => id === req.current && (setItems([]), setTotal(0)))
      .finally(() => id === req.current && setLoading(false));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // extra blocks for the plain feed
  const plain =
    !shelf && mode !== "hit" && FILTER_KEYS.every((k) => !sp.get(k));
  const sizeKey = (() => {
    const s = sizeParams(profile);
    if (profile) s.set("g", profile.g);
    return s.toString();
  })();
  useEffect(() => {
    api
      .pulse(new URLSearchParams(sizeKey))
      .then(setPulse)
      .catch(() => {});
    api
      .trends(new URLSearchParams(sizeKey))
      .then(setTrends)
      .catch(() => {});
    if (!plain) return;
    const l = new URLSearchParams(sizeKey);
    l.set("shelf", "last");
    l.set("per", "12");
    api
      .feed(l)
      .then((r) => setLastShelf(r.items.filter((c) => !nopeSet().has(c.id) && !favIds().has(c.id))))
      .catch(() => {});
    const h = new URLSearchParams(sizeKey);
    h.set("hit", "1");
    h.set("per", "12");
    api
      .feed(h)
      .then((r) => setHits(r.items.filter((c) => !nopeSet().has(c.id) && !favIds().has(c.id))))
      .catch(() => {});
    api
      .trending(new URLSearchParams(sizeKey))
      .then((t) => setTrending(t.filter((c) => !nopeSet().has(c.id) && !favIds().has(c.id))))
      .catch(() => {});
  }, [plain, sizeKey]);

  const more = useCallback(() => {
    if (loading || done) return;
    const id = req.current;
    const next = page + 1;
    setLoading(true);
    load(next, items)
      .then((r) => {
        if (id !== req.current) return;
        setItems((x) => {
          const seen = new Set(x.map((c) => c.id));
          const saved = favIds();
          const fresh = r.items.filter((c) => !seen.has(c.id) && !saved.has(c.id));
          const all = [...x, ...fresh];
          setDone(
            fresh.length === 0 || (r.total >= 0 && all.length >= r.total),
          );
          return all;
        });
        setPage(next);
      })
      .finally(() => id === req.current && setLoading(false));
  }, [loading, done, page, load, items]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && more(), {
      rootMargin: "1200px",
    });
    io.observe(el);
    return () => io.disconnect();
  }, [more]);

  useEffect(() => {
    const t = setTimeout(() => {
      if ((sp.get("q") ?? "") !== q.trim()) upd("q", q.trim());
    }, 400);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  const cats = (sp.get("cat") ?? "").split(",").filter(Boolean);
  const nFilters = ["store", "brand", "color", "pmin", "pmax"].filter((k) =>
    sp.get(k),
  ).length;
  const disc = sp.get("disc") ?? "";
  const sort = sp.get("sort") ?? "top";
  const g = profile?.g ?? "w";
  const trendKey = sp.get("trend") ?? "";
  const trendName = trends.find((t) => t.k === trendKey)?.n ?? trendKey;

  // blocks inserted between segments of the plain feed
  const blocks = useMemo(() => {
    if (!plain) return [];
    const pics = items
      .slice(0, 12)
      .map((c) => c.i)
      .filter(Boolean);
    const b: React.ReactNode[] = [];
    if (pulse?.drop) b.push(<DropOfDay key="drop" c={pulse.drop} />);
    if (lastShelf.length)
      b.push(
        <Shelf
          key="last"
          title="Poslednje veličine"
          items={lastShelf}
          more={{ to: "/poslednje", l: "Sve" }}
        />,
      );
    if (trends[0]) b.push(<TrendShelf key="t0" t={trends[0]} base={base} />);
    b.push(<SwipeTeaser key="sw" imgs={pics.slice(3, 6)} />);
    if (hits.length)
      b.push(
        <Shelf
          key="hits"
          title="Šta svi kupuju"
          icon={<IconFlame size={20} />}
          items={hits}
          more={{ to: "/?hit=1", l: "Sve" }}
        />,
      );
    if (trending.length)
      b.push(
        <Shelf
          key="tr"
          title="Trending na Ulovu"
          icon={<IconTrendingUp size={20} />}
          items={trending}
        />,
      );
    b.push(<OutfitTeaser key="of" imgs={pics.slice(6, 10)} />);
    for (const t of trends.slice(1, 5))
      b.push(<TrendShelf key={"t" + t.k} t={t} base={base} />);
    return b;
  }, [plain, pulse, lastShelf, trends, hits, trending, items, base]);

  // swiped left in Swipe = not interested: gone from here too (also from pages cached a moment ago)
  const nope = nopeSet();
  const shown = nope.size ? items.filter((c) => !nope.has(c.id)) : items;
  const segments: Card[][] = [];
  for (let i = 0; i < shown.length; i += SEG)
    segments.push(shown.slice(i, i + SEG));

  return (
    <div className="feed">
      <section className="feed-head">
        <div className="fh-top">
          <div className="fh-title">
            <h1>
              {shelf === "last"
                ? "Poslednje veličine"
                : trendKey
                  ? trendName
                  : "Ulov dana"}
            </h1>
            <p className="sub">
              {pulse && pulse.new > 0 && !shelf ? (
                <span className="live">
                  <i />+{pulse.new.toLocaleString("sr-RS")} novih popusta danas
                </span>
              ) : total === null || total < 0 ? null : (
                <>
                  <b>{total.toLocaleString("sr-RS")}</b> u tvojoj veličini
                </>
              )}
            </p>
          </div>
          <div className="fh-acts">
            <button
              className={"ghost icon srch" + (showSearch ? " on" : "")}
              onClick={() => setShowSearch((v) => !v)}
              aria-label="Pretraga"
            >
              <IconSearch size={21} />
            </button>
            <div className="seg small slide2" style={{ ["--i" as string]: profile?.g === "m" ? 1 : 0 }}>
              <button
                className={g === "w" ? "on" : ""}
                onClick={() => profile && setProfile({ ...profile, g: "w" })}
              >
                Žene
              </button>
              <button
                className={g === "m" ? "on" : ""}
                onClick={() => profile && setProfile({ ...profile, g: "m" })}
              >
                Muškarci
              </button>
            </div>
          </div>
        </div>

        {!shelf && (
          <Stories
            base={base}
            active={trendKey}
            onPick={(k) => upd("trend", k)}
          />
        )}

        {!shelf && (
          <div data-tour="modes" className="modes slide" style={{ ["--i" as string]: mode === "you" ? 0 : mode === "all" ? 1 : 2 }}>
            <button
              className={mode === "you" ? "on" : ""}
              onClick={() => setMode("you")}
            >
              Za tebe
            </button>
            <button
              className={mode === "all" ? "on" : ""}
              onClick={() => setMode("all")}
            >
              Sve
            </button>
            <button
              className={mode === "hit" ? "on" : ""}
              onClick={() => setMode("hit")}
            >
              Hitovi
            </button>
          </div>
        )}
        {shelf === "last" && (
          <p className="hint">
            Na popustu, tvoja veličina je još tu — ali ostalo je samo par
            komada.
          </p>
        )}

        {(showSearch || q) && (
          <label className="search">
            <IconSearch size={19} />
            <input
              autoFocus={showSearch && !q}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Traži: patike, Nike, kaput…"
              enterKeyHint="search"
              type="search"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              aria-label="Pretraga"
            />
            {q && (
              <button
                className="ghost icon"
                onClick={() => setQ("")}
                aria-label="Obriši"
              >
                <IconX size={17} />
              </button>
            )}
          </label>
        )}

        {
          <CatRail
            base={base}
            selected={cats}
            onChange={(v) => upd("cat", v.join(","))}
          />
        }

        {
          <div className="toolbar">
            {trendKey && (
              <button className="tool on" onClick={() => upd("trend", "")}>
                {trendName} <IconX size={15} />
              </button>
            )}
            <button
              className={"tool" + (nFilters ? " on" : "")}
              onClick={() => setSheet(true)}
            >
              <IconAdjustmentsHorizontal size={18} /> Filteri
              {nFilters > 0 && <span className="count">{nFilters}</span>}
            </button>
            {["30", "50", "70"].map((d) => (
              <button
                key={d}
                className={"tool" + (disc === d ? " on" : "")}
                onClick={() => upd("disc", disc === d ? "" : d)}
              >
                −{d}%+
              </button>
            ))}
            <button
              className={"tool" + (sp.get("honest") ? " on" : "")}
              onClick={() => upd("honest", sp.get("honest") ? "" : "1")}
              title="Sakrij popuste za koje smo videli da cena nije zaista bila viša"
            >
              <IconRosetteDiscountCheck size={18} /> Bez lažnih
            </button>
            {mode === "all" && (
              <label className="tool sort">
                <IconArrowsSort size={18} />
                <select
                  value={sort}
                  onChange={(e) =>
                    upd("sort", e.target.value === "top" ? "" : e.target.value)
                  }
                  aria-label="Sortiranje"
                >
                  {SORTS.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        }
      </section>

      <div className="stream">
        {segments.map((seg, k) => (
          <div key={k} className="seg-block">
            <Masonry items={seg} cols={cols} start={k * SEG} />
            {blocks[k]}
          </div>
        ))}
        {loading && (
          <section className="grid">
            <CardSkeleton n={items.length ? cols : cols * 2} />
          </section>
        )}
      </div>
      {!loading && items.length === 0 && (
        <Empty
          shelf={mode === "hit" ? "hit" : shelf}
          collecting={!!meta && meta.sale === 0}
          filtered={nFilters > 0 || cats.length > 0 || !!sp.get("q") || !!disc}
          onReset={() => {
            const n = new URLSearchParams();
            if (mode === "hit") n.set("hit", "1");
            setSp(n, { replace: true });
          }}
          onAll={() => setMode("all")}
        />
      )}
      <div ref={sentinel} className="sentinel" />
      {done && items.length > 0 && (
        <p className="end">
          To je sve za sada. Nove cene stižu dva puta dnevno.
        </p>
      )}

      {sheet &&
        createPortal(
          <FilterSheet onClose={() => setSheet(false)} base={base} />,
          document.body,
        )}
    </div>
  );
}

function Empty({
  shelf,
  collecting,
  filtered,
  onReset,
  onAll,
}: {
  shelf: string;
  collecting: boolean;
  filtered: boolean;
  onReset: () => void;
  onAll: () => void;
}) {
  return (
    <div className="empty rise">
      <h3>
        {collecting
          ? "Skupljamo cene…"
          : shelf === "last"
            ? "Nema poslednjih komada"
            : shelf === "hit"
              ? filtered ? "Ovde nema hitova" : "Hitovi se tek skupljaju"
              : "Ništa ne odgovara filterima"}
      </h3>
      <p>
        {collecting
          ? "Prvo prikupljanje iz svih prodavnica traje oko sat vremena. Stvari se pojavljuju postepeno — osveži stranicu malo kasnije."
          : shelf === "last"
            ? "Trenutno nijedna stvar na popustu nije pri kraju u tvojoj veličini."
            : shelf === "hit"
              ? filtered
                ? "U ovoj kategoriji trenutno nema traženih stvari u tvojoj veličini."
                : "Ovde su najtraženije stvari i najjači popusti u tvojoj veličini. Čim ih bude — pojaviće se."
              : "Probaj da skloniš neki filter ili promeniš veličinu."}
      </p>
      {!collecting && filtered && (
        <button className="primary" onClick={onReset}>
          Poništi filtere
        </button>
      )}
      {!collecting && !filtered && (
        <button className="primary" onClick={onAll}>
          Sve ponude
        </button>
      )}
    </div>
  );
}
