import { IconCheck, IconSearch, IconX } from '@tabler/icons-react'
import { useEffect, useRef, useState } from 'react'
import { useSwipeDown } from './useSwipeDown'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useMeta } from '../App'

const SWATCH: Record<string, string> = {
  crna: '#111', bela: '#fff', siva: '#9a9a9a', bez: '#d9c3a5', braon: '#7a5134', teget: '#1d2a4d', plava: '#3b6fd8',
  zelena: '#3f8f4f', crvena: '#d8312b', roze: '#f29bb8', ljubicasta: '#8a5cc7', zuta: '#f2c932', narandzasta: '#f08a24',
}
const PRICE_PRESETS: [string, string, string][] = [
  ['', '2000', 'do 2.000'],
  ['2000', '5000', '2.000–5.000'],
  ['5000', '10000', '5.000–10.000'],
  ['10000', '', 'preko 10.000'],
]

export default function FilterSheet({ onClose, base }: { onClose: () => void; base: URLSearchParams }) {
  const meta = useMeta()
  const [sp, setSp] = useSearchParams()
  const [draft, setDraft] = useState(() => new URLSearchParams(sp))
  const [brands, setBrands] = useState<{ b: string; n: number }[]>([])
  const [bq, setBq] = useState('')
  const [count, setCount] = useState<number | null>(null)
  const [closing, setClosing] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  useSwipeDown(sheetRef, onClose)

  const list = (k: string) => (draft.get(k) ?? '').split(',').filter(Boolean)
  const toggle = (k: string, v: string) => {
    const cur = list(k)
    const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]
    const d = new URLSearchParams(draft)
    if (next.length) d.set(k, next.join(','))
    else d.delete(k)
    setDraft(d)
  }
  const setv = (k: string, v: string) => {
    const d = new URLSearchParams(draft)
    if (v) d.set(k, v)
    else d.delete(k)
    setDraft(d)
  }

  useEffect(() => {
    api.brands(base.get('g') ?? '').then(setBrands).catch(() => {})
  }, [base])

  // live result count for the drafted filters
  useEffect(() => {
    const q = new URLSearchParams(base)
    for (const k of ['store', 'brand', 'color', 'pmin', 'pmax']) {
      q.delete(k)
      const v = draft.get(k)
      if (v) q.set(k, v)
    }
    q.set('per', '6')
    const t = setTimeout(() => api.feed(q).then((r) => setCount(r.total)).catch(() => {}), 150)
    return () => clearTimeout(t)
  }, [draft, base])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', esc)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', esc)
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const close = () => {
    setClosing(true)
    setTimeout(onClose, 220)
  }
  const apply = () => {
    setSp(draft, { replace: true })
    close()
  }
  const reset = () => {
    const d = new URLSearchParams(draft)
    for (const k of ['store', 'brand', 'color', 'pmin', 'pmax']) d.delete(k)
    setDraft(d)
  }

  const shownBrands = brands.filter((b) => !bq || b.b.toLowerCase().includes(bq.toLowerCase()))
  const pmin = draft.get('pmin') ?? ''
  const pmax = draft.get('pmax') ?? ''

  return (
    <div className={'sheet-wrap' + (closing ? ' out' : '')} onClick={close}>
      <div ref={sheetRef} className="sheet" role="dialog" aria-modal="true" aria-label="Filteri" onClick={(e) => e.stopPropagation()}>
        <div className="grab" />
        <div className="sheet-h">
          <h2>Filteri</h2>
          <button className="ghost icon" onClick={close} aria-label="Zatvori">
            <IconX size={22} />
          </button>
        </div>
        <div className="sheet-body">
          <h3>Prodavnice</h3>
          <div className="chips wrap">
            {meta?.stores.filter((s) => s.sale > 0).map((s) => (
              <button key={s.slug} className={'chip' + (list('store').includes(s.slug) ? ' on' : '')} onClick={() => toggle('store', s.slug)}>
                <i className="sdot" style={{ background: s.color }} />
                {s.name}
                <small>{s.sale}</small>
              </button>
            ))}
          </div>

          <h3>Cena, RSD</h3>
          <div className="chips wrap">
            {PRICE_PRESETS.map(([a, b, l]) => (
              <button
                key={l}
                className={'chip' + (pmin === a && pmax === b ? ' on' : '')}
                onClick={() => {
                  const d = new URLSearchParams(draft)
                  const on = pmin === a && pmax === b
                  for (const [k, v] of [['pmin', on ? '' : a], ['pmax', on ? '' : b]]) {
                    if (v) d.set(k, v)
                    else d.delete(k)
                  }
                  setDraft(d)
                }}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="range">
            <input inputMode="numeric" placeholder="od" value={pmin} onChange={(e) => setv('pmin', e.target.value.replace(/\D/g, ''))} aria-label="Cena od" />
            <span>—</span>
            <input inputMode="numeric" placeholder="do" value={pmax} onChange={(e) => setv('pmax', e.target.value.replace(/\D/g, ''))} aria-label="Cena do" />
          </div>

          <h3>Boja</h3>
          <div className="swatches">
            {meta?.colors.map((c) => (
              <button key={c.k} className={'sw' + (list('color').includes(c.k) ? ' on' : '')} onClick={() => toggle('color', c.k)} title={c.l}>
                <i style={{ background: SWATCH[c.k] }} className={c.k === 'bela' ? 'light' : ''}>
                  {list('color').includes(c.k) && <IconCheck size={14} />}
                </i>
                <span>{c.l}</span>
              </button>
            ))}
          </div>

          <h3>Brendovi</h3>
          <label className="search small">
            <IconSearch size={17} />
            <input value={bq} onChange={(e) => setBq(e.target.value)} placeholder="Nađi brend" aria-label="Nađi brend" />
          </label>
          <div className="chips wrap">
            {shownBrands.slice(0, 40).map((b) => (
              <button key={b.b} className={'chip' + (list('brand').includes(b.b) ? ' on' : '')} onClick={() => toggle('brand', b.b)}>
                {b.b}
                <small>{b.n}</small>
              </button>
            ))}
          </div>
        </div>
        <div className="sheet-f">
          <button className="ghost" onClick={reset}>
            Poništi
          </button>
          <button className="primary" onClick={apply}>
            Prikaži {count === null ? '' : count.toLocaleString('sr-RS')}
          </button>
        </div>
      </div>
    </div>
  )
}
