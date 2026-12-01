import { useEffect, useRef, useState } from 'react'

// number that runs up from 0 (or from the previous value) when it changes
export function useCountUp(target: number | null | undefined, ms = 900): number {
  const [v, setV] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (target == null) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduce) { setV(target); from.current = target; return }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms)
      const e = 1 - Math.pow(1 - k, 3)
      setV(a + (target - a) * e)
      if (k < 1) raf = requestAnimationFrame(tick)
      else from.current = target
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

export function CountUp({ value, format }: { value: number | null | undefined; format: (n: number) => string }) {
  const v = useCountUp(value)
  return <>{format(v)}</>
}

// pharmacy's own icon (fetched by the crawler); colour monogram while it loads or if there is none
const noLogo = new Set<string>()
const PALETTE = ['#0c6cf2', '#ff6a00', '#12a150', '#8b5cf6', '#e2366b', '#0f9fb5', '#d97706', '#334155', '#6366f1', '#059669']
export function storeColor(slug: string) {
  let h = 0
  for (const c of slug) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}
export function StoreMark({ name, slug, size = 40, lit = true }: { name: string; slug: string; size?: number; lit?: boolean }) {
  const words = name.replace(/^(apoteka|apotekarska ustanova|au)\s+/i, '').split(/\s+/)
  const ini = (words[0]?.[0] || '') + (words[1]?.[0] || words[0]?.[1] || '')
  const [failed, setFailed] = useState(noLogo.has(slug))
  if (!failed) {
    return (
      <span className={'smark logo' + (lit ? ' lit' : '')} style={{ width: size, height: size }} aria-hidden>
        <img src={`/api/logo/${slug}`} alt="" loading="lazy" onError={() => { noLogo.add(slug); setFailed(true) }} />
      </span>
    )
  }
  return (
    <span className={'smark' + (lit ? ' lit' : '')} style={{ width: size, height: size, ['--c' as string]: storeColor(slug), fontSize: size * 0.36 }} aria-hidden>
      {ini.toUpperCase()}
    </span>
  )
}

// keeps a "searching…" state visible a little longer so the progress animation is readable
export function useMinDuration(active: boolean, ms = 900) {
  const [show, setShow] = useState(active)
  const since = useRef(0)
  useEffect(() => {
    if (active) { since.current = performance.now(); setShow(true); return }
    const left = ms - (performance.now() - since.current)
    if (left <= 0) { setShow(false); return }
    const t = window.setTimeout(() => setShow(false), left)
    return () => window.clearTimeout(t)
  }, [active, ms])
  return show
}

// browser location, remembered for this tab so the user is asked once
export type Pos = { lat: number; lon: number }
type GeoState = 'idle' | 'busy' | 'ok' | 'denied'
export function useGeo() {
  const [pos, setPos] = useState<Pos | null>(() => {
    try { const v = sessionStorage.getItem('geo'); return v ? JSON.parse(v) : null } catch { return null }
  })
  const [state, setState] = useState<GeoState>(pos ? 'ok' : 'idle')
  const ask = () => {
    if (!navigator.geolocation) { setState('denied'); return }
    setState('busy')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const v = { lat: p.coords.latitude, lon: p.coords.longitude }
        try { sessionStorage.setItem('geo', JSON.stringify(v)) } catch { /* private mode */ }
        setPos(v); setState('ok')
      },
      () => setState('denied'),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
    )
  }
  return { pos, state, ask }
}

export function routeUrl(lat: number, lon: number) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}`
}
