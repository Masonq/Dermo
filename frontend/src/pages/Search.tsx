import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { IconAdjustmentsHorizontal, IconX } from '@tabler/icons-react'
import { get, qs, type Card } from '../api'
import { num, useT, type Key } from '../i18n'
import SearchBox from '../components/SearchBox'
import { Grid } from '../components/ProductCard'
import { useMeta } from './Home'

const SORTS = ['popular', 'cheap', 'expensive', 'discount', 'spread'] as const

export default function Search() {
  const t = useT()
  const meta = useMeta()
  const [sp, setSp] = useSearchParams()
  const q = sp.get('q') || ''
  const brand = sp.get('brand') || ''
  const cat = sp.get('cat') || ''
  const sort = sp.get('sort') || 'popular'
  const multi = sp.get('multi') === '1'
  const sale = sp.get('sale') === '1'
  const [items, setItems] = useState<Card[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [filters, setFilters] = useState(false)

  const key = qs({ q, brand, cat, sort, multi, sale })
  useEffect(() => {
    setPage(1)
    setLoading(true)
    get<{ total: number; items: Card[] }>(`/api/search${key}`)
      .then((r) => { setItems(r.items); setTotal(r.total) })
      .catch(() => { setItems([]); setTotal(0) })
      .finally(() => setLoading(false))
  }, [key])

  const loadMore = () => {
    const n = page + 1
    setLoading(true)
    get<{ total: number; items: Card[] }>(`/api/search${key}${key ? '&' : '?'}page=${n}`)
      .then((r) => { setItems((x) => [...x, ...r.items]); setPage(n) })
      .finally(() => setLoading(false))
  }

  const set = (k: string, v: string) => {
    const n = new URLSearchParams(sp)
    if (v) n.set(k, v); else n.delete(k)
    setSp(n, { replace: true })
  }

  const active = [brand && { k: 'brand', label: brand }, cat && { k: 'cat', label: t(('cat_' + cat) as Key) }].filter(Boolean) as { k: string; label: string }[]

  return (
    <div className="search-page">
      <div className="search-top"><SearchBox initial={q} /></div>

      <div className="toolbar">
        <button className={'chip' + (filters ? ' on' : '')} onClick={() => setFilters((x) => !x)}>
          <IconAdjustmentsHorizontal size={17} /> {t('brands')} / {t('categories')}
        </button>
        <button className={'chip' + (multi ? ' on' : '')} onClick={() => set('multi', multi ? '' : '1')}>{t('onlyMulti')}</button>
        <button className={'chip' + (sale ? ' on' : '')} onClick={() => set('sale', sale ? '' : '1')}>{t('onlySale')}</button>
        {active.map((a) => (
          <button key={a.k} className="chip on" onClick={() => set(a.k, '')}>{a.label} <IconX size={14} /></button>
        ))}
        <label className="sort">
          <span className="muted">{t('sort')}</span>
          <select value={sort} onChange={(e) => set('sort', e.target.value === 'popular' ? '' : e.target.value)}>
            {SORTS.map((s) => <option key={s} value={s}>{t(('sort_' + s) as Key)}</option>)}
          </select>
        </label>
      </div>

      {filters && meta && (
        <div className="filters">
          <div className="filters-group">
            <h4>{t('categories')}</h4>
            <div className="chips">
              <button className={'chip' + (!cat ? ' on' : '')} onClick={() => set('cat', '')}>{t('all')}</button>
              {meta.categories.map((c) => (
                <button key={c.slug} className={'chip' + (cat === c.slug ? ' on' : '')} onClick={() => set('cat', c.slug)}>
                  {t(('cat_' + c.slug) as Key)} <small>{c.count}</small>
                </button>
              ))}
            </div>
          </div>
          <div className="filters-group">
            <h4>{t('brands')}</h4>
            <div className="chips">
              <button className={'chip' + (!brand ? ' on' : '')} onClick={() => set('brand', '')}>{t('all')}</button>
              {meta.brands.map((b) => (
                <button key={b.name} className={'chip' + (brand === b.name ? ' on' : '')} onClick={() => set('brand', b.name)}>
                  {b.name} <small>{b.count}</small>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {total !== null && <div className="count muted">{num(total)} {t('results')}</div>}
      {total === 0 && !loading && (
        <div className="empty"><h3>{t('nothing')}</h3><p className="muted">{t('nothingSub')}</p></div>
      )}
      <Grid items={items} />
      {total !== null && items.length < total && (
        <div className="center pad"><button className="btn" onClick={loadMore} disabled={loading}>{t('more')}</button></div>
      )}
    </div>
  )
}
