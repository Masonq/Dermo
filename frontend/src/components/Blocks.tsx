import { IconArrowRight, IconCards, IconFlame, IconHanger, IconTrendingUp } from '@tabler/icons-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, focus, rsdShort, type Card, type Trend } from '../api'
import ProductCard from './ProductCard'

/** Big banner: the biggest price drop of the day. */
export function DropOfDay({ c }: { c: Card }) {
  return (
    <Link to={`/p/${c.id}`} className="blk drop-day rise">
      <div className="dd-ph">
        <img src={c.i} alt={c.t} loading="lazy" style={focus(c)} />
      </div>
      <div className="dd-tx">
        <span className="kicker">
          <IconFlame size={16} /> Pad cene dana
        </span>
        <b className="dd-pct">−{c.d}%</b>
        <span className="dd-name">
          {c.b} · {c.t}
        </span>
        <span className="prices">
          <b className="sale">{rsdShort(c.p)}</b>
          {c.o && <s>{rsdShort(c.o)}</s>}
          <span className="cur">RSD</span>
        </span>
        <span className="dd-go">
          Pogledaj <IconArrowRight size={17} />
        </span>
      </div>
    </Link>
  )
}

/** Horizontal shelf of items with a title. */
export function Shelf({ title, icon, items, more }: { title: string; icon?: React.ReactNode; items: Card[]; more?: { to: string; l: string } }) {
  if (!items.length) return null
  return (
    <section className="blk strip">
      <div className="strip-h">
        <h2>
          {icon}
          {title}
        </h2>
        {more && (
          <Link to={more.to} className="u">
            {more.l}
          </Link>
        )}
      </div>
      <div className="strip-row">
        {items.map((c, i) => (
          <ProductCard key={c.id} c={c} i={i} />
        ))}
      </div>
    </section>
  )
}

/** One trend as a shelf, loads its own items. */
export function TrendShelf({ t, base }: { t: Trend; base: URLSearchParams }) {
  const [items, setItems] = useState<Card[]>([])
  useEffect(() => {
    const q = new URLSearchParams()
    for (const k of ['g', 'letter', 'shoe', 'waist']) if (base.get(k)) q.set(k, base.get(k)!)
    q.set('trend', t.k)
    q.set('per', '12')
    api.feed(q).then((r) => setItems(r.items)).catch(() => {})
  }, [t.k]) // eslint-disable-line react-hooks/exhaustive-deps
  return <Shelf title={`Trend: ${t.n}`} icon={<IconTrendingUp size={20} />} items={items} more={{ to: `/?trend=${t.k}`, l: 'Sve' }} />
}

/** Teasers that pull people into Swipe and the outfit builder. */
export function SwipeTeaser({ imgs }: { imgs: string[] }) {
  return (
    <Link to="/swipe" className="blk teaser sw-t rise">
      <div className="tz-stack">
        {imgs.slice(0, 3).map((src, i) => (
          <img key={src} src={src} alt="" loading="lazy" style={{ ['--k' as string]: i }} />
        ))}
      </div>
      <div className="tz-tx">
        <span className="kicker">
          <IconCards size={16} /> Swipe
        </span>
        <b>Desno — sviđa mi se. Levo — dalje.</b>
        <span>Nauči Ulov svom stilu za 30 sekundi i dobij feed „Za tebe“.</span>
        <span className="tz-go">
          Probaj <IconArrowRight size={17} />
        </span>
      </div>
    </Link>
  )
}

export function OutfitTeaser({ imgs }: { imgs: string[] }) {
  return (
    <Link to="/autfit" className="blk teaser of-t rise">
      <div className="tz-grid">
        {imgs.slice(0, 4).map((src) => (
          <img key={src} src={src} alt="" loading="lazy" />
        ))}
      </div>
      <div className="tz-tx">
        <span className="kicker">
          <IconHanger size={16} /> Složi autfit
        </span>
        <b>Ceo look do 8.000 RSD</b>
        <span>Gornji deo, donji deo i obuća sa popusta — u tvojoj veličini.</span>
        <span className="tz-go">
          Složi mi look <IconArrowRight size={17} />
        </span>
      </div>
    </Link>
  )
}
