import { useEffect, useState } from 'react'
import { StoreMark } from '../fx'
import { useT } from '../i18n'

// the "searching across all pharmacies" bar: shops light up one by one
export default function SearchProgress({ stores, active }: { stores: { slug: string; name: string }[]; active: boolean }) {
  const t = useT()
  const [lit, setLit] = useState(0)
  useEffect(() => {
    if (!active) { setLit(stores.length); return }
    setLit(0)
    const step = Math.max(60, Math.min(140, 900 / Math.max(stores.length, 1)))
    const id = window.setInterval(() => setLit((n) => (n >= stores.length ? n : n + 1)), step)
    return () => window.clearInterval(id)
  }, [active, stores.length])
  if (!stores.length) return null
  const pct = active ? Math.min(92, (lit / stores.length) * 92) : 100
  return (
    <div className={'sprog' + (active ? ' on' : ' done')} aria-live="polite">
      <div className="sprog-row">
        <span className="sprog-txt">{active ? t('searching', { n: stores.length }) : t('searched', { n: stores.length })}</span>
        <span className="sprog-marks">
          {stores.map((s, i) => <StoreMark key={s.slug} slug={s.slug} name={s.name} size={26} lit={i < lit} />)}
        </span>
      </div>
      <div className="sprog-bar"><i style={{ width: `${pct}%` }} /></div>
    </div>
  )
}
