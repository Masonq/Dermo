import { IconChevronLeft, IconChevronRight, IconMinus, IconPlus, IconX } from '@tabler/icons-react'
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Full-screen photo viewer.
 * Phone: swipe left/right, pinch or double-tap to zoom, drag to pan, swipe down to close.
 * Desktop: arrows / keyboard, click or wheel to zoom, drag to pan, Esc to close.
 */
export default function Lightbox({ imgs, start, onClose }: { imgs: string[]; start: number; onClose: (i: number) => void }) {
  const [i, setI] = useState(start)
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 })
  const [drag, setDrag] = useState({ x: 0, y: 0, on: false })
  const [closing, setClosing] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const pts = useRef(new Map<number, { x: number; y: number }>())
  const g = useRef({ sx: 0, sy: 0, d0: 0, s0: 1, x0: 0, y0: 0, moved: false, lastTap: 0, axis: '' as '' | 'x' | 'y' })
  const n = imgs.length
  const coarse = typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches

  const close = useCallback(() => {
    setClosing(true)
    setTimeout(() => onClose(i), 200)
  }, [i, onClose])
  const go = useCallback(
    (d: number) => {
      setZ({ s: 1, x: 0, y: 0 })
      setI((v) => Math.min(n - 1, Math.max(0, v + d)))
    },
    [n],
  )

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowRight') go(1)
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', key)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', key)
    }
  }, [close, go])

  // preload neighbours
  useEffect(() => {
    for (const j of [i - 1, i + 1]) if (imgs[j]) new Image().src = imgs[j]
  }, [i, imgs])

  const clamp = (s: number, x: number, y: number) => {
    const el = stage.current
    if (!el || s <= 1) return { s: Math.max(1, s), x: 0, y: 0 }
    const mx = (el.clientWidth * (s - 1)) / 2
    const my = (el.clientHeight * (s - 1)) / 2
    return { s, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) }
  }
  const zoomAt = (s: number, cx: number, cy: number) => {
    const el = stage.current!
    const r = el.getBoundingClientRect()
    const px = cx - r.left - r.width / 2
    const py = cy - r.top - r.height / 2
    setZ((cur) => {
      const k = s / cur.s
      return clamp(s, px - (px - cur.x) * k, py - (py - cur.y) * k)
    })
  }

  const down = (e: React.PointerEvent) => {
    ;(e.target as Element).setPointerCapture?.(e.pointerId)
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const p = [...pts.current.values()]
    const G = g.current
    if (p.length === 1) {
      Object.assign(G, { sx: e.clientX, sy: e.clientY, x0: z.x, y0: z.y, moved: false, axis: '' })
    } else if (p.length === 2) {
      G.d0 = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)
      G.s0 = z.s
      setDrag({ x: 0, y: 0, on: false })
    }
  }
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId)) return
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const p = [...pts.current.values()]
    const G = g.current
    if (p.length === 2) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y)
      const s = Math.min(5, Math.max(1, (G.s0 * d) / (G.d0 || d)))
      zoomAt(s, (p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2)
      G.moved = true
      return
    }
    const dx = e.clientX - G.sx
    const dy = e.clientY - G.sy
    if (Math.abs(dx) + Math.abs(dy) > 6) G.moved = true
    if (z.s > 1) {
      setZ(clamp(z.s, G.x0 + dx, G.y0 + dy))
    } else {
      if (!G.axis && Math.abs(dx) + Math.abs(dy) > 8) G.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (G.axis === 'x') setDrag({ x: dx, y: 0, on: true })
      if (G.axis === 'y' && dy > 0) setDrag({ x: 0, y: dy, on: true })
    }
  }
  const up = (e: React.PointerEvent) => {
    const had = pts.current.size
    pts.current.delete(e.pointerId)
    const G = g.current
    if (had === 2) {
      if (z.s < 1.05) setZ({ s: 1, x: 0, y: 0 })
      const rest = [...pts.current.values()][0]
      if (rest) Object.assign(G, { sx: rest.x, sy: rest.y, x0: z.x, y0: z.y })
      return
    }
    if (had !== 1) return
    const w = stage.current?.clientWidth ?? 400
    if (drag.on && G.axis === 'x') {
      if (drag.x < -w * 0.18 && i < n - 1) go(1)
      else if (drag.x > w * 0.18 && i > 0) go(-1)
    }
    if (drag.on && G.axis === 'y' && drag.y > 110) {
      close()
    }
    setDrag({ x: 0, y: 0, on: false })
    if (!G.moved) {
      const now = Date.now()
      const isTouch = e.pointerType === 'touch'
      if (!isTouch || now - G.lastTap < 300) {
        if (z.s > 1) setZ({ s: 1, x: 0, y: 0 })
        else zoomAt(2.5, e.clientX, e.clientY)
        G.lastTap = 0
      } else G.lastTap = now
    }
  }
  const wheel = (e: React.WheelEvent) => {
    const s = Math.min(5, Math.max(1, z.s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))
    zoomAt(s, e.clientX, e.clientY)
  }

  const fade = drag.on && g.current.axis === 'y' ? Math.max(0.25, 1 - drag.y / 400) : 1

  return (
    <div className={'lb' + (closing ? ' out' : '')} role="dialog" aria-modal="true" aria-label="Fotografije">
      <div className="lb-bg" style={{ opacity: fade }} />
      <div className="lb-top">
        <span className="lb-count">
          {i + 1} / {n}
        </span>
        <div className="lb-zoom">
          <button onClick={() => setZ((c) => clamp(Math.max(1, c.s / 1.5), c.x, c.y))} aria-label="Umanji" disabled={z.s <= 1}>
            <IconMinus size={20} />
          </button>
          <button onClick={() => setZ((c) => clamp(Math.min(5, c.s * 1.5), c.x, c.y))} aria-label="Uvećaj" disabled={z.s >= 5}>
            <IconPlus size={20} />
          </button>
        </div>
        <button className="lb-x" onClick={close} aria-label="Zatvori">
          <IconX size={24} />
        </button>
      </div>
      <div
        className="lb-stage"
        ref={stage}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onWheel={wheel}
        style={{ cursor: z.s > 1 ? 'grab' : 'zoom-in' }}
      >
        <div
          className={'lb-track' + (drag.on ? '' : ' anim')}
          style={{ transform: `translate3d(calc(${-i * 100}% + ${drag.x}px), ${drag.y}px, 0)` }}
        >
          {imgs.map((src, j) => (
            <div className="lb-slide" key={src}>
              {Math.abs(j - i) <= 1 && (
                <img
                  src={src}
                  alt=""
                  draggable={false}
                  className={j === i && !(pts.current.size > 0) ? 'anim' : ''}
                  style={j === i ? { transform: `translate3d(${z.x}px, ${z.y}px, 0) scale(${z.s})` } : undefined}
                />
              )}
            </div>
          ))}
        </div>
        {i > 0 && (
          <button className="lb-nav l" onClick={() => go(-1)} onPointerDown={(e) => e.stopPropagation()} aria-label="Prethodna">
            <IconChevronLeft size={26} />
          </button>
        )}
        {i < n - 1 && (
          <button className="lb-nav r" onClick={() => go(1)} onPointerDown={(e) => e.stopPropagation()} aria-label="Sledeća">
            <IconChevronRight size={26} />
          </button>
        )}
      </div>
      {n > 1 && (
        <div className="lb-thumbs">
          {imgs.map((src, j) => (
            <button key={src} className={j === i ? 'on' : ''} onClick={() => (setZ({ s: 1, x: 0, y: 0 }), setI(j))} aria-label={`Slika ${j + 1}`}>
              <img src={src} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
      <p className="lb-hint">
        {z.s > 1 ? 'Prevuci da pomeriš sliku' : coarse ? 'Dvaput dodirni ili raširi prste za uvećanje' : 'Klikni ili koristi točkić miša za uvećanje'}
      </p>
    </div>
  )
}
