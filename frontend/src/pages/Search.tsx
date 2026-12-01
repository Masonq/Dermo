import { useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { IconAdjustmentsHorizontal, IconX, IconCheck } from '@tabler/icons-react'
import { get, qs, type Card } from '../api'
import { num, rsd, useT, type Key } from '../i18n'
import SearchBox from '../components/SearchBox'
import SearchProgress from '../components/SearchProgress'
import LiveGrid from '../components/LiveGrid'
import { useMeta } from './Home'
import { useMinDuration } from '../fx'

const SORTS = ['popular', 'cheap', 'expensive', 'discount', 'spread'] as const
type Res = { total: number; items: Card[]; best?: { cheap: Card | null; discount: Card | null; popular: Card | null }; range?: [number, number] }
const PRICES: { label: (t: ReturnType<typeof useT>) => string; min?: number; max?: number }[] = [
  { label: (t) => t('priceTo', { x: '1.000' }), max: 1000 },
  { label: () => '1.000 – 2.500', min: 1000, max: 2500 },
  { label: () => '2.500 – 5.000', min: 2500, max: 5000 },
  { label: (t) => t('priceFrom', { x: '5.000' }), min: 5000 },
]

export default function Search() {
  const t = useT()
  const meta = useMeta()
  const [sp, setSp] = useSearchParams()
  const q = sp.get('q') || ''
  const brands = (sp.get('brand') || '').split('|').filter(Boolean)
  const cat = sp.get('cat') || ''
  // Aviasales mechanic: a text search starts from the cheapest
  const defSort = q ? 'cheap' : 'popular'
  const sort = sp.get('sort') || defSort
  const multi = sp.get('multi') === '1'
  const sale = sp.get('sale') === '1'
  const pmin = sp.get('pmin') || ''
  const pmax = sp.get('pmax') || ''
  const [res, setRes] = useState<Res | null>(null)
  const [items, setItems] = useState<Card[]>([])
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [sheet, setSheet] = useState(false)
  // a new query gets the full search stage; filter tweaks a short one
  const lastQ = useRef<string | null>(null)
  const stageMs = lastQ.current === q ? 550 : 1100
  const showProgress = useMinDuration(loading, stageMs)
  // remembered after the results are on screen, so the show plays once per new query
  useEffect(() => { if (!showProgress && !loading) lastQ.current = q }, [showProgress, loading, q])

  const key = qs({ q, brand: brands.join('|'), cat, sort, multi, sale, pmin, pmax })
  useEffect(() => {
    setPage(1); setLoading(true); setRes(null)
    get<Res>(`/api/search${key}`)
      .then((r) => { setRes(r); setItems(r.items) })
      .catch(() => { setRes({ total: 0, items: [] }); setItems([]) })
      .finally(() => setLoading(false))
  }, [key])

  const loadMore = () => {
    const n = page + 1
    get<Res>(`/api/search${key}${key ? '&' : '?'}page=${n}`).then((r) => { setItems((x) => [...x, ...r.items]); setPage(n) })
  }
  const set = (patch: Record<string, string>) => {
    const n = new URLSearchParams(sp)
    for (const [k, v] of Object.entries(patch)) { if (v) n.set(k, v); else n.delete(k) }
    setSp(n, { replace: true })
  }
  const toggleBrand = (b: string) => {
    const next = brands.includes(b) ? brands.filter((x) => x !== b) : [...brands, b]
    set({ brand: next.join('|') })
  }
  const nFilters = brands.length + (cat ? 1 : 0) + (multi ? 1 : 0) + (sale ? 1 : 0) + (pmin || pmax ? 1 : 0)
  const stores = useMemo(() => meta?.stores || [], [meta])
  const best = res?.best

  const filters = (
    <div className="flt">
      <div className="flt-group">
        <label className="check"><input type="checkbox" checked={sale} onChange={() => set({ sale: sale ? '' : '1' })} /><i><IconCheck size={14} stroke={3} /></i>{t('onlySale')}</label>
        <label className="check"><input type="checkbox" checked={multi} onChange={() => set({ multi: multi ? '' : '1' })} /><i><IconCheck size={14} stroke={3} /></i>{t('onlyMulti')}</label>
      </div>
      <div className="flt-group">
        <h4>{t('price')}</h4>
        <div className="flt-chips">
          {PRICES.map((p, i) => {
            const on = pmin === String(p.min || '') && pmax === String(p.max || '')
            return <button key={i} className={'chip sm' + (on ? ' on' : '')} onClick={() => set(on ? { pmin: '', pmax: '' } : { pmin: String(p.min || ''), pmax: String(p.max || '') })}>{p.label(t)}</button>
          })}
        </div>
      </div>
      {meta && (
        <div className="flt-group">
          <h4>{t('categories')}</h4>
          <div className="flt-list">
            {meta.categories.map((c) => (
              <label key={c.slug} className="check radio"><input type="radio" name="cat" checked={cat === c.slug} onChange={() => set({ cat: cat === c.slug ? '' : c.slug })} onClick={() => cat === c.slug && set({ cat: '' })} /><i /><span>{t(('cat_' + c.slug) as Key)}</span></label>
            ))}
          </div>
        </div>
      )}
      {meta && (
        <div className="flt-group">
          <h4>{t('brands')}</h4>
          <div className="flt-list scroll">
            {meta.brands.map((b) => (
              <label key={b.name} className="check"><input type="checkbox" checked={brands.includes(b.name)} onChange={() => toggleBrand(b.name)} /><i><IconCheck size={14} stroke={3} /></i><span>{b.name}</span></label>
            ))}
          </div>
        </div>
      )}
    </div>
  )

  return (
    <div className="search-page">
      <div className="search-top"><SearchBox initial={q} /></div>
      <SearchProgress stores={stores} active={showProgress} q={q} found={res ? res.total : null} ms={stageMs} />

      {!showProgress && best && res && res.total > 0 && (
        <div className="btabs" role="tablist">
          {([
            ['cheap', 'tabCheap', best.cheap, best.cheap ? rsd(best.cheap.min) : ''],
            ['discount', 'tabDiscount', best.discount, best.discount ? `−${Math.round(best.discount.discount * 100)}%` : ''],
            ['popular', 'tabPopular', best.popular, best.popular ? t('inStores', { n: best.popular.stores }) : ''],
          ] as const).map(([s, label, c, val]) => c && (
            <button key={s} role="tab" aria-selected={sort === s} className={'btab' + (sort === s ? ' on' : '')} onClick={() => set({ sort: s === defSort ? '' : s })}>
              <span className="btab-l">{t(label as Key)}</span>
              <b>{val}</b>
              <small>{c.brand} {c.name}</small>
            </button>
          ))}
        </div>
      )}

      <div className="search-layout">
        <aside className="side">{filters}</aside>
        <div className="results">
          <div className="toolbar">
            <button className={'chip filter-btn' + (nFilters ? ' on' : '')} onClick={() => setSheet(true)}>
              <IconAdjustmentsHorizontal size={17} /> {t('filters')}{nFilters > 0 && <i className="cnt">{nFilters}</i>}
            </button>
            {brands.map((b) => <button key={b} className="chip on" onClick={() => toggleBrand(b)}>{b} <IconX size={14} /></button>)}
            {cat && <button className="chip on" onClick={() => set({ cat: '' })}>{t(('cat_' + cat) as Key)} <IconX size={14} /></button>}
            {res && !showProgress && <span className="count muted">{num(res.total)} {t('results', { n: res.total })}</span>}
            <label className="sort">
              <select value={sort} onChange={(e) => set({ sort: e.target.value === defSort ? '' : e.target.value })} aria-label={t('sort')}>
                {SORTS.map((s) => <option key={s} value={s}>{t(('sort_' + s) as Key)}</option>)}
              </select>
            </label>
          </div>
          {showProgress && <div className="grid">{Array.from({ length: 8 }, (_, i) => <div key={i} className="pcard sk-card"><div className="sk" /><div className="sk l" /><div className="sk s" /></div>)}</div>}
          {res && res.total === 0 && !showProgress && (
            <div className="empty"><h3>{t('nothing')}</h3><p className="muted">{t('nothingSub')}</p>{nFilters > 0 && <button className="btn" onClick={() => setSp(q ? { q } : {}, { replace: true })}>{t('reset')}</button>}</div>
          )}
          {!showProgress && res && <LiveGrid key={key} items={items} play={lastQ.current !== q} winnerLabel={t('bestPriceTag')} />}
          {!showProgress && res && items.length < res.total && (
            <div className="center pad"><button className="btn" onClick={loadMore}>{t('more')}</button></div>
          )}
        </div>
      </div>

      {sheet && (
        <div className="sheet-wrap" onClick={() => setSheet(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="sheet-grip" />
            <div className="sheet-head"><h3>{t('filters')}</h3>{nFilters > 0 && <button className="link" onClick={() => setSp(q ? { q } : {}, { replace: true })}>{t('reset')}</button>}</div>
            <div className="sheet-body">{filters}</div>
            <div className="sheet-foot"><button className="btn cta" onClick={() => setSheet(false)}>{t('showN', { n: num(res?.total || 0) })}</button></div>
          </div>
        </div>
      )}
    </div>
  )
}
