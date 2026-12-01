import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconMinus, IconPlus, IconShoppingBag, IconTrash, IconExternalLink, IconShoppingCartCheck } from '@tabler/icons-react'
import { post, type BasketRes } from '../api'
import { rsd, useT } from '../i18n'
import { basket, useBasket } from '../basket'
import Img from '../components/Img'

// how this shop takes the order + one-click hand-over of the whole cart when the shop supports it
function Terms({ g, freeFrom }: { g: { store: string; pay: string[]; pickup: boolean; checkout: string | null }; freeFrom?: number | null }) {
  const t = useT()
  const bits = [...g.pay.map((x) => t(x === 'cod' ? 'payCod' : 'payCard')), ...(g.pickup ? [t('pickup')] : []), ...(freeFrom ? [t('freeFrom', { x: rsd(freeFrom) })] : [])]
  return (
    <div className="bterms">
      {bits.length > 0 && <small className="muted">{bits.join(' · ')}</small>}
      {g.checkout && (
        <a className="btn cta bcheckout" href={g.checkout} target="_blank" rel="noopener nofollow" title={t('orderHint')}>
          <IconShoppingCartCheck size={18} /> {t('orderAt', { x: g.store })}
        </a>
      )}
    </div>
  )
}

export default function Basket() {
  const t = useT()
  const items = useBasket()
  const [r, setR] = useState<BasketRes | null>(null)

  useEffect(() => {
    if (!items.length) { setR(null); return }
    post<BasketRes>('/api/basket', { items }).then(setR).catch(() => setR(null))
  }, [items])

  if (!items.length) {
    return (
      <div className="empty basket-empty">
        <IconShoppingBag size={40} stroke={1.3} />
        <h3>{t('basketEmpty')}</h3>
        <p className="muted">{t('basketEmptySub')}</p>
        <Link to="/s" className="btn primary">{t('search')}</Link>
      </div>
    )
  }
  const names = new Map(r?.items.map((i) => [i.slug, `${i.brand} ${i.name} ${i.size}`]) || [])
  const bestSingle = r?.single.find((s) => s.missing.length === 0)
  const splitWins = r?.split && bestSingle && r.split.total < bestSingle.total - 1

  return (
    <div className="basket">
      <h1 className="page-title">{t('basketTitle')}</h1>
      <div className="basket-items">
        {(r?.items || []).map((i) => (
          <div key={i.slug} className="bitem">
            <Link to={`/p/${i.slug}`} className="bitem-img"><Img src={i.image} alt={i.name} /></Link>
            <Link to={`/p/${i.slug}`} className="bitem-name"><b>{i.brand}</b> {i.name} <span className="muted">{i.size}</span></Link>
            <div className="qty">
              <button onClick={() => basket.setQty(i.slug, i.qty - 1)} aria-label="-"><IconMinus size={15} /></button>
              <span>{i.qty}</span>
              <button onClick={() => basket.setQty(i.slug, i.qty + 1)} aria-label="+"><IconPlus size={15} /></button>
            </div>
            <button className="icon-btn" onClick={() => basket.remove(i.slug)} aria-label={t('remove')}><IconTrash size={18} /></button>
          </div>
        ))}
      </div>

      {r && (
        <div className="basket-res">
          <section>
            <h2>{t('oneStore')}</h2>
            <div className="stores-rank">
              {r.single.map((s, i) => (
                <details key={s.store_slug} className={'srank' + (i === 0 && !s.missing.length ? ' best' : '')} open={i === 0}>
                  <summary>
                    <span className="srank-name"><b>{s.store}</b>
                      {s.missing.length > 0 && <span className="tag gray">{t('missing', { n: s.missing.length })}</span>}
                    </span>
                    <span className="srank-total">
                      <b>{rsd(s.total)}</b>
                      <small className="muted">{s.delivery == null ? t('deliveryUnknown') : s.delivery === 0 ? t('freeDelivery') : `${t('delivery')} ${rsd(s.delivery)}`}</small>
                    </span>
                  </summary>
                  <ul>
                    {s.lines.map((l) => (
                      <li key={l.offer}><span>{names.get(l.slug)} × {l.qty}</span><a href={l.go} target="_blank" rel="noopener nofollow">{rsd(l.cost)} <IconExternalLink size={14} /></a></li>
                    ))}
                  </ul>
                  <Terms g={s} freeFrom={s.free_from} />
                </details>
              ))}
            </div>
          </section>
          {r.split && (
            <section>
              <h2>{t('split')}</h2>
              <p className="muted">{t('splitSub')}</p>
              <div className={'split' + (splitWins ? ' best' : '')}>
                {r.split.groups.map((g) => (
                  <div key={g.store_slug} className="split-g">
                    <b>{g.store}</b>
                    <ul>{g.lines.map((l) => <li key={l.offer}><span>{names.get(l.slug)} × {l.qty}</span><a href={l.go} target="_blank" rel="noopener nofollow">{rsd(l.cost)} <IconExternalLink size={14} /></a></li>)}</ul>
                    <small className="muted">{g.delivery == null ? t('deliveryUnknown') : g.delivery === 0 ? t('freeDelivery') : `${t('delivery')} ${rsd(g.delivery)}`}</small>
                    <Terms g={g} />
                  </div>
                ))}
                <div className="split-total">{t('total')} <b>{rsd(r.split.total)}</b></div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
