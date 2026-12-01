import { useMemo, useState } from 'react'
import { rsd, useLang } from '../i18n'

// small dependency-free line chart of the cheapest price per day
export default function PriceChart({ data }: { data: { d: string; p: number }[] }) {
  const lang = useLang()
  const [hover, setHover] = useState<number | null>(null)
  const W = 640, H = 170, P = { l: 8, r: 8, t: 16, b: 26 }
  const pts = useMemo(() => {
    if (data.length === 0) return []
    const ps = data.map((x) => x.p)
    let lo = Math.min(...ps), hi = Math.max(...ps)
    if (hi - lo < 1) { lo -= 50; hi += 50 }
    const pad = (hi - lo) * 0.15
    lo -= pad; hi += pad
    const n = Math.max(data.length - 1, 1)
    return data.map((x, i) => ({
      x: P.l + (i / n) * (W - P.l - P.r),
      y: P.t + (1 - (x.p - lo) / (hi - lo)) * (H - P.t - P.b),
      ...x,
    }))
  }, [data])
  if (pts.length < 2) return null
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const area = `${line} L${pts[pts.length - 1].x},${H - P.b} L${pts[0].x},${H - P.b} Z`
  const minI = pts.reduce((m, p, i) => (p.p < pts[m].p ? i : m), 0)
  const h = hover != null ? pts[hover] : null
  const fmt = (d: string) => new Date(d).toLocaleDateString(lang === 'en' ? 'en-GB' : lang === 'ru' ? 'ru-RU' : 'sr-Latn-RS', { day: 'numeric', month: 'short' })
  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
          const x = ((e.clientX - r.left) / r.width) * W
          let best = 0
          pts.forEach((p, i) => { if (Math.abs(p.x - x) < Math.abs(pts[best].x - x)) best = i })
          setHover(best)
        }}>
        <defs>
          <linearGradient id="cg" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--accent)" stopOpacity="0.18" />
            <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill="url(#cg)" />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        <circle cx={pts[minI].x} cy={pts[minI].y} r="4" fill="var(--accent)" />
        {h && <line x1={h.x} x2={h.x} y1={P.t} y2={H - P.b} stroke="var(--line)" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
        {h && <circle cx={h.x} cy={h.y} r="5" fill="#fff" stroke="var(--accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="chart-axis"><span>{fmt(pts[0].d)}</span><span>{fmt(pts[pts.length - 1].d)}</span></div>
      <div className="chart-tip">{h ? <>{fmt(h.d)} · <b>{rsd(h.p)}</b></> : <>min · <b>{rsd(pts[minI].p)}</b> · {fmt(pts[minI].d)}</>}</div>
    </div>
  )
}
