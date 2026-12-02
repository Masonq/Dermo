import { IconArrowUpRight, IconRosetteDiscountCheckFilled } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { useSwipeDown } from './useSwipeDown'
import { Link } from 'react-router-dom'
import { api, focus, rsdShort, type Card, type Item } from '../api'
import { sizeParams, useProfile } from '../state'
import { visitor } from '../track'
import { FavButton, StoreTag } from './ProductCard'

/** Long-press on a card: photos, price and sizes without leaving the feed. */
export default function QuickView({ c, onClose }: { c: Card; onClose: () => void }) {
  const profile = useProfile()
  const [it, setIt] = useState<Item | null>(null)
  const [out, setOut] = useState(false)
  const sheet = useRef<HTMLDivElement>(null)
  useSwipeDown(sheet, onClose)
  const close = () => {
    setOut(true)
    setTimeout(onClose, 200)
  }
  useEffect(() => {
    api.item(c.id, sizeParams(profile)).then(setIt).catch(() => {})
  }, [c.id, profile])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  })
  const imgs = it?.imgs?.length ? it.imgs : [c.i, c.i2].filter(Boolean)
  return (
    <div className={'zsheet-wrap' + (out ? ' out' : '')} onClick={close}>
      <div ref={sheet} className="zsheet qv" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={`${c.b} ${c.t}`}>
        <div className="grab" />
        <div className={'qv-imgs' + (c.fit ? ' contain' : '')}>
          {imgs.slice(0, 6).map((src, i) => (
            <img key={src + i} src={src} alt="" draggable={false} loading={i ? 'lazy' : 'eager'} style={focus(c)} />
          ))}
        </div>
        <div className="qv-body">
          <div className="row1">
            <span className="brand-n">{c.b}</span>
            <StoreTag slug={c.s} brand={c.b} />
          </div>
          <div className="qv-t">{c.t}</div>
          <div className="prices">
            <b className={c.o ? 'sale' : ''}>{rsdShort(c.p)}</b>
            {c.o && <s>{rsdShort(c.o)}</s>}
            <span className="cur">RSD</span>
            {c.d > 0 && <em className="qv-d">−{c.d}%</em>}
          </div>
          {c.h === 'real' && (
            <p className="qv-h">
              <IconRosetteDiscountCheckFilled size={16} /> Pravi popust — cena je zaista bila viša
            </p>
          )}
          {it?.known && it.sizes.length > 0 && (
            <div className="sz-list sm">
              {it.sizes.map((s) => (
                <span key={s.l} className={'szc q' + s.q}>
                  {s.l}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="qv-acts">
          <FavButton id={c.id} price={c.p} big card={c} />
          <Link to={`/p/${c.id}`} className="zbtn">
            Detalji
          </Link>
          <a className="primary qv-buy" href={`/go/${c.id}?v=${visitor}`} target="_blank" rel="noopener">
            Kupi <IconArrowUpRight size={19} />
          </a>
        </div>
      </div>
    </div>
  )
}
