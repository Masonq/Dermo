import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { IconArrowLeft, IconBell, IconBrandTelegram, IconCheck, IconExternalLink, IconShoppingBagPlus, IconTrendingDown } from '@tabler/icons-react'
import { get, type ProductFull } from '../api'
import { rsd, useLang, useT } from '../i18n'
import { basket, useBasket } from '../basket'
import Img from '../components/Img'
import PriceChart from '../components/PriceChart'
import { CardRow } from '../components/ProductCard'
import { since } from './Home'
import { BRAND } from '../brand'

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
      document.title = `${x.brand} ${x.name} ${x.size} — ${t('from')} ${rsd(x.min)} | ${BRAND}`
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
            {p.ean && <span className="muted">{t('barcode')} {p.ean}</span>}
          </div>

          {best && (
            <div className="best">
              <div className="best-label">{t('bestPrice')}</div>
              <div className="best-row">
                <div className="best-price">{rsd(best.unit)}</div>
                {best.old && <s className="muted">{rsd(best.old / best.units)}</s>}
              </div>
              <div className="best-store">{best.store}{best.units > 1 && <> · {best.promo}</>}</div>
              {saving >= 50 && (
                <div className="save-note"><IconTrendingDown size={18} /> {t('save')} <b>{rsd(saving)}</b> ({Math.round((saving / (worst || 1)) * 100)}%)</div>
              )}
              {atLow && <div className="low-note"><IconCheck size={16} /> {t('bestNow')}</div>}
              <div className="best-actions">
                <a className="btn primary" href={best.go} target="_blank" rel="noopener nofollow">{t('buy')} <IconExternalLink size={16} /></a>
                <button className={'btn' + (inBasket ? ' done' : '')} onClick={() => (inBasket ? nav('/korpa') : basket.add(p.slug))}>
                  {inBasket ? <><IconCheck size={17} /> {t('inBasket')}</> : <><IconShoppingBagPlus size={17} /> {t('addBasket')}</>}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <section className="block">
        <div className="block-head"><h2>{t('offers')}</h2><span className="muted small">{p.offers.length}</span></div>
        <div className="offers">
          {p.offers.map((o, i) => {
            const cheapest = i === 0 && o.in_stock
            return (
              <a key={o.id} className={'offer' + (cheapest ? ' best' : '') + (o.in_stock ? '' : ' oos')} href={o.go} target="_blank" rel="noopener nofollow">
                <div className="offer-store">
                  <b>{o.store}</b>
                  <span className="offer-title muted">{o.title}</span>
                  <span className="offer-meta">
                    {!o.in_stock && <span className="tag gray">{t('outOfStock')}</span>}
                    {o.promo && <span className="tag gold">{o.promo}</span>}
                    {o.discount >= 0.03 && <span className="tag red">−{Math.round(o.discount * 100)}%</span>}
                    {o.delivery === 0 && <span className="tag green">{t('freeDelivery')}</span>}
                    {o.delivery != null && o.delivery > 0 && <span className="muted">+ {rsd(o.delivery)} {t('delivery')}</span>}
                    {o.delivery == null && o.free_from && <span className="muted">{t('freeFrom', { x: rsd(o.free_from) })}</span>}
                  </span>
                </div>
                <div className="offer-price">
                  {cheapest && <span className="tag green solid">{t('cheapest')}</span>}
                  <b>{rsd(o.price)}</b>
                  {o.old && <s className="muted">{rsd(o.old)}</s>}
                  {o.units > 1 && <span className="muted small">{t('perPiece', { x: rsd(o.unit) })}</span>}
                </div>
                <span className="offer-go">{t('buy')}<IconExternalLink size={15} /></span>
              </a>
            )
          })}
        </div>
        {p.offers[0] && <p className="muted small">{t('checked')} {since(p.offers[0].seen, lang)}</p>}
      </section>

      <section className="block two">
        {p.history.length > 1 && (
          <div className="panel">
            <h3>{t('history')}</h3>
            <PriceChart data={p.history} />
            {p.low30 && <p className="muted small">{t('low30')}: <b>{rsd(p.low30)}</b></p>}
          </div>
        )}
        <div className="panel notify">
          <IconBell size={26} stroke={1.6} />
          <h3>{t('notify')}</h3>
          {p.alert_link ? (
            <>
              <p className="muted">{t('notifySub')}</p>
              <a className="btn tg" href={p.alert_link} target="_blank" rel="noopener"><IconBrandTelegram size={18} /> Telegram</a>
            </>
          ) : <p className="muted">{t('notifySoon')}</p>}
        </div>
      </section>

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
