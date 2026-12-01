import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconArrowRight, IconBarcode, IconListDetails, IconShoppingCartCheck } from '@tabler/icons-react'
import { get, type Card, type Meta } from '../api'
import { num, useLang, useT, type Key } from '../i18n'
import SearchBox from '../components/SearchBox'
import { CardRow } from '../components/ProductCard'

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

export default function Home() {
  const t = useT()
  const meta = useMeta()
  const [d, setD] = useState<HomeData | null>(null)
  useEffect(() => { get<HomeData>('/api/home').then(setD).catch(() => {}) }, [])
  const lang = useLang()

  return (
    <div className="home">
      <section className="hero">
        <h1>{t('tagline')}</h1>
        <p className="hero-sub">{t('heroSub')}</p>
        <SearchBox big />
        {meta && (
          <div className="hero-stats">
            <span><b>{num(meta.total)}</b> {t('products')}</span>
            <span className="sep" />
            <span><b>{meta.stores.length}</b> {t('pharmacies')}</span>
            <span className="sep" />
            <span><b>{num(meta.compared)}</b> {t('compared')}</span>
          </div>
        )}
        {meta?.updated && <div className="hero-upd"><i className="live" />{t('updated')} {since(meta.updated, lang)}</div>}
      </section>

      {meta && meta.categories.length > 0 && (
        <div className="chips center">
          {meta.categories.map((c) => (
            <Link key={c.slug} className="chip" to={`/s?cat=${c.slug}`}>{t(('cat_' + c.slug) as Key)}</Link>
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
            <h2>{t('dealsTitle')}</h2>
            <Link to="/akcije" className="more">{t('seeAll')} <IconArrowRight size={16} /></Link>
          </div>
          <CardRow items={d.deals} />
        </section>
      )}

      <section className="how">
        <div><IconBarcode size={26} stroke={1.6} /><p>{t('how1')}</p></div>
        <div><IconListDetails size={26} stroke={1.6} /><p>{t('how2')}</p></div>
        <div><IconShoppingCartCheck size={26} stroke={1.6} /><p>{t('how3')}</p></div>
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

      {meta && meta.stores.length > 0 && (
        <section className="block stores-strip">
          <p className="muted">{meta.stores.map((s) => s.name).join(' · ')}</p>
        </section>
      )}
    </div>
  )
}
