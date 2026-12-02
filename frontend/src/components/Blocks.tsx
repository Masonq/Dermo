import { IconArrowRight, IconFlame } from '@tabler/icons-react'
import { Link } from 'react-router-dom'
import { focus, rsdShort, type Card } from '../api'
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
