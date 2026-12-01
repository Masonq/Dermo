import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconSearch, IconBarcode, IconX } from '@tabler/icons-react'
import { get, type Card } from '../api'
import { rsd, useT } from '../i18n'

const Scanner = lazy(() => import('./Scanner'))

export default function SearchBox({ big = false, initial = '' }: { big?: boolean; initial?: string }) {
  const t = useT()
  const nav = useNavigate()
  const [q, setQ] = useState(initial)
  const [sug, setSug] = useState<{ items: Card[]; brands: string[] } | null>(null)
  const [open, setOpen] = useState(false)
  const [scan, setScan] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  const box = useRef<HTMLFormElement>(null)

  useEffect(() => setQ(initial), [initial])
  useEffect(() => {
    window.clearTimeout(timer.current)
    if (q.trim().length < 2) { setSug(null); return }
    timer.current = window.setTimeout(() => {
      get<{ items: Card[]; brands: string[] }>(`/api/suggest?q=${encodeURIComponent(q.trim())}`).then(setSug).catch(() => setSug(null))
    }, 160)
  }, [q])
  useEffect(() => {
    const f = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', f)
    return () => document.removeEventListener('mousedown', f)
  }, [])

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault()
    setOpen(false)
    const v = q.trim()
    nav(v ? `/s?q=${encodeURIComponent(v)}` : '/s')
  }

  return (
    <>
      <form ref={box} className={'search' + (big ? ' big' : '')} onSubmit={submit} role="search">
        <IconSearch className="search-ico" size={big ? 22 : 19} stroke={1.8} />
        <input
          value={q} onChange={(e) => { setQ(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)}
          placeholder={t('searchPh')} enterKeyHint="search" autoComplete="off" aria-label={t('search')}
        />
        {q && <button type="button" className="search-clear" onClick={() => { setQ(''); setSug(null) }} aria-label="clear"><IconX size={17} /></button>}
        <button type="button" className="search-scan" onClick={() => setScan(true)} aria-label={t('scan')} title={t('scan')}>
          <IconBarcode size={big ? 22 : 19} stroke={1.8} />
        </button>
        {big && <button type="submit" className="search-go">{t('heroFind')}</button>}
        {open && sug && (sug.items.length > 0 || sug.brands.length > 0) && (
          <div className="suggest">
            {sug.brands.map((b) => (
              <button type="button" key={b} className="sug-brand" onClick={() => { setOpen(false); nav(`/s?brand=${encodeURIComponent(b)}`) }}>
                {b}
              </button>
            ))}
            {sug.items.map((p) => (
              <button type="button" key={p.slug} className="sug-item" onClick={() => { setOpen(false); nav(`/p/${p.slug}`) }}>
                <span className="sug-name"><b>{p.brand}</b> {p.name} {p.size && <span className="muted">{p.size}</span>}</span>
                <span className="sug-price">{rsd(p.min)}</span>
              </button>
            ))}
          </div>
        )}
      </form>
      {scan && (
        <Suspense fallback={null}>
          <Scanner onClose={() => setScan(false)} />
        </Suspense>
      )}
    </>
  )
}
