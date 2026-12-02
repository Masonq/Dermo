import {
  IconAlertTriangle,
  IconArrowLeft,
  IconArrowUpRight,
  IconBrandInstagram,
  IconHourglassLow,
  IconInfoCircle,
  IconRosetteDiscountCheckFilled,
  IconShare,
} from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, rsd, rsdShort, type Item } from "../api";
import Gallery from "../components/Gallery";
import InStore from "../components/InStore";
import ProductCard, { FavButton, StoreTag } from "../components/ProductCard";
import { sizeParams, useProfile } from "../state";
import { ev, visitor } from "../track";

export default function Product() {
  const { id } = useParams();
  const profile = useProfile();
  const nav = useNavigate();
  const [it, setIt] = useState<Item | null>(() => api.peekItem(Number(id), sizeParams(profile)));
  const [err, setErr] = useState(false);
  const [copied, setCopied] = useState("");
  const [storyBusy, setStoryBusy] = useState(false);

  useEffect(() => {
    // already prefetched (finger touched the card): draw it in the first frame, no skeleton
    setIt(api.peekItem(Number(id), sizeParams(profile)));
    setErr(false);
    api
      .item(Number(id), sizeParams(profile))
      .then(setIt)
      .catch(() => setErr(true));
  }, [id, profile]);
  useEffect(() => {
    if (!id) return;
    ev("view", Number(id));
    // stayed on the item for a while = real interest
    const t = setTimeout(() => ev("dwell", Number(id)), 8000);
    return () => clearTimeout(t);
  }, [id]);

  useEffect(() => {
    if (it) document.title = `${it.b} ${it.t} −${it.d}% — Snizz`;
    return () => {
      document.title = "Snizz — svi popusti u tvojoj veličini";
    };
  }, [it]);

  const mine = useMemo(() => {
    if (!profile || !it) return "";
    if (it.kind === "shoe")
      return profile.shoe ? `S:${Number(profile.shoe)}` : "";
    if (it.kind === "jeans" && profile.waist) return `W:${profile.waist}`;
    if (it.kind === "none") return "";
    return profile.letter ? `L:${profile.letter}` : "";
  }, [profile, it]);

  const [pick, setPick] = useState("");
  const shopSize =
    pick ||
    it?.sizes.find((s) => mine && s.t.includes(mine))?.l ||
    (it?.kind === "shoe" ? profile?.shoe : it?.kind === "jeans" ? profile?.waist : it?.kind === "letter" ? profile?.letter : "") ||
    "";

  if (err)
    return (
      <div className="empty">
        <h3>Ova stvar više nije dostupna</h3>
        <Link to="/" className="primary">
          Nazad na ponude
        </Link>
      </div>
    );
  if (!it) return <ProductSkeleton />;

  const imgs = it.imgs?.length ? it.imgs : [it.i, it.i2].filter(Boolean);
  const save = it.o ? it.o - it.p : 0;
  const story = async () => {
    setStoryBusy(true);
    ev("share", it.id);
    try {
      const r = await fetch(`/api/share/${it.id}.png`);
      const blob = await r.blob();
      const file = new File([blob], `snizz-${it.id}.png`, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `${it.b} ${it.t}`,
          text: location.href,
        });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        setCopied("Slika je sačuvana — dodaj je u Stories");
        setTimeout(() => setCopied(""), 2600);
      }
    } catch {
      /* cancelled */
    } finally {
      setStoryBusy(false);
    }
  };
  const share = async () => {
    const url = location.href;
    const text = `${it.b} ${it.t} — ${rsd(it.p)} (−${it.d}%)`;
    try {
      if (navigator.share) await navigator.share({ title: text, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied("Link je kopiran");
        setTimeout(() => setCopied(""), 1800);
      }
    } catch {
      /* cancelled */
    }
  };

  return (
    <div className="pdp rise">
      <div className="pdp-bar">
        <button
          className="ghost icon"
          onClick={() => (history.length > 1 ? nav(-1) : nav("/"))}
          aria-label="Nazad"
        >
          <IconArrowLeft size={22} />
        </button>
        <div className="grow" />
        <button className="ghost icon" onClick={share} aria-label="Podeli">
          <IconShare size={21} />
        </button>
        <span className="pdp-topfav">
          <FavButton id={it.id} price={it.p} big card={it} />
        </span>
      </div>
      {copied && <div className="toast">{copied}</div>}
      <div className="pdp-grid">
        <Gallery
          contain={!!(it.fit || it.sq)}
          imgs={imgs}
          alt={`${it.b} ${it.t}`}
          badge={it.d > 0 && it.sale ? `−${it.d}%` : undefined}
        />

        <div className="info">
          <div className="row1">
            <span className="brand-n lg">{it.b}</span>
            <StoreTag slug={it.s} brand={it.b} />
          </div>
          <h1>{it.t}</h1>
          <div className="pdp-price">
            <b className={it.o && it.sale ? "sale" : ""}>{rsd(it.p)}</b>
            {it.o && it.sale && <s>{rsd(it.o)}</s>}
          </div>
          {save > 0 && it.sale && <p className="save">Ušteda {rsd(save)}</p>}
          {!it.active && (
            <p className="warn">Ove stvari više nema u prodavnici.</p>
          )}
          {it.active && !it.sale && (
            <p className="warn">Popust je završen — cena je vraćena.</p>
          )}

          <Honest it={it} />

          {it.others?.length > 0 && (
            <div className="shops">
              <h3>Ista stvar u drugim prodavnicama</h3>
              <div className="shop-row cur">
                <span className="sn">{it.store.name}</span>
                <b>{rsd(it.p)}</b>
                <span className="tag">
                  {it.others.every((o) => o.p >= it.p)
                    ? "Najjeftinije"
                    : "Ovde"}
                </span>
              </div>
              {it.others.map((o) => (
                <a
                  key={o.id}
                  className="shop-row"
                  href={`/go/${o.id}?v=${visitor}`}
                  target="_blank"
                  rel="noopener"
                >
                  <span className="sn">{o.sn}</span>
                  <b className={o.p < it.p ? "lower" : ""}>{rsd(o.p)}</b>
                  <span className="go">
                    {o.p < it.p
                      ? `${rsdShort(it.p - o.p)} jeftinije`
                      : o.p > it.p
                        ? `${rsdShort(o.p - it.p)} skuplje`
                        : "ista cena"}
                    <IconArrowUpRight size={16} />
                  </span>
                </a>
              ))}
            </div>
          )}

          {it.kind !== "none" && (
            <div className="sizes">
              <h3>
                Veličine
                {!it.known && (
                  <span className="muted">
                    {" "}
                    — proverite na sajtu prodavnice
                  </span>
                )}
              </h3>
              {it.known && (
                <div className="sz-list">
                  {it.sizes.map((s) => (
                    <button
                      key={s.l}
                      onClick={() => setPick(s.l)}
                      className={
                        "szc q" +
                        s.q +
                        (mine && s.t.includes(mine) ? " mine" : "") +
                        (s.l === shopSize ? " pick" : "")
                      }
                      title={
                        s.q === 0
                          ? "Nema na stanju"
                          : s.q === 1
                            ? "Poslednji komadi"
                            : "Ima na stanju"
                      }
                    >
                      {s.l}
                    </button>
                  ))}
                </div>
              )}
              {it.low && (
                <p className="lowmsg">
                  <IconHourglassLow size={17} /> Tvoja veličina — poslednji
                  komadi
                </p>
              )}
            </div>
          )}

          <a
            className="primary big buy"
            href={`/go/${it.id}?v=${visitor}`}
            target="_blank"
            rel="noopener"
          >
            Kupi u {it.store.name} <IconArrowUpRight size={20} />
          </a>
          <InStore
            key={it.id}
            id={it.id}
            chain={it.store.name}
            size={shopSize}
            setSize={setPick}
            chips={!(it.kind !== "none" && it.known)}
          />
          {createPortal(
            <div className="buybar">
              <FavButton id={it.id} price={it.p} big card={it} />
              <a
                className="bb-go"
                href={`/go/${it.id}?v=${visitor}`}
                target="_blank"
                rel="noopener"
              >
                <span>
                  Kupi u {it.store.name}
                  <small>{rsd(it.p)}</small>
                </span>
                <IconArrowUpRight size={22} />
              </a>
            </div>,
            document.body,
          )}
          <button className="ig-share" onClick={story} disabled={storyBusy}>
            <IconBrandInstagram size={20} />{" "}
            {storyBusy ? "Pravimo sliku…" : "Podeli u Stories"}
          </button>
          <p className="fine">
            Kupovina, dostava i povrat — na sajtu prodavnice. Snizz ne naplaćuje
            ništa.
          </p>

          {it.hist.length > 1 && <History it={it} />}
        </div>
      </div>

      {it.similar.length > 0 && (
        <section className="strip pdp-sim">
          <div className="strip-h">
            <h2>Slično na popustu</h2>
          </div>
          <div className="strip-row">
            {it.similar.map((c, i) => (
              <ProductCard key={c.id} c={c} i={i} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Honest({ it }: { it: Item }) {
  if (!it.sale) return null;
  if (it.h === "real")
    return (
      <div className="hbox real">
        <IconRosetteDiscountCheckFilled size={22} />
        <div>
          <b>Pravi popust</b>
          <p>
            {it.shop_low30 && it.shop_low30 > it.p
              ? `Najniža cena u poslednjih 30 dana pre akcije bila je ${rsd(it.shop_low30)}.`
              : "Pratili smo cenu: pre akcije je zaista bila viša."}
          </p>
        </div>
      </div>
    );
  if (it.h === "fake")
    return (
      <div className="hbox fake">
        <IconAlertTriangle size={22} />
        <div>
          <b>Sumnjiv popust</b>
          <p>
            {it.shop_low30 && it.shop_low30 <= it.p * 1.05
              ? `I pre akcije cena je bila oko ${rsd(it.shop_low30)} — popust je manji nego što piše.`
              : "Nismo videli da je ova stvar ikada koštala precrtanu cenu."}
          </p>
        </div>
      </div>
    );
  return (
    <div className="hbox new">
      <IconInfoCircle size={22} />
      <div>
        <b>Proveravamo popust</b>
        <p>
          Cenu ove stvari pratimo od{" "}
          {new Date(it.first).toLocaleDateString("sr-RS").replace(/\.$/, "")}.
          Kad skupimo dovoljno istorije, reći ćemo da li je popust pravi.
        </p>
      </div>
    </div>
  );
}

function History({ it }: { it: Item }) {
  const pts = it.hist;
  const vals = pts.map((p) => p[1]);
  const top = Math.max(...vals, it.o ?? 0);
  const bot = Math.min(...vals);
  const span = Math.max(1, top - bot);
  const W = 320;
  const H = 90;
  const x = (i: number) =>
    pts.length === 1 ? W / 2 : (i / (pts.length - 1)) * W;
  const y = (v: number) => 8 + (1 - (v - bot) / span) * (H - 16);
  const d = pts
    .map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p[1]).toFixed(1)}`)
    .join(" ");
  return (
    <div className="hist">
      <h3>Istorija cene</h3>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        aria-label="Grafik cene"
      >
        <path d={d + ` L${W},${H} L0,${H} Z`} className="area" />
        <path d={d} className="ln" />
      </svg>
      <div className="hist-l">
        <span>{new Date(pts[0][0]).toLocaleDateString("sr-RS")}</span>
        <span>
          min {rsdShort(bot)} · max {rsdShort(Math.max(...vals))}
        </span>
        <span>danas</span>
      </div>
    </div>
  );
}

function ProductSkeleton() {
  // same frame as the real page: bar, photo, brand, title, price, sizes, button
  return (
    <div className="pdp">
      <div className="pdp-bar">
        <span className="sk-dot" />
        <div className="grow" />
        <span className="sk-dot" />
      </div>
      <div className="pdp-grid">
        <div className="gallery">
          <div className="g-main sk" />
        </div>
        <div className="info sk-info">
          <div className="line w40" />
          <div className="line w80 tall" />
          <div className="line w40 xl" />
          <div className="sk-chips">
            {[0, 1, 2, 3, 4].map((i) => (
              <span key={i} className="line" />
            ))}
          </div>
          <div className="line btn" />
        </div>
      </div>
    </div>
  );
}
