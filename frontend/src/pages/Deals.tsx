import { useEffect, useState } from 'react'
import { get, qs, type Card } from '../api'
import { useT, type Key } from '../i18n'
import { Grid } from '../components/ProductCard'
import { useMeta } from './Home'

export default function Deals() {
  const t = useT()
  const meta = useMeta()
  const [cat, setCat] = useState('')
  const [items, setItems] = useState<Card[] | null>(null)
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(true)

  useEffect(() => {
    setItems(null); setPage(1)
    get<{ items: Card[] }>(`/api/deals${qs({ cat, limit: 36 })}`).then((r) => { setItems(r.items); setMore(r.items.length === 36) })
  }, [cat])

  const next = () => {
    const n = page + 1
    get<{ items: Card[] }>(`/api/deals${qs({ cat, limit: 36, page: n })}`).then((r) => {
      setItems((x) => [...(x || []), ...r.items]); setPage(n); setMore(r.items.length === 36)
    })
  }

  return (
    <div className="deals">
      <h1 className="page-title">{t('dealsTitle')}</h1>
      {meta && (
        <div className="chips">
          <button className={'chip' + (!cat ? ' on' : '')} onClick={() => setCat('')}>{t('all')}</button>
          {meta.categories.map((c) => (
            <button key={c.slug} className={'chip' + (cat === c.slug ? ' on' : '')} onClick={() => setCat(c.slug)}>{t(('cat_' + c.slug) as Key)}</button>
          ))}
        </div>
      )}
      {items && items.length === 0 && <div className="empty"><h3>{t('nothing')}</h3></div>}
      {items && <Grid items={items} />}
      {items && more && <div className="center pad"><button className="btn" onClick={next}>{t('more')}</button></div>}
    </div>
  )
}
