import { IconHeart, IconHeartFilled, IconRosetteDiscountCheckFilled } from '@tabler/icons-react'
import { memo, useState } from 'react'
import { Link } from 'react-router-dom'
import { rsdShort, type Card } from '../api'
import { useMeta } from '../App'
import { toggleFav, useFavs } from '../state'
import { ev, learn } from '../track'

export function StoreTag({ slug, brand = '' }: { slug: string; brand?: string }) {
  const meta = useMeta()
  const st = meta?.stores.find((s) => s.slug === slug)
  if (st && brand && st.name.toLowerCase() === brand.toLowerCase()) return null
  return (
    <span className="store" style={{ ['--c' as string]: st?.color ?? '#111' }}>
      {st?.name ?? slug}
    </span>
  )
}

export function FavButton({ id, price, big = false, card }: { id: number; price: number; big?: boolean; card?: Card }) {
  const favs = useFavs()
  const on = favs.some((f) => f.id === id)
  const [pop, setPop] = useState(0)
  return (
    <button
      className={'fav' + (on ? ' on' : '') + (big ? ' big' : '')}
      aria-label={on ? 'Ukloni iz omiljenih' : 'Sačuvaj u omiljene'}
      aria-pressed={on}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        const added = toggleFav(id, price)
        if (added) {
          ev('fav', id)
          if (card) learn(card, true)
        }
        setPop((x) => x + 1)
      }}
    >
      <span key={pop} className={pop ? 'pop' : ''}>
        {on ? <IconHeartFilled size={big ? 22 : 18} /> : <IconHeart size={big ? 22 : 18} stroke={2} />}
      </span>
    </button>
  )
}

const RATIOS = ['3 / 4', '3 / 4', '2 / 3', '4 / 5', '3 / 4', '2 / 3']

function ProductCard({ c, i = 0, savedPrice, varied = false }: { c: Card; i?: number; savedPrice?: number; varied?: boolean }) {
  const [loaded, setLoaded] = useState(false)
  const gone = c.active === false || c.sale === false
  const cheaper = savedPrice && c.p < savedPrice
  return (
    <Link
      to={`/p/${c.id}`}
      className={'card' + (gone ? ' gone' : '')}
      style={{ ['--i' as string]: Math.min(i, 12), ['--ar' as string]: varied ? RATIOS[c.id % RATIOS.length] : '3 / 4' }}
    >
      <div className={'ph' + (loaded ? ' ok' : '') + (c.fit ? ' contain' : '')}>
        {c.i && <img src={c.i} alt={c.t} loading="lazy" decoding="async" onLoad={() => setLoaded(true)} />}
        {c.i2 && <img className="alt" src={c.i2} alt="" loading="lazy" decoding="async" />}
        {c.d > 0 && !gone && <span className="badge">−{c.d}%</span>}
        {c.h === 'real' && !gone && (
          <span className="honest" title="Proverili smo: cena je zaista bila viša">
            <IconRosetteDiscountCheckFilled size={15} /> Pravi popust
          </span>
        )}
        {c.low && !gone && <span className="last">Poslednji komadi</span>}
        {c.hit && !gone && <span className="hitb">Hit</span>}
        <FavButton id={c.id} price={c.p} card={c} />
      </div>
      <div className="meta">
        <div className="row1">
          <span className="brand-n">{c.b}</span>
          <StoreTag slug={c.s} brand={c.b} />
        </div>
        <div className="title">{c.t}</div>
        <div className="prices">
          <b className={c.o && !gone ? 'sale' : ''}>{rsdShort(c.p)}</b>
          {c.o && !gone && <s>{rsdShort(c.o)}</s>}
          <span className="cur">RSD</span>
        </div>
        {cheaper && <div className="drop">Pojeftinilo za {rsdShort(savedPrice - c.p)} RSD</div>}
        {gone && <div className="drop muted">{c.active === false ? 'Više nije u prodaji' : 'Popust je završen'}</div>}
      </div>
    </Link>
  )
}

export default memo(ProductCard)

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
  )
}
