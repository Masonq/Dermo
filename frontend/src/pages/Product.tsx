import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { IconArrowLeft, IconCheck, IconChevronRight, IconExternalLink, IconShoppingBagPlus, IconTrendingDown, IconTruckDelivery } from '@tabler/icons-react'
import { get, type ProductFull, type OfferRow } from '../api'
import { rsd, useLang, useT } from '../i18n'
import { basket, useBasket } from '../basket'
import Img from '../components/Img'
import { CardRow } from '../components/ProductCard'
import { since } from './Home'
import { BRAND } from '../brand'
import { CountUp, StoreMark } from '../fx'
import NearPanel from '../components/NearPanel'

function Offer({ o, best, base, i }: { o: OfferRow; best: boolean; base: number | null; i: number }) {
  const t = useT()
  const diff = base != null && o.in_stock && !best ? o.unit - base : 0
  const meta: string[] = []
  if (o.delivery === 0) meta.push(t('freeDelivery'))
  else if (o.delivery != null && o.delivery > 0) meta.push(`${t('delivery')} ${rsd(o.delivery)}` + (o.free_from ? ` · ${t('freeFrom', { x: rsd(o.free_from) })}` : ''))
  else if (o.free_from != null) meta.push(t('freeFrom', { x: rsd(o.free_from) }))
  const extra = [...(o.pay || []).map((x) => t(x === 'cod' ? 'payCod' : 'payCard')), ...(o.pickup ? [t('pickup')] : [])]
  return (
    <a className={'offer' + (best ? ' top1' : '') + (o.in_stock ? '' : ' oos')} href={o.go} target="_blank" rel="noopener nofollow" style={{ ['--i' as string]: i }}>
      <StoreMark slug={o.store_slug} name={o.store} size={40} />
      <div className="offer-main">
        <div className="offer-name">
          <b>{o.store}</b>
          {best && <span className="tag good solid">{t('cheapest')}</span>}
          {o.discount >= 0.03 && <span className="tag red">−{Math.round(o.discount * 100)}%</span>}
          {o.promo && <span className="tag gold">{o.promo}</span>}
        </div>
        <div className="offer-meta">
          {!o.in_stock ? <span className="offer-del oos-t">{t('outOfStock')}</span> : meta.length > 0 && <span className={'offer-del' + (o.delivery === 0 ? ' ok' : '')}><IconTruckDelivery size={14} /> {meta[0]}</span>}
          {extra.length > 0 && <span className="offer-pay">{extra.join(' · ')}</span>}
          <span className="offer-title">{o.title}</span>
        </div>
      </div>
      <div className="offer-price">
        <b>{rsd(o.price)}</b>
        {diff >= 1 ? <small className="dear">+{rsd(diff)} {t('dearer')}</small> : o.old ? <s>{rsd(o.old)}</s> : o.units > 1 ? <small>{t('perPiece', { x: rsd(o.unit) })}</small> : null}
      </div>
      <span className="offer-btn"><span>{t('toStore')}</span><IconChevronRight size={18} /></span>
    </a>
  )
}

function Calendar({ data }: { data: { d: string; p: number }[] }) {
  const t = useT()
  const lang = useLang()
  const days = useMemo(() => {
    const map = new Map(data.map((x) => [x.d, x.p]))
    const out: { d: string; p: number | null }[] = []
    const today = new Date()
    for (let k = 29; k >= 0; k--) {
      const dt = new Date(today); dt.setDate(today.getDate() - k)
      const iso = dt.toISOString().slice(0, 10)
      out.push({ d: iso, p: map.get(iso) ?? null })
    }
    // carry the last known price across days without a check
    let last: number | null = null
    return out.map((x) => { if (x.p != null) last = x.p; return { ...x, p: x.p ?? last } })
  }, [data])
  const vals = days.map((d) => d.p).filter((x): x is number => x != null)
  if (vals.length < 2) return null
  const lo = Math.min(...vals), hi = Math.max(...vals)
  const fmt = (iso: string) => new Date(iso).toLocaleDateString(lang === 'en' ? 'en-GB' : lang === 'ru' ? 'ru-RU' : 'sr-Latn-RS', { day: 'numeric', month: 'short' })
  return (
    <div className="panel cal">
      <div className="cal-head"><h3>{t('calendar')}</h3><span className="muted small">{t('calendarSub')}</span></div>
      <div className="cal-bars">
        {days.map((x, i) => {
          const h = x.p == null ? 0 : hi === lo ? 60 : 22 + ((x.p - lo) / (hi - lo)) * 78
          return (
            <div key={x.d} className={'cal-col' + (x.p === lo ? ' min' : '') + (x.p == null ? ' none' : '')} style={{ ['--h' as string]: `${h}%`, ['--i' as string]: i }}>
              <span className="cal-tip">{fmt(x.d)}<b>{x.p != null ? rsd(x.p) : '—'}</b></span>
              <i />
            </div>
          )
        })}
      </div>
      <div className="cal-axis"><span>{fmt(days[0].d)}</span><span>{t('today')}</span></div>
      <div className="cal-legend"><span><i className="min" /> min {rsd(lo)}</span><span><i /> max {rsd(hi)}</span></div>
    </div>
  )
}

