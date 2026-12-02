import { IconBuildingStore, IconCurrentLocation, IconNavigation, IconWorld, IconChevronDown } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api, focus, rsdShort, type Card, type Place, type Plan } from "../api";
import { useMeta } from "../App";
import type { Profile } from "../state";

/** Favourites laid out by where they physically are: one card per place (a mall, a street), the fewest
 *  places that cover everything first, then the rest; what is only online at the end. */
export default function ShopPlan({ items, profile }: { items: Card[]; profile: Profile | null }) {
  const meta = useMeta();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [err, setErr] = useState(false);
  const [city, setCity] = useState("");
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  const [others, setOthers] = useState(false);
  const byId = useMemo(() => new Map(items.map((c) => [c.id, c])), [items]);
  const idKey = items.map((c) => c.id).join(",");

  useEffect(() => {
    setPlan(null);
    setErr(false);
    api
      .plan({ ids: items.map((c) => c.id), letter: profile?.letter ?? "", shoe: profile?.shoe ?? "", waist: profile?.waist ?? "" })
      .then(setPlan)
      .catch(() => setErr(true));
  }, [idKey, profile?.letter, profile?.shoe, profile?.waist]); // eslint-disable-line react-hooks/exhaustive-deps

  // cities by how many of your things are there
  const cities = useMemo(() => {
    const m = new Map<string, Set<number>>();
    for (const p of plan?.places ?? []) {
      const s = m.get(p.city) ?? new Set<number>();
      p.ids.forEach((i) => s.add(i));
      m.set(p.city, s);
    }
    return [...m.entries()].map(([c, s]) => ({ c, n: s.size })).sort((a, b) => b.n - a.n);
  }, [plan]);
  const cur = city || (cities.find((x) => x.c === "Beograd") ? "Beograd" : cities[0]?.c ?? "");

  const { route, rest, covered } = useMemo(() => {
    const here = (plan?.places ?? []).filter((p) => p.city === cur);
    const d = (p: Place) => (me && p.lat && p.lng ? km(me, { lat: p.lat, lng: p.lng }) : 0);
    // fewest places for everything in this city; ties go to the closer one
    const left = new Set(here.flatMap((p) => p.ids));
    const covered = left.size;
    const route: Place[] = [];
    while (left.size) {
      let best: Place | null = null;
      let bestN = 0;
      for (const p of here) {
        if (route.includes(p)) continue;
        const n = p.ids.filter((i) => left.has(i)).length;
        if (n > bestN || (n === bestN && best && d(p) < d(best))) {
          best = p;
          bestN = n;
        }
      }
      if (!best || !bestN) break;
      route.push(best);
      best.ids.forEach((i) => left.delete(i));
    }
    if (me && route.length > 1) route.sort((a, b) => d(a) - d(b));
    const rest = here.filter((p) => !route.includes(p)).sort((a, b) => (me ? d(a) - d(b) : b.ids.length - a.ids.length));
    return { route, rest, covered };
  }, [plan, cur, me]);

  const locate = () => {
    if (!navigator.geolocation) return;
    setLocBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
        setMe(pos);
        setLocBusy(false);
        // the city you are in
        let best = "",
          bd = 1e9;
        for (const pl of plan?.places ?? [])
          if (pl.lat && pl.lng) {
            const x = km(pos, { lat: pl.lat, lng: pl.lng });
            if (x < bd) (bd = x), (best = pl.city);
          }
        if (best) setCity(best);
      },
      () => setLocBusy(false),
      { timeout: 8000, maximumAge: 600000 },
    );
  };

  if (err)
    return (
      <div className="empty rise">
        <h3>Radnje trenutno ne odgovaraju</h3>
        <p>Pokušaj ponovo za par minuta.</p>
      </div>
    );
  if (!plan)
    return (
      <div className="sp">
        <div className="sp-hero sk">
          <div className="sp-scan">
            <IconBuildingStore size={26} />
          </div>
          <b>Proveravamo radnje…</b>
          <span>Pitamo prodavnice gde je {items.length} {items.length === 1 ? "tvoja stvar" : "tvojih stvari"} u tvojoj veličini</span>
        </div>
        {[0, 1].map((i) => (
          <div key={i} className="sp-place sk" />
        ))}
      </div>
    );

  const total = items.length;
  const onlineCards = plan.online.map((i) => byId.get(i)).filter(Boolean) as Card[];
  const noData = [...plan.unsupported, ...plan.failed].map((i) => byId.get(i)).filter(Boolean) as Card[];
  const d = (p: Place) => (me && p.lat && p.lng ? km(me, { lat: p.lat, lng: p.lng }) : null);
  const color = (slug: string) => meta?.stores.find((s) => s.slug === slug)?.color ?? "#888";

  return (
    <div className="sp">
      <div className="sp-hero">
        {covered > 0 ? (
          <>
            <div className="sp-big">
              <b>{covered}</b>
              <span>od {total}</span>
            </div>
            <p>
              {covered === 1 ? "stvar ima" : "stvari ima"} u radnjama · <b>{cur}</b>
              {route.length > 0 && (
                <>
                  {" "}
                  · {route.length === 1 ? "sve na jednom mestu" : `dovoljno je ${route.length} mesta`}
                </>
              )}
            </p>
            {route.length > 1 && (
              <div className="sp-route">
                {route.map((p, k) => (
                  <span key={p.name + p.addr}>
                    <i>{k + 1}</i>
                    {p.name}
                  </span>
                ))}
              </div>
            )}
          </>
        ) : (
          <p>U radnjama trenutno nema tvojih stvari u tvojoj veličini — sve je samo online.</p>
        )}
        <div className="sp-tools">
          {cities.length > 1 && (
            <div className="sp-cities">
              {cities.map((x) => (
                <button key={x.c} className={x.c === cur ? "on" : ""} onClick={() => setCity(x.c)}>
                  {x.c} <small>{x.n}</small>
                </button>
              ))}
            </div>
          )}
          {covered > 0 && (
            <button className={"is-near" + (me ? " on" : "")} onClick={locate} disabled={locBusy}>
              <IconCurrentLocation size={16} /> {locBusy ? "Tražim…" : me ? "Od mene" : "Najbliže meni"}
            </button>
          )}
        </div>
      </div>

      {route.map((p, k) => (
        <PlaceCard key={p.name + p.addr} p={p} n={k + 1} byId={byId} dist={d(p)} color={color} />
      ))}

      {rest.length > 0 && (
        <>
          <button className={"sp-more" + (others ? " on" : "")} onClick={() => setOthers((v) => !v)}>
            Još {rest.length} {rest.length === 1 ? "mesto" : "mesta"} sa istim stvarima <IconChevronDown size={18} />
          </button>
          {others && rest.map((p) => <PlaceCard key={p.name + p.addr} p={p} byId={byId} dist={d(p)} color={color} />)}
        </>
      )}

      {onlineCards.length > 0 && (
        <section className="sp-online">
          <h3>
            <IconWorld size={19} /> Samo online <small>{onlineCards.length}</small>
          </h3>
          <p>Ovih stvari u tvojoj veličini nema ni u jednoj radnji — poruči ih sa sajta.</p>
          <Strip cards={onlineCards} />
        </section>
      )}
      {noData.length > 0 && (
        <section className="sp-online">
          <h3>
            <IconBuildingStore size={19} /> Bez podataka o radnjama <small>{noData.length}</small>
          </h3>
          <p>{[...new Set(noData.map((c) => meta?.stores.find((s) => s.slug === c.s)?.name ?? c.s))].join(", ")} ne pokazuje stanje po radnjama — proveri u njihovoj aplikaciji.</p>
          <Strip cards={noData} />
        </section>
      )}
    </div>
  );
}

