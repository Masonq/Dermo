import { IconCurrentLocation, IconMapPin, IconNavigation, IconBuildingStore } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type Shop, type Stock } from "../api";

/** Which physical shop of the chain has it in your size — asked live from the shop. */
export default function InStore({
  id,
  chain,
  size,
  setSize,
  chips,
}: {
  id: number;
  chain: string;
  size: string;
  setSize: (s: string) => void;
  chips: boolean; // false: the size list above the buy button already picks the size
}) {
  const [data, setData] = useState<Stock | null>(null);
  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [locBusy, setLocBusy] = useState(false);
  // ask the shop only when the section is about to be seen
  const box = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setNear(true), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [near, data]);

  useEffect(() => {
    if (!near) return;
    let live = true;
    setLoading(true);
    api
      .stock(id, size)
      .then((d) => {
        if (!live) return;
        setData(d);
        // the shop names sizes its own way — pick the closest one if ours isn't there
        if (d.ok && !d.size && d.sizes?.length === 1) setSize(d.sizes[0]);
        else if (d.ok && !d.size && size && d.sizes?.length) {
          const n = d.sizes.find((s) => s === size.toUpperCase() || parseFloat(s) === parseFloat(size));
          if (n && n !== size) setSize(n);
        }
      })
      .catch(() => live && setData({ ok: false }))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [id, size, near]); // eslint-disable-line react-hooks/exhaustive-deps

  const stores = useMemo(() => {
    const list = [...(data?.stores ?? [])];
    if (me)
      return list
        .map((s) => ({ ...s, km: s.lat && s.lng ? dist(me, { lat: s.lat, lng: s.lng }) : 9999 }))
        .sort((a, b) => a.km - b.km);
    // Belgrade first, then the other cities
    return list.sort((a, b) => (a.city === "Beograd" ? 0 : 1) - (b.city === "Beograd" ? 0 : 1) || a.city.localeCompare(b.city, "sr"));
  }, [data, me]);

  const locate = () => {
    if (!navigator.geolocation) return;
    setLocBusy(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setMe({ lat: p.coords.latitude, lng: p.coords.longitude });
        setLocBusy(false);
      },
      () => setLocBusy(false),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 },
    );
  };

  if (data?.unsupported)
    return (
      <section className="instore" ref={box}>
        <h3>
          <IconBuildingStore size={20} /> U radnjama
        </h3>
        <p className="is-note">{chain} ne pokazuje stanje po radnjama — proveri u njihovoj aplikaciji.</p>
      </section>
    );

  const sizes = data?.sizes ?? [];
  const picked = data?.size || "";
  return (
    <section className="instore" ref={box}>
      <div className="is-head">
        <h3>
          <IconBuildingStore size={20} /> Gde ima u radnjama
        </h3>
        {stores.length > 1 && (
          <button className={"is-near" + (me ? " on" : "")} onClick={locate} disabled={locBusy}>
            <IconCurrentLocation size={16} /> {locBusy ? "Tražim…" : me ? "Najbliže" : "Najbliže meni"}
          </button>
        )}
      </div>

      {chips && sizes.length > 1 && (
        <div className="is-sizes">
          {sizes.map((s) => (
            <button key={s} className={s === picked || (!picked && s === size) ? "on" : ""} onClick={() => setSize(s)}>
              {s}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="is-list">
          {[0, 1].map((i) => (
            <div key={i} className="is-row sk" />
          ))}
          <p className="is-note">Pitamo {chain} za stanje u radnjama…</p>
        </div>
      ) : !data?.ok ? (
        <p className="is-note">Radnje trenutno ne odgovaraju — pokušaj malo kasnije.</p>
      ) : sizes.length === 0 ? (
        <p className="is-note">Ova stvar se prodaje samo online.</p>
      ) : !picked && !size ? (
        <p className="is-note">Izaberi veličinu{chips ? "" : " gore"} da vidiš u kojoj radnji je ima.</p>
      ) : !picked ? (
        <p className="is-note">
          Veličina <b>{size}</b> trenutno nije ni u jednoj radnji.
        </p>
      ) : stores.length === 0 ? (
        <p className="is-note">
          Veličina <b>{picked}</b> trenutno nije ni u jednoj radnji.
        </p>
      ) : (
        <>
          <p className="is-sub">
            Veličina <b>{picked}</b> · {stores.length} {plural(stores.length)} · stanje iz {chain} upravo sada
          </p>
          <div className="is-list">
            {stores.map((s, i) => (
              <Row key={s.name + s.addr} s={s} chain={chain} i={i} km={"km" in s ? (s.km as number) : undefined} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function Row({ s, chain, i, km }: { s: Shop; chain: string; i: number; km?: number }) {
  const title = s.name.toLowerCase().includes(chain.toLowerCase().split(" ")[0]) ? s.name : `${chain} ${s.name}`;
  const maps =
    s.lat && s.lng
      ? `https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${title} ${s.addr} ${s.city}`)}`;
  return (
    <div className="is-row" style={{ ["--i" as string]: i }}>
      <span className="is-pin">
        <IconMapPin size={18} />
      </span>
      <div className="is-info">
        <b>{title}</b>
        <span>
          {[s.addr, s.city].filter(Boolean).join(", ")}
          {km !== undefined && km < 9999 && <em> · {km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0)} km`}</em>}
        </span>
        {s.hours && <small>{s.hours}</small>}
        {s.few && <i className="is-few">Poslednji komadi</i>}
      </div>
      <a className="is-go" href={maps} target="_blank" rel="noopener" aria-label={`Put do ${title}`}>
        <IconNavigation size={18} />
      </a>
    </div>
  );
}

const plural = (n: number) => (n % 10 === 1 && n % 100 !== 11 ? "radnja" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? "radnje" : "radnji");

function dist(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