export default function Product() {
  const t = useT()
  const lang = useLang()
  const nav = useNavigate()
  const { slug = '' } = useParams()
  const [p, setP] = useState<ProductFull | null>(null)
  const [err, setErr] = useState(false)
  useBasket()

  useEffect(() => {
    setP(null); setErr(false)
    get<ProductFull>(`/api/products/${slug}`).then((x) => {
      setP(x)
      document.title = `${x.brand} ${x.name} — ${t('from')} ${rsd(x.min)} | ${BRAND}`
    }).catch(() => setErr(true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug])

  if (err) return <div className="empty"><h3>{t('nothing')}</h3><Link to="/" className="btn">{t('home')}</Link></div>
  if (!p) return <div className="skeleton-page"><div className="sk sk-img" /><div className="sk sk-line" /><div className="sk sk-line short" /></div>

  const inStock = p.offers.filter((o) => o.in_stock)
  const best = inStock[0] || p.offers[0]
  const worst = inStock.length > 1 ? Math.max(...inStock.map((o) => o.unit)) : null
  const saving = best && worst ? worst - best.unit : 0
  const atLow = p.low30 != null && best && best.unit <= p.low30 + 0.5 && p.history.length > 3
  const inBasket = basket.has(p.slug)

  return (
    <div className="product">
      <button className="back" onClick={() => (history.length > 1 ? nav(-1) : nav('/'))}><IconArrowLeft size={18} /> {t('back')}</button>

      <div className="product-top">
        <div className="product-img"><Img src={p.image} alt={p.name} /></div>
        <div className="product-info">
          <Link to={`/s?brand=${encodeURIComponent(p.brand)}`} className="product-brand">{p.brand}</Link>
          <h1>{p.name}</h1>
          <div className="product-sub">
            {p.size && <span className="pill">{p.size}</span>}
            <span className="pill">{p.stores > 1 ? t('inStores', { n: p.stores }) : t('inStore1')}</span>
            {p.ean && <span className="muted small">{t('barcode')} {p.ean}</span>}
          </div>

          {best && (
            <div className="best">
              <div className="best-label">{t('bestPrice')}</div>
              <div className="best-row">
                <div className="best-price"><CountUp value={best.unit} format={rsd} /></div>
                {best.old && <s className="muted">{rsd(best.old / best.units)}</s>}
              </div>
              <div className="best-store"><StoreMark slug={best.store_slug} name={best.store} size={24} /> {best.store}{best.units > 1 && <> · {best.promo}</>}</div>
              {saving >= 50 && worst && (
                <div className="save-note">
                  <IconTrendingDown size={22} />
                  <div><span>{t('youSave')}</span><b><CountUp value={saving} format={rsd} /></b><small>{t('vsExpensive')} · −{Math.round((saving / worst) * 100)}%</small></div>
                </div>
              )}
              {atLow && <div className="low-note"><IconCheck size={16} /> {t('bestNow')}</div>}
              <div className="best-actions">
                <a className="btn cta" href={best.go} target="_blank" rel="noopener nofollow">{t('buyFor', { x: rsd(best.price) })} <IconExternalLink size={16} /></a>
                <button className={'btn' + (inBasket ? ' done' : '')} onClick={() => (inBasket ? nav('/korpa') : basket.add(p.slug))}>
                  {inBasket ? <><IconCheck size={17} /> {t('inBasket')}</> : <><IconShoppingBagPlus size={17} /> {t('addBasket')}</>}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <section className="block">
        <div className="block-head"><h2>{t('offers')}</h2>{p.offers[0] && <span className="muted small">{t('checked')} {since(p.offers[0].seen, lang)}</span>}</div>
        <div className="offers">
          {p.offers.map((o, i) => <Offer key={o.id} o={o} best={i === 0 && o.in_stock} base={best && best.in_stock ? best.unit : null} i={i} />)}
        </div>
      </section>

      {p.offers.length > 0 && (
        <section className="block">
          <NearPanel stores={[...new Map(p.offers.map((o) => [o.store_slug, { slug: o.store_slug, name: o.store }])).values()]} />
        </section>
      )}

      {p.history.length > 1 && <section className="block"><Calendar data={p.history} /></section>}

      {p.sizes.length > 0 && (
        <section className="block">
          <div className="block-head"><h2>{t('otherSizes')}</h2></div>
          <CardRow items={p.sizes} />
        </section>
      )}
      {p.similar.length > 0 && (
        <section className="block">
          <div className="block-head"><h2>{t('similar')}</h2></div>
          <CardRow items={p.similar} />
        </section>
      )}
    </div>
  )
}
