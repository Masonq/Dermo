import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconArrowRight, IconBarcode, IconListDetails, IconShoppingCartCheck, IconBolt } from '@tabler/icons-react'
import { get, type Card, type Meta } from '../api'
import { num, rsd, useLang, useT, type Key } from '../i18n'
import SearchBox from '../components/SearchBox'
import { CardRow } from '../components/ProductCard'
import Img from '../components/Img'
import { CountUp, StoreMark } from '../fx'

type HomeData = { deals: Card[]; spread: Card[]; popular: Card[] }

export function useMeta() {
  const [m, setM] = useState<Meta | null>(null)
  useEffect(() => { get<Meta>('/api/meta').then(setM).catch(() => {}) }, [])
  return m
}

export function since(iso: string | null, lang: string) {
  if (!iso) return ''
  const d = new Date(iso)
  return d.toLocaleString(lang === 'en' ? 'en-GB' : lang === 'ru' ? 'ru-RU' : 'sr-Latn-RS', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

// product photos drifting behind the search, moving slower than the page (parallax)
function Floaters({ items }: { items: Card[] }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const on = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => { ref.current?.style.setProperty('--sy', String(window.scrollY)) })
    }
    window.addEventListener('scroll', on, { passive: true })
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(raf) }
  }, [])
  const pics = items.filter((p) => p.image).slice(0, 6)
  return (
    <div className="floaters" ref={ref} aria-hidden>
      {pics.map((p, i) => (
        <div key={p.slug} className={`floater f${i}`}><Img src={p.image} alt="" /></div>
      ))}
    </div>
  )
}

function LiveStrip({ items }: { items: Card[] }) {
  const t = useT()
  if (items.length < 4) return null
  const loop = [...items, ...items]
  return (
    <div className="live">
      <div className="live-head"><span className="live-dot" /> {t('liveTitle')}</div>
      <div className="live-view"><div className="live-track" style={{ ['--n' as string]: items.length }}>
        {loop.map((p, i) => (
          <Link key={p.slug + i} to={`/p/${p.slug}`} className="live-item">
            <span className="live-img"><Img src={p.image} alt="" /></span>
            <span className="live-txt"><b>{p.brand}</b> {p.name}</span>
            <span className="live-price">{rsd(p.min)}{p.discount >= 0.05 && <i>−{Math.round(p.discount * 100)}%</i>}</span>
          </Link>
        ))}
      </div></div>
    </div>
  )
}

export default function Home() {
  const t = useT()
  const meta = useMeta()
  const lang = useLang()
  const [d, setD] = useState<HomeData | null>(null)
  useEffect(() => { get<HomeData>('/api/home').then(setD).catch(() => {}) }, [])

  return (
    <div className="home">
      <section className="hero-band">
        {d && <Floaters items={[...d.deals, ...d.popular]} />}
        <div className="hero">
          <h1>{t('tagline')}</h1>
          <p className="hero-sub">{t('heroSub')}</p>
          <SearchBox big />
          <p className="hero-hint"><IconBarcode size={16} /> {t('orScan')}</p>
          {meta && (
            <div className="hero-stats">
              <span><b><CountUp value={meta.total} format={num} /></b> {t('products')}</span>
              <span><b><CountUp value={meta.stores.length} format={num} /></b> {t('pharmacies', { n: meta.stores.length })}</span>
              <span><b><CountUp value={meta.compared} format={num} /></b> {t('compared')}</span>
            </div>
          )}
          {meta && meta.stores.length > 0 && (
            <div className="hero-stores">
              {meta.stores.map((s, i) => <span key={s.slug} style={{ ['--i' as string]: i }}><StoreMark slug={s.slug} name={s.name} size={30} /></span>)}
              {meta.updated && <small><i className="live-dot" />{t('updated')} {since(meta.updated, lang)}</small>}
            </div>
          )}
        </div>
      </section>

      {d && <LiveStrip items={d.deals.length >= 4 ? d.deals : d.popular} />}

      {meta && meta.categories.length > 0 && (
        <div className="cats">
          {meta.categories.map((c, i) => (
            <Link key={c.slug} className="cat" to={`/s?cat=${c.slug}`} style={{ ['--i' as string]: i }}>
              <span>{t(('cat_' + c.slug) as Key)}</span><small>{num(c.count)}</small>
            </Link>
          ))}
        </div>
      )}

      {d && d.spread.length > 0 && (
        <section className="block">
          <div className="block-head">
            <div><h2>{t('spreadTitle')}</h2><p className="muted">{t('spreadSub')}</p></div>
            <Link to="/s?sort=spread&multi=1" className="more">{t('seeAll')} <IconArrowRight size={16} /></Link>
          </div>
          <CardRow items={d.spread} />
        </section>
      )}

      {d && d.deals.length > 0 && (
        <section className="block">
          <div className="block-head">
            <h2><IconBolt size={22} className="ico-hot" /> {t('dealsTitle')}</h2>
            <Link to="/akcije" className="more">{t('seeAll')} <IconArrowRight size={16} /></Link>
          </div>
          <CardRow items={d.deals} />
        </section>
      )}

      <section className="how">
        <div style={{ ['--i' as string]: 0 }}><span className="how-n">1</span><IconBarcode size={26} stroke={1.6} /><p>{t('how1')}</p></div>
        <div style={{ ['--i' as string]: 1 }}><span className="how-n">2</span><IconListDetails size={26} stroke={1.6} /><p>{t('how2')}</p></div>
        <div style={{ ['--i' as string]: 2 }}><span className="how-n">3</span><IconShoppingCartCheck size={26} stroke={1.6} /><p>{t('how3')}</p></div>
      </section>

      {d && d.popular.length > 0 && (
        <section className="block">
          <div className="block-head">
            <h2>{t('popularTitle')}</h2>
            <Link to="/s" className="more">{t('seeAll')} <IconArrowRight size={16} /></Link>
          </div>
          <CardRow items={d.popular} />
        </section>
      )}

      {meta && meta.brands.length > 0 && (
        <section className="block">
          <div className="block-head"><h2>{t('brands')}</h2></div>
          <div className="brands">
            {meta.brands.slice(0, 24).map((b) => (
              <Link key={b.name} to={`/s?brand=${encodeURIComponent(b.name)}`} className="brand-tile">
                <span>{b.name}</span><small>{b.count}</small>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
