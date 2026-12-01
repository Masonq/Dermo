import { Link } from 'react-router-dom'
import type { Card } from '../api'
import { rsd, num, useT } from '../i18n'
import Img from './Img'

export default function ProductCard({ p, i = 0 }: { p: Card; i?: number }) {
  const t = useT()
  const diff = p.max && p.min && p.stores > 1 ? p.max - p.min : 0
  return (
    <Link to={`/p/${p.slug}`} className="pcard" style={{ ['--i' as string]: i % 24 }}>
      <div className="pcard-img">
        <Img src={p.image} alt={p.name} />
        {p.discount >= 0.05 && <span className="badge sale">−{Math.round(p.discount * 100)}%</span>}
      </div>
      <div className="pcard-body">
        <div className="pcard-brand">{p.brand}</div>
        <div className="pcard-name">{p.name}</div>
        {p.size && <div className="pcard-size">{p.size}</div>}
        <div className="pcard-foot">
          <div className="pcard-price"><span className="muted">{t('from')}</span> {rsd(p.min)}</div>
          <div className="pcard-meta">
            {p.stores > 1 ? t('inStores', { n: p.stores }) : t('inStore1')}
            {diff >= 100 && <span className="diff">{t('diffBadge', { x: num(diff) })}</span>}
          </div>
        </div>
      </div>
    </Link>
  )
}

export function CardRow({ items }: { items: Card[] }) {
  return (
    <div className="row-scroll">
      {items.map((p, i) => <ProductCard key={p.slug} p={p} i={i} />)}
    </div>
  )
}

export function Grid({ items }: { items: Card[] }) {
  return <div className="grid">{items.map((p, i) => <ProductCard key={p.slug} p={p} i={i} />)}</div>
}
