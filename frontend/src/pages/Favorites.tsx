import { IconHeart, IconMapPin } from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { useMeta } from "../App";
import { Link } from "react-router-dom";
import { api, rsdShort, type Card } from "../api";
import ProductCard, { CardSkeleton } from "../components/ProductCard";
import ShopPlan from "../components/ShopPlan";
import { sizeParams, useFavs, useProfile } from "../state";

export default function Favorites() {
  const favs = useFavs();
  const profile = useProfile();
  const meta = useMeta();
  const [items, setItems] = useState<Card[] | null>(null);
  const [only, setOnly] = useState<"all" | "cheaper" | "shops">(
    () => (new URLSearchParams(location.search).get("v") === "radnje" ? "shops" : "all"),
  );
  const ids = useMemo(() => favs.map((f) => f.id), [favs]);
  const idKey = ids.join(",");

  useEffect(() => {
    if (!ids.length) return setItems([]);
    api
      .items(ids, sizeParams(profile))
      .then((r) => {
        const by = new Map(r.map((c) => [c.id, c]));
        setItems(ids.map((i) => by.get(i)).filter(Boolean) as Card[]);
      })
      .catch(() => setItems([]));
  }, [idKey, profile]); // eslint-disable-line react-hooks/exhaustive-deps

  const saved = new Map(favs.map((f) => [f.id, f.p]));
  const cheaper = (items ?? []).filter((c) => (saved.get(c.id) ?? 0) > c.p);
  const totalSave = cheaper.reduce(
    (a, c) => a + ((saved.get(c.id) ?? 0) - c.p),
    0,
  );
  const shown = only === "cheaper" ? cheaper : (items ?? []);
  const groups: [string, Card[]][] = [];
  if (only !== "shops" && shown.length) groups.push(["", shown]);

  return (
    <div className="feed">
      <section className="feed-head">
        <h1>Omiljeno</h1>
        <p className="sub">
          {favs.length ? (
            <>
              <b>{favs.length}</b> sačuvano
              {cheaper.length > 0 && (
                <span className="good">
                  {" · "}
                  {cheaper.length} pojeftinilo, −{rsdShort(totalSave)} RSD
                </span>
              )}
            </>
          ) : (
            "Ovde čuvaš stvari i vidiš kad pojeftine."
          )}
        </p>
      </section>
      {favs.length === 0 && (
        <div className="empty rise">
          <div className="empty-ic">
            <IconHeart size={30} />
          </div>
          <h3>Još ništa nije sačuvano</h3>
          <p>
            Pritisni srce na stvari — ovde ćeš videti da li je cena pala od
            trenutka kad si je sačuvao.
          </p>
          <Link to="/" className="primary">
            Na ponude
          </Link>
        </div>
      )}
      {favs.length > 0 && (
        <div className="fav-tools">
          <div className="zseg">
            <button
              className={only === "all" ? "on" : ""}
              onClick={() => setOnly("all")}
            >
              Sve <small>{favs.length}</small>
            </button>
            <button
              className={only === "cheaper" ? "on" : ""}
              onClick={() => setOnly("cheaper")}
            >
              Pojeftinilo <small>{cheaper.length}</small>
            </button>
            <button
              className={only === "shops" ? "on" : ""}
              onClick={() => setOnly("shops")}
            >
              <IconMapPin size={15} /> U radnjama
            </button>
          </div>
        </div>
      )}
      {items === null && favs.length > 0 && (
        <section className="grid">
          <CardSkeleton n={Math.min(8, favs.length)} />
        </section>
      )}
      {items &&
        only === "cheaper" &&
        cheaper.length === 0 &&
        favs.length > 0 && (
          <div className="empty rise">
            <h3>Još ništa nije pojeftinilo</h3>
            <p>Čim cena neke sačuvane stvari padne, biće ovde.</p>
          </div>
        )}
      {only === "shops" && items && items.length > 0 && (
        <ShopPlan items={items.filter((c) => c.active !== false)} profile={profile} />
      )}
      {groups.map(([slug, list]) => (
        <section key={slug || "all"} className="fav-group">
          {slug && (
            <h2 className="fav-h">
              {meta?.stores.find((x) => x.slug === slug)?.name ?? slug}{" "}
              <small>{list.length}</small>
            </h2>
          )}
          <div className="grid">
            {list.map((c, i) => (
              <ProductCard
                key={c.id}
                c={c}
                i={i}
                savedPrice={saved.get(c.id)}
                noStore={!!slug}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
