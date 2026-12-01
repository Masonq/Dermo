import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { IconMapPin, IconNavigation, IconChevronRight, IconLoader2 } from '@tabler/icons-react'
import { get, type NearRes } from '../api'
import { useT, num } from '../i18n'
import { StoreMark, useGeo, routeUrl } from '../fx'

export function dist(km: number, t: ReturnType<typeof useT>) {
  return km < 1 ? t('meters', { x: Math.max(10, Math.round(km * 100) * 10) }) : t('km', { x: num(Math.round(km * 10) / 10) })
}

// nearest branch of each shop in the comparison
export default function NearPanel({ stores }: { stores: { slug: string; name: string }[] }) {
  const t = useT()
  const { pos, state, ask } = useGeo()
  const [res, setRes] = useState<NearRes | null>(null)
  const key = stores.map((s) => s.slug).join(',')
  useEffect(() => {
    if (!pos) return
    get<NearRes>(`/api/near?lat=${pos.lat}&lon=${pos.lon}&stores=${key}&limit=3`).then(setRes).catch(() => setRes(null))
  }, [pos, key])
  const names = new Map(stores.map((s) => [s.slug, s.name]))
  const rows = res ? Object.entries(res.stores).sort((a, b) => a[1].km - b[1].km) : []

  return (
    <div className="near panel">
      <div className="near-head">
        <span className="near-ic"><IconMapPin size={20} /></span>
        <div><h3>{t('nearMe')}</h3><span className="muted small">{t('nearSub')}</span></div>
        {state !== 'ok' && (
          <button className="btn near-btn" onClick={ask} disabled={state === 'busy'}>
            {state === 'busy' ? <><IconLoader2 size={17} className="spin" /> {t('locating')}</> : <><IconNavigation size={17} /> {t('nearShow')}</>}
          </button>
        )}
      </div>
      {state === 'denied' && <p className="near-msg">{t('geoDenied')}</p>}
      {res?.outside && <p className="near-msg">{t('geoOutside')}</p>}
      {res && !res.outside && rows.length === 0 && <p className="near-msg">{t('noBranch')}</p>}
      {rows.length > 0 && (
        <div className="near-list">
          {rows.map(([slug, b], i) => (
            <a key={slug} className="near-row" href={routeUrl(b.lat, b.lon)} target="_blank" rel="noopener" style={{ ['--i' as string]: i }}>
              <StoreMark slug={slug} name={names.get(slug) || b.name} size={36} />
              <span className="near-main"><b>{names.get(slug) || b.name}</b><small>{[b.addr, b.city].filter(Boolean).join(', ') || b.name}</small></span>
              <span className="near-km">{dist(b.km, t)}</span>
              <span className="near-go"><IconNavigation size={16} /><span>{t('route')}</span></span>
            </a>
          ))}
        </div>
      )}
      {res && !res.outside && (
        <div className="near-foot">
          <small className="muted">{t('nearNote')}</small>
          <Link to="/apoteke" className="near-all">{t('allNearby')} <IconChevronRight size={16} /></Link>
        </div>
      )}
    </div>
  )
}