function PlaceCard({
  p,
  n,
  byId,
  dist,
  color,
}: {
  p: Place;
  n?: number;
  byId: Map<number, Card>;
  dist: number | null;
  color: (slug: string) => string;
}) {
  const maps =
    p.lat && p.lng
      ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.addr} ${p.city}`)}`;
  return (
    <section className="sp-place">
      <header>
        {n !== undefined && <i className="sp-n">{n}</i>}
        <div className="sp-title">
          <h3>{p.name}</h3>
          <span>
            {p.name === p.addr ? p.city : p.addr}
            {dist !== null && <em> · {dist < 1 ? `${Math.round(dist * 1000)} m` : `${dist.toFixed(dist < 10 ? 1 : 0)} km`}</em>}
          </span>
        </div>
        <a className="is-go" href={maps} target="_blank" rel="noopener" aria-label={`Put do ${p.name}`}>
          <IconNavigation size={18} />
        </a>
      </header>
      {p.shops.map((sh) => {
        const cards = sh.items.map((x) => ({ c: byId.get(x.id), x })).filter((y) => y.c) as { c: Card; x: { size: string; few: boolean } }[];
        return (
          <div className="sp-shop" key={sh.chain + sh.name}>
            <div className="sp-shop-h">
              <span className="dot" style={{ background: color(sh.slug) }} />
              <b>{sh.name.toLowerCase().includes(sh.chain.toLowerCase().split(" ")[0]) ? sh.name : `${sh.chain} ${sh.name}`}</b>
              <small>
                {cards.length} {cards.length === 1 ? "stvar" : "stvari"}
              </small>
            </div>
            {sh.hours && <p className="sp-hours">{sh.hours}</p>}
            <div className="sp-strip">
              {cards.map(({ c, x }) => (
                <Link key={c.id} to={`/p/${c.id}`} className="sp-item">
                  <span className={"sp-img" + (c.fit || c.sq ? " fit" : "")}>
                    {c.i && <img src={c.i} alt="" loading="lazy" style={focus(c)} />}
                    {x.size && <i>{x.size}</i>}
                    {x.few && <em>Poslednji</em>}
                  </span>
                  <b>{rsdShort(c.p)}</b>
                  <small>{c.b}</small>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Strip({ cards }: { cards: Card[] }) {
  return (
    <div className="sp-strip">
      {cards.map((c) => (
        <Link key={c.id} to={`/p/${c.id}`} className="sp-item">
          <span className={"sp-img" + (c.fit || c.sq ? " fit" : "")}>{c.i && <img src={c.i} alt="" loading="lazy" style={focus(c)} />}</span>
          <b>{rsdShort(c.p)}</b>
          <small>{c.b}</small>
        </Link>
      ))}
    </div>
  );
}

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
