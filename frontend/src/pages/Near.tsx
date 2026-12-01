import { useEffect, useState } from 'react'
import { IconMapPin, IconNavigation, IconLoader2, IconClock } from '@tabler/icons-react'
import { get, type NearRes } from '../api'
import { useT } from '../i18n'
import { StoreMark, useGeo, routeUrl } from '../fx'
import { useMeta } from './Home'
import { dist } from '../components/NearPanel'

export default function Near() {
  const t = useT()
  const meta = useMeta()
  const { pos, state, ask } = useGeo()
  const [res, setRes] = useState<NearRes | null>(null)
  useEffect(() => { document.title = t('nearMe') }, [t])
  useEffect(() => {
    if (!pos) return
    get<NearRes>(`/api/near?lat=${pos.lat}&lon=${pos.lon}&limit=30`).then(setRes).catch(() => setRes(null))
  }, [pos])
  const shops = new Map((meta?.stores || []).map((s) => [s.slug, s.name]))

  return (
    <div className="nearpage">
      <h1 className="page-title">{t('nearMe')}</h1>
      <p className="muted">{t('nearHomeSub')}</p>
      {state !== 'ok' && (
        <div className="near-ask panel">
          <span className="near-ic big"><IconMapPin size={30} /></span>
          <button className="btn cta" onClick={ask} disabled={state === 'busy'}>
            {state === 'busy' ? <><IconLoader2 size={18} className="spin" /> {t('locating')}</> : <><IconNavigation size={18} /> {t('nearShow')}</>}
          </button>
          {state === 'denied' && <p className="near-msg">{t('geoDenied')}</p>}
        </div>
      )}
      {res?.outside && <p className="near-msg">{t('geoOutside')}</p>}
      {res && !res.outside && res.any.length === 0 && <p className="near-msg">{t('noBranch')}</p>}
      {res && res.any.length > 0 && (
        <div className="near-list panel">
          {res.any.map((b, i) => (
            <a key={`${b.lat},${b.lon}`} className="near-row" href={routeUrl(b.lat, b.lon)} target="_blank" rel="noopener" style={{ ['--i' as string]: i }}>
              {b.store_slug ? <StoreMark slug={b.store_slug} name={b.name} size={36} /> : <span className="near-ic"><IconMapPin size={18} /></span>}
              <span className="near-main">
                <b>{b.name}</b>
                <small>{[b.addr, b.city].filter(Boolean).join(', ')}</small>
                {b.hours && <small className="near-hours"><IconClock size={13} /> {b.hours}</small>}
                {b.store_slug && shops.has(b.store_slug) && <small className="near-ours">{t('ourShop')}</small>}
              </span>
              <span className="near-km">{dist(b.km, t)}</span>
              <span className="near-go"><IconNavigation size={16} /><span>{t('route')}</span></span>
            </a>
          ))}
        </div>
      )}
      {res && !res.outside && <p className="muted small near-note">{t('nearNote')}</p>}
    </div>
  )
}
