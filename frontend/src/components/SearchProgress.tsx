import { useEffect, useState } from 'react'
import { IconCheck } from '@tabler/icons-react'
import { StoreMark, useCountUp } from '../fx'
import { num, useT } from '../i18n'

type Shop = { slug: string; name: string }

// Aviasales-style search stage: pharmacies get checked one by one, the bar fills,
// the found counter runs up; then it folds into a compact "N pharmacies checked" strip.
export default function SearchProgress({ stores, active, q, found, ms }: { stores: Shop[]; active: boolean; q: string; found: number | null; ms: number }) {
  const t = useT()
  const [lit, setLit] = useState(0)
  useEffect(() => {
    if (!active) { setLit(stores.length); return }
    setLit(0)
    const step = Math.max(45, (ms * 0.82) / Math.max(stores.length, 1))
    const id = window.setInterval(() => setLit((n) => (n >= stores.length ? n : n + 1)), step)
    return () => window.clearInterval(id)
  }, [active, stores.length, ms])
  const shown = useCountUp(active ? (lit >= stores.length ? found ?? 0 : Math.round(((found ?? 0) * lit) / Math.max(stores.length, 1))) : found ?? 0, 350)
  if (!stores.length) return null
  const pct = active ? Math.min(96, (lit / stores.length) * 96) : 100
  const current = stores[Math.min(lit, stores.length - 1)]

  if (!active) {
    return (
      <div className="sprog done" aria-live="polite">
        <span className="sprog-ok"><IconCheck size={16} stroke={3} /></span>
        <span className="sprog-txt">{t('searched', { n: stores.length })}</span>
        {found != null && <span className="sprog-found"><b>{num(found)}</b> {t('foundN')}</span>}
      </div>
    )
  }
  return (
    <div className="sstage" aria-live="polite">
      <div className="sstage-head">
        <div>
          <h2>{q ? t('stageFor', { q }) : t('stageAll')}</h2>
          <p key={lit >= stores.length ? 'cmp' : current.slug} className="sstage-now">
            {lit >= stores.length ? t('stageCompare') : t('checking', { x: current.name })}
          </p>
        </div>
        <div className="sstage-count"><b>{num(shown)}</b><small>{t('foundN')}</small></div>
      </div>
      <div className="sstage-bar"><i style={{ width: `${pct}%` }} /></div>
      <div className="sstage-shops">
        {stores.map((s, i) => (
          <span key={s.slug} className={'sshop' + (i < lit ? ' ok' : i === lit ? ' now' : '')} style={{ ['--i' as string]: i }}>
            <StoreMark slug={s.slug} name={s.name} size={40} lit={i <= lit} />
            {i < lit && <em><IconCheck size={11} stroke={3.5} /></em>}
          </span>
        ))}
      </div>
    </div>
  )
}
